/**
 * Tanach's wiring for the corpus-agnostic producer run — the PR-8 proof that a
 * queue-less, registry-less app runs the IDENTICAL core runProducer the talmud
 * worker runs. Everything app-specific enters here:
 *
 *  - ArtifactStore over env.CACHE with templateKeyScheme — the per-producer-id
 *    literal key templates, copied BYTE-EXACTLY from the legacy hand-built
 *    keys in index.ts (events:v2:{book}:{chapter}, note:v1:{book}:{chapter}:
 *    {start}-{end}, synthesis:v1:{book}:{chapter}:{verse}, midrash-synth:v1:
 *    {book}:{chapter}:{verse}). Canonical key == legacy key, so no alias
 *    indirection is needed for the BYTES; what differs is the VALUE shape —
 *    see the legacy read adapter below.
 *  - LEGACY VALUE ADAPTER (cacheRead): pre-migration entries are the raw
 *    response payloads (events: {book,chapter,ref,sections}; note:
 *    {book,chapter,start,end,en,he}; synthesis / midrash-synthesis:
 *    {book,chapter,verse,en,he}), NOT StoredArtifact envelopes. A read that
 *    finds a non-envelope wraps it in a synthetic envelope (model/transport
 *    'legacy-cache', parsed = the payload) so runProducer serves it as a
 *    cache hit — ZERO regeneration cost for existing entries. Fresh writes
 *    store real envelopes (with provenance); both shapes serve through the
 *    same routes because the routes project from `parsed`, whose payload
 *    fields are a superset/equal in both shapes.
 *  - Source resolvers ('chapter-verses', 'section-verses', 'verse-text',
 *    'commentaries', 'midrash-passages') wrapping the existing Sefaria fetch
 *    helpers; route-visible failures throw TanachSourceError so the routes
 *    keep their legacy status codes + bodies.
 *  - The LLM port via the existing runLLM (model choice, call knobs and the
 *    `tanach:*` cost tags exactly as the legacy producer functions).
 *  - Usage attribution to the existing usage:v1 ledger (fire-and-forget via
 *    waitUntil, as before).
 *  - Passes/hooks: tanach has none — no-op ports — except markPostParse,
 *    which applies the events producer's legacy output normalization.
 */

import { instanceIdOf, recipeHash } from '@corpus/core/cache/keys';
import { type ContentLang, langKeySeg } from '@corpus/core/cache/lang';
import type { LLMEnv, LLMUsage } from '@corpus/core/llm/llm';
import { runLLM } from '@corpus/core/llm/llm';
import { costSplitUsd, costUsd, normalizeUsage } from '@corpus/core/llm/pricing';
import type { CostStamp } from '@corpus/core/model/provenance';
import type {
  ResolveInputsPorts,
  RunDependency,
  SourceResolver,
} from '@corpus/core/run/producer-run';
import { recordSource, resolveInputs } from '@corpus/core/run/producer-run';
import type { RunProducerPorts } from '@corpus/core/run/run-producer';
import { runProducer } from '@corpus/core/run/run-producer';
import { flattenPieces, pickV3Version } from '@corpus/core/sefaria/client';
import { ArtifactStore } from '@corpus/core/store/artifact-store';
import type { StoredArtifact } from '@corpus/core/store/envelope';
import type { ArtifactAddress, KeyTemplate, ProducerKeyInfo } from '@corpus/core/store/key-schemes';
import { templateKeyScheme } from '@corpus/core/store/key-schemes';
import type { UsageEntry } from '@corpus/core/telemetry/types';
import { ARCHAEOLOGY_CATALOG, archaeologyForChapter } from '../lib/archaeology.ts';
import { BOOKS } from '../lib/books.ts';
import { type DvarKind, isDvarKind } from '../lib/dvar.ts';
import { englishFields, isTranslatedLang } from '../lib/noteLanguage.ts';
import {
  formatParshaRange,
  type Haftarah,
  PARSHA_KINDS,
  type ParshaRange,
  type ParshaSectionKind,
  parseParshaRef,
  pointInParsha,
  sanitizeParshaTerms,
  sectionInParsha,
  type WeeklyParsha,
} from '../lib/parsha.ts';
import { type Parsha, parshaBySection, parshaRange } from '../lib/parshiyot.ts';
import { misquotes } from '../lib/quoteCheck.ts';
import { whereVerseIsQuoted, windowAround } from '../lib/verseQuote.ts';
import { dropInputTalk, keepInVoice, type VoiceKept, writeTheName } from '../lib/voice.ts';
import {
  type BilingualVerse,
  bilingualVerses,
  parshaTeachings,
  plainHebrew,
  teachingsForWriting,
  versesForWriting,
} from './dvar-sources.ts';
import type { ArchaeologyConnection, ChapterArchaeologyNote } from './producers/archaeology.ts';
import type { TanachEnrichmentDef, TanachMarkDef } from './producers/defs.ts';
import { enrichRunDefOf, markRunDefOf } from './producers/defs.ts';
import type { EventSection } from './producers/events.ts';
import { versesForPrompt } from './producers/events.ts';
import type { SourcePassage, VerseCommentary } from './sefaria-sources.ts';
import {
  asVerses,
  bookChapterLengths,
  fetchPassages,
  fetchVerseCommentaries,
  primaryPassages,
  sefaria,
} from './sefaria-sources.ts';
import { linkedTalmudRefs, readTalmudVerseContext } from './talmud-verse-context.ts';
import { recordUsage as recordUsageEntry } from './usage.ts';

export interface TanachEnv extends LLMEnv {
  CACHE: KVNamespace;
  TALMUD?: Fetcher;
}

/** Per-request run context: env + executionCtx (for fire-and-forget usage
 *  writes) + the usage-ledger ref the route attributes this run to (the same
 *  ref strings the legacy routes recorded: 'Genesis 1', 'Genesis 1:3-5', …). */
export interface TanachRunCtx {
  env: TanachEnv;
  /** Only `waitUntil` is used (usage entries are written after the response).
   *  Typed as the slice we need so Hono's execution context (which lacks the
   *  newer `tracing`/`abort` members of workers-types 5) is assignable. */
  ctx: Pick<ExecutionContext, 'waitUntil'>;
  ref: string;
}

/** A source-resolution failure the route should surface with a specific HTTP
 *  status + body — preserving the legacy routes' error responses exactly
 *  (404 for a Sefaria "ref not found" / not-enough-material, 502 for upstream
 *  fetch failures). Anything else a run throws maps to the legacy
 *  `Producer failed: …` 502. */
export class TanachSourceError extends Error {
  readonly status: 404 | 502;
  constructor(status: 404 | 502, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Key scheme — the literal templates, byte-exact to the legacy keys.
// translate:v1:{norm} is deliberately absent (raw string + TTL — outside
// ArtifactStore; see producers/translate.ts). midrash:v1:* is a SOURCE cache,
// not a producer output, and stays on direct KV in index.ts.
// ---------------------------------------------------------------------------

type TanachAddress = ArtifactAddress & {
  start?: string | number;
  end?: string | number;
  verse?: string | number;
  lang?: ContentLang;
};

/** Storage language for Tanach's bilingual producers: English and Hebrew share
 *  the original bilingual cache key (no suffix), while each additional language
 *  gets its own `:fr` / `:es` / `:ru` / `:it` namespace so existing entries never cold-miss. */
export function storageLang(lang: ContentLang): ContentLang {
  return lang === 'en' || lang === 'he' ? 'en' : lang;
}

const langSuffix = (a: TanachAddress): string => langKeySeg(storageLang(a.lang ?? 'en'));

const KEY_TEMPLATES: Record<string, KeyTemplate> = {
  events: {
    key: (a: TanachAddress) => `events:v2:${a.unit?.work}:${a.unit?.unit}${langSuffix(a)}`,
  },
  note: {
    key: (a: TanachAddress) =>
      `note:v1:${a.unit?.work}:${a.unit?.unit}:${a.start}-${a.end}${langSuffix(a)}`,
  },
  // Chapter-scoped: the key ignores the instance (there's one overview per
  // chapter), so enrichmentAddress('overview', …) carries no verse/range.
  overview: {
    key: (a: TanachAddress) => `overview:v1:${a.unit?.work}:${a.unit?.unit}${langSuffix(a)}`,
  },
  // overview v3 / section v2 / thread v3: PARSHA_HEBREW_STYLE tightened to the
  // talmud reader's literal convention — Hebrew script is the DEFAULT surface
  // for the passage's key words and quoted phrases (dense Form A; the English
  // quote + Hebrew-in-parens inversion is rejected). One weekly parsha, so
  // each bump re-pays cents, not dollars.
  // section v3 / thread v4: written from the Hebrew verses, quotations checked.
  // overview v4: the composition estimate is gone (the route counts the split
  // off the anchored units instead), `kind` gains poetry + records, and unit
  // titles are capped at 2-5 words to fit the map's bands.
  'parsha-overview': {
    key: (a: TanachAddress) => `parsha-overview:v4:${a.instanceId}${langSuffix(a)}`,
  },
  'parsha-section': {
    key: (a: TanachAddress) => `parsha-section:v3:${a.instanceId}${langSuffix(a)}`,
  },
  'parsha-thread': {
    key: (a: TanachAddress) => `parsha-thread:v4:${a.instanceId}${langSuffix(a)}`,
  },
  'parsha-dvar': {
    key: (a: TanachAddress) => `parsha-dvar:v1:${a.instanceId}${langSuffix(a)}`,
  },
  'haftarah-note': {
    key: (a: TanachAddress) => `haftarah-note:v1:${a.instanceId}${langSuffix(a)}`,
  },
  // Chapter-scoped like overview (one geography per chapter; instance ignored).
  // Coordinates come from the English OpenBible gazetteer, so geography stays
  // language-neutral on the base key.
  // v2: the output now carries per-place verse numbers (for click-to-highlight).
  // v3: the prompt now excludes peoples (Jebusites) and personal names that
  // are spelled like places (Havilah as a son of Joktan) — cached chapters
  // carry those, and a few dozen entries are cheap to regenerate.
  geography: { key: (a: TanachAddress) => `geography:v3:${a.unit?.work}:${a.unit?.unit}` },
  // Chapter-scoped like overview/geography (one tidbit per chapter; instance ignored).
  // v2: prompt tuned (Hebrew script over transliteration, no markdown, worked
  // example swapped off a Torah chapter) — bump regenerates with the new recipe.
  tidbit: {
    key: (a: TanachAddress) => `tidbit:v2:${a.unit?.work}:${a.unit?.unit}${langSuffix(a)}`,
  },
  // Chapter-scoped external history and archaeology grounded in the curated catalog.
  // v2: the v1 prompt asked for a closing paragraph on what archaeology does
  // not prove, and that doubting voice ran through the whole note. Nothing
  // written by it may be served again, so the key moves (src/lib/voice.ts).
  // v3: eleven catalog entries were reworded (the Name is no longer spelled out
  // in English; scrolls are no longer set against the text we read). Notes
  // written from the old wording repeat it, so they are written again.
  archaeology: {
    key: (a: TanachAddress) => `archaeology:v3:${a.unit?.work}:${a.unit?.unit}${langSuffix(a)}`,
  },
  synthesis: {
    key: (a: TanachAddress) =>
      `synthesis:v1:${a.unit?.work}:${a.unit?.unit}:${a.verse}${langSuffix(a)}`,
  },
  // v3: every v2 note for a verse other than the first of its chapter was
  // written with the WRONG verse text (see verseTextResolver), so it often says
  // "the sources do not cite this verse" about sources that do. The v2 prompt
  // also told the model to report what its inputs lacked. None of it may be
  // served again.
  // v4: the note now opens with the answer, is written with an English
  // translation beside the Aramaic (v3 misread hard lines), brings along a
  // saying that Sefaria's segments cut in two, and never says "cut off".
  'gemara-question': {
    key: (a: TanachAddress) =>
      `gemara-question:v4:${a.unit?.work}:${a.unit?.unit}:${a.verse}${langSuffix(a)}`,
  },
  'midrash-question': {
    key: (a: TanachAddress) =>
      `midrash-question:v4:${a.unit?.work}:${a.unit?.unit}:${a.verse}${langSuffix(a)}`,
  },
  // This legacy producer intentionally uses the shorter midrash-synth prefix.
  'midrash-synthesis': {
    key: (a: TanachAddress) =>
      `midrash-synth:v1:${a.unit?.work}:${a.unit?.unit}:${a.verse}${langSuffix(a)}`,
  },
};

export const TANACH_KEY_SCHEME = templateKeyScheme(KEY_TEMPLATES);

export function tanachArtifactStore(env: TanachEnv): ArtifactStore {
  return new ArtifactStore(env.CACHE, TANACH_KEY_SCHEME);
}

function keyInfoOf(
  def: { id: string; cache_version: string },
  key_shape: 'mark' | 'enrich',
): ProducerKeyInfo {
  // scope/key_shape are nominal here — templateKeyScheme routes by id only.
  return { id: def.id, cacheVersion: def.cache_version, scope: 'local', key_shape };
}

/** The template address for an enrichment run. runProducer hands the ports an
 *  instanceId (instanceIdOf of the route's markInput); the routes construct
 *  markInput with an explicit `id` that IS the legacy key component —
 *  `${start}-${end}` for note, `${verse}` for the per-verse producers — so
 *  instanceIdOf passes it through verbatim (digits and '-' survive slugId;
 *  locked by tests/producer-keys.test.ts) and we can map it back onto the
 *  template's semantic fields here. */
export function enrichmentAddress(
  id: string,
  instanceId: string,
  book: string,
  chapter: string,
  lang: ContentLang = 'en',
): TanachAddress {
  const unit = { work: book, unit: chapter };
  if (id === 'note') {
    const [start, end] = instanceId.split('-');
    return { unit, instanceId, start, end, lang };
  }
  // Parsha pieces key on their explicit ref/range instance rather than chapter.
  if (
    id === 'parsha-overview' ||
    id === 'parsha-section' ||
    id === 'parsha-thread' ||
    id === 'parsha-dvar' ||
    id === 'haftarah-note'
  ) {
    return { unit, instanceId, lang };
  }
  // Chapter-scoped (overview / geography / tidbit / archaeology): key uses only {work}:{unit}.
  if (id === 'overview' || id === 'geography' || id === 'tidbit' || id === 'archaeology') {
    return { unit, instanceId, lang };
  }
  return { unit, instanceId, verse: instanceId, lang };
}

/** The overview's literal KV key for a weekly parsha — lets the warm-cron gate
 *  per-section warming on whether the overview map is already cached. */
export async function parshaOverviewCacheKey(parsha: WeeklyParsha): Promise<string> {
  const def = enrichRunDefOf('parsha-overview');
  const instanceId = await instanceIdOf({ id: parsha.ref });
  return TANACH_KEY_SCHEME.key(
    keyInfoOf(def, 'enrich'),
    enrichmentAddress('parsha-overview', instanceId, parsha.book, parsha.ref),
  );
}

/** A chapter's title from its saved overview, or null when none is saved yet.
 *  Only reads: a list of twenty chapters must never set off twenty AI calls. */
export async function savedChapterTitle(
  env: TanachEnv,
  book: string,
  chapter: number,
  lang: ContentLang,
): Promise<{ titleEn: string; titleHe: string } | null> {
  const def = enrichRunDefOf('overview');
  const address = enrichmentAddress('overview', 'perek', book, String(chapter), storageLang(lang));
  const key = await TANACH_KEY_SCHEME.key(keyInfoOf(def, 'enrich'), address);
  const saved = await readArtifactOrLegacy(env, key);
  const titles = saved?.parsed as { titleEn?: string; titleHe?: string } | null | undefined;
  const titleEn = String(titles?.titleEn ?? '').trim();
  const titleHe = String(titles?.titleHe ?? '').trim();
  return titleEn || titleHe ? { titleEn, titleHe } : null;
}

/** Guard an index-keyed parsha piece (close reading / thread) against a
 *  regenerated overview moving that index to a different anchored passage. */
export function enrichmentSectionRange(id: string, markInput: unknown): string | null {
  if (
    (id !== 'parsha-thread' && id !== 'parsha-section') ||
    !markInput ||
    typeof markInput !== 'object'
  )
    return null;
  const input = markInput as Record<string, unknown>;
  const parts = [input.startChapter, input.startVerse, input.endChapter, input.endVerse].map(
    Number,
  );
  if (!parts.every((part) => Number.isInteger(part) && part >= 1)) return null;
  return `${parts[0]}:${parts[1]}-${parts[2]}:${parts[3]}`;
}

// ---------------------------------------------------------------------------
// Legacy value adapter — what each producer's PRE-MIGRATION stored value looks
// like, and how it keeps serving (wrapped as a synthetic envelope; never
// rewritten, never regenerated):
//   events            events:v2:{book}:{chapter}         {book,chapter,ref,sections}
//   note              note:v1:{b}:{c}:{start}-{end}      {book,chapter,start,end,en,he}
//   synthesis         synthesis:v1:{b}:{c}:{verse}       {book,chapter,verse,en,he}
//   midrash-synthesis midrash-synth:v1:{b}:{c}:{verse}   {book,chapter,verse,en,he}
// A StoredArtifact envelope always carries string `content` + `model` and a
// `parsed` key; no legacy payload has any of those, so detection is safe.
// ---------------------------------------------------------------------------

export function isStoredArtifact(v: unknown): v is StoredArtifact {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.content === 'string' && typeof o.model === 'string' && 'parsed' in o;
}

function wrapLegacyValue(value: unknown): StoredArtifact {
  const note = '(legacy tanach cache entry — pre-envelope payload, served as-is)';
  return {
    content: JSON.stringify(value),
    parsed: value,
    parse_error: null,
    model: 'legacy-cache',
    transport: 'legacy-cache',
    attempts: 0,
    usage: null,
    elapsed_ms: 0,
    prompt_chars: 0,
    resolved: { system_prompt: note, user_prompt: note },
    cache_hit: true,
  };
}

async function readArtifactOrLegacy(env: TanachEnv, key: string): Promise<StoredArtifact | null> {
  // store.get keeps the legacy read semantics (null on miss, null on corrupt
  // JSON); the envelope check decides whether a wrap is needed.
  const stored = await tanachArtifactStore(env).get(key);
  if (!stored) return null;
  const artifact = isStoredArtifact(stored) ? stored : wrapLegacyValue(stored);
  // A note saved in English under another language counts as missing, so the
  // next reader who opens it gets it written properly. A person's own edit is
  // never second-guessed.
  const lang = /:([a-z]{2})$/.exec(key)?.[1] ?? '';
  if (
    isTranslatedLang(lang) &&
    artifact.provenance?.authority !== 'human' &&
    englishFields(artifact.parsed, lang).length > 0
  ) {
    return null;
  }
  return artifact;
}

// ---------------------------------------------------------------------------
// Source resolvers — thin wrappers over the existing Sefaria helpers. Each
// writes the template vars its producer's user prompt interpolates, byte-equal
// to the strings the legacy route bodies built.
// ---------------------------------------------------------------------------

async function fetchChapterText(book: string, chapter: string) {
  let text: Awaited<ReturnType<typeof sefaria.getText>>;
  try {
    text = await sefaria.getText(`${book} ${chapter}`);
  } catch (e) {
    throw new TanachSourceError(502, `Sefaria fetch failed: ${(e as Error).message}`);
  }
  if (text.error) throw new TanachSourceError(404, text.error);
  return text;
}

/** The RAW verse path component, exactly as the route received it. The legacy
 *  routes used the raw string everywhere (source refs, prompts, output keys),
 *  so '007' stays '007' — numerifying here would split the output key from the
 *  source key/prompt for zero-padded inputs. */
function verseOf(markInput: unknown): string {
  const v = (markInput as { verse?: string | number } | null)?.verse;
  return v === undefined ? '' : String(v);
}

/** The chapter's verses, numbered, for the events prompt. */
const chapterVersesResolver: SourceResolver<TanachRunCtx> = async ({
  out,
  tractate: book,
  page: chapter,
}) => {
  const text = await fetchChapterText(book, chapter);
  const he = asVerses(text.he);
  const en = asVerses(text.text);
  const verses = Array.from({ length: Math.max(he.length, en.length) }, (_, i) => ({
    n: i + 1,
    he: he[i] ?? '',
    en: en[i] ?? '',
  }));
  const versesText = versesForPrompt(verses);
  out.vars.ref = `${book} ${chapter}`;
  out.vars.max_verse = verses.length;
  out.vars.verses_text = versesText;
  recordSource(out, 'chapter-verses', versesText);
};

/** The verified catalog finds for a chapter — the sole external sources the
 *  archaeology producer is allowed to cite. */
const archaeologyCatalogResolver: SourceResolver<TanachRunCtx> = async ({
  out,
  tractate: book,
  page: chapter,
}) => {
  const finds = archaeologyForChapter(book, Number(chapter));
  if (!finds.length) {
    throw new TanachSourceError(404, 'No cataloged archaeological finds for this chapter');
  }
  const catalogText = finds
    .map(
      (find) =>
        `findId: ${find.id}\nkind: ${find.kind}\nname: ${find.nameEn} (${find.nameHe})\ndate: ${find.dateEn}\nwhere: ${find.whereEn}\nfact: ${find.factEn}`,
    )
    .join('\n\n');
  out.vars.archaeology_catalog = catalogText;
  out.vars.archaeology_find_ids = JSON.stringify(finds.map((find) => find.id));
  recordSource(out, 'archaeology-catalog', catalogText);
};

/**
 * Make a generated "why this verse" note safe to save and to serve: drop any
 * sentence that describes the note's own inputs ("the supplied excerpt", "the
 * saved verse card"; see NO_INPUT_TALK in src/lib/voice.ts). If that leaves one
 * language with nothing, the note has nothing to say and both sides are blank,
 * which the reader shows as no card at all.
 */
export function readerFacingExplanation(
  parsed: unknown,
  dropped?: VoiceKept['dropped'],
): WhyThisVerse {
  const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const clean = (value: unknown): string => {
    const kept = dropInputTalk(String(value ?? '').trim());
    dropped?.push(...kept.dropped);
    return kept.text;
  };
  const note = {
    answerEn: clean(obj.answerEn),
    answerHe: clean(obj.answerHe),
    en: clean(obj.en),
    he: clean(obj.he),
  };
  return (note.answerEn || note.en) && (note.answerHe || note.he) ? note : NOTHING_TO_EXPLAIN;
}

/** The note as saved: one sentence that answers, then the explanation. */
export interface WhyThisVerse {
  answerEn: string;
  answerHe: string;
  en: string;
  he: string;
}

const NOTHING_TO_EXPLAIN: WhyThisVerse = { answerEn: '', answerHe: '', en: '', he: '' };

/** Does a raw answer have anything in English, and anything in Hebrew? */
function explanationSides(parsed: unknown): { en: boolean; he: boolean } {
  const raw = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const has = (...values: unknown[]): boolean =>
    values.some((value) => typeof value === 'string' && !!value.trim());
  return { en: has(raw.answerEn, raw.en), he: has(raw.answerHe, raw.he) };
}

/** The whole note in one language, as the reader and the API get it: the
 *  answer first, then the explanation. */
export function wholeExplanation(note: WhyThisVerse): { en: string; he: string } {
  const join = (...parts: string[]) => parts.filter(Boolean).join('\n\n');
  return { en: join(note.answerEn, note.en), he: join(note.answerHe, note.he) };
}

/**
 * The "why this verse" note as it should be saved.
 *
 * An answer that ARRIVED in one language only is a broken generation. It is
 * returned untouched, so the save check rejects it and the verse is asked for
 * again. Cleaning it first would blank both sides and save it for good as
 * "nothing to say". Everything else is cleaned by readerFacingExplanation.
 */
export function explanationToSave(parsed: unknown, dropped?: VoiceKept['dropped']): unknown {
  const sides = explanationSides(parsed);
  if (sides.en !== sides.he) return parsed;
  return readerFacingExplanation(parsed, dropped);
}

/** Words that appear in many finds' names and so identify none of them. */
const COMMON_FIND_WORDS = new Set([
  'ancient',
  'archive',
  'archives',
  'code',
  'excavations',
  'from',
  'great',
  'inscription',
  'inscriptions',
  'king',
  'kings',
  'letters',
  'painting',
  'papyrus',
  'royal',
  'scroll',
  'scrolls',
  'seal',
  'seals',
  'site',
  'stela',
  'stele',
  'tablet',
  'tablets',
  'temple',
  'tomb',
  'with',
]);

function findNameWords(id: string): string[] {
  const name = ARCHAEOLOGY_CATALOG.find((find) => find.id === id)?.nameEn ?? '';
  return (name.match(/[A-Za-z][A-Za-z'’-]{3,}/g) ?? []).map((word) => word.toLowerCase());
}

/** Does this English text name the find `id`, by a word of its name that none
 *  of the chapter's other finds share? ("Hasan" for the Beni Hasan painting.) */
function namesFind(text: string, id: string, otherIds: readonly string[]): boolean {
  const taken = new Set(otherIds.flatMap(findNameWords));
  const lower = text.toLowerCase();
  return findNameWords(id).some(
    (word) => !COMMON_FIND_WORDS.has(word) && !taken.has(word) && lower.includes(word),
  );
}

/**
 * Make a generated archaeology note safe to save and to serve:
 *  - drop any connection whose findId is not in the chapter's curated catalog,
 *    and keep one entry per find;
 *  - drop any sentence that breaks the site's voice (doubt about the text,
 *    "scholars debate", "cannot be confirmed" — see src/lib/voice.ts);
 *  - return only the fields the reader shows. An old note's "limits" paragraph
 *    is never passed through.
 * Runs on the write path and again in the route, so even a stored note that
 * predates a rule cannot put that sentence in front of a reader. Pass `dropped`
 * to learn which sentences were removed.
 */
export function groundArchaeologyNote(
  parsed: unknown,
  allowedIds: readonly string[],
  dropped?: VoiceKept['dropped'],
): ChapterArchaeologyNote {
  const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const inVoice = (value: unknown): string => {
    const kept = keepInVoice(writeTheName(String(value ?? '').trim()));
    dropped?.push(...kept.dropped);
    return kept.text;
  };
  const allowed = new Set(allowedIds);
  const seen = new Set<string>();
  const connections: ArchaeologyConnection[] = [];
  const items = (Array.isArray(obj.connections) ? obj.connections : []).filter(
    (item): item is Record<string, unknown> => !!item && typeof item === 'object',
  );
  const writtenIds = items.map((rec) => String(rec.findId ?? '').trim());
  const repeated = new Set(writtenIds.filter((id, i) => writtenIds.indexOf(id) !== i));
  // The model is asked for one entry per find, in the order supplied. Now and
  // then it writes the right number of entries in the right order but puts one
  // id on two of them (Genesis 12: the Beni Hasan entry labelled "mari-letters").
  // Left alone, one find's text would be shown under another find's card. So an
  // entry is moved to the find in its position, but only on all of this:
  //  - there is one entry per supplied find, and every entry whose id is not
  //    repeated already sits in its own place;
  //  - the id it carries is a real find of this chapter, written twice;
  //  - the find in its position has no entry of its own;
  //  - its text names that find (two entries that really are about the same
  //    find stay where they are, and the second is dropped below).
  const inOrder =
    repeated.size > 0 &&
    items.length === allowedIds.length &&
    writtenIds.every((id, i) => repeated.has(id) || id === allowedIds[i]);
  const idAt = (i: number): string => {
    const written = writtenIds[i];
    const here = allowedIds[i];
    if (!inOrder || written === here || !repeated.has(written) || !allowed.has(written)) {
      return written;
    }
    if (writtenIds.includes(here)) return written;
    const others = allowedIds.filter((id) => id !== here);
    return namesFind(String(items[i].en ?? ''), here, others) ? here : written;
  };
  for (const [i, rec] of items.entries()) {
    const findId = idAt(i);
    if (!findId || !allowed.has(findId) || seen.has(findId)) continue;
    const en = inVoice(rec.en);
    const he = inVoice(rec.he);
    if (!en && !he) continue;
    seen.add(findId);
    connections.push({ findId, en, he });
  }
  return {
    summaryEn: inVoice(obj.summaryEn),
    summaryHe: inVoice(obj.summaryHe),
    connections,
  };
}

interface NumberedVerse {
  chapter: number;
  verse: number;
  text: string;
}

function plainText(value: string): string {
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function versesInRange(range: ParshaRange): Promise<NumberedVerse[]> {
  const chapters = await Promise.all(
    Array.from({ length: range.endChapter - range.startChapter + 1 }, (_, index) => {
      const chapter = range.startChapter + index;
      return fetchChapterText(range.book, String(chapter)).then((text) => ({ chapter, text }));
    }),
  );
  const verses: NumberedVerse[] = [];
  for (const { chapter, text } of chapters) {
    const en = asVerses(text.text);
    const he = asVerses(text.he);
    const first = chapter === range.startChapter ? range.startVerse : 1;
    const last = chapter === range.endChapter ? range.endVerse : Math.max(en.length, he.length);
    for (let verse = first; verse <= last; verse++) {
      const body = plainText(en[verse - 1] || he[verse - 1] || '');
      if (body) verses.push({ chapter, verse, text: body });
    }
  }
  return verses;
}

const parshaVersesResolver: SourceResolver<TanachRunCtx> = async ({ out, markInput }) => {
  const input = markInput as { parshaRef?: string; parshaName?: string };
  const range = input.parshaRef ? parseParshaRef(input.parshaRef) : null;
  if (!range) throw new TanachSourceError(404, 'Unresolvable parsha range');
  const verses = await versesInRange(range);
  if (!verses.length) throw new TanachSourceError(404, 'No parsha text found');
  const versesText = verses.map((v) => `${v.chapter}:${v.verse}. ${v.text}`).join('\n');
  out.vars.parsha_name = input.parshaName ?? '';
  out.vars.parsha_ref = input.parshaRef ?? '';
  out.vars.verses_text = versesText;
  out.vars.chapter_lengths = JSON.stringify(
    Object.fromEntries(
      [...new Set(verses.map((verse) => verse.chapter))].map((chapter) => [
        chapter,
        Math.max(
          ...verses.filter((verse) => verse.chapter === chapter).map((verse) => verse.verse),
        ),
      ]),
    ),
  );
  recordSource(out, 'parsha-verses', versesText);
};

interface ThreadSource {
  ref: string;
  label: string;
  text: string;
  he: string;
}

/** The markInput shape every per-section parsha producer receives: the route
 *  spreads the anchored flow section over the parsha identity. */
interface ParshaSectionInput {
  parshaName?: string;
  parshaRef?: string;
  titleEn?: string;
  startChapter?: number;
  startVerse?: number;
  endChapter?: number;
  endVerse?: number;
}

/** A range's verses in Hebrew and English. Anything that quotes the Hebrew has
 *  to be given the Hebrew. */
async function rangeVerses(range: ParshaRange): Promise<BilingualVerse[]> {
  try {
    return await bilingualVerses(range);
  } catch (e) {
    throw new TanachSourceError(502, `Sefaria fetch failed: ${(e as Error).message}`);
  }
}

/** The texts a piece may quote, kept for the check after it is written. */
function quotable(verses: readonly BilingualVerse[], ...others: string[]): string {
  return JSON.stringify([verses.map((v) => v.he).join(' '), ...others]);
}

/** Resolve + bound-check one flow section against its parsha, then fetch its
 *  verse text — the shared front half of the section and thread resolvers. */
async function resolveSectionPassage(input: ParshaSectionInput): Promise<{
  parsha: ParshaRange;
  sectionRange: ParshaRange;
  sectionRef: string;
  verses: BilingualVerse[];
  versesText: string;
}> {
  const parsha = input.parshaRef ? parseParshaRef(input.parshaRef) : null;
  const section = {
    startChapter: Number(input.startChapter),
    startVerse: Number(input.startVerse),
    endChapter: Number(input.endChapter),
    endVerse: Number(input.endVerse),
  };
  if (!parsha || !sectionInParsha(parsha, section)) {
    throw new TanachSourceError(404, 'Unresolvable parsha section');
  }
  const sectionRange: ParshaRange = { book: parsha.book, ...section };
  const sectionRef = formatParshaRange(parsha.book, sectionRange);
  const verses = await rangeVerses(sectionRange);
  if (!verses.length) throw new TanachSourceError(404, 'No section text found');
  const versesText = versesForWriting(verses);
  return { parsha, sectionRange, sectionRef, verses, versesText };
}

/** The close-reading producer's input: just the section's own verses (no
 *  source packet — the deep dive stays on p'shat; sources join at the thread). */
const parshaSectionVersesResolver: SourceResolver<TanachRunCtx> = async ({ out, markInput }) => {
  const input = markInput as ParshaSectionInput;
  const { sectionRef, verses, versesText } = await resolveSectionPassage(input);
  out.vars.quotable = quotable(verses);
  out.vars.parsha_name = input.parshaName ?? '';
  out.vars.parsha_ref = input.parshaRef ?? '';
  out.vars.section_title = input.titleEn ?? '';
  out.vars.section_ref = sectionRef;
  out.vars.verses_text = versesText;
  recordSource(out, 'parsha-section-verses', versesText);
};

const parshaThreadResolver: SourceResolver<TanachRunCtx> = async ({ out, markInput }) => {
  const input = markInput as ParshaSectionInput;
  const { parsha, sectionRef, verses, versesText } = await resolveSectionPassage(input);
  const sefariaSectionRef = sectionRef.replace('–', '-');

  const commentaryAnchors = [
    verses[0],
    verses[Math.floor(verses.length / 2)],
    verses.at(-1),
  ].filter(
    (verse, index, all): verse is BilingualVerse =>
      !!verse &&
      all.findIndex(
        (candidate) => candidate?.chapter === verse.chapter && candidate.verse === verse.verse,
      ) === index,
  );
  const [commentaryGroups, talmud, midrash] = await Promise.all([
    Promise.all(
      commentaryAnchors.map(async (anchor) => ({
        anchor,
        commentaries: await fetchVerseCommentaries(
          parsha.book,
          String(anchor.chapter),
          String(anchor.verse),
        ).catch(() => []),
      })),
    ),
    fetchPassages(sefariaSectionRef, 'Talmud', 4, true).catch(() => ({ count: 0, passages: [] })),
    fetchPassages(sefariaSectionRef, 'Midrash', 4).catch(() => ({ count: 0, passages: [] })),
  ]);
  const sources: ThreadSource[] = [
    ...commentaryGroups.flatMap(({ anchor, commentaries }) =>
      commentaries.slice(0, 2).map((commentary) => ({
        ref: `${commentary.en} on ${parsha.book} ${anchor.chapter}:${anchor.verse}`,
        label: `${commentary.en} · ${anchor.chapter}:${anchor.verse}`,
        text: plainText(
          (commentary.enText.length ? commentary.enText : commentary.he).join(' '),
        ).slice(0, 900),
        he: plainHebrew(commentary.he.join(' ')).slice(0, 900),
      })),
    ),
    ...talmud.passages.map((passage) => ({
      ref: passage.ref,
      label: passage.ref,
      text: plainText(passage.en || passage.he).slice(0, 900),
      he: plainHebrew(passage.he).slice(0, 900),
    })),
    ...midrash.passages.map((passage) => ({
      ref: passage.ref,
      label: passage.ref,
      text: plainText(passage.en || passage.he).slice(0, 900),
      he: plainHebrew(passage.he).slice(0, 900),
    })),
  ].filter((source) => source.ref && source.text);
  const unique = [...new Map(sources.map((source) => [source.ref, source])).values()].slice(0, 10);
  const sourcesText = unique.length
    ? unique
        .map(
          (source, index) =>
            `[S${index + 1}] REF: ${source.ref}\nSOURCE: ${source.label}\n${source.text}${source.he && source.he !== source.text ? `\nHEBREW: ${source.he}` : ''}`,
        )
        .join('\n\n')
    : 'No linked traditional sources were available. Build the idea from the Torah passage alone.';

  out.vars.parsha_name = input.parshaName ?? '';
  out.vars.parsha_ref = input.parshaRef ?? '';
  out.vars.section_title = input.titleEn ?? '';
  out.vars.section_ref = sectionRef;
  out.vars.verses_text = versesText;
  out.vars.sources_text = sourcesText;
  out.vars.source_refs = JSON.stringify(unique.map((source) => source.ref));
  out.vars.quotable = quotable(verses, ...unique.map((source) => source.he));
  recordSource(out, 'parsha-thread-material', `${versesText}\n\n${sourcesText}`);
};

/** The parsha in both languages, and real teachings on it to choose from. */
const parshaDvarResolver: SourceResolver<TanachRunCtx> = async ({ ctx: rc, out, markInput }) => {
  const input = markInput as { section?: string; kind?: string };
  const parsha = parshaBySection(input.section ?? '');
  const kind = input.kind ?? '';
  if (!parsha || !isDvarKind(kind)) throw new TanachSourceError(404, 'Unknown parsha');
  const lengths = await bookChapterLengths(rc.env.CACHE, parsha.book, (p) => rc.ctx.waitUntil(p));
  if (!lengths) throw new TanachSourceError(502, 'Chapter lengths unavailable');
  const range = parshaRange(parsha, lengths);
  const [verses, teachings] = await Promise.all([
    rangeVerses(range),
    parshaTeachings(parsha, range, kind),
  ]);
  if (!verses.length) throw new TanachSourceError(404, 'No parsha text found');
  if (!teachings.length) throw new TanachSourceError(404, 'No teachings found for this parsha');
  out.vars.parsha_name = parsha.en;
  out.vars.parsha_ref = formatParshaRange(parsha.book, range);
  out.vars.verses_text = versesForWriting(verses);
  out.vars.teachings_text = teachingsForWriting(teachings);
  out.vars.teachings = JSON.stringify(teachings.map(({ ref, he }) => ({ ref, he })));
  out.vars.quotable = quotable(verses);
  recordSource(
    out,
    'parsha-dvar-material',
    `${out.vars.verses_text as string}\n\n${out.vars.teachings_text as string}`,
  );
};

/** The parsha and its haftarah, in both languages. */
const haftarahResolver: SourceResolver<TanachRunCtx> = async ({ out, markInput }) => {
  const input = markInput as { parshaName?: string; parshaRef?: string; refs?: string[] };
  const parsha = parseParshaRef(input.parshaRef ?? '');
  const readings = (input.refs ?? []).map(parseParshaRef).filter((r): r is ParshaRange => !!r);
  if (!parsha || !readings.length) throw new TanachSourceError(404, 'Unknown haftarah');
  const [verses, ...haftarah] = await Promise.all([parsha, ...readings].map(rangeVerses));
  if (!verses.length || !haftarah.some((part) => part.length)) {
    throw new TanachSourceError(404, 'No haftarah text found');
  }
  out.vars.parsha_name = input.parshaName ?? '';
  out.vars.parsha_ref = input.parshaRef ?? '';
  out.vars.haftarah_ref = (input.refs ?? []).join('; ');
  out.vars.verses_text = versesForWriting(verses);
  out.vars.haftarah_text = haftarah.map(versesForWriting).join('\n');
  out.vars.quotable = quotable(
    verses,
    haftarah.map((part) => part.map((v) => v.he).join(' ')).join(' '),
  );
  recordSource(
    out,
    'haftarah-material',
    `${out.vars.verses_text as string}\n\n${out.vars.haftarah_text as string}`,
  );
};

/** The [start..end] verse slice + header for the note prompt. */
const sectionVersesResolver: SourceResolver<TanachRunCtx> = async ({
  out,
  tractate: book,
  page: chapter,
  markInput,
}) => {
  const mi = markInput as { start: number; end: number; label: string };
  const text = await fetchChapterText(book, chapter);
  const en = asVerses(text.text);
  const last = Math.min(mi.end, en.length);
  const slice: string[] = [];
  for (let n = mi.start; n <= last; n++) {
    slice.push(`${n}. ${(en[n - 1] ?? '').replace(/<[^>]+>/g, '').trim()}`);
  }
  const ref =
    mi.end > mi.start
      ? `${book} ${chapter}:${mi.start}-${mi.end}`
      : `${book} ${chapter}:${mi.start}`;
  out.vars.passage_header = `${ref}${mi.label ? ` — "${mi.label}"` : ''}`;
  out.vars.verses_text = slice.join('\n');
  recordSource(out, 'section-verses', out.vars.verses_text as string);
};

/**
 * One verse out of a Sefaria text answer.
 *
 * Asked for "Exodus 2:25", Sefaria's texts API sends back the WHOLE chapter
 * unless told `context=0`. This code used to take the first element of that
 * answer, so every per-verse note was written with the reference of the verse
 * the reader opened and the words of verse 1 of its chapter. So: ask for the
 * verse alone, and if a whole chapter still arrives, take the verse by number.
 */
export function verseFromSefariaText(
  value: string | string[] | undefined,
  verse: number | string,
): string {
  const verses = asVerses(value);
  const picked = verses.length > 1 ? verses[Number(verse) - 1] : verses[0];
  return (picked ?? '').replace(/<[^>]+>/g, '').trim();
}

/** The focal verse's text (best-effort — optional context, '' on failure). */
const verseTextResolver: SourceResolver<TanachRunCtx> = async ({
  out,
  tractate: book,
  page: chapter,
  markInput,
}) => {
  const verse = verseOf(markInput);
  let verseText = '';
  try {
    const t = await sefaria.getText(`${book} ${chapter}:${verse}`, { context: 0 });
    verseText = verseFromSefariaText(t.text, verse) || verseFromSefariaText(t.he, verse);
  } catch {
    /* verse text is optional context */
  }
  out.vars.ref = `${book} ${chapter}:${verse}`;
  out.vars.verse_text = verseText;
  recordSource(out, 'verse-text', verseText);
};

/** The verse's classic commentaries — reuses the commentary drawer's cache
 *  (commentary:v1:*) when warm, exactly as the legacy route did. */
const commentariesResolver: SourceResolver<TanachRunCtx> = async ({
  ctx: rc,
  out,
  tractate: book,
  page: chapter,
  markInput,
}) => {
  const verse = verseOf(markInput);
  const cc = await rc.env.CACHE.get(`commentary:v1:${book}:${chapter}:${verse}`);
  const commentaries: VerseCommentary[] = cc
    ? (JSON.parse(cc).commentaries as VerseCommentary[])
    : await fetchVerseCommentaries(book, chapter, String(verse));
  if (commentaries.length < 2) {
    throw new TanachSourceError(404, 'Not enough commentary to synthesize');
  }
  const ctext = commentaries
    .map(
      (cm) =>
        `${cm.en}: ${cm.he
          .join(' ')
          .replace(/<[^>]+>/g, '')
          .slice(0, 600)}`,
    )
    .join('\n\n');
  out.vars.commentators_text = ctext;
  recordSource(out, 'commentaries', ctext);
};

/** The verse's midrash excerpts — reuses the midrash drawer's SOURCE cache
 *  (midrash:v1:*, which stays on direct KV) when warm, as the legacy route did. */
const midrashPassagesResolver: SourceResolver<TanachRunCtx> = async ({
  ctx: rc,
  out,
  tractate: book,
  page: chapter,
  markInput,
}) => {
  const verse = verseOf(markInput);
  let passages: SourcePassage[];
  const cm = await rc.env.CACHE.get(`midrash:v1:${book}:${chapter}:${verse}`);
  if (cm) {
    passages = primaryPassages(JSON.parse(cm).passages as SourcePassage[]);
  } else {
    try {
      passages = (await fetchPassages(`${book} ${chapter}:${verse}`, 'Midrash', 14)).passages;
    } catch (e) {
      throw new TanachSourceError(502, `Links fetch failed: ${(e as Error).message}`);
    }
  }
  if (passages.length < 2) {
    throw new TanachSourceError(404, 'Not enough midrash to synthesize');
  }
  const mtext = passages
    .map((p) => p.he || p.en)
    .filter(Boolean)
    .join('\n\n');
  out.vars.midrash_text = mtext;
  recordSource(out, 'midrash-passages', mtext);
};

/** A source's text in the original and in English, tags removed. */
async function bothLanguages(ref: string): Promise<{ he: string; en: string }> {
  const full = await sefaria.getTextV3(ref);
  const plain = (lang: 'he' | 'en') =>
    flattenPieces(pickV3Version(full.versions, lang))
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  return { he: plain('he'), en: plain('en') };
}

/** Does this text stop on a lead-in ("…said:") with nothing after it? */
export function endsMidStatement(hebrew: string): boolean {
  const bare = hebrew.replace(/[\u0591-\u05C7]/g, '').trim();
  return /(?::|(?:^|\s)(?:אמר|אומר|אמרי|אמרו|תניא|דתניא|תנן|דתנן|שנאמר|דכתיב))$/.test(bare);
}

/**
 * Where a Talmud segment's text goes on: the next segment of the same side,
 * then the first segment of the next side ("Sotah 12a:23" -> "Sotah 12a:24",
 * "Sotah 12b:1"). Empty for a reference that is not a Bavli segment.
 */
export function nextSegmentRefs(ref: string): string[] {
  const m = /^(.+) (\d+)([ab]):(\d+)$/.exec(ref.trim());
  if (!m) return [];
  const daf = Number(m[2]);
  const nextSide = m[3] === 'a' ? `${daf}b` : `${daf + 1}a`;
  return [`${m[1]} ${daf}${m[3]}:${Number(m[4]) + 1}`, `${m[1]} ${nextSide}:1`];
}

/**
 * One source as the model reads it: the original, and an English translation
 * when Sefaria has one. The note used to be written from the Aramaic alone,
 * and the model misread it ("so that the infants would be tested together"
 * for babies made to cry so a hidden one would cry back). The translation is
 * there to be understood, not quoted.
 */
export function sourceForWriting(ref: string, he: string, en: string, at = 0): string {
  // `at` is where the verse is quoted, as a fraction of the way through. A
  // passage longer than fits is cut around that point, not from its start.
  const original = windowAround(he.replace(/<[^>]+>/g, '').trim(), at, 3500);
  const english = windowAround(en.replace(/<[^>]+>/g, '').trim(), at, 1800);
  if (!original) return `${ref}\nEnglish: ${english}`;
  return english
    ? `${ref}\nOriginal: ${original}\nEnglish: ${english}`
    : `${ref}\nOriginal: ${original}`;
}

/** How long "no source quotes this verse" is remembered, so a reader opening
 *  the verse does not make the same dozen requests to Sefaria every time. */
const NO_QUOTE_TTL_SECONDS = 30 * 24 * 60 * 60;

function questionSources(kind: 'gemara' | 'midrash'): SourceResolver<TanachRunCtx> {
  return async ({ ctx: rc, out, tractate: book, page: chapter, markInput }) => {
    const verse = verseOf(markInput);
    const ref = `${book} ${chapter}:${verse}`;
    const noQuoteKey = `no-quote:v1:${kind}:${book}:${chapter}:${verse}`;
    if (await rc.env.CACHE.get(noQuoteKey)) {
      throw new TanachSourceError(404, 'No source quotes this verse');
    }
    const key = `${kind}:v1:${book}:${chapter}:${verse}`;
    const cached = await rc.env.CACHE.get(key);
    const source = cached
      ? JSON.parse(cached)
      : await fetchPassages(ref, kind === 'gemara' ? 'Talmud' : 'Midrash', 12, kind === 'gemara');
    // Every listed passage is checked, and the first six that quote the verse
    // are written from. Checking only the first six left a verse with no note
    // when its quotation was in the seventh.
    const passages = primaryPassages(source.passages as SourcePassage[]).filter(
      (p) => p.he || p.en,
    );
    if (!passages.length) throw new TanachSourceError(404, 'No source text available');
    // The verse in Hebrew, to check each passage against. Without it nothing
    // can be checked, and an unchecked passage is how a note comes to invent a
    // link, so there is no note this time. A 404 and not a 502: some lists of
    // sources name a verse the chapter does not have (Exodus 2:31), and a
    // "try again" answer for those would hold up the walk that writes notes
    // ahead. Nothing is saved, so a real hiccup is tried again on the next open.
    const verseHe = await sefaria
      .getText(ref, { context: 0 })
      .then((t) => verseFromSefariaText(t.he, verse))
      .catch(() => '');
    if (!verseHe) throw new TanachSourceError(404, 'Verse text unavailable');
    const texts = await Promise.all(
      passages.map(async (p) => {
        let he = p.he;
        let en = p.en;
        let label = p.ref;
        try {
          const full = await bothLanguages(p.ref);
          he = full.he || he;
          en = full.en || en;
          // Sefaria cuts the Talmud into short segments, and a segment can end
          // on "Rabbi Shmuel bar Nachmani said:" with the saying itself in the
          // next one, sometimes over the page. Bring the next one along.
          if (endsMidStatement(he)) {
            const more = await continuationOf(p.ref);
            if (more) {
              he = `${he} ${more.he}`;
              if (en && more.en) en = `${en} ${more.en}`;
              label = `${p.ref} and ${more.ref}`;
            }
          }
        } catch {
          /* The saved text still provides attributable evidence. */
        }
        // A passage has to show the verse's own words to be written from
        // (see lib/verseQuote.ts). A long one is cut around them.
        const at = whereVerseIsQuoted({ he, en }, verseHe, ref);
        return at === null ? null : sourceForWriting(label, he, en, at);
      }),
    );
    const quoting = texts.filter((text): text is string => text !== null).slice(0, 6);
    if (!quoting.length) {
      await rc.env.CACHE.put(noQuoteKey, '1', { expirationTtl: NO_QUOTE_TTL_SECONDS });
      throw new TanachSourceError(404, 'No source quotes this verse');
    }
    out.vars.question_sources = quoting.join('\n\n');
    recordSource(out, `${kind}-question-sources`, out.vars.question_sources);
  };
}

/**
 * The text a Talmud segment goes on into: the next segment on the same side,
 * or the first on the next side when the same side has no more. Null when
 * there is none, and also when a request merely failed: taking the next page
 * because the right segment did not load would bring in unrelated text.
 */
async function continuationOf(
  ref: string,
): Promise<{ ref: string; he: string; en: string } | null> {
  for (const next of nextSegmentRefs(ref)) {
    try {
      const more = await bothLanguages(next);
      if (more.he) return { ref: next, ...more };
      // Loaded and empty: this side has no such segment. Try the next side.
    } catch (err) {
      // Sefaria answers "Bad Request" or "Not Found" for a segment past the
      // end of a side. Anything else is a failure, not an absence.
      if (!/bad request|not found/i.test(err instanceof Error ? err.message : String(err))) {
        return null;
      }
    }
  }
  return null;
}

const talmudVerseContextResolver: SourceResolver<TanachRunCtx> = async ({
  ctx: rc,
  out,
  tractate: book,
  page: chapter,
  markInput,
}) => {
  const verse = verseOf(markInput);
  const saved = await rc.env.CACHE.get(`gemara:v1:${book}:${chapter}:${verse}`);
  let sourceRefs: string[];
  if (saved) {
    const payload = JSON.parse(saved) as { passages?: SourcePassage[] };
    if (!Array.isArray(payload.passages)) throw new Error('Invalid saved Talmud sources');
    sourceRefs = primaryPassages(payload.passages).map((p) => p.ref);
  } else {
    sourceRefs = await linkedTalmudRefs(`${book} ${chapter}:${verse}`);
  }
  out.vars.talmud_context = await readTalmudVerseContext(
    rc.env.TALMUD,
    `${book} ${chapter}:${verse}`,
    sourceRefs,
  );
  recordSource(out, 'talmud-verse-context', out.vars.talmud_context);
};

const RESOLVE_PORTS: ResolveInputsPorts<TanachRunCtx, TanachEnrichmentDef, TanachMarkDef> = {
  sources: {
    'chapter-verses': chapterVersesResolver,
    'archaeology-catalog': archaeologyCatalogResolver,
    'parsha-verses': parshaVersesResolver,
    'parsha-section-verses': parshaSectionVersesResolver,
    'parsha-thread-material': parshaThreadResolver,
    'parsha-dvar-material': parshaDvarResolver,
    'haftarah-material': haftarahResolver,
    'section-verses': sectionVersesResolver,
    'verse-text': verseTextResolver,
    commentaries: commentariesResolver,
    'midrash-passages': midrashPassagesResolver,
    'talmud-verse-context': talmudVerseContextResolver,
    'gemara-question-sources': questionSources('gemara'),
    'midrash-question-sources': questionSources('midrash'),
  },
  defaultSource: 'chapter-verses',
  // Producer-to-producer deps: only the four runProducer-backed producers
  // exist; nothing declares {enrichment}/{mark} deps today, but the lookups
  // are real so the recursion closes through core if one ever does.
  loadEnrichmentDef: async (_rc, id) =>
    id === 'note' ||
    id === 'overview' ||
    id === 'parsha-overview' ||
    id === 'parsha-section' ||
    id === 'parsha-thread' ||
    id === 'parsha-dvar' ||
    id === 'haftarah-note' ||
    id === 'geography' ||
    id === 'tidbit' ||
    id === 'archaeology' ||
    id === 'synthesis' ||
    id === 'gemara-question' ||
    id === 'midrash-question' ||
    id === 'midrash-synthesis'
      ? enrichRunDefOf(id)
      : null,
  loadMarkDef: async (_rc, id) => (id === 'events' ? markRunDefOf(id) : null),
  runEnrichment: (rc, def, book, chapter, markInput, bypassCache, parentChain) =>
    runProducer(RUN_PORTS, rc, 'enrich', def, book, chapter, markInput, {
      bypassCache,
      lang: 'en',
      parentChain,
    }),
  runMark: (rc, def, book, chapter, bypassCache) =>
    runProducer(RUN_PORTS, rc, 'mark', def, book, chapter, undefined, {
      bypassCache,
      lang: 'en',
    }),
};

// ---------------------------------------------------------------------------
// The run ports.
// ---------------------------------------------------------------------------

/** Minimal {{var}} template rendering — the tanach prompts only interpolate
 *  scalar vars the resolvers set (no array/anchors formatting like talmud's). */
function renderTanachTemplate(tpl: string, vars: Record<string, unknown>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const v = vars[key];
    if (v === undefined || v === null) return '';
    return typeof v === 'string' ? v : String(v);
  });
}

const BILINGUAL_LANG_NAMES: Partial<Record<ContentLang, string>> = {
  fr: 'French',
  es: 'Spanish',
  ru: 'Russian',
  it: 'Italian',
};

function bilingualLangNote(lang: ContentLang): string {
  const name = BILINGUAL_LANG_NAMES[lang];
  if (!name) return '';
  return (
    `\n\nTANACH BILINGUAL FIELDS (overrides any conflicting wording above): ` +
    `This is a bilingual Tanach JSON response. Keep every JSON key name exact. ` +
    `Write every English-named prose field ("en", "titleEn", "overviewEn", "summaryEn", "labelEn", "questionEn", "insightEn", "dvarEn", "contributionEn", "shortEn", "fullEn", "answerEn") in natural ${name}, ` +
    `instead of English. Keep "he" / "*He" fields in Hebrew (do not translate Hebrew fields into ${name}). ` +
    `Ignore Talmud-only rules about daf/Gemara terminology unless the passage quotes the Talmud. ` +
    `For quoted Hebrew words from Tanach, keep Hebrew script first with the ${name} gloss in parentheses when helpful.`
  );
}

/** The same request again as the last thing the model reads. In the middle of a
 *  long set of rules it lost to a recipe's own "give BOTH English and Hebrew". */
function languageReminder(lang: ContentLang): string {
  const name = BILINGUAL_LANG_NAMES[lang];
  return name
    ? `\n\nWrite "en" and every field whose name ends in "En" in ${name}. None of them may be in English.`
    : '';
}

/** Ask for a note until it comes back in the reader's language. One that never
 *  does is an error, because nothing in the wrong language should be saved. */
async function inReaderLanguage<R extends { content: string }>(
  lang: ContentLang,
  what: string,
  bypassCache: boolean,
  ask: (bypass: boolean) => Promise<R>,
): Promise<R> {
  if (!isTranslatedLang(lang)) return ask(bypassCache);
  for (let attempt = 0; attempt < WRITING_ATTEMPTS; attempt++) {
    const result = await ask(bypassCache || attempt > 0);
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(result.content.replace(/^\s*```(?:json)?|```\s*$/g, ''));
    } catch {
      return result; // The run itself repairs or rejects broken JSON.
    }
    const wrong = englishFields(parsed, lang);
    if (wrong.length === 0) return result;
    console.warn(`[${what}] attempt ${attempt + 1} for ${lang} is in English: ${wrong.join(', ')}`);
  }
  throw new TanachSourceError(502, `${what} could not be written in the reader's language`);
}

/** Producers whose Hebrew quotations are checked before anything is saved. */
const QUOTES_HEBREW: ReadonlySet<string> = new Set([
  'parsha-section',
  'parsha-thread',
  'parsha-dvar',
  'haftarah-note',
]);

interface CheckIssue {
  severity: string;
  message: string;
}

/** One hard issue for every quotation, in any field, that no source contains. */
function quoteIssues(fields: Record<string, unknown>, quotableVar: unknown): CheckIssue[] {
  let sources: string[] = [];
  try {
    sources = JSON.parse(String(quotableVar ?? '[]')) as string[];
  } catch {
    // With no sources to check against, every quotation fails.
  }
  return Object.entries(fields).flatMap(([field, value]) =>
    typeof value === 'string'
      ? misquotes(value, sources).map((quote) => ({
          severity: 'hard',
          message: `${field} quotes words that are not in its sources: ${quote}`,
        }))
      : [],
  );
}

/** Hebrew prose without the two habits the instructions do not fully stop: Latin
 *  letters in parentheses, and a quotation explained by a second copy of itself. */
export function tidyHebrew(text: string): string {
  return text
    .replace(/\s*\([^()]*[A-Za-z][^()]*\)/g, '')
    .replace(/(["”»])\s*\(([^()]+)\)/g, (whole, mark: string, inside: string) =>
      BOOKS.some((b) => inside.trim().startsWith(b.he.replace(/[\u0591-\u05C7]/g, '')))
        ? whole
        : mark,
    )
    .trim();
}

const DVAR_FIELDS = [
  'titleEn',
  'titleHe',
  'questionEn',
  'questionHe',
  'shortEn',
  'shortHe',
  'fullEn',
  'fullHe',
] as const;

/** A dvar must be whole, name a teaching it was really given, and quote only
 *  the parsha and that teaching. The teaching is kept beside it. */
function checkDvar(raw: unknown, vars: Record<string, unknown>) {
  const parsed = (raw ?? {}) as Record<string, unknown>;
  const teachings = JSON.parse(String(vars.teachings ?? '[]')) as { ref: string; he: string }[];
  const source = teachings.find(({ ref }) => ref === String(parsed.sourceRef ?? '').trim());
  const fields = Object.fromEntries(
    DVAR_FIELDS.map((field) => {
      // People copy and print these, so God's name is written the usual way.
      const value = String(parsed[field] ?? '')
        .replace(/יהוה/g, 'ה׳')
        .trim();
      return [field, field.endsWith('He') ? tidyHebrew(value) : value];
    }),
  );
  const issues: CheckIssue[] = [];
  if (!source) {
    issues.push({ severity: 'hard', message: `Not a supplied teaching: ${parsed.sourceRef}` });
  }
  for (const [field, value] of Object.entries(fields)) {
    if (!value) issues.push({ severity: 'hard', message: `Dvar has no ${field}` });
  }
  const verses = JSON.parse(String(vars.quotable ?? '[]')) as string[];
  issues.push(...quoteIssues(fields, JSON.stringify([...verses, source?.he ?? ''])));
  return {
    parsed: { sourceRef: source?.ref ?? '', sourceHe: source?.he ?? '', ...fields },
    issues,
  };
}

const RUN_PORTS: RunProducerPorts<TanachRunCtx, TanachEnrichmentDef, TanachMarkDef> = {
  cacheRead: (rc, key) => readArtifactOrLegacy(rc.env, key),
  // Writes go through the store's put (the human-edit guard chokepoint), with
  // the legacy semantics: plain JSON, no TTL.
  cacheWrite: async (rc, key, value) => {
    await tanachArtifactStore(rc.env).put(key, value);
  },
  markKey: (def, book, chapter, lang) =>
    TANACH_KEY_SCHEME.key(keyInfoOf(def, 'mark'), { unit: { work: book, unit: chapter }, lang }),
  enrichmentKey: (def, instanceId, book, chapter, _qualifier, lang) =>
    TANACH_KEY_SCHEME.key(
      keyInfoOf(def, 'enrich'),
      enrichmentAddress(def.id, instanceId, book, chapter, lang),
    ),
  // Content hash of the generation inputs — stamped on fresh enrichment writes
  // (StoredArtifact.recipe_hash) so staleness is detectable later.
  enrichmentRecipeHash: (def) =>
    recipeHash({
      extractor: {
        system_prompt: def.system_prompt,
        user_prompt_template: def.user_prompt_template,
        output_schema: def.output_schema,
        max_tokens: def.max_tokens,
        temperature: def.temperature,
      },
    }),
  sectionRange: (def, markInput) => enrichmentSectionRange(def.id, markInput),
  resolveInputs: (rc, dependencies, book, chapter, markInput, bypassCache, parentChain) =>
    resolveInputs(
      RESOLVE_PORTS,
      rc,
      dependencies as ReadonlyArray<RunDependency> | undefined,
      book,
      chapter,
      markInput,
      bypassCache,
      parentChain,
    ),
  renderTemplate: renderTanachTemplate,
  // The mark LLM call — the exact runLLM options the legacy eventSections
  // passed (default model chain, max_tokens 900, temperature 0.2, strict
  // schema, tag 'tanach:events').
  markLLM: async (rc, a) => {
    const ext = a.def.extractor;
    const systemPrompt = renderTanachTemplate(a.sysTpl, a.vars) + bilingualLangNote(a.lang);
    const userPrompt = renderTanachTemplate(a.usrTpl, a.vars) + languageReminder(a.lang);
    const result = await inReaderLanguage(a.lang, a.def.id, a.bypassCache, (bypass) =>
      runLLM(rc.env, {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: ext.max_tokens,
        temperature: ext.temperature,
        response_format: { type: 'json_schema', json_schema: ext.output_schema },
        bypass_cache: bypass,
        tag: ext.tag,
        attribution: { producerId: a.def.id, kind: 'mark', tractate: rc.ref, lang: a.lang },
      }),
    );
    return { result, systemPrompt, userPrompt };
  },
  // The enrichment LLM call — knobs per producer, exactly as the legacy
  // sectionNote / synthesize / midrashSynthesis functions passed them.
  enrichmentLLM: async (rc, a) => {
    const def = a.def;
    return inReaderLanguage(a.lang, def.id, a.bypassCache, (bypass) =>
      runLLM(rc.env, {
        messages: [
          { role: 'system', content: a.systemPrompt + bilingualLangNote(a.lang) },
          { role: 'user', content: a.userPrompt + languageReminder(a.lang) },
        ],
        max_tokens: def.max_tokens,
        temperature: def.temperature,
        response_format: { type: 'json_schema', json_schema: def.output_schema },
        bypass_cache: bypass,
        tag: def.tag,
        attribution: { producerId: def.id, kind: 'enrichment', tractate: rc.ref, lang: a.lang },
      }),
    );
  },
  runChecks: async (_rc, a) => {
    if (a.def.id === 'parsha-overview') {
      const range = parseParshaRef(String(a.inputs.vars.parsha_ref ?? ''));
      const parsed = (a.parsed ?? {}) as Record<string, unknown>;
      if (!range) {
        return { parsed, issues: [{ severity: 'hard', message: 'Invalid parsha range' }] };
      }
      let chapterLengths: Record<string, number> = {};
      try {
        chapterLengths = JSON.parse(String(a.inputs.vars.chapter_lengths ?? '{}')) as Record<
          string,
          number
        >;
      } catch {
        // Missing internal source metadata rejects all generated anchors below.
      }
      const verseExists = (chapter: number, verse: number) => {
        const lastVerse = Number(chapterLengths[String(chapter)] ?? 0);
        return Number.isInteger(verse) && verse >= 1 && verse <= lastVerse;
      };
      const flow = (Array.isArray(parsed.flow) ? parsed.flow : [])
        .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
        .map((item) => ({
          startChapter: Number(item.startChapter),
          startVerse: Number(item.startVerse),
          endChapter: Number(item.endChapter),
          endVerse: Number(item.endVerse),
          kind: String(item.kind) as ParshaSectionKind,
          titleEn: String(item.titleEn ?? '').trim(),
          titleHe: String(item.titleHe ?? '').trim(),
          summaryEn: String(item.summaryEn ?? '').trim(),
          summaryHe: String(item.summaryHe ?? '').trim(),
        }))
        .filter(
          (item) =>
            (PARSHA_KINDS as readonly string[]).includes(item.kind) &&
            item.titleEn &&
            verseExists(item.startChapter, item.startVerse) &&
            verseExists(item.endChapter, item.endVerse) &&
            sectionInParsha(range, item),
        )
        .sort(
          (left, right) =>
            left.startChapter - right.startChapter || left.startVerse - right.startVerse,
        )
        .slice(0, 9);
      const landmarks = (Array.isArray(parsed.landmarks) ? parsed.landmarks : [])
        .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
        .map((item) => ({
          chapter: Number(item.chapter),
          verse: Number(item.verse),
          labelEn: String(item.labelEn ?? '').trim(),
          labelHe: String(item.labelHe ?? '').trim(),
        }))
        .filter(
          (item) =>
            item.labelEn && pointInParsha(range, item) && verseExists(item.chapter, item.verse),
        )
        .slice(0, 6);
      const normalized = {
        ...parsed,
        titleEn: String(parsed.titleEn ?? '').trim(),
        titleHe: String(parsed.titleHe ?? '').trim(),
        overviewEn: String(parsed.overviewEn ?? '').trim(),
        overviewHe: String(parsed.overviewHe ?? '').trim(),
        flow,
        landmarks,
        terms: sanitizeParshaTerms(parsed.terms),
      };
      const issues =
        flow.length >= 3
          ? []
          : [{ severity: 'hard', message: 'Parsha flow has fewer than three anchored units' }];
      return { parsed: normalized, issues };
    }
    if (a.def.id === 'parsha-section') {
      const parsed = (a.parsed ?? {}) as Record<string, unknown>;
      const normalized = {
        ...parsed,
        titleEn: String(parsed.titleEn ?? '').trim(),
        titleHe: String(parsed.titleHe ?? '').trim(),
        en: String(parsed.en ?? '').trim(),
        he: String(parsed.he ?? '').trim(),
        terms: sanitizeParshaTerms(parsed.terms),
      };
      const issues =
        normalized.en || normalized.he
          ? []
          : [{ severity: 'hard', message: 'Parsha close reading has no prose' }];
      issues.push(...quoteIssues(normalized, a.inputs.vars.quotable));
      return { parsed: normalized, issues };
    }
    if (a.def.id === 'parsha-thread') {
      const parsed = (a.parsed ?? {}) as Record<string, unknown>;
      let allowed = new Set<string>();
      try {
        allowed = new Set(JSON.parse(String(a.inputs.vars.source_refs ?? '[]')) as string[]);
      } catch {
        // Bad internal source metadata means no citations survive.
      }
      const sources = (Array.isArray(parsed.sources) ? parsed.sources : [])
        .filter(
          (source): source is Record<string, unknown> => !!source && typeof source === 'object',
        )
        .map((source) => ({
          ref: String(source.ref ?? '').trim(),
          labelEn: String(source.labelEn ?? '').trim(),
          labelHe: String(source.labelHe ?? '').trim(),
          contributionEn: String(source.contributionEn ?? '').trim(),
          contributionHe: String(source.contributionHe ?? '').trim(),
        }))
        .filter((source) => allowed.has(source.ref))
        .slice(0, 4);
      const normalized = {
        ...parsed,
        titleEn: String(parsed.titleEn ?? '').trim(),
        titleHe: String(parsed.titleHe ?? '').trim(),
        questionEn: String(parsed.questionEn ?? '').trim(),
        questionHe: String(parsed.questionHe ?? '').trim(),
        insightEn: String(parsed.insightEn ?? '').trim(),
        insightHe: String(parsed.insightHe ?? '').trim(),
        dvarEn: String(parsed.dvarEn ?? '').trim(),
        dvarHe: String(parsed.dvarHe ?? '').trim(),
        sources,
      };
      const issues =
        normalized.dvarEn || normalized.dvarHe
          ? []
          : [{ severity: 'hard', message: 'Parsha thread has no dvar Torah' }];
      issues.push(...quoteIssues(normalized, a.inputs.vars.quotable));
      return { parsed: normalized, issues };
    }
    if (a.def.id === 'gemara-question' || a.def.id === 'midrash-question') {
      const dropped: VoiceKept['dropped'] = [];
      const parsed = explanationToSave(a.parsed, dropped);
      const issues = dropped.map((d) => ({
        severity: 'soft',
        message: `Removed a sentence about the note's own inputs (${d.rules.join(', ')}): ${d.sentence}`,
      }));
      return { parsed, issues };
    }
    if (a.def.id === 'parsha-dvar') return checkDvar(a.parsed, a.inputs.vars);
    if (a.def.id === 'haftarah-note') {
      const parsed = (a.parsed ?? {}) as Record<string, unknown>;
      const note = { en: String(parsed.en ?? '').trim(), he: tidyHebrew(String(parsed.he ?? '')) };
      const issues = quoteIssues(note, a.inputs.vars.quotable);
      if (!note.en || !note.he)
        issues.push({ severity: 'hard', message: 'Haftarah note is empty' });
      return { parsed: note, issues };
    }
    if (a.def.id === 'archaeology') {
      let allowedIds: string[] = [];
      try {
        allowedIds = JSON.parse(String(a.inputs.vars.archaeology_find_ids ?? '[]')) as string[];
      } catch {
        // Missing catalog metadata rejects every connection.
      }
      const dropped: VoiceKept['dropped'] = [];
      const normalized = groundArchaeologyNote(a.parsed, allowedIds, dropped);
      // Recorded on the saved note (check_issues) so a prompt that drifts back
      // toward the doubting voice shows up in the data, not only in the reader.
      const issues: { severity: string; message: string }[] = dropped.map((d) => ({
        severity: 'soft',
        message: `Removed out-of-voice sentence (${d.rules.join(', ')}): ${d.sentence}`,
      }));
      if (!normalized.summaryEn && !normalized.summaryHe && normalized.connections.length === 0) {
        issues.push({ severity: 'hard', message: 'Archaeology note has no grounded content' });
      }
      return { parsed: normalized, issues };
    }
    return { parsed: a.parsed, issues: [] };
  },
  // Returning true saves a piece that failed its checks. That is right for a
  // thin note and wrong for a misquoted verse, which must never be saved.
  lintGate: async (_rc, _key, { producerId }) => !QUOTES_HEBREW.has(producerId),
  costStamp: (model, usage, lang, cacheVersion) => {
    const u = usage as LLMUsage | null | undefined;
    const { input, output } = normalizeUsage(u);
    const { costInUsd, costOutUsd } = costSplitUsd(model, u);
    const stamp: CostStamp = {
      billedUsd: u && typeof u.cost === 'number' ? u.cost : null,
      estimatedUsd: costUsd(model, u),
      costInUsd,
      costOutUsd,
      tokensIn: input,
      tokensOut: output,
      lang,
      cacheVersion,
      computedAt: Date.now(),
    };
    return stamp;
  },
  // The existing usage:v1 ledger, fed the same entry the legacy routes wrote
  // (fire-and-forget via waitUntil so it never blocks the response).
  recordUsage: (rc, args) => {
    const usage = args.result.usage as LLMUsage | null | undefined;
    const model = args.result.model ?? '';
    const billed = usage && typeof usage.cost === 'number' ? usage.cost : null;
    // The in/out split is from the price table (the provider bills one total) —
    // it's the content-in vs content-out proportion the usage page surfaces.
    const { costInUsd, costOutUsd } = costSplitUsd(model, usage);
    const entry: UsageEntry = {
      ts: Date.now(),
      ref: rc.ref,
      producer: args.id,
      model,
      tokensIn: usage?.prompt_tokens ?? 0,
      tokensOut: usage?.completion_tokens ?? 0,
      // Prefer the provider's BILLED cost; fall back to the price-table estimate.
      costUsd: billed ?? costUsd(model, usage),
      costInUsd,
      costOutUsd,
    };
    rc.ctx.waitUntil(recordUsageEntry(rc.env.CACHE, entry));
  },
  hooks: {
    computedMark: async (_rc, def) => {
      throw new Error(`mark ${def.id}: tanach has no computed marks`);
    },
    // The events producer's legacy output normalization, byte-for-byte the
    // filtering the old eventSections wrapper applied: in-range integer verse,
    // non-empty label, 40-char caps, verse order.
    markPostParse: async (_rc, a) => {
      if (a.def.id !== 'events' || !a.parsed) return a.parsed;
      // The old eventSections wrapper caught ANY malformed-but-valid-JSON
      // output (e.g. sections as an object) and degraded to sections: [] —
      // a 502 here would turn a recoverable model quirk into a hard failure.
      try {
        const maxVerse = Number(a.vars.max_verse ?? 0);
        const p = a.parsed as { sections?: EventSection[] };
        const raw = Array.isArray(p.sections) ? p.sections : [];
        const sections = raw
          .filter(
            (s) =>
              Number.isInteger(s.verse) && s.verse >= 1 && s.verse <= maxVerse && (s.en || s.he),
          )
          .map((s) => ({
            verse: s.verse,
            en: String(s.en ?? '')
              .trim()
              .slice(0, 40),
            he: String(s.he ?? '')
              .trim()
              .slice(0, 40),
          }))
          .sort((x, y) => x.verse - y.verse);
        return { sections };
      } catch {
        return { sections: [] };
      }
    },
    enrichmentPreResolve: async () => null,
    enrichmentPostResolve: async () => ({}),
    // Reject an empty-but-valid-JSON generation so runProducer skips the cache
    // write (the cache-gate only checks parse_error, so an all-empty result
    // would otherwise be pinned and served forever). Throwing here means the
    // next request regenerates. Scoped to overview — the per-verse producers
    // gate their emptiness upstream (source resolvers raise 404 when there's
    // nothing to synthesize).
    enrichmentPostParse: (_rc, a) => {
      if (a.def.id === 'gemara-question' || a.def.id === 'midrash-question') {
        const result = a.parsed as { en?: unknown; he?: unknown } | null;
        const sides = explanationSides(a.parsed);
        // Both sides empty is a real answer: nothing the sources say bears on
        // this verse, and the reader is shown no card. It is saved like any
        // other, so the verse is not paid for again on every visit. One side
        // without the other is a broken generation and is not saved.
        if (
          a.parse_error ||
          typeof result?.en !== 'string' ||
          typeof result?.he !== 'string' ||
          sides.en !== sides.he
        ) {
          throw new Error(`${a.def.id}: incomplete explanation (not caching)`);
        }
        return;
      }
      if (a.def.id === 'archaeology') {
        const result = a.parsed as ChapterArchaeologyNote | null;
        if (
          !a.parse_error &&
          result &&
          !String(result.summaryEn ?? '').trim() &&
          !String(result.summaryHe ?? '').trim() &&
          !(Array.isArray(result.connections) && result.connections.length > 0)
        ) {
          throw new Error('archaeology: empty generation (not caching)');
        }
        return;
      }
      // Overview-like producers reject an empty-but-valid
      // generation so it isn't pinned (truncated JSON parses to blank fields).
      if (
        !['overview', 'tidbit', 'parsha-overview', 'parsha-section', 'parsha-thread'].includes(
          a.def.id,
        ) ||
        a.parse_error ||
        !a.parsed
      )
        return;
      const p = a.parsed as {
        titleEn?: string;
        en?: string;
        he?: string;
        overviewEn?: string;
        overviewHe?: string;
        dvarEn?: string;
        dvarHe?: string;
      };
      const empty =
        !String(p.titleEn ?? '').trim() &&
        !String(p.en ?? '').trim() &&
        !String(p.he ?? '').trim() &&
        !String(p.overviewEn ?? '').trim() &&
        !String(p.overviewHe ?? '').trim() &&
        !String(p.dvarEn ?? '').trim() &&
        !String(p.dvarHe ?? '').trim();
      if (empty) throw new Error(`${a.def.id}: empty generation (not caching)`);
    },
  },
};

// ---------------------------------------------------------------------------
// Route entry points — synchronous runProducer calls (no queue: that a
// queue-less app runs the identical core function IS the proof).
// ---------------------------------------------------------------------------

export async function runTanachEvents(
  rc: TanachRunCtx,
  book: string,
  chapter: string,
  lang: ContentLang = 'en',
): Promise<StoredArtifact> {
  return runProducer(RUN_PORTS, rc, 'mark', markRunDefOf('events'), book, chapter, undefined, {
    bypassCache: false,
    lang: storageLang(lang),
  });
}

export async function runTanachEnrichment(
  rc: TanachRunCtx,
  id:
    | 'note'
    | 'overview'
    | 'parsha-overview'
    | 'parsha-section'
    | 'parsha-thread'
    | 'parsha-dvar'
    | 'haftarah-note'
    | 'geography'
    | 'tidbit'
    | 'archaeology'
    | 'synthesis'
    | 'gemara-question'
    | 'midrash-question'
    | 'midrash-synthesis',
  book: string,
  chapter: string,
  /** The instance the enrichment is FOR. Its `id` field is the legacy key
   *  component (`${start}-${end}` / `${verse}`) — see enrichmentAddress. */
  markInput: Record<string, unknown> & { id: string },
  lang: ContentLang = 'en',
): Promise<StoredArtifact> {
  return runProducer(RUN_PORTS, rc, 'enrich', enrichRunDefOf(id), book, chapter, markInput, {
    bypassCache: false,
    lang: id === 'geography' ? 'en' : storageLang(lang),
  });
}

/** How many times a piece may be written before the reader is told it failed. */
const WRITING_ATTEMPTS = 3;

/**
 * Run a producer whose quotations are checked, writing again when a check
 * fails. A piece that never passes is an error, not something to show.
 */
export async function runCheckedEnrichment(
  rc: TanachRunCtx,
  id: 'parsha-section' | 'parsha-thread' | 'parsha-dvar' | 'haftarah-note',
  book: string,
  chapter: string,
  markInput: Record<string, unknown> & { id: string },
  lang: ContentLang = 'en',
): Promise<StoredArtifact> {
  let problem = '';
  for (let attempt = 0; attempt < WRITING_ATTEMPTS; attempt++) {
    const artifact = await runProducer(
      RUN_PORTS,
      rc,
      'enrich',
      enrichRunDefOf(id),
      book,
      chapter,
      markInput,
      // The model gateway remembers answers, so a second try has to ask past it.
      { bypassCache: attempt > 0, lang: storageLang(lang) },
    );
    const issues = (artifact.lint_issues ?? []) as CheckIssue[];
    if (artifact.parsed && !artifact.parse_error && issues.length === 0) return artifact;
    problem = artifact.parse_error ?? issues.map(({ message }) => message).join('; ');
    console.warn(`[${id}] ${rc.ref} attempt ${attempt + 1} failed its checks: ${problem}`);
  }
  throw new TanachSourceError(502, `${id} failed its checks: ${problem}`);
}

/** One of a parsha's two written divrei Torah. */
export function runDvar(
  rc: TanachRunCtx,
  parsha: Parsha,
  kind: DvarKind,
  lang: ContentLang = 'en',
): Promise<StoredArtifact> {
  const id = `${parsha.section}#${kind}`;
  const input = { id, section: parsha.section, kind };
  return runCheckedEnrichment(rc, 'parsha-dvar', parsha.book, parsha.section, input, lang);
}

/** What the haftarah note is about: this parsha with these passages. */
export function haftarahInput(parsha: WeeklyParsha, haftarah: Haftarah) {
  return {
    id: `${parsha.ref}#${haftarah.refs.join('+')}`,
    parshaName: parsha.name,
    parshaRef: parsha.ref,
    refs: haftarah.refs,
  };
}
