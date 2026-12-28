/**
 * The spend summary behind the Analytics page's headline number.
 *
 * It is built one day at a time. Counting a month of Talmud's calls in one
 * query takes about seven seconds, and while that query runs every other read
 * and write on the shared billing database fails: study counts cannot be
 * read, and a model call cannot record itself. A single day is a fraction of
 * a second. So each day is counted on its own and kept in KV, and a summary
 * is those kept days added up.
 *
 * How long a kept day is trusted:
 *   today, and a day that ended under 48 hours ago   five minutes
 *   an older day                                     a day, then it is
 *                                                    counted once more
 * A charge can arrive long after its call (reconcileBilling recovers them
 * hourly, with no deadline), so no day is ever final. The daily recount of
 * old days is a few short queries per refresh, never all thirty at once.
 *
 * On top of that the default 30-day summary is kept whole for five minutes,
 * so a page view is one KV read. An older copy is answered at once and
 * replaced in the background.
 */

import { type BillingDay, billingDay } from '@corpus/core/telemetry/billing';

export interface SpendSummary {
  app: string;
  from: string;
  through: string;
  totals: {
    attempts: number;
    unresolved: number;
    gatewayHits: number;
    failed: number;
    firstRecordedAt: string | null;
    billedNanos: number;
  };
  byProducer: Array<{
    producer: string;
    attempts: number;
    billedCalls?: number;
    billedNanos: number;
  }>;
  /** Calls and spend grouped by content language. */
  byLang?: Array<{
    lang: string;
    attempts: number;
    billedCalls?: number;
    billedNanos: number;
  }>;
  /** Each day's calls and spend, oldest first. */
  byDay: Array<{ day: string; attempts: number; billedNanos: number; pages?: number }>;
  /** Days in the range not counted yet. Present only when a very long range
   *  was asked for the first time; the next request counts more of them. */
  uncountedDays?: number;
}

interface KeptDay {
  at: number;
  day: BillingDay;
}
interface KeptSummary {
  at: number;
  summary: SpendSummary;
}

const FRESH_MS = 5 * 60_000;
/** A day stays "open" this long after it ends: most late charges land then,
 *  so its count is taken again every five minutes like today's. */
const OPEN_MS = 48 * 3_600_000;
/** An older day's count is trusted this long, then taken once more. */
const RECHECK_MS = 24 * 3_600_000;
/** How many old days one request counts again. Their kept copies are still
 *  shown meanwhile, so the rest simply wait for the next requests. */
const MAX_RECHECKS = 4;
/** How many days with no kept copy one request may count. A month fits; a
 *  year does not, so a first request for a year is finished by later ones. */
const MAX_DAYS_COUNTED = 45;
/** A short rest after each day's count beyond the first few. Thirty days
 *  counted back to back keep the database as busy as the one big query did:
 *  on the live site the first fill after a release stalled other reads for
 *  about eight seconds. The usual refresh counts three days and never rests. */
const DAYS_BEFORE_RESTING = 3;
const REST_MS = 150;
/** Kept days are dropped after this long unread. */
const KEEP_DAY_SECONDS = 40 * 86_400;

const dayKey = (app: string, day: string) => `billing-day:v2:${app}:${day}`;
const endOf = (day: string) => Date.parse(`${day}T00:00:00.000Z`) + 86_400_000;

/** Every UTC day from `from` through `through`, oldest first. */
export function daysBetween(from: string, through: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00.000Z`); t < endOf(through); t += 86_400_000)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Add counted days up into the summary the page reads. Pure. */
export function summaryFromDays(
  app: string,
  from: string,
  through: string,
  days: BillingDay[],
): SpendSummary {
  const totals: SpendSummary['totals'] = {
    attempts: 0,
    unresolved: 0,
    gatewayHits: 0,
    failed: 0,
    firstRecordedAt: null,
    billedNanos: 0,
  };
  const producers = new Map<string, SpendSummary['byProducer'][number]>();
  const langs = new Map<string, NonNullable<SpendSummary['byLang']>[number]>();
  const byDay: SpendSummary['byDay'] = [];
  for (const d of [...days].sort((a, b) => a.day.localeCompare(b.day))) {
    const day: SpendSummary['byDay'][number] = {
      day: d.day,
      attempts: 0,
      billedNanos: 0,
      ...(typeof d.pages === 'number' ? { pages: d.pages } : {}),
    };
    for (const p of d.producers) {
      totals.attempts += p.attempts;
      totals.unresolved += p.unresolved;
      totals.gatewayHits += p.gatewayHits;
      totals.failed += p.failed;
      totals.billedNanos += p.billedNanos;
      day.attempts += p.attempts;
      day.billedNanos += p.billedNanos;
      const row = producers.get(p.producer) ?? {
        producer: p.producer,
        attempts: 0,
        billedNanos: 0,
      };
      row.attempts += p.attempts;
      row.billedNanos += p.billedNanos;
      if (typeof p.billedCalls === 'number') {
        row.billedCalls = (row.billedCalls ?? 0) + p.billedCalls;
      }
      producers.set(p.producer, row);
    }
    for (const l of d.langs ?? []) {
      const row = langs.get(l.lang) ?? { lang: l.lang, attempts: 0, billedNanos: 0 };
      row.attempts += l.attempts;
      row.billedNanos += l.billedNanos;
      if (typeof l.billedCalls === 'number') {
        row.billedCalls = (row.billedCalls ?? 0) + l.billedCalls;
      }
      langs.set(l.lang, row);
    }
    if (d.firstAt && (!totals.firstRecordedAt || d.firstAt < totals.firstRecordedAt))
      totals.firstRecordedAt = d.firstAt;
    byDay.push(day);
  }
  const byLang = langs.size > 0 ? [...langs.values()] : undefined;
  return {
    app,
    from,
    through,
    totals,
    byProducer: [...producers.values()],
    ...(byLang ? { byLang } : {}),
    byDay,
  };
}

/** Replaced in tests, so they need not wait. */
export const pacing = { rest: (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) };
const rest = (ms: number) => pacing.rest(ms);

/** Count the days of a range, using kept days where they are still good. */
async function countDays(
  db: D1Database,
  cache: KVNamespace | undefined,
  app: string,
  days: string[],
  now: number,
): Promise<{ counted: BillingDay[]; uncounted: number }> {
  const kept = await Promise.all(
    days.map(async (day) => {
      if (!cache) return null;
      try {
        const copy = (await cache.get(dayKey(app, day), 'json')) as KeptDay | null;
        return copy?.day && typeof copy.at === 'number' ? copy : null;
      } catch {
        return null;
      }
    }),
  );
  let countedNow = 0;
  const count = async (day: string): Promise<BillingDay> => {
    // One day at a time, on purpose: see the note at the top of this file.
    if (countedNow >= DAYS_BEFORE_RESTING) await rest(REST_MS);
    countedNow += 1;
    const fresh = await billingDay(db, app, day);
    // A failed write only means the day is counted again next time.
    await cache
      ?.put(dayKey(app, day), JSON.stringify({ at: now, day: fresh } satisfies KeptDay), {
        expirationTtl: KEEP_DAY_SECONDS,
      })
      .catch(() => {});
    return fresh;
  };
  const counted: BillingDay[] = [];
  let budget = MAX_DAYS_COUNTED;
  let rechecks = MAX_RECHECKS;
  let uncounted = 0;
  // Newest first, so a range too long to finish in one request has its
  // recent days first.
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    const copy = kept[i];
    const open = now < endOf(day) + OPEN_MS;
    if (copy && now - copy.at < (open ? FRESH_MS : RECHECK_MS)) {
      counted.push(copy.day);
    } else if (copy && !open) {
      // An old day due for its daily recount. A few per request.
      if (rechecks > 0) {
        rechecks -= 1;
        counted.push(await count(day));
      } else counted.push(copy.day);
    } else if (budget > 0) {
      budget -= 1;
      counted.push(await count(day));
    } else if (copy) {
      // Out of budget: an older copy is better than nothing.
      counted.push(copy.day);
    } else uncounted += 1;
  }
  return { counted, uncounted };
}

/** The summary for any range, counted day by day. */
export async function spendSummary(
  db: D1Database,
  cache: KVNamespace | undefined,
  app: string,
  from: string,
  through: string,
  now = Date.now(),
): Promise<SpendSummary> {
  // A day that has not started holds nothing, so it is never counted: a range
  // reaching into the future would otherwise spend the whole allowance on
  // empty days, every time, and never reach the real ones.
  const today = new Date(now).toISOString().slice(0, 10);
  const days = daysBetween(from, through).filter((day) => day <= today);
  const { counted, uncounted } = await countDays(db, cache, app, days, now);
  const summary = summaryFromDays(app, from, through, counted);
  return uncounted > 0 ? { ...summary, uncountedDays: uncounted } : summary;
}

/** The default 30-day summary, kept whole so a page view is one read. */
export async function keptSpendSummary(
  db: D1Database,
  cache: KVNamespace | undefined,
  app: string,
  from: string,
  through: string,
  /** Runs work after the response is sent, when the request has a way to. */
  later: (work: Promise<unknown>) => void,
  now = Date.now(),
): Promise<SpendSummary> {
  if (!cache) return spendSummary(db, cache, app, from, through, now);
  const key = `billing-summary:v3:${app}:${from}:${through}`;
  const refresh = async () => {
    const summary = await spendSummary(db, cache, app, from, through, Date.now());
    // Two requests that both found nothing kept both write here, and KV
    // refuses a second write to one key within a second. The count is good
    // either way, so a refused write must not lose it.
    await cache
      .put(key, JSON.stringify({ at: Date.now(), summary } satisfies KeptSummary), {
        expirationTtl: 86_400,
      })
      .catch(() => {});
    return summary;
  };
  let kept: KeptSummary | null = null;
  try {
    kept = (await cache.get(key, 'json')) as KeptSummary | null;
  } catch {
    kept = null;
  }
  if (!kept?.summary || typeof kept.at !== 'number') return refresh();
  if (now - kept.at >= FRESH_MS) {
    later(refresh().catch((err) => console.warn('[billing] summary refresh failed:', err)));
  }
  return kept.summary;
}
