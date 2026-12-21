/**
 * The spend summary behind the Analytics page's headline number.
 *
 * It is built one day at a time. Counting a month of Talmud's calls in one
 * query takes about seven seconds, and while that query runs every other read
 * and write on the shared billing database fails: study counts cannot be
 * read, and a model call cannot record itself. A single day is a fraction of
 * a second. So each day is counted on its own and kept in KV, a finished day
 * is never counted again, and a summary is those kept days added up.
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
  byProducer: Array<{ producer: string; attempts: number; billedNanos: number }>;
  /** Each day's calls and spend, oldest first. */
  byDay: Array<{ day: string; attempts: number; billedNanos: number }>;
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
/** A day's count is final once it was taken this long after the day ended.
 *  Until then a late charge can still arrive for one of its calls. */
const SETTLE_MS = 6 * 3_600_000;
/** How many days one request may count. A month fits; a year does not, so a
 *  first request for a year is finished by the requests after it. */
const MAX_DAYS_COUNTED = 45;

const dayKey = (app: string, day: string) => `billing-day:v1:${app}:${day}`;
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
  const byDay: SpendSummary['byDay'] = [];
  for (const d of [...days].sort((a, b) => a.day.localeCompare(b.day))) {
    const day = { day: d.day, attempts: 0, billedNanos: 0 };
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
      producers.set(p.producer, row);
    }
    if (d.firstAt && (!totals.firstRecordedAt || d.firstAt < totals.firstRecordedAt))
      totals.firstRecordedAt = d.firstAt;
    byDay.push(day);
  }
  return { app, from, through, totals, byProducer: [...producers.values()], byDay };
}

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
        return (await cache.get(dayKey(app, day), 'json')) as KeptDay | null;
      } catch {
        return null;
      }
    }),
  );
  const counted: BillingDay[] = [];
  let budget = MAX_DAYS_COUNTED;
  let uncounted = 0;
  // Newest first, so a range too long to finish in one request has its
  // recent days first.
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    const copy = kept[i];
    const final = copy && copy.at >= endOf(day) + SETTLE_MS;
    if (copy?.day && (final || now - copy.at < FRESH_MS)) {
      counted.push(copy.day);
      continue;
    }
    if (budget === 0) {
      // Out of budget: an older copy is better than nothing.
      if (copy?.day) counted.push(copy.day);
      else uncounted += 1;
      continue;
    }
    budget -= 1;
    // One day at a time, on purpose: see the note at the top of this file.
    const fresh = await billingDay(db, app, day);
    counted.push(fresh);
    if (cache) {
      const settled = now >= endOf(day) + SETTLE_MS;
      await cache
        .put(dayKey(app, day), JSON.stringify({ at: now, day: fresh } satisfies KeptDay), {
          expirationTtl: settled ? 400 * 86_400 : 86_400,
        })
        .catch(() => {});
    }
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
  const { counted, uncounted } = await countDays(db, cache, app, daysBetween(from, through), now);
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
  const key = `billing-summary:v2:${app}:${from}:${through}`;
  const refresh = async () => {
    const summary = await spendSummary(db, cache, app, from, through, Date.now());
    await cache.put(key, JSON.stringify({ at: Date.now(), summary } satisfies KeptSummary), {
      expirationTtl: 86_400,
    });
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
