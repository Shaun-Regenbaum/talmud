/**
 * Read-through KV cache wrappers for every source-text fetch used by the
 * worker (HebrewBooks HTML, Sefaria main+commentary bundle, Sefaria Rishonim,
 * Sefaria halachic refs).
 *
 * Every handler that needs daf text must go through these — never call
 * fetchHebrewBooksDaf or sefariaAPI.* directly. Upstream APIs are slow and
 * adjacent amudim fetched by /api/analyze overlap heavily.
 *
 * Cache keys live in cache-keys.ts (keyForHebrewBooks / keyForSefariaBundle /
 * keyForSefariaSegments / keyForRishonim / keyForHalachaRefs / keyForDafTopics /
 * keyForMishnaBundle / keyForSaCommentary) — the single place a version is
 * bumped, so warm-cron.ts can probe the SAME key the reader uses.
 *
 * All entries TTL 30 days. Missing commentators/refs are an intrinsic
 * property of a given tractate+daf and should be cached as "tried and
 * nothing there" via an empty bundle ({}) so we don't re-hit upstream.
 */

import { z } from 'zod';
import type { ParallelCandidate } from '../lib/aggadata/parallels';
import {
  type DafTanakhLink,
  fetchHebrewBooksDaf,
  type HalachicRefBundle,
  type HebrewBooksDaf,
  type MishnaBundle,
  type PasukCommentaryBundle,
  type RishonimBundle,
  type SaCommentaryBundle,
  type SefariaTopicBundle,
  sefariaAPI,
  type TalmudPageData,
  type TalmudParallel,
  type YerushalmiBundle,
} from '../lib/sefref';
import type { DafyomiDaf } from '../lib/sefref/dafyomi/schema';
import { isYerushalmiTractate } from '../lib/sefref/tractates';
import {
  keyForCodeSources,
  keyForDafTanakh,
  keyForDafTopics,
  keyForDafyomi,
  keyForHalachaRefs,
  keyForHebrewBooks,
  keyForMishnaBundle,
  keyForParallelCandidates,
  keyForPasukCommentary,
  keyForRishonim,
  keyForSaCommentary,
  keyForSefariaBundle,
  keyForSefariaSegments,
  keyForTalmudParallels,
  keyForYerushalmi,
} from './cache-keys';
import { scrapeDafyomiLive } from './dafyomi-live';
import { kvGetJSONAs, parseJSONAs } from './kv-json';
import { sefariaSegmentsShape } from './kv-shapes';
import {
  commentaryMissing,
  getYerushalmiPageCached,
  yerushalmiCommentBundle,
  yerushalmiDisplayData,
  yerushalmiSegments,
} from './yerushalmi-source';

const TTL_30_DAYS = 60 * 60 * 24 * 30;
const TTL_NEGATIVE = 60 * 60;

type FailedMarker = { __failed: true };

/**
 * Optional per-call hit/miss reporter. Callers that care about KV cache state
 * (e.g. routes that emit an `x-cache` response header) pass `{ onCache: fn }`
 * and get a 'hit' or 'miss' callback after the KV lookup completes.
 */
export interface CacheTrack {
  onCache?: (state: 'hit' | 'miss') => void;
}

export interface SefariaSegments {
  he: string[];
  en: string[];
}

// ---------------------------------------------------------------------------
// What we accept back out of KV
// ---------------------------------------------------------------------------
//
// One schema per stored bundle, checked on every read (see kv-json.ts). These
// are gates against garbage, not a tightening of the contract: a field is only
// required here when a consumer would throw without it, everything else is
// optional, and unknown keys pass through untouched so a value written by newer
// code still reads. A value that fails is treated as a miss, which for these
// wrappers means "refetch from upstream" — the same thing an expired entry does.
//
// The stored formats are unchanged; nothing here is written back.

const failedMarker = z.looseObject({ __failed: z.literal(true) });

/** Either the real bundle or the "we tried, upstream had nothing" marker, which
 *  shares the key with it. */
function orFailed<S extends z.ZodType>(schema: S) {
  return z.union([failedMarker, schema]);
}

// Only `main` is required: an entry that carries the Gemara column but not a
// commentary column is a shape the readers already handle, and tests/source-
// cache.test.ts pins that.
const hebrewBooksDaf = z.looseObject({
  main: z.string(),
  rashi: z.string().optional(),
  tosafot: z.string().optional(),
});

const commentarySide = z.looseObject({
  hebrew: z.string().optional(),
  english: z.string().optional(),
  pieces: z.array(z.string()).optional(),
  pieceKeys: z.array(z.string()).optional(),
});

const talmudPageData = z.looseObject({
  mainText: z.looseObject({ hebrew: z.string().optional(), english: z.string().optional() }),
  rashi: commentarySide.optional(),
  tosafot: commentarySide.optional(),
});

// The snippet bundles: the fields used for sorting and anchoring are required,
// the text is not (every reader of it already copes with a missing side).
const rishonimBundle = z.array(
  z.looseObject({
    label: z.string(),
    ref: z.string(),
    hebrew: z.string().optional(),
    english: z.string().optional(),
    segStart: z.number(),
    segEnd: z.number(),
  }),
);

const halachaRefBundle = z.record(
  z.string(),
  z.array(
    z.looseObject({
      ref: z.string(),
      // Required on purpose: entries cached before the Hebrew ref was stored
      // read as a miss and refetch once, so the Hebrew card gets its ref.
      heRef: z.string(),
      hebrew: z.string().optional(),
      english: z.string().optional(),
      segStart: z.number().optional(),
      segEnd: z.number().optional(),
      anchors: z.array(z.object({ segStart: z.number(), segEnd: z.number() })).optional(),
      einMishpat: z.boolean().optional(),
    }),
  ),
);

const parallelCandidates = z.array(
  z.looseObject({
    ref: z.string(),
    source: z.string(),
    anchors: z.array(z.object({ segStart: z.number(), segEnd: z.number() })),
    hebrew: z.string(),
    english: z.string(),
  }),
);

const dafTanakhLinks = z.array(
  z.looseObject({
    ref: z.string(),
    segStart: z.number(),
    segEnd: z.number(),
    type: z.string().optional(),
  }),
);

const pasukCommentarySnippet = z.looseObject({
  ref: z.string(),
  hebrew: z.string().optional(),
  english: z.string().optional(),
});

const pasukCommentaryBundle = z.looseObject({
  commentaries: z.record(z.string(), pasukCommentarySnippet),
  torahTemimah: pasukCommentarySnippet.optional(),
});

const codeSources = z.array(
  z.looseObject({
    ref: z.string(),
    category: z.string(),
    einMishpat: z.boolean().optional(),
  }),
);

const dafTopicBundle = z.array(
  z.looseObject({
    slug: z.string(),
    sources: z.array(z.looseObject({ ref: z.string() })),
  }),
);

const mishnaBundle = z.array(
  z.looseObject({
    ref: z.string(),
    anchorStartSeg: z.number(),
    anchorEndSeg: z.number(),
  }),
);

const yerushalmiBundle = z.array(
  z.looseObject({
    ref: z.string(),
    anchorStartSeg: z.number(),
    anchorEndSeg: z.number(),
  }),
);

const talmudParallels = z.array(z.looseObject({ anchorRef: z.string(), targetRef: z.string() }));

const saCommentaryBundle = z.record(
  z.string(),
  z.looseObject({ hebrew: z.string(), english: z.string(), ref: z.string() }),
);

/** The committed dafyomi.co.il file. Only `amudim` is required — every reader
 *  walks it, and the per-type bodies are a wide union the readers already
 *  discriminate for themselves. */
const dafyomiDaf = z.looseObject({ amudim: z.looseObject({}) });

/** Read a cached bundle: `T` is the hand-written interface in lib/sefref,
 *  `schema` the runtime gate. See kvGetJSONAs on why the two are separate. */
async function readCache<T>(
  cache: KVNamespace | undefined,
  key: string,
  schema: z.ZodType,
): Promise<T | undefined> {
  return kvGetJSONAs<T>(cache, key, schema);
}

async function writeCache(
  cache: KVNamespace | undefined,
  key: string,
  value: unknown,
  ttl: number | null = TTL_30_DAYS,
): Promise<void> {
  if (!cache) return;
  try {
    const opts = ttl === null ? undefined : { expirationTtl: ttl };
    await cache.put(key, JSON.stringify(value), opts);
  } catch (err) {
    console.warn(`[source-cache] KV put failed for ${key}:`, err);
  }
}

export async function getHebrewBooksDafCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<HebrewBooksDaf | null> {
  // The Yerushalmi has no HebrewBooks page; its text comes through getSefariaPageCached.
  if (isYerushalmiTractate(tractate)) return null;
  // v2: extractShastext now bounds each column by its enclosing </fieldset>
  // and tolerates HebrewBooks' malformed chapter-boundary markup (unclosed
  // Gemara <div> at a perek end, stray leading </div> at a perek start). v1
  // entries hold over-captured (perek-end) or empty (perek-start) Gemara, so
  // bumping forces a refetch with the corrected extraction.
  const key = keyForHebrewBooks(tractate, page);
  const hit = await readCache<HebrewBooksDaf | FailedMarker>(cache, key, orFailed(hebrewBooksDaf));
  track?.onCache?.(hit ? 'hit' : 'miss');
  if (hit) {
    if ('__failed' in hit) return null;
    return hit;
  }
  try {
    const data = await fetchHebrewBooksDaf(tractate, page);
    await writeCache(cache, key, data, null);
    return data;
  } catch (err) {
    console.warn(`[source-cache] hebrewbooks fetch failed for ${tractate} ${page}:`, err);
    await writeCache(cache, key, { __failed: true } satisfies FailedMarker, TTL_NEGATIVE);
    return null;
  }
}

/** Cache-only lookup for optional commentary on the reader's first response. */
export async function readCachedSefariaPage(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<TalmudPageData | null> {
  const hit = await readCache<TalmudPageData>(
    cache,
    keyForSefariaBundle(tractate, page),
    talmudPageData,
  );
  track?.onCache?.(hit ? 'hit' : 'miss');
  return hit ?? null;
}

export async function getSefariaPageCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<TalmudPageData | null> {
  if (isYerushalmiTractate(tractate)) {
    const y = await getYerushalmiPageCached(cache, tractate, page);
    track?.onCache?.(y ? 'hit' : 'miss');
    return y ? yerushalmiDisplayData(cache, tractate, y) : null;
  }
  // v5: added pieceKeys (Sefaria's 1-based "S:P" position strings) parallel
  // to pieces — v4 entries don't have them, so the daf↔commentary click
  // anchor falls back to the broken global-index path. Bumping forces a
  // refetch that populates pieceKeys.
  // v4: switched commentary fetches from Sefaria's v1 `/api/texts/` to v3
  // with nested-array flattening AND fixed the ref construction.
  const key = keyForSefariaBundle(tractate, page);
  const hit = await readCache<TalmudPageData>(cache, key, talmudPageData);
  track?.onCache?.(hit ? 'hit' : 'miss');
  if (hit) return hit;
  try {
    const data = await sefariaAPI.getTalmudPageWithCommentaries(tractate, page);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return null;
  }
}

// Per-comment text caps for the rishonim bundle. A handful of long
// commentators (Shita Mekubetzet, Maharsha, …) can each run to tens of
// thousands of chars; concatenating the full Hebrew+English of every comment on
// a dense daf is what drove a generation job's in-memory footprint to several
// MB and OOM'd the shared isolate (and produced the ~1.2M-token prompts of
// #433). Capping each comment at THIS cache boundary bounds the bundle — and
// everything derived from it (the commentaries slice, the context items) — to
// (#comments × cap), regardless of how dense the daf is. Caps are generous, so
// ordinary comments are untouched and short verbatim quotes stay within them.
// This trims source TEXT only, never cache keys, so existing cached enrichment
// OUTPUT is unaffected — only fresh runs see the trim (same policy as the
// prompt-side cap in run-sources.ts / #433).
const RISHON_PER_COMMENT_HE = 8_000;
const RISHON_PER_COMMENT_EN = 10_000;

function capCommentText(s: string, max: number): string {
  return s && s.length > max ? `${s.slice(0, max).trimEnd()} …[trimmed]` : s;
}

/** Bound each comment's HE/EN text. Returns the SAME array when nothing exceeds
 *  the caps (the common case), so already-short dapim pay no allocation. */
export function capRishonimBundle(bundle: RishonimBundle): RishonimBundle {
  let changed = false;
  const out = bundle.map((c) => {
    const hebrew = capCommentText(c.hebrew ?? '', RISHON_PER_COMMENT_HE);
    const english = capCommentText(c.english ?? '', RISHON_PER_COMMENT_EN);
    if (hebrew === c.hebrew && english === c.english) return c;
    changed = true;
    return { ...c, hebrew, english };
  });
  return changed ? out : bundle;
}

export async function getRishonimCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<RishonimBundle> {
  // A Yerushalmi page's commentary is its two printed commentaries.
  if (isYerushalmiTractate(tractate)) {
    const y = await getYerushalmiPageCached(cache, tractate, page);
    // Notes written without the commentary would be saved for good; fail so
    // the run retries once the commentary can be read.
    if (!y || commentaryMissing(y)) {
      throw new Error(`${tractate} ${page}: the commentary could not be read`);
    }
    return yerushalmiCommentBundle(y);
  }
  // v2: per-comment, segment-anchored RishonComment[] (was a whole-daf blob
  // Record<label, snippet>). v3: expanded the Rishonim allowlist (Yad Ramah,
  // Ri Migash, Rabbeinu Gershom, Tosafot Rid/HaRosh, Shita Mekubetzet, Baal
  // HaMaor, Ra'ah, Mordechai, Maharsha, …). v4: added select Acharonim (Rashash,
  // Gilyon HaShas, Penei Yehoshua, Ben Yehoyada, Chatam Sofer, R' Akiva Eiger).
  // Bump so cached dapim refetch with the new works.
  const key = keyForRishonim(tractate, page);
  const hit = await readCache<RishonimBundle>(cache, key, rishonimBundle);
  track?.onCache?.(hit ? 'hit' : 'miss');
  // Cap on read AND write: a fresh fetch stores the bounded bundle (no version
  // bump, so no Shas-wide re-warm); an older full entry is still bounded in the
  // object we RETAIN through the multi-second LLM call (the sustained memory
  // pressure), even though its KV value stays full until it next refreshes.
  if (hit) return capRishonimBundle(hit);
  try {
    const data = capRishonimBundle(await sefariaAPI.fetchRishonim(tractate, page));
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

export async function getHalachaRefsCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<HalachicRefBundle> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return {};
  // v2: snippets carry segStart/segEnd (the linked daf segment).
  // v3: snippets carry einMishpat (Ein Mishpat / Ner Mitzvah classical
  // codification flag), and Ein Mishpat refs sort first within each book.
  // v4: exact halacha/seif text (was the whole chapter) + every linked line.
  const key = keyForHalachaRefs(tractate, page);
  const hit = await readCache<HalachicRefBundle>(cache, key, halachaRefBundle);
  track?.onCache?.(hit ? 'hit' : 'miss');
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchHalachicRefs(tractate, page);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return {};
  }
}

/** Reverse derivation: the Talmud/Tanakh sources a code ref links back to,
 *  cached by the raw code ref. Feeds the halacha "where it comes from" view. */
export async function getCodeSourcesCached(
  cache: KVNamespace | undefined,
  codeRef: string,
): Promise<Array<{ ref: string; category: string; einMishpat?: boolean }>> {
  const key = keyForCodeSources(codeRef);
  const hit = await readCache<Array<{ ref: string; category: string; einMishpat?: boolean }>>(
    cache,
    key,
    codeSources,
  );
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchCodeSources(codeRef);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

/**
 * Cache the SA-commentary walk keyed by the SA ref itself (not by daf).
 * A single Shulchan Aruch siman:seif is referenced by many dafim, so
 * caching at the SA-ref level is drastically more reuse-friendly than at
 * the Gemara-daf level.
 */
/**
 * Cache Sefaria topic links + cross-Shas sources per daf. Topic links rarely
 * change (they're editorial tags), so a 30-day TTL is fine.
 */
export async function getDafTopicsCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<SefariaTopicBundle> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return [];
  const key = keyForDafTopics(tractate, page);
  const hit = await readCache<SefariaTopicBundle>(cache, key, dafTopicBundle);
  track?.onCache?.(hit ? 'hit' : 'miss');
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchDafTopics(`${tractate}.${page}`);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

/**
 * Cache the Mishnayot anchored to this gemara daf. One getRelated call plus
 * one getText per mishna; daf-keyed since the mishna→gemara mapping doesn't
 * vary by argument. 30-day TTL like other source bundles.
 */
export async function getMishnaBundleCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<MishnaBundle> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return [];
  const key = keyForMishnaBundle(tractate, page);
  const hit = await readCache<MishnaBundle>(cache, key, mishnaBundle);
  track?.onCache?.(hit ? 'hit' : 'miss');
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchMishnaForDaf(tractate, page);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

/**
 * Cache the Jerusalem Talmud passages parallel to this gemara daf (located via
 * the shared mishnah; see sefariaAPI.fetchYerushalmiForDaf). One getRelated plus
 * one getText per parallel halacha; daf-keyed since the mapping doesn't vary by
 * argument. 30-day TTL like the other source bundles. Tractates with no
 * Yerushalmi cache an empty array.
 */
export async function getYerushalmiCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
): Promise<YerushalmiBundle> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return [];
  const key = keyForYerushalmi(tractate, page);
  const hit = await readCache<YerushalmiBundle>(cache, key, yerushalmiBundle);
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchYerushalmiForDaf(tractate, page);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

/**
 * Read-only: this daf's cached Jerusalem Talmud bundle, or [] if not yet
 * computed. NEVER fetches — the spine sweep reads across a whole tractate and
 * must not fan out network calls (same contract as readCachedTalmudParallels).
 */
export async function readCachedYerushalmi(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
): Promise<YerushalmiBundle> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return [];
  return (
    (await readCache<YerushalmiBundle>(
      cache,
      keyForYerushalmi(tractate, page),
      yerushalmiBundle,
    )) ?? []
  );
}

/**
 * Cache this daf's Talmud↔Talmud parallels (the "Mesorat HaShas" apparatus:
 * related gemaras elsewhere in Shas), located via Sefaria's `category: "Talmud"`
 * related links. One getRelated call; daf-keyed since the apparatus doesn't vary
 * by argument. 30-day TTL like the other source bundles. A daf with genuinely no
 * parallels caches an empty array; a fetch FAILURE (fetchTalmudParallels lets
 * getRelated throw) returns [] WITHOUT caching, so it retries later.
 */
export async function getTalmudParallelsCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
): Promise<TalmudParallel[]> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return [];
  const key = keyForTalmudParallels(tractate, page);
  const hit = await readCache<TalmudParallel[]>(cache, key, talmudParallels);
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchTalmudParallels(tractate, page);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

/**
 * Cache the daf's parallel-passage candidates (see fetchParallelCandidates):
 * the passages Sefaria links to each daf line, with their text. They ground
 * aggadata.parallels, so the model judges real passages instead of recalling
 * refs. A daf with none caches []; a fetch FAILURE returns [] WITHOUT caching.
 */
export async function getParallelCandidatesCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
): Promise<ParallelCandidate[]> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return [];
  const key = keyForParallelCandidates(tractate, page);
  const hit = await readCache<ParallelCandidate[]>(cache, key, parallelCandidates);
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchParallelCandidates(tractate, page);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

/**
 * Read-only: this daf's cached Talmud parallels — the ARRAY if computed (even
 * `[]` = computed and genuinely none), or `null` if NEVER computed (no KV key).
 * That distinction drives the spine's "not computed yet" indicator. NEVER
 * fetches — the spine sweep reads across a whole tractate and must not fan out
 * network calls (same contract as readCachedBridge / readCachedCrossFlow).
 */
export async function readCachedTalmudParallels(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
): Promise<TalmudParallel[] | null> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return [];
  return (
    (await readCache<TalmudParallel[]>(
      cache,
      keyForTalmudParallels(tractate, page),
      talmudParallels,
    )) ?? null
  );
}

export async function getSaCommentaryCached(
  cache: KVNamespace | undefined,
  saRef: string,
): Promise<SaCommentaryBundle> {
  // Cache key: replace slashes/spaces with canonical underscores so it's KV-safe.
  const safeKey = saRef.replace(/[^A-Za-z0-9._:,-]+/g, '_');
  const key = keyForSaCommentary(safeKey);
  const hit = await readCache<SaCommentaryBundle>(cache, key, saCommentaryBundle);
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchSaCommentary(saRef);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return {};
  }
}

export async function getDafTanakhLinksCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<DafTanakhLink[]> {
  if (isYerushalmiTractate(tractate)) return [];
  const key = keyForDafTanakh(tractate, page);
  const hit = await readCache<DafTanakhLink[]>(cache, key, dafTanakhLinks);
  track?.onCache?.(hit ? 'hit' : 'miss');
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchDafTanakhLinks(tractate, page);
    await writeCache(cache, key, data);
    return data;
  } catch {
    return [];
  }
}

export async function getPasukCommentaryCached(
  cache: KVNamespace | undefined,
  verseRef: string,
): Promise<PasukCommentaryBundle> {
  const safeKey = verseRef.replace(/[^A-Za-z0-9._:,-]+/g, '_');
  const key = keyForPasukCommentary(safeKey);
  const hit = await readCache<PasukCommentaryBundle>(cache, key, pasukCommentaryBundle);
  if (hit) return hit;
  try {
    const data = await sefariaAPI.fetchPasukCommentaries(verseRef);
    if (cache) {
      await cache.put(key, JSON.stringify(data), { expirationTtl: 60 * 60 * 24 * 365 });
    }
    return data;
  } catch {
    return { commentaries: {} };
  }
}

/**
 * Sefaria v3 parallel Hebrew + English segments for a daf. Each array index
 * is one logical block (usually one Mishnah or Gemara clause). Migrated out
 * of src/worker/index.ts so the warm-cron Sefaria phase can prefill these
 * across the whole shas without re-implementing the upstream fetch.
 */
/**
 * Structured dafyomi.co.il study content for a daf (both amudim, all content
 * types present), produced offline by scripts/scrape-dafyomi.mjs and committed
 * to static/dafyomi/<Tractate>/<daf>.json. Read at runtime through the ASSETS
 * binding (NOT bundled into the worker), then memoized in KV.
 *
 * `page` may be "76a" or "76b" — both resolve to the same daf file (76).
 * A daf that hasn't been scraped is negative-cached (1h) and returns null, so
 * the route 404s rather than fabricating content.
 */
export interface DafyomiFetchOpts {
  /** Incoming request origin, used as a dev-mode fallback when the ASSETS
   *  binding (which serves the built dist/client dir) hasn't been built yet —
   *  Vite serves static/ at the public path in dev, so a same-origin fetch
   *  resolves there. In prod the ASSETS binding handles it on the first try. */
  assetOrigin?: string;
  /** Skip the read-cache (incl. negative cache) and re-resolve from assets. */
  refresh?: boolean;
  /** When the daf isn't in the committed static corpus, fetch + parse it live
   *  from dafyomi.co.il (then memoize). Defaults off; callers opt in. */
  allowLive?: boolean;
  track?: CacheTrack;
}

export async function getDafyomiContentCached(
  cache: KVNamespace | undefined,
  assets: Fetcher,
  tractate: string,
  page: string,
  opts: DafyomiFetchOpts = {},
): Promise<DafyomiDaf | null> {
  // Sefaria's links and dafyomi.co.il are read by Bavli page; a Yerushalmi page has none of these.
  if (isYerushalmiTractate(tractate)) return null;
  const { assetOrigin, refresh, allowLive, track } = opts;
  const m = page.match(/^(\d+)/);
  if (!m) return null;
  const daf = m[1];
  const key = keyForDafyomi(tractate, daf);
  if (!refresh) {
    const hit = await readCache<DafyomiDaf | FailedMarker>(cache, key, orFailed(dafyomiDaf));
    track?.onCache?.(hit ? 'hit' : 'miss');
    if (hit) return '__failed' in hit ? null : hit;
  } else {
    track?.onCache?.('miss');
  }

  const path = `/dafyomi/${encodeURIComponent(tractate)}/${daf}.json`;
  try {
    // A committed corpus file is real JSON. NOTE: the production ASSETS binding
    // serves the SPA index.html with status 200 for a missing path (so res.ok
    // is true even on a miss) — only accept a body that's actually our JSON,
    // otherwise treat it as "not in the corpus" and fall through to live.
    let corpus = await readJsonAsset(assets.fetch(new Request(`https://assets.local${path}`)));
    if (!corpus && assetOrigin) corpus = await readJsonAsset(fetch(`${assetOrigin}${path}`));
    if (corpus) {
      // dafyomi.co.il study content for a daf never changes — cache it forever,
      // like the HebrewBooks daf HTML (ttl=null), not the 30-day Sefaria default.
      await writeCache(cache, key, corpus, null);
      return corpus;
    }
    // Not in the committed corpus — fetch + parse live (then memoize) so every
    // daf works, not just the pre-scraped ones. Same never-expire policy.
    if (allowLive) {
      const live = await scrapeDafyomiLive(tractate, parseInt(daf, 10));
      if (live) {
        await writeCache(cache, key, live, null);
        return live;
      }
    }
    await writeCache(cache, key, { __failed: true } satisfies FailedMarker, TTL_NEGATIVE);
    return null;
  } catch (err) {
    console.warn(`[source-cache] dafyomi read failed for ${tractate} ${daf}:`, err);
    await writeCache(cache, key, { __failed: true } satisfies FailedMarker, TTL_NEGATIVE);
    return null;
  }
}

/** Read a response as DafyomiDaf JSON, or null if it isn't (e.g. a 404, or the
 *  SPA index.html that asset servers return for missing paths). */
async function readJsonAsset(p: Promise<Response>): Promise<DafyomiDaf | null> {
  try {
    const res = await p;
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trimStart().startsWith('{')) return null; // HTML / SPA fallback
    return JSON.parse(text) as DafyomiDaf;
  } catch {
    return null;
  }
}

export async function getSefariaSegmentsCached(
  cache: KVNamespace | undefined,
  tractate: string,
  page: string,
  track?: CacheTrack,
): Promise<SefariaSegments | null> {
  if (isYerushalmiTractate(tractate)) {
    const y = await getYerushalmiPageCached(cache, tractate, page);
    track?.onCache?.(y ? 'hit' : 'miss');
    return y ? yerushalmiSegments(y) : null;
  }
  const cacheKey = keyForSefariaSegments(tractate, page);
  if (cache) {
    const cached = parseJSONAs<SefariaSegments>(
      await cache.get(cacheKey),
      sefariaSegmentsShape,
      cacheKey,
    );
    track?.onCache?.(cached !== undefined ? 'hit' : 'miss');
    if (cached !== undefined) return cached;
  } else {
    track?.onCache?.('miss');
  }
  try {
    const ref = `${tractate}.${page}`;
    const url = `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref)}?version=hebrew&version=english`;
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      versions?: Array<{ actualLanguage?: string; language?: string; text?: unknown }>;
    };
    const vs = j.versions ?? [];
    const pick = (lang: string): string[] => {
      const v = vs.find((x) => (x.actualLanguage ?? x.language) === lang);
      if (!v || !Array.isArray(v.text)) return [];
      return (v.text as unknown[]).map((t) => (typeof t === 'string' ? t : String(t ?? '')));
    };
    const out: SefariaSegments = { he: pick('he'), en: pick('en') };
    const n = Math.min(out.he.length, out.en.length);
    out.he = out.he.slice(0, n);
    out.en = out.en.slice(0, n);
    if (cache && n > 0) {
      await cache.put(cacheKey, JSON.stringify(out), { expirationTtl: TTL_30_DAYS });
    }
    return n > 0 ? out : null;
  } catch {
    return null;
  }
}
