/**
 * Tanach warm-cron — keeps THIS WEEK'S parsha fully warm so a reader opening
 * the weekly portion never waits on a cold generation, from the whole-parsha
 * map and visible chapter surfaces through verse commentary / midrash synthesis.
 *
 * Each tick resolves the current parsha (Sefaria's calendar), expands it to its
 * chapter range, and warms a small BATCH of the not-yet-done work, tracked by a
 * completed-set cursor:
 *
 *   1. visible chapter-level surfaces (events, geography, overview, tidbit)
 *      and the parsha map + its close readings
 *   2. the per-chapter sources index (srcidx — no LLM; also gates steps 3-4)
 *   3. one short note per events section (gated on the cached events)
 *   4. per-VERSE deep content, gated by the index: commentary `synthesis` where
 *      there are commentators, `midrash-synthesis` where there is midrash, and
 *      the gemara / midrash source explanations where those sources exist.
 *
 * Cheap by design: the producers are cache-respecting, so a warmed entry never
 * re-pays; the cursor records what's done (reset when the parsha changes). An
 * entry that throws is NOT marked done: it is retried on later ticks, and
 * given up on after MAX_FAILURES so one bad verse cannot block the rest.
 * Cost lands in the usage ledger under the chapter (`Genesis 38`), which
 * GET /api/usage folds into one row per perek. GET /api/parsha-warm reports
 * progress and per-perek cost. Bump CURSOR_KEY to force a re-warm.
 */

import type { ParshaFlowSection, WeeklyParsha } from '../lib/parsha.ts';
import { currentParsha } from './parsha-calendar.ts';
import {
  parshaOverviewCacheKey,
  runTanachEnrichment,
  runTanachEvents,
  type TanachEnv,
  type TanachRunCtx,
} from './run-ports.ts';
import { asVerses, sefaria } from './sefaria-sources.ts';
import { computeSourcesIndex, readSourcesIndex } from './sources-index.ts';

// v7: parsha recipes tightened to the talmud-literal Hebrew style (dense
// Hebrew-first prose) — re-warm this week's parsha surfaces.
// v8: parsha-overview moved to v4 (five reading kinds, short unit titles, no
// composition estimate), so this week's overview — and the per-unit close
// readings whose indexes hang off it — warm again.
// v9: geography moved to v3 (the prompt no longer files peoples as places),
// so this week's chapters warm their maps again.
// v10: the work list grew (overview, tidbit, section notes, source
// explanations) and a failed entry used to be marked done, so earlier cursors
// claim work that never happened. Start over; cached entries cost nothing.
const CURSOR_KEY = 'tanach-warm-cursor:v10';
/** Chapter-level enrichments the reader shows for a perek. Events come first
 *  because the section notes are planned from them. */
const CHAPTER_PRODUCERS = ['events', 'geography', 'overview', 'tidbit'] as const;
/** Entries warmed per tick. Each is a handful of subrequests, so this stays
 *  well inside the scheduled budget even when every entry is cold. */
const BATCH = 24;
/** How many entries run at once within a tick. */
const PARALLEL = 4;
/** Give up on an entry after this many failed attempts. */
const MAX_FAILURES = 3;

type WarmEntry =
  | { kind: 'parsha'; producer: 'parsha-overview' }
  | { kind: 'parsha-section'; index: number; section: Omit<ParshaFlowSection, 'ref'> }
  | { kind: 'chapter'; producer: (typeof CHAPTER_PRODUCERS)[number]; chapter: number }
  | { kind: 'srcindex'; chapter: number }
  | { kind: 'note'; chapter: number; start: number; label: string; next: number | null }
  | {
      kind: 'verse';
      producer: 'synthesis' | 'midrash-synthesis' | 'gemara-question' | 'midrash-question';
      chapter: number;
      verse: number;
    };

/** Stable id for the completed-set cursor. */
function entryId(e: WarmEntry): string {
  if (e.kind === 'parsha') return `p:${e.producer}`;
  if (e.kind === 'parsha-section') return `s:${e.index}`;
  if (e.kind === 'chapter') return `c:${e.chapter}:${e.producer}`;
  if (e.kind === 'srcindex') return `i:${e.chapter}`;
  if (e.kind === 'note') return `n:${e.chapter}:${e.start}`;
  return `v:${e.chapter}:${e.producer}:${e.verse}`;
}

interface WarmCursor {
  /** The parsha ref this cursor is for; a change wipes the done-set. */
  ref: string;
  /** Entry ids already warmed (cache-respecting, so this only grows). */
  done: string[];
  /** Failed attempts per entry id, for entries not yet done. */
  failed?: Record<string, number>;
}

async function readCursor(cache: KVNamespace): Promise<WarmCursor> {
  const raw = await cache.get(CURSOR_KEY);
  if (!raw) return { ref: '', done: [] };
  try {
    return JSON.parse(raw) as WarmCursor;
  } catch {
    return { ref: '', done: [] };
  }
}

interface EventSectionLite {
  verse: number;
  en?: string;
}

/** The cached events sections for a chapter, verse-ordered. Reads both the
 *  envelope shape (`parsed.sections`) and the older raw shape (`sections`). */
async function readEventSections(
  cache: KVNamespace,
  book: string,
  chapter: number,
): Promise<EventSectionLite[]> {
  const raw = (await cache.get(`events:v2:${book}:${chapter}`, 'json')) as {
    parsed?: { sections?: EventSectionLite[] };
    sections?: EventSectionLite[];
  } | null;
  const list = raw?.parsed?.sections ?? raw?.sections ?? [];
  return list
    .filter((s) => Number.isInteger(s?.verse) && s.verse > 0)
    .sort((a, b) => a.verse - b.verse);
}

/** The ordered work-list. Visible surfaces + section anchors first,
 *  then the sources indexes, then the per-verse deep content gated by whichever
 *  indexes are already cached (an uncached chapter contributes a `srcindex`
 *  entry instead; its verses join the list once that index warms). */
async function buildWorkList(cache: KVNamespace, parsha: WeeklyParsha): Promise<WarmEntry[]> {
  const surfaces: WarmEntry[] = [{ kind: 'parsha', producer: 'parsha-overview' }];
  // Per-section close readings, gated (like srcindex -> verses) on the cached
  // overview map: an uncached overview contributes only the overview entry;
  // its sections join the list on the tick after it warms.
  const overview = (await cache.get(await parshaOverviewCacheKey(parsha), 'json')) as {
    parsed?: { flow?: Omit<ParshaFlowSection, 'ref'>[] };
  } | null;
  for (const [index, section] of (overview?.parsed?.flow ?? []).entries()) {
    if (Number.isInteger(section?.startChapter))
      surfaces.push({ kind: 'parsha-section', index, section });
  }
  const indexes: WarmEntry[] = [];
  const notes: WarmEntry[] = [];
  const verses: WarmEntry[] = [];
  for (let ch = parsha.startChapter; ch <= parsha.endChapter; ch++) {
    for (const producer of CHAPTER_PRODUCERS)
      surfaces.push({ kind: 'chapter', producer, chapter: ch });
    // A note covers one events section, start..(next section - 1); the last
    // one runs to the end of the chapter, which warmEntry looks up.
    const sections = await readEventSections(cache, parsha.book, ch);
    for (const [i, sec] of sections.entries())
      notes.push({
        kind: 'note',
        chapter: ch,
        start: sec.verse,
        label: String(sec.en ?? ''),
        next: sections[i + 1]?.verse ?? null,
      });
    const idx = await readSourcesIndex(cache, parsha.book, String(ch));
    if (!idx) {
      indexes.push({ kind: 'srcindex', chapter: ch });
      continue;
    }
    for (const v of idx.verses) {
      if (v.rishonim > 0)
        verses.push({ kind: 'verse', producer: 'synthesis', chapter: ch, verse: v.verse });
      if (v.midrash > 0)
        verses.push({ kind: 'verse', producer: 'midrash-synthesis', chapter: ch, verse: v.verse });
      if (v.gemara > 0)
        verses.push({ kind: 'verse', producer: 'gemara-question', chapter: ch, verse: v.verse });
      if (v.midrash > 0)
        verses.push({ kind: 'verse', producer: 'midrash-question', chapter: ch, verse: v.verse });
    }
  }
  return [...surfaces, ...indexes, ...notes, ...verses];
}

async function warmEntry(
  env: TanachEnv,
  ctx: ExecutionContext,
  parsha: WeeklyParsha,
  e: WarmEntry,
): Promise<boolean> {
  try {
    if (e.kind === 'parsha') {
      const rc: TanachRunCtx = { env, ctx, ref: parsha.ref };
      await runTanachEnrichment(rc, e.producer, parsha.book, parsha.ref, {
        id: parsha.ref,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
      });
      return true;
    }
    if (e.kind === 'parsha-section') {
      const rc: TanachRunCtx = { env, ctx, ref: parsha.ref };
      await runTanachEnrichment(rc, 'parsha-section', parsha.book, parsha.ref, {
        id: `${parsha.ref}#${e.index}`,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
        ...e.section,
      });
      return true;
    }
    if (e.kind === 'srcindex') {
      await computeSourcesIndex(env.CACHE, parsha.book, String(e.chapter));
      return true;
    }
    if (e.kind === 'note') {
      let end = e.next === null ? 0 : e.next - 1;
      if (e.next === null) {
        const text = await sefaria.getText(`${parsha.book} ${e.chapter}`);
        end = Math.max(asVerses(text.he).length, asVerses(text.text).length);
      }
      if (end < e.start) end = e.start;
      const ref =
        end > e.start
          ? `${parsha.book} ${e.chapter}:${e.start}-${end}`
          : `${parsha.book} ${e.chapter}:${e.start}`;
      await runTanachEnrichment({ env, ctx, ref }, 'note', parsha.book, String(e.chapter), {
        id: `${e.start}-${end}`,
        start: e.start,
        end,
        label: e.label,
      });
      return true;
    }
    if (e.kind === 'chapter') {
      const rc: TanachRunCtx = { env, ctx, ref: `${parsha.book} ${e.chapter}` };
      if (e.producer === 'events') await runTanachEvents(rc, parsha.book, String(e.chapter));
      else
        await runTanachEnrichment(rc, e.producer, parsha.book, String(e.chapter), { id: 'perek' });
      return true;
    }
    const rc: TanachRunCtx = { env, ctx, ref: `${parsha.book} ${e.chapter}:${e.verse}` };
    await runTanachEnrichment(rc, e.producer, parsha.book, String(e.chapter), {
      id: String(e.verse),
      verse: String(e.verse),
    });
    return true;
  } catch (err) {
    console.error(`[tanach-warm] ${entryId(e)} failed:`, err);
    return false;
  }
}

/** The portion to prepare: the new one as soon as it is Sunday anywhere, so its
 *  notes are ready when each reader's own week turns over. */
function warmingParsha(cache: KVNamespace): Promise<WeeklyParsha | null> {
  return currentParsha(cache, { israel: false, timeZone: 'Pacific/Kiritimati' });
}

export async function runTanachWarm(env: TanachEnv, ctx: ExecutionContext): Promise<void> {
  if (!env.CACHE) return;
  const parsha = await warmingParsha(env.CACHE).catch(() => null);
  if (!parsha) return;

  const entries = await buildWorkList(env.CACHE, parsha);
  let cursor = await readCursor(env.CACHE);
  if (cursor.ref !== parsha.ref) cursor = { ref: parsha.ref, done: [] };
  const done = new Set(cursor.done);
  const failed: Record<string, number> = { ...(cursor.failed ?? {}) };

  const todo = entries
    .filter((e) => !done.has(entryId(e)) && (failed[entryId(e)] ?? 0) < MAX_FAILURES)
    .slice(0, BATCH);
  let warmed = 0;
  for (let i = 0; i < todo.length; i += PARALLEL) {
    const group = todo.slice(i, i + PARALLEL);
    const results = await Promise.all(group.map((e) => warmEntry(env, ctx, parsha, e)));
    for (const [j, ok] of results.entries()) {
      const id = entryId(group[j]);
      if (ok) {
        done.add(id);
        delete failed[id];
        warmed++;
      } else {
        failed[id] = (failed[id] ?? 0) + 1;
      }
    }
  }

  await env.CACHE.put(
    CURSOR_KEY,
    JSON.stringify({ ref: parsha.ref, done: [...done], failed } satisfies WarmCursor),
  );
  const gaveUp = Object.values(failed).filter((n) => n >= MAX_FAILURES).length;
  console.log(
    `[tanach-warm] ${parsha.ref}: warmed ${warmed}, done ${done.size}/${entries.length}, gave up on ${gaveUp}`,
  );
}

export interface WarmStatus {
  parsha: { name: string; book: string; ref: string; startChapter: number; endChapter: number };
  /** Entries planned so far. Verse-level entries join once a chapter's sources
   *  index and events are cached, so this grows over the first ticks. */
  planned: number;
  done: number;
  /** Entries that failed MAX_FAILURES times and are no longer retried. */
  gaveUp: string[];
  /** Entries still to do, by kind (e.g. "note", "verse:synthesis"). */
  remaining: Record<string, number>;
}

/** Progress of this week's warm, read straight from the cursor. */
export async function warmStatus(env: TanachEnv): Promise<WarmStatus | null> {
  if (!env.CACHE) return null;
  const parsha = await warmingParsha(env.CACHE).catch(() => null);
  if (!parsha) return null;
  const entries = await buildWorkList(env.CACHE, parsha);
  const cursor = await readCursor(env.CACHE);
  const done = new Set(cursor.ref === parsha.ref ? cursor.done : []);
  const failed = cursor.ref === parsha.ref ? (cursor.failed ?? {}) : {};
  const remaining: Record<string, number> = {};
  for (const e of entries) {
    if (done.has(entryId(e))) continue;
    const kind = e.kind === 'verse' ? `verse:${e.producer}` : e.kind;
    remaining[kind] = (remaining[kind] ?? 0) + 1;
  }
  return {
    parsha: {
      name: parsha.name,
      book: parsha.book,
      ref: parsha.ref,
      startChapter: parsha.startChapter,
      endChapter: parsha.endChapter,
    },
    planned: entries.length,
    done: entries.filter((e) => done.has(entryId(e))).length,
    gaveUp: Object.entries(failed)
      .filter(([, n]) => n >= MAX_FAILURES)
      .map(([id]) => id),
    remaining,
  };
}
