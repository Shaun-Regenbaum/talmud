/**
 * Translation fill: give Spanish, French and Hebrew readers a note on every page that
 * already has the English one, by translating the finished English note.
 *
 * Written from scratch, a localized note re-reads the whole daf and its
 * sources (10-45k tokens in). A translation reads only the English note, so it
 * costs about a tenth as much. Measured on 56 real notes (1 Dec 2026): under a
 * cent for all of them on V4.1 Flash.
 *
 * Rules:
 *   - Only EMPTY spots are filled. A localized note that exists is never
 *     touched, whether it was written from scratch or translated before.
 *   - French and Spanish translations are final: they serve like any other note.
 *   - Hebrew translations are STAND-INS (`stand_in: true`). They show at once,
 *     but every "is this note done?" check treats them as missing, so the first
 *     reader who opens the page in Hebrew still gets a note written from the
 *     daf, which replaces the stand-in.
 *   - Only the readable English text is sent to the model. Ids, refs, enum
 *     values, numbers and Hebrew-script text never leave the structure, so a
 *     translation cannot break a note's shape or its anchors on the page.
 *
 * Runs in quiet hours from the generator's cron, one amud in one language per
 * tick (a full amud is ~700 KV operations; the per-invocation cap is 1,000),
 * with a nightly spend cap. Pure orchestration over ports so it is testable.
 */

import { instanceIdOf } from '@corpus/core/cache/keys';
import { isStandIn } from '@corpus/core/store/envelope';

export { isStandIn };

/** Object keys whose string values are data, not prose. They are never translated. */
const PROTECTED_KEYS = new Set([
  'id',
  'iid',
  'slug',
  'ref',
  'refs',
  'sefariaRef',
  'kind',
  'type',
  'status',
  'lang',
  'key',
  'url',
  'tractate',
  'page',
  'generation',
  'region',
  'category',
  'direction',
  'aliases',
  'text',
  'textEn',
  'textHe',
  'nameHe',
  'quote',
  'excerpt',
  'hebrew',
  'cityName',
  'place',
]);

export type FillLang = 'fr' | 'he' | 'es' | 'ru' | 'it';

/** One English note on a daf: its cache key and what produced it. */
export interface NoteRef {
  /** Resolve after the parent mark is ready; its translated title can change the ID. */
  targetKey?: () => Promise<string | null>;
  key: string;
  producerId: string;
  kind: 'mark' | 'enrichment';
}

type FillInstance = {
  startSegIdx?: unknown;
  endSegIdx?: unknown;
  excerpt?: unknown;
  fields?: Record<string, unknown>;
};

/** Translated titles can give the same marked words a different cache ID.
 * Match by ID, or by a unique segment range and identical quoted source words.
 * Ambiguous matches are left for the reader to generate from its own mark. */
export async function matchFillInstances(
  source: FillInstance[],
  localized: FillInstance[],
): Promise<Map<string, string>> {
  const describe = async (instance: FillInstance) => {
    const excerpt = instance.fields?.excerpt ?? instance.excerpt;
    const range =
      typeof instance.startSegIdx === 'number' && typeof instance.endSegIdx === 'number'
        ? [instance.startSegIdx, instance.endSegIdx].join(':')
        : undefined;
    return { id: await instanceIdOf(instance), range, excerpt };
  };
  const from = await Promise.all(source.map(describe));
  const to = await Promise.all(localized.map(describe));
  const matches = new Map<string, string>();
  const candidates = from.map((entry) =>
    to.filter((other) => {
      if (entry.range && other.range && entry.range !== other.range) return false;
      if (entry.excerpt && other.excerpt && entry.excerpt !== other.excerpt) return false;
      if (entry.id === other.id) return true;
      return (
        !!entry.range &&
        entry.range === other.range &&
        typeof entry.excerpt === 'string' &&
        entry.excerpt.trim() !== '' &&
        entry.excerpt === other.excerpt
      );
    }),
  );
  // A target claimed by more than one source, or duplicated under the same key,
  // cannot safely receive a translation.
  const claims = new Map<string, number>();
  for (const group of candidates) {
    for (const { id } of group) claims.set(id, (claims.get(id) ?? 0) + 1);
  }
  for (const [i, group] of candidates.entries()) {
    const sourceId = from[i].id;
    if (
      group.length === 1 &&
      claims.get(group[0].id) === 1 &&
      to.filter((entry) => entry.id === group[0].id).length === 1 &&
      from.filter((entry) => entry.id === sourceId).length === 1
    ) {
      matches.set(sourceId, group[0].id);
    }
  }
  return matches;
}

/** The stored shape we read and write. Only `parsed`/`content` change. */
export interface StoredNote {
  parsed: unknown;
  content?: string;
  stand_in?: boolean;
  [k: string]: unknown;
}

export interface FillPorts {
  /** Every English note on this daf that a reader page shows. */
  listNotes(tractate: string, page: string, lang: FillLang): Promise<NoteRef[]>;
  /** The English entry, or null when missing or junk-shaped. */
  readSource(ref: NoteRef): Promise<StoredNote | null>;
  /** Whether anything is stored at this key (any language, any author). */
  exists(key: string): Promise<boolean>;
  write(key: string, value: StoredNote): Promise<void>;
  /** Last pass over a translated note's wording before it is saved. */
  finishText?<T>(value: T, lang: FillLang): Promise<T>;
  /** Translate a list of strings. Returns null if the model did not return a
   *  list of the same length. */
  translate(
    lang: FillLang,
    items: string[],
    ctx: { tractate: string; page: string; producerId: string },
  ): Promise<{ items: string[] | null; usd: number; model: string }>;
}

/** The key a note has in another language: insert `:fr` / `:he` right after the
 *  version segment, the same place keyForMark / keyForEnrichment put it.
 *  Null for a key that already carries a language. */
export function langKey(enKey: string, lang: FillLang): string | null {
  const m = /^(mark|enrich):([^:]+):([^:]+):(.+)$/.exec(enKey);
  if (!m) return null;
  const rest = m[4];
  if (/^(he|fr|es):/.test(rest)) return null;
  return `${m[1]}:${m[2]}:${m[3]}:${lang}:${rest}`;
}

// Keys whose strings are data even though they read like words. A verseRef or
// sourceRef is looked up on Sefaria ("Exode 25:8" finds nothing); a rabbi's
// name/canonical/rabbiNames and a commentary's work are lookup keys; `voice`
// and `role` are labels the client matches on; `en` is the English gloss by
// definition. Seen live: the pesukim mark's verseRef came back as "Exode 25:8".
const DATA_KEYS = new Set([
  'name',
  'canonical',
  'rabbiNames',
  'genSource',
  'speaker',
  'role',
  'voice',
  'work',
  'works',
  'en',
  'term',
  'computedAt',
  'citationStyle',
]);
const isDataKey = (key: string) =>
  PROTECTED_KEYS.has(key) || DATA_KEYS.has(key) || /Refs?$/.test(key);

/** A string worth translating: has Latin letters and is not an enum-like token
 *  (`amora-bavel-2`, `whole-daf`, `supporting-evidence`). */
function isProse(s: string): boolean {
  if (s.trim().length < 2) return false;
  if (!/[A-Za-z]/.test(s)) return false;
  if (/^[a-z0-9_.:/-]+$/.test(s)) return false;
  if (/^https?:\/\//.test(s)) return false;
  return true;
}

interface Slot {
  path: (string | number)[];
  text: string;
}

/** Every translatable string in a note, with where it lives. */
export function collectProse(value: unknown, _kind: 'mark' | 'enrichment'): Slot[] {
  const out: Slot[] = [];
  const walk = (v: unknown, path: (string | number)[], key: string | null) => {
    if (typeof v === 'string') {
      if (key !== null && isDataKey(key)) return;
      if (isProse(v)) out.push({ path, text: v });
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        walk(x, [...path, i], key);
      });
      return;
    }
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (k.startsWith('_')) continue;
        walk(x, [...path, k], k);
      }
    }
  };
  walk(value, [], null);
  return out;
}

/** A deep copy of `value` with each slot's string replaced. */
export function applyProse(value: unknown, slots: Slot[], texts: string[]): unknown {
  const copy = structuredClone(value);
  slots.forEach((s, i) => {
    let node = copy as Record<string | number, unknown>;
    for (let j = 0; j < s.path.length - 1; j++) {
      node = node[s.path[j]] as Record<string | number, unknown>;
    }
    node[s.path[s.path.length - 1]] = texts[i];
  });
  return copy;
}

/** Split strings into groups of at most `maxChars`, keeping order. */
export function chunkByChars(items: string[], maxChars: number): number[][] {
  const groups: number[][] = [];
  let cur: number[] = [];
  let size = 0;
  items.forEach((s, i) => {
    if (cur.length && size + s.length > maxChars) {
      groups.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(i);
    size += s.length;
  });
  if (cur.length) groups.push(cur);
  return groups;
}

export interface FillResult {
  written: number;
  skippedExisting: number;
  failed: number;
  usd: number;
  /** Storage operations this call used (estimate). */
  ops: number;
  /** Index of the next note to look at when the op budget ran out; null when
   *  the daf is done. */
  resumeAt: number | null;
}

const MAX_CHARS_PER_CALL = 6000;

/**
 * Fill the empty `lang` spots on one daf. `startAt` resumes a daf that ran out
 * of operations last tick. `opBudget` counts storage operations (reads, exists
 * checks, writes); the caller keeps it under the per-invocation cap.
 */
export async function fillDaf(
  ports: FillPorts,
  tractate: string,
  page: string,
  lang: FillLang,
  opts: { startAt?: number; opBudget: number; concurrency?: number; spendLeftUsd: number },
): Promise<FillResult> {
  const notes = await ports.listNotes(tractate, page, lang);
  const res: FillResult = {
    written: 0,
    skippedExisting: 0,
    failed: 0,
    usd: 0,
    ops: 0,
    resumeAt: null,
  };
  let ops = notes.length; // listNotes reads roughly one key per note
  const conc = Math.max(1, opts.concurrency ?? 6);
  let i = opts.startAt ?? 0;

  const one = async (ref: NoteRef) => {
    const target = ref.targetKey ? await ref.targetKey() : langKey(ref.key, lang);
    if (!target) return;
    ops += 1;
    if (await ports.exists(target)) {
      res.skippedExisting += 1;
      return;
    }
    ops += 1;
    const src = await ports.readSource(ref);
    if (!src) return;
    // The reader renders the aggregate and its embedded child notes together.
    const bodies = {
      parsed: src.parsed,
      deps_resolved: src.deps_resolved,
      anchors_resolved: src.anchors_resolved,
    };
    const slots = collectProse(bodies, ref.kind);
    let texts: string[] = [];
    if (slots.length) {
      const all = slots.map((s) => s.text);
      for (const group of chunkByChars(all, MAX_CHARS_PER_CALL)) {
        const r = await ports.translate(
          lang,
          group.map((g) => all[g]),
          { tractate, page, producerId: ref.producerId },
        );
        res.usd += r.usd;
        if (!r.items) {
          res.failed += 1;
          return;
        }
        texts = texts.concat(r.items);
      }
    }
    const plain = applyProse(bodies, slots, texts) as typeof bodies;
    const translated = ports.finishText ? await ports.finishText(plain, lang) : plain;
    // Re-check right before writing: a reader may have generated the real
    // note while we were translating. Never overwrite it.
    ops += 2;
    if (await ports.exists(target)) {
      res.skippedExisting += 1;
      return;
    }
    const out: StoredNote = {
      ...src,
      ...translated,
      content: JSON.stringify(translated.parsed),
      cache_hit: false,
      translated_from: 'en',
      ...(lang === 'he' ? { stand_in: true } : {}),
    };
    // The source's `provenance` describes the English generation; mark this
    // copy as derived from it.
    // The original generation was billed once, under its English key.
    delete out.cost;
    const prov = (src.provenance ?? {}) as Record<string, unknown>;
    out.provenance = { ...prov, authority: 'ai', translatedFrom: ref.key, lang };
    await ports.write(target, out);
    res.written += 1;
  };

  while (i < notes.length) {
    if (ops + conc * 4 > opts.opBudget || res.usd >= opts.spendLeftUsd) {
      res.resumeAt = i;
      res.ops = ops;
      return res;
    }
    // Finish translating marks before resolving a child note's localized title.
    let end = i + 1;
    while (end < notes.length && end < i + conc && notes[end].kind === notes[i].kind) end++;
    const batch = notes.slice(i, end);
    await Promise.all(
      batch.map((n) =>
        one(n).catch(() => {
          res.failed += 1;
        }),
      ),
    );
    i += batch.length;
  }
  res.ops = ops;
  return res;
}

/** The system prompt for a translation call. `directive` is the language rule
 *  block the from-scratch notes already get (FRENCH/HEBREW_OUTPUT_DIRECTIVE). */
export function translatePrompt(lang: FillLang, directive: string): string {
  const quoteRule =
    lang === 'he'
      ? '\n- When the English gives a Hebrew or Aramaic source only in English translation, do not try to rebuild its original wording. Translate the meaning in your own words, without quotation marks.'
      : '';
  return `You translate parts of a finished study note about a page of the Talmud from English.
The input is a JSON object {"items": [...]} holding a list of strings. Return a JSON object {"items": [...]} with exactly the same number of strings, in the same order, each one translated. Return only JSON.
- Keep every Hebrew or Aramaic word, name and quotation exactly as it is.
- Keep source references, numbers and dates as they are.${quoteRule}
${directive}`;
}

// ---------------------------------------------------------------------------
// The cron tick: walk Shas in order, French, Hebrew and Spanish for each amud.
// ---------------------------------------------------------------------------

export interface FillCursor {
  idx: number;
  lang: FillLang;
  startAt: number;
}

export interface TickKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

// Start the expanded walk at the first daf so earlier pages get Russian and Italian too.
export const FILL_CURSOR_KEY = 'translate-fill:v3:cursor';
const LOCK_KEY = 'translate-fill:v1:lock';
export const fillSpendKey = (day: string) => `translate-fill:v1:spend:${day}`;

/** Pure: the next position after finishing `cur`. French, Hebrew, Spanish, Russian, then Italian. */
export function nextCursor(cur: FillCursor): FillCursor {
  if (cur.lang === 'fr') return { idx: cur.idx, lang: 'he', startAt: 0 };
  if (cur.lang === 'he') return { idx: cur.idx, lang: 'es', startAt: 0 };
  if (cur.lang === 'es') return { idx: cur.idx, lang: 'ru', startAt: 0 };
  if (cur.lang === 'ru') return { idx: cur.idx, lang: 'it', startAt: 0 };
  return { idx: cur.idx + 1, lang: 'fr', startAt: 0 };
}

export interface TickSummary {
  ran: boolean;
  reason?: string;
  dafs: number;
  written: number;
  failed: number;
  usd: number;
  cursor: FillCursor;
}

/**
 * One cron tick. Keeps going across amudim until the storage-op budget or the
 * night's spend cap runs out, then saves its place. A short lock stops two
 * overlapping ticks from working the same amud.
 */
export async function translateFillTick(
  fill: FillPorts,
  kv: TickKV,
  amudim: ReadonlyArray<readonly [string, string]>,
  cfg: { nightCapUsd: number; now: Date; opBudget?: number },
): Promise<TickSummary> {
  const day = cfg.now.toISOString().slice(0, 10);
  const raw = await kv.get(FILL_CURSOR_KEY);
  let cursor: FillCursor = { idx: 0, lang: 'fr', startAt: 0 };
  try {
    if (raw) cursor = { ...cursor, ...(JSON.parse(raw) as Partial<FillCursor>) };
  } catch {
    /* start over from the top on a corrupt cursor */
  }
  const summary: TickSummary = { ran: false, dafs: 0, written: 0, failed: 0, usd: 0, cursor };
  if (cursor.idx >= amudim.length) return { ...summary, reason: 'done' };
  if (await kv.get(LOCK_KEY)) return { ...summary, reason: 'locked' };
  const spent = Number((await kv.get(fillSpendKey(day))) ?? '0') || 0;
  if (spent >= cfg.nightCapUsd) return { ...summary, reason: 'night cap reached' };
  await kv.put(LOCK_KEY, '1', { expirationTtl: 600 });

  let opsLeft = cfg.opBudget ?? 850;
  let usd = 0;
  try {
    while (cursor.idx < amudim.length && opsLeft > 60) {
      const [t, p] = amudim[cursor.idx];
      const r = await fillDaf(fill, t, p, cursor.lang, {
        startAt: cursor.startAt,
        opBudget: opsLeft,
        spendLeftUsd: cfg.nightCapUsd - spent - usd,
      });
      opsLeft -= r.ops;
      usd += r.usd;
      summary.written += r.written;
      summary.failed += r.failed;
      summary.dafs += 1;
      if (r.resumeAt !== null) {
        cursor = { ...cursor, startAt: r.resumeAt };
        break;
      }
      cursor = nextCursor(cursor);
      if (spent + usd >= cfg.nightCapUsd) break;
    }
  } finally {
    await kv.put(FILL_CURSOR_KEY, JSON.stringify(cursor));
    if (usd > 0) await kv.put(fillSpendKey(day), String(spent + usd), { expirationTtl: 3 * 86400 });
    await kv.put(LOCK_KEY, '', { expirationTtl: 60 });
  }
  return { ...summary, ran: true, usd, cursor };
}
