/**
 * Tanach warm-cron — keeps THIS WEEK'S parsha warm first, then gradually warms
 * chapter-level notes across the rest of Tanach (events, overview, geography,
 * tidbit — ~$0.001/chapter) on idle ticks.
 *
 * Resilience rule: a credit pause, budget cap, or provider outage
 * (`classifyAiUnavailable`) is NOT a per-entry failure. Counting outages toward
 * MAX_FAILURES permanently gave up on 600+ entries after 30 minutes of downtime.
 * On a transient AI pause, the tick stops immediately without incrementing
 * `failed`, and resumes cleanly on the next tick once AI is back.
 */

import { CONTENT_LANGS, type ContentLang } from '@corpus/core/cache/lang';
import { classifyAiUnavailable } from '@corpus/core/llm/ai-status';
import { hasArchaeology } from '../lib/archaeology.ts';
import { BOOKS } from '../lib/books.ts';
import { DVAR_KINDS, type DvarKind } from '../lib/dvar.ts';
import type { ParshaFlowSection, WeeklyParsha } from '../lib/parsha.ts';
import { type Parsha, parshiyotIn } from '../lib/parshiyot.ts';
import { currentParsha } from './parsha-calendar.ts';
import {
  haftarahInput,
  parshaOverviewCacheKey,
  runCheckedEnrichment,
  runDvar,
  runTanachEnrichment,
  runTanachEvents,
  type TanachEnv,
  type TanachRunCtx,
  TanachSourceError,
} from './run-ports.ts';
import { asVerses, bookChapterLengths, sefaria } from './sefaria-sources.ts';
import { computeSourcesIndex, readSourcesIndex, type SrcIndex } from './sources-index.ts';
import { warmVerseWords } from './translate-detail.ts';

// v12: the sections were rewritten from the Hebrew (parsha-section v3), and the
// divrei Torah and haftarah notes joined the list.
// v11: dropped unused midrash-synthesis (40% of spend, no longer shown in UI)
// and stopped counting transient AI pauses toward MAX_FAILURES so stuck
// gaveUp lists clear cleanly. Already-cached entries cost nothing to skip.
// v13: the archaeology notes and the two "why this verse" notes were rewritten
// under new cache keys (archaeology:v2, gemara-question:v3, midrash-question:v3).
// This week's done-set lists them as finished, so the cron would have skipped
// their replacements until the parsha changed.
// v14: archaeology:v3 (the catalog was reworded), for the same reason as v13.
// v15: gemara-question:v4 and midrash-question:v4 (written with a translation
// beside the source), for the same reason as v13.
const CURSOR_KEY = 'tanach-warm-cursor:v15';
const CORPUS_CURSOR_KEY = 'tanach-corpus-warm:v1';
/** Which of this week's verses have every word prepared. */
const WORDS_CURSOR_KEY = 'tanach-words-warm:v1';

/** Chapter-level enrichments the reader shows for a perek. Events come first
 *  because the section notes are planned from them. */
const CHAPTER_PRODUCERS = ['events', 'geography', 'overview', 'tidbit'] as const;
type ChapterWarmProducer = (typeof CHAPTER_PRODUCERS)[number] | 'archaeology';
/** Entries warmed per tick for this week's parsha. */
const BATCH = 24;
/** How many entries run at once within a tick. */
const PARALLEL = 4;
/** Give up on an entry after this many non-transient failures. */
const MAX_FAILURES = 3;
/** New word translations bought per tick. A portion has about 1,700 words, so
 *  its words are ready within a few hours of the week turning over. */
const WORDS_PER_TICK = 72;
/** Chapters warmed per idle tick once this week's parsha is complete. */
const CORPUS_CHAPTERS_PER_TICK = 2;
/** New "why this verse" notes written per idle tick across the rest of Tanach.
 *  Tanach needs about 24,000 of them (a sample of 100 chapters averaged 26), so
 *  at 18 a tick and six ticks an hour the walk takes about ten days of idle
 *  ticks. Before this, only this week's parsha was written ahead, and every
 *  other verse made its first reader wait five to ten seconds. */
const VERSE_NOTES_PER_TICK = 18;
/** Notes looked at per tick, new or already saved, so a stretch of saved
 *  chapters cannot hold a tick open. */
const VERSE_NOTES_SEEN_PER_TICK = 120;
/** Chapters opened per tick, so a run of chapters with nothing to write
 *  cannot hold a tick open either. */
const VERSE_CHAPTERS_PER_TICK = 6;
/** Ticks to wait on a chapter whose list of sources will not load before
 *  walking past it. Its notes are then written when a reader opens them. */
const VERSE_CHAPTER_TRIES = 3;
/** Ticks to wait on notes that keep failing for a passing reason (a source
 *  that will not load) before walking past them. An hour. Does not apply when
 *  AI itself is paused: then the walk simply waits. */
const VERSE_NOTE_TRIES = 6;
/** Where the walk over every verse's notes has reached. */
const VERSE_CURSOR_KEY = 'tanach-verse-notes-warm:v1';

/** High-traffic books warmed first once the weekly parsha is done, followed by
 *  every remaining book of Tanach. */
const PRIORITY_BOOKS = [
  'Genesis',
  'Exodus',
  'Psalms',
  'Isaiah',
  'Proverbs',
  'Ruth',
  'Esther',
  'Jonah',
  'Song of Songs',
  'Ecclesiastes',
  'Lamentations',
  'Leviticus',
  'Numbers',
  'Deuteronomy',
] as const;

export const CORPUS_WARM_ORDER: readonly string[] = [
  ...PRIORITY_BOOKS,
  ...BOOKS.map((b) => b.name).filter(
    (name) => !(PRIORITY_BOOKS as readonly string[]).includes(name),
  ),
];

type WarmOutcome = 'ok' | 'transient' | 'failed';

type WarmEntry =
  | { kind: 'parsha'; producer: 'parsha-overview' }
  | { kind: 'parsha-section'; index: number; section: Omit<ParshaFlowSection, 'ref'> }
  | { kind: 'parsha-thread'; index: number; section: Omit<ParshaFlowSection, 'ref'> }
  | { kind: 'chapter'; producer: ChapterWarmProducer; chapter: number }
  | { kind: 'dvar'; parsha: Parsha; dvar: DvarKind; lang: ContentLang }
  | { kind: 'haftarah'; which: number; lang: ContentLang }
  | { kind: 'srcindex'; chapter: number }
  | { kind: 'note'; chapter: number; start: number; label: string; next: number | null }
  | {
      kind: 'verse';
      producer: 'synthesis' | 'gemara-question' | 'midrash-question';
      chapter: number;
      verse: number;
    };

/** Stable id for the completed-set cursor. */
function entryId(e: WarmEntry): string {
  if (e.kind === 'parsha') return `p:${e.producer}`;
  if (e.kind === 'parsha-section') return `s:${e.index}`;
  if (e.kind === 'parsha-thread') return `t:${e.index}`;
  if (e.kind === 'chapter') return `c:${e.chapter}:${e.producer}`;
  if (e.kind === 'dvar') return `d:${e.parsha.section}:${e.dvar}:${e.lang}`;
  if (e.kind === 'haftarah') return `h:${e.which}:${e.lang}`;
  if (e.kind === 'srcindex') return `i:${e.chapter}`;
  if (e.kind === 'note') return `n:${e.chapter}:${e.start}`;
  return `v:${e.chapter}:${e.producer}:${e.verse}`;
}

interface WarmCursor {
  /** The parsha ref this cursor is for; a change wipes the done-set. */
  ref: string;
  /** Entry ids already warmed (cache-respecting, so this only grows). */
  done: string[];
  /** Failed attempts per entry id, for non-transient errors only. */
  failed?: Record<string, number>;
}

interface CorpusCursor {
  bookIndex: number;
  chapter: number;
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

async function readCorpusCursor(cache: KVNamespace): Promise<CorpusCursor> {
  const raw = await cache.get(CORPUS_CURSOR_KEY);
  if (!raw) return { bookIndex: 0, chapter: 1 };
  try {
    const parsed = JSON.parse(raw) as Partial<CorpusCursor>;
    if (
      Number.isInteger(parsed.bookIndex) &&
      (parsed.bookIndex as number) >= 0 &&
      Number.isInteger(parsed.chapter) &&
      (parsed.chapter as number) >= 1
    ) {
      return { bookIndex: parsed.bookIndex as number, chapter: parsed.chapter as number };
    }
  } catch {
    // Fall back to the start of the list.
  }
  return { bookIndex: 0, chapter: 1 };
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

/** The ordered work-list for this week's parsha. Visible surfaces + section
 *  anchors first, then the sources indexes, then section notes and per-verse
 *  deep content (synthesis, gemara-question, midrash-question). */
async function buildWorkList(cache: KVNamespace, parsha: WeeklyParsha): Promise<WarmEntry[]> {
  const surfaces: WarmEntry[] = [{ kind: 'parsha', producer: 'parsha-overview' }];
  const overview = (await cache.get(await parshaOverviewCacheKey(parsha), 'json')) as {
    parsed?: { flow?: Omit<ParshaFlowSection, 'ref'>[] };
  } | null;
  const threads: WarmEntry[] = [];
  for (const [index, section] of (overview?.parsed?.flow ?? []).entries()) {
    if (!Number.isInteger(section?.startChapter)) continue;
    surfaces.push({ kind: 'parsha-section', index, section });
    threads.push({ kind: 'parsha-thread', index, section });
  }
  // The divrei Torah and haftarah notes take about fifteen seconds to write, so
  // they are ready before Shabbat in every language the reader offers.
  const talks: WarmEntry[] = CONTENT_LANGS.filter((lang) => lang !== 'he').flatMap((lang) => [
    ...parshiyotIn(parsha).flatMap((p) =>
      DVAR_KINDS.map((dvar): WarmEntry => ({ kind: 'dvar', parsha: p, dvar, lang })),
    ),
    ...parsha.haftarot.map((_, which): WarmEntry => ({ kind: 'haftarah', which, lang })),
  ]);
  const indexes: WarmEntry[] = [];
  const notes: WarmEntry[] = [];
  const verses: WarmEntry[] = [];
  for (let ch = parsha.startChapter; ch <= parsha.endChapter; ch++) {
    for (const producer of CHAPTER_PRODUCERS)
      surfaces.push({ kind: 'chapter', producer, chapter: ch });
    if (hasArchaeology(parsha.book, ch)) {
      surfaces.push({ kind: 'chapter', producer: 'archaeology', chapter: ch });
    }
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
      if (v.gemara > 0)
        verses.push({ kind: 'verse', producer: 'gemara-question', chapter: ch, verse: v.verse });
      if (v.midrash > 0)
        verses.push({ kind: 'verse', producer: 'midrash-question', chapter: ch, verse: v.verse });
    }
  }
  return [...surfaces, ...talks, ...threads, ...indexes, ...notes, ...verses];
}

/** The Torah first, since that is where the weekly reading is, then the rest
 *  in the same order the chapter walk uses. */
const TORAH = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'];
export const VERSE_WARM_ORDER: readonly string[] = [
  ...TORAH,
  ...CORPUS_WARM_ORDER.filter((name) => !TORAH.includes(name)),
];

export interface VerseNote {
  verse: number;
  producer: 'gemara-question' | 'midrash-question';
}

/** The "why this verse" notes a chapter needs: one for each verse the Gemara
 *  brings, one for each verse a Midrash brings, in verse order. */
export function verseNotesFor(index: SrcIndex): VerseNote[] {
  const notes: VerseNote[] = [];
  for (const v of [...index.verses].sort((a, b) => a.verse - b.verse)) {
    if (v.gemara > 0) notes.push({ verse: v.verse, producer: 'gemara-question' });
    if (v.midrash > 0) notes.push({ verse: v.verse, producer: 'midrash-question' });
  }
  return notes;
}

interface VerseCursor {
  bookIndex: number;
  chapter: number;
  /** How many of this chapter's notes (verseNotesFor order) are finished. */
  done: number;
  /** Ticks in a row on which this chapter's list of sources failed to load. */
  tries?: number;
}

export function parseVerseCursor(raw: string | null): VerseCursor {
  const start: VerseCursor = { bookIndex: 0, chapter: 1, done: 0 };
  if (!raw) return start;
  try {
    const parsed = JSON.parse(raw) as Partial<VerseCursor>;
    const whole = (n: unknown, min: number): n is number =>
      Number.isInteger(n) && (n as number) >= min;
    return whole(parsed.bookIndex, 0) && whole(parsed.chapter, 1) && whole(parsed.done, 0)
      ? {
          bookIndex: parsed.bookIndex,
          chapter: parsed.chapter,
          done: parsed.done,
          ...(whole(parsed.tries, 1) ? { tries: parsed.tries } : {}),
        }
      : start;
  } catch {
    return start;
  }
}

export function classifyWarmError(err: unknown): 'transient' | 'failed' {
  if (classifyAiUnavailable(err)) return 'transient';
  const msg = err instanceof Error ? err.message : String(err);
  if (/\b(429|502|503|504)\b|rate[- ]?limit|timeout|aborted|temporarily/i.test(msg)) {
    return 'transient';
  }
  return 'failed';
}

async function warmChapterProducer(
  env: TanachEnv,
  ctx: ExecutionContext,
  book: string,
  chapter: number,
  producer: ChapterWarmProducer,
): Promise<WarmOutcome> {
  try {
    const rc: TanachRunCtx = { env, ctx, ref: `${book} ${chapter}` };
    if (producer === 'events') await runTanachEvents(rc, book, String(chapter));
    else await runTanachEnrichment(rc, producer, book, String(chapter), { id: 'perek' });
    return 'ok';
  } catch (err) {
    const outcome = classifyWarmError(err);
    console.error(`[tanach-warm] ${book} ${chapter}:${producer} ${outcome}:`, err);
    return outcome;
  }
}

async function warmEntry(
  env: TanachEnv,
  ctx: ExecutionContext,
  parsha: WeeklyParsha,
  e: WarmEntry,
): Promise<WarmOutcome> {
  try {
    if (e.kind === 'parsha') {
      const rc: TanachRunCtx = { env, ctx, ref: parsha.ref };
      await runTanachEnrichment(rc, e.producer, parsha.book, parsha.ref, {
        id: parsha.ref,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
      });
      return 'ok';
    }
    if (e.kind === 'parsha-section' || e.kind === 'parsha-thread') {
      const rc: TanachRunCtx = { env, ctx, ref: parsha.ref };
      await runCheckedEnrichment(rc, e.kind, parsha.book, parsha.ref, {
        id: `${parsha.ref}#${e.index}`,
        parshaName: parsha.name,
        parshaRef: parsha.ref,
        ...e.section,
      });
      return 'ok';
    }
    if (e.kind === 'dvar') {
      const rc: TanachRunCtx = { env, ctx, ref: `${e.parsha.book} ${e.parsha.section}` };
      await runDvar(rc, e.parsha, e.dvar, e.lang);
      return 'ok';
    }
    if (e.kind === 'haftarah') {
      const input = haftarahInput(parsha, parsha.haftarot[e.which]);
      const rc: TanachRunCtx = { env, ctx, ref: parsha.ref };
      await runCheckedEnrichment(rc, 'haftarah-note', parsha.book, parsha.ref, input, e.lang);
      return 'ok';
    }
    if (e.kind === 'srcindex') {
      await computeSourcesIndex(env.CACHE, parsha.book, String(e.chapter));
      return 'ok';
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
      return 'ok';
    }
    if (e.kind === 'chapter') {
      return warmChapterProducer(env, ctx, parsha.book, e.chapter, e.producer);
    }
    const rc: TanachRunCtx = { env, ctx, ref: `${parsha.book} ${e.chapter}:${e.verse}` };
    await runTanachEnrichment(rc, e.producer, parsha.book, String(e.chapter), {
      id: String(e.verse),
      verse: String(e.verse),
    });
    return 'ok';
  } catch (err) {
    const outcome = classifyWarmError(err);
    console.error(`[tanach-warm] ${entryId(e)} ${outcome}:`, err);
    return outcome;
  }
}

/** Write one "why this verse" note. "new" cost a model call; "saved" did not. */
async function warmVerseNote(
  env: TanachEnv,
  ctx: ExecutionContext,
  book: string,
  chapter: number,
  note: VerseNote,
): Promise<'new' | 'saved' | 'ai-paused' | WarmOutcome> {
  try {
    const rc: TanachRunCtx = { env, ctx, ref: `${book} ${chapter}:${note.verse}` };
    const artifact = await runTanachEnrichment(rc, note.producer, book, String(chapter), {
      id: String(note.verse),
      verse: String(note.verse),
    });
    return artifact.cache_hit ? 'saved' : 'new';
  } catch (err) {
    // A verse whose sources Sefaria no longer lists has nothing to write.
    if (err instanceof TanachSourceError && err.status === 404) return 'saved';
    if (classifyAiUnavailable(err)) return 'ai-paused';
    const outcome = classifyWarmError(err);
    console.error(
      `[tanach-warm] ${book} ${chapter}:${note.verse} ${note.producer} ${outcome}:`,
      err,
    );
    return outcome;
  }
}

/**
 * Walk every chapter of Tanach and write the "why this verse" notes its verses
 * need, a few each idle tick, so a reader finds the note already there.
 * A note that fails for a reason of its own is skipped; it is written when a
 * reader opens the verse. Stops at once if AI is paused or rate-limited, and
 * picks up at the same note next tick.
 */
async function warmCorpusVerseNotes(env: TanachEnv, ctx: ExecutionContext): Promise<void> {
  let cursor = parseVerseCursor(await env.CACHE.get(VERSE_CURSOR_KEY));
  if (cursor.bookIndex >= VERSE_WARM_ORDER.length) return;
  let written = 0;
  let seen = 0;
  let paused = false;
  const opened = new Set<string>();

  while (
    !paused &&
    written < VERSE_NOTES_PER_TICK &&
    seen < VERSE_NOTES_SEEN_PER_TICK &&
    cursor.bookIndex < VERSE_WARM_ORDER.length
  ) {
    const book = VERSE_WARM_ORDER[cursor.bookIndex];
    const lengths = await bookChapterLengths(env.CACHE, book, (p) => ctx.waitUntil(p));
    if (!lengths || lengths.length === 0) {
      // The book's chapter list would not load. Wait a few ticks, then go on
      // to the next book, so one book cannot stop the walk for good.
      const tries = (cursor.tries ?? 0) + 1;
      cursor =
        tries >= VERSE_CHAPTER_TRIES
          ? { bookIndex: cursor.bookIndex + 1, chapter: 1, done: 0 }
          : { ...cursor, tries };
      break;
    }
    if (cursor.chapter > lengths.length) {
      cursor = { bookIndex: cursor.bookIndex + 1, chapter: 1, done: 0 };
      continue;
    }
    opened.add(`${book} ${cursor.chapter}`);
    if (opened.size > VERSE_CHAPTERS_PER_TICK) break;
    let plan: VerseNote[];
    try {
      plan = verseNotesFor(await computeSourcesIndex(env.CACHE, book, String(cursor.chapter)));
    } catch (err) {
      // Wait a few ticks for it, then walk on. Without this, one chapter whose
      // sources never load would stop the walk for good.
      const tries = (cursor.tries ?? 0) + 1;
      console.error(
        `[tanach-warm] verse notes: no source list for ${book} ${cursor.chapter} (try ${tries}):`,
        err,
      );
      cursor =
        tries >= VERSE_CHAPTER_TRIES
          ? { bookIndex: cursor.bookIndex, chapter: cursor.chapter + 1, done: 0 }
          : { ...cursor, tries };
      break;
    }
    if (cursor.done >= plan.length) {
      cursor = { bookIndex: cursor.bookIndex, chapter: cursor.chapter + 1, done: 0 };
      continue;
    }
    // Never more at once than are left to write this tick.
    const room = Math.min(PARALLEL, VERSE_NOTES_PER_TICK - written);
    const group = plan.slice(cursor.done, cursor.done + room);
    const results = await Promise.all(
      group.map((note) => warmVerseNote(env, ctx, book, cursor.chapter, note)),
    );
    if (results.includes('ai-paused')) {
      paused = true;
      break;
    }
    if (results.includes('transient')) {
      // A source would not load. Try again next tick, and after an hour of
      // that walk past these notes: they are written when a reader opens them.
      const tries = (cursor.tries ?? 0) + 1;
      cursor =
        tries >= VERSE_NOTE_TRIES
          ? {
              bookIndex: cursor.bookIndex,
              chapter: cursor.chapter,
              done: cursor.done + group.length,
            }
          : { ...cursor, tries };
      break;
    }
    written += results.filter((r) => r === 'new').length;
    seen += group.length;
    cursor = {
      bookIndex: cursor.bookIndex,
      chapter: cursor.chapter,
      done: cursor.done + group.length,
    };
  }

  await env.CACHE.put(VERSE_CURSOR_KEY, JSON.stringify(cursor));
  const at =
    cursor.bookIndex < VERSE_WARM_ORDER.length
      ? `${VERSE_WARM_ORDER[cursor.bookIndex]} ${cursor.chapter}`
      : 'the end';
  console.log(
    `[tanach-warm] verse notes: wrote ${written}, now at ${at}${paused ? ' (paused: AI unavailable)' : ''}`,
  );
}

/** Warm chapter-level surfaces across the rest of Tanach once this week's
 *  parsha is warm. Stops immediately if AI is paused or rate-limited. */
async function warmCorpusChapters(env: TanachEnv, ctx: ExecutionContext): Promise<void> {
  let cursor = await readCorpusCursor(env.CACHE);
  if (cursor.bookIndex >= CORPUS_WARM_ORDER.length) return;

  for (let count = 0; count < CORPUS_CHAPTERS_PER_TICK; count++) {
    if (cursor.bookIndex >= CORPUS_WARM_ORDER.length) break;
    const book = CORPUS_WARM_ORDER[cursor.bookIndex];
    const lengths = await bookChapterLengths(env.CACHE, book, (p) => ctx.waitUntil(p));
    if (!lengths || lengths.length === 0) break;

    if (cursor.chapter > lengths.length) {
      cursor = { bookIndex: cursor.bookIndex + 1, chapter: 1 };
      continue;
    }

    const producers: ChapterWarmProducer[] = hasArchaeology(book, cursor.chapter)
      ? [...CHAPTER_PRODUCERS, 'archaeology']
      : [...CHAPTER_PRODUCERS];
    const outcomes = await Promise.all(
      producers.map((producer) => warmChapterProducer(env, ctx, book, cursor.chapter, producer)),
    );
    if (outcomes.includes('transient')) {
      console.log(`[tanach-warm] corpus paused at ${book} ${cursor.chapter} (AI unavailable)`);
      break;
    }

    const nextChapter = cursor.chapter + 1;
    cursor =
      nextChapter > lengths.length
        ? { bookIndex: cursor.bookIndex + 1, chapter: 1 }
        : { bookIndex: cursor.bookIndex, chapter: nextChapter };
  }

  await env.CACHE.put(CORPUS_CURSOR_KEY, JSON.stringify(cursor));
}

interface WordsCursor {
  /** The parsha this cursor is for; a change starts over. */
  ref: string;
  /** The next verse to prepare. Null once the portion is finished. */
  next: { chapter: number; verse: number } | null;
}

/**
 * Prepare the tap-to-translate answers for this week's portion, verse by verse,
 * in English. Runs beside the notes, not after them: a tap is the thing readers
 * do most, and a new answer keeps them waiting 3 to 5 seconds.
 */
export async function warmParshaWords(
  env: TanachEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  parsha: WeeklyParsha,
): Promise<void> {
  const raw = await env.CACHE.get(WORDS_CURSOR_KEY);
  let cursor: WordsCursor | null = null;
  try {
    cursor = raw ? (JSON.parse(raw) as WordsCursor) : null;
  } catch {
    // Start the portion again. Words already saved cost nothing.
  }
  if (!cursor || cursor.ref !== parsha.ref) {
    cursor = {
      ref: parsha.ref,
      next: { chapter: parsha.startChapter, verse: parsha.startVerse },
    };
  }
  let left = WORDS_PER_TICK;
  const waitUntil = (p: Promise<unknown>) => ctx.waitUntil(p);
  try {
    while (cursor.next && left > 0) {
      const { chapter } = cursor.next;
      const verses = asVerses((await sefaria.getText(`${parsha.book} ${chapter}`)).he);
      if (verses.length === 0) break;
      const last = chapter === parsha.endChapter ? parsha.endVerse : verses.length;
      while (cursor.next && cursor.next.chapter === chapter && left > 0) {
        const { verse }: { verse: number } = cursor.next;
        const result = await warmVerseWords(
          env,
          waitUntil,
          { book: parsha.book, chapter, verse, he: verses[verse - 1] ?? '', lang: 'en' },
          { parallel: PARALLEL, maxNew: left },
        );
        left -= result.made;
        // Out of room partway through a verse: come back to it next tick.
        if (result.ready < result.total && left <= 0) break;
        cursor.next =
          verse < last
            ? { chapter, verse: verse + 1 }
            : chapter < parsha.endChapter
              ? { chapter: chapter + 1, verse: 1 }
              : null;
      }
    }
  } catch (err) {
    console.error(`[tanach-warm] words ${classifyWarmError(err)}:`, err);
  }
  await env.CACHE.put(WORDS_CURSOR_KEY, JSON.stringify(cursor));
  const at = cursor.next ? `up to ${cursor.next.chapter}:${cursor.next.verse}` : 'finished';
  console.log(`[tanach-warm] words: ${WORDS_PER_TICK - left} new, ${at}`);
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
  await Promise.all([warmParshaWords(env, ctx, parsha), warmParshaNotes(env, ctx, parsha)]);
}

async function warmParshaNotes(
  env: TanachEnv,
  ctx: ExecutionContext,
  parsha: WeeklyParsha,
): Promise<void> {
  const entries = await buildWorkList(env.CACHE, parsha);
  let cursor = await readCursor(env.CACHE);
  if (cursor.ref !== parsha.ref) cursor = { ref: parsha.ref, done: [] };
  const done = new Set(cursor.done);
  const failed: Record<string, number> = { ...(cursor.failed ?? {}) };

  const todo = entries
    .filter((e) => !done.has(entryId(e)) && (failed[entryId(e)] ?? 0) < MAX_FAILURES)
    .slice(0, BATCH);

  if (todo.length === 0) {
    await warmCorpusChapters(env, ctx);
    await warmCorpusVerseNotes(env, ctx);
    return;
  }

  let warmed = 0;
  let paused = false;
  for (let i = 0; i < todo.length; i += PARALLEL) {
    const group = todo.slice(i, i + PARALLEL);
    const results = await Promise.all(group.map((e) => warmEntry(env, ctx, parsha, e)));
    for (const [j, outcome] of results.entries()) {
      const id = entryId(group[j]);
      if (outcome === 'ok') {
        done.add(id);
        delete failed[id];
        warmed++;
      } else if (outcome === 'transient') {
        paused = true;
      } else {
        failed[id] = (failed[id] ?? 0) + 1;
      }
    }
    if (paused) break;
  }

  await env.CACHE.put(
    CURSOR_KEY,
    JSON.stringify({ ref: parsha.ref, done: [...done], failed } satisfies WarmCursor),
  );
  const gaveUp = Object.values(failed).filter((n) => n >= MAX_FAILURES).length;
  console.log(
    `[tanach-warm] ${parsha.ref}: warmed ${warmed}, done ${done.size}/${entries.length}, gave up on ${gaveUp}${paused ? ' (paused: AI unavailable)' : ''}`,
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
