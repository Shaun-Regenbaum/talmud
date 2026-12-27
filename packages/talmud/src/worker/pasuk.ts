/**
 * One Tanach verse (Hebrew + English) from Sefaria, KV-cached under the
 * `pasuk:` key family for a year. The single fetch path behind GET /api/pasuk,
 * the pesukim prompt injection (`{{pasuk_he}}`), and the pesukim study view —
 * previously three copies of the same cache-then-Sefaria dance.
 */

import { z } from 'zod';
import { type DafTanakhLink, type PasukCommentaryBundle, sefariaAPI } from '../lib/sefref';
import { keyForPasuk } from './cache-keys';
import { kvGetJSONAs } from './kv-json';
import { getPasukCommentaryCached } from './source-cache';

/** What a cached verse must carry to be servable: the ref it is for and the two
 *  text sides. The neighbour refs are derived and may legitimately be absent. */
const pasukDetailShape = z.looseObject({
  ref: z.string(),
  he: z.string(),
  en: z.string(),
});

export interface PasukDetail {
  /** Canonical Sefaria ref, e.g. "Proverbs 3:12". */
  ref: string;
  heRef: string | null;
  he: string;
  en: string;
  prevRef: string | null;
  nextRef: string | null;
  book: string | null;
}

// Sefaria returns HTML-ish text (entities, <i> / <b> / <span> tags) and
// editorial marks like {פ} / {ס} inside the Hebrew. Decode the entities, drop
// the editorial marks, and collapse whitespace so callers get clean
// nikud-bearing text.
export function cleanVerseText(s: string): string {
  if (!s) return '';
  return s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&thinsp;/gi, ' ')
    .replace(/&ensp;/gi, ' ')
    .replace(/&emsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\{[פסש]\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The KV key for a ref (sanitized the same way on every path). */
export function pasukCacheKey(ref: string): string {
  return keyForPasuk(ref.replace(/[^A-Za-z0-9 .:-]/g, '_'));
}

/**
 * Sefaria's response.prev/next is chapter-level for many books; we want
 * verse-level stepping, so parse the canonical ref into (book, chapter, verse)
 * and step ±1. Chapter boundaries fall through to a 404 on the next fetch.
 */
function neighbours(canonical: string): { prevRef: string | null; nextRef: string | null } {
  const m = canonical.match(/^(.+?)\s+(\d+):(\d+)$/);
  if (!m) return { prevRef: null, nextRef: null };
  const [, book, chap, verseStr] = m;
  const verse = parseInt(verseStr, 10);
  return {
    prevRef: verse > 1 ? `${book} ${chap}:${verse - 1}` : null,
    nextRef: `${book} ${chap}:${verse + 1}`,
  };
}

/**
 * Cache-first verse fetch. Resolves `{ detail, cached }`; throws on a Sefaria
 * failure (callers decide whether that is a 502 or a quiet blank).
 */
export async function fetchPasuk(
  env: { CACHE?: KVNamespace },
  ref: string,
): Promise<{ detail: PasukDetail; cached: boolean }> {
  const cache = env.CACHE;
  const key = pasukCacheKey(ref);
  if (cache) {
    const hit = await kvGetJSONAs<PasukDetail>(cache, key, pasukDetailShape);
    if (hit) return { detail: hit, cached: true };
  }
  const res = await sefariaAPI.getText(ref, { context: 0 });
  const heRaw = Array.isArray(res.he) ? res.he.join(' ') : (res.he ?? '');
  const enRaw = Array.isArray(res.text) ? res.text.join(' ') : (res.text ?? '');
  const canonical = res.ref ?? ref;
  const detail: PasukDetail = {
    ref: canonical,
    heRef: res.heRef ?? null,
    he: cleanVerseText(heRaw),
    en: cleanVerseText(enRaw),
    ...neighbours(canonical),
    book: res.book ?? null,
  };
  if (cache && detail.he) {
    await cache.put(key, JSON.stringify(detail), { expirationTtl: 60 * 60 * 24 * 365 });
  }
  return { detail, cached: false };
}

/** Compact segment-by-segment index of canonical Tanakh verses Sefaria links
 *  to a daf, fed to the `pesukim` mark so explicit citations are not missed and
 *  verseRef strings match Sefaria's exact spelling. */
export function formatTanakhLinksForPrompt(links: DafTanakhLink[]): string {
  if (!links.length) return '(no Sefaria Tanakh links found for this daf)';
  const bySeg = new Map<string, { start: number; end: number; refs: string[] }>();
  for (const l of links) {
    const key = l.segStart === l.segEnd ? `[${l.segStart}]` : `[${l.segStart}-${l.segEnd}]`;
    const bucket = bySeg.get(key) ?? { start: l.segStart, end: l.segEnd, refs: [] };
    if (!bucket.refs.includes(l.ref)) bucket.refs.push(l.ref);
    bySeg.set(key, bucket);
  }
  return [...bySeg.entries()]
    .sort(([, a], [, b]) => a.start - b.start || a.end - b.end)
    .map(([key, b]) => `- Segment ${key}: ${b.refs.join(', ')}`)
    .join('\n');
}

const COMMENTARY_CAP = 600;
const COMMENTARIES_TOTAL_CAP = 2_800;
const TORAH_TEMIMAH_CAP = 1_500;
const TANACH_COMMENTARY_ORDER = [
  'Rashi',
  'Ramban',
  'Ibn Ezra',
  'Rashbam',
  'Radak',
  'Sforno',
  'Metzudat David',
  'Malbim',
  'Or HaChaim',
  'Haamek Davar',
  'Kli Yakar',
  'Metzudat Zion',
  'Chizkuni',
  'Daat Zkenim',
  'Ralbag',
  'Rav Hirsch',
  'Shadal',
  'Gur Aryeh',
] as const;

function capText(s: string | undefined, max: number): string {
  const t = (s ?? '').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export interface PasukPromptContext {
  he: string;
  en: string;
  neighbors: string;
  commentaries: string;
  torahTemimah: string;
}

/**
 * Fetch the focal verse plus its immediate neighboring verses (`prevRef` /
 * `nextRef`), classical Tanach commentaries (Rashi, Ibn Ezra, Radak, Metzudat
 * David, Sforno, Or HaChaim, Ramban), and Torah Temimah — all KV-cached for a
 * year per verse ref. Best-effort: any failed sub-fetch degrades to empty.
 */
export async function fetchPasukPromptContext(
  env: { CACHE?: KVNamespace },
  ref: string,
  opts: { includeCommentaries?: boolean; includeNeighbors?: boolean } = {},
): Promise<PasukPromptContext> {
  const empty: PasukPromptContext = {
    he: '',
    en: '',
    neighbors: '',
    commentaries: '',
    torahTemimah: '',
  };
  if (!ref) return empty;

  const detail = await fetchPasuk(env, ref)
    .then((r) => r.detail)
    .catch(() => null);
  if (!detail) return empty;

  const wantNeighbors = opts.includeNeighbors ?? true;
  const wantCommentaries = opts.includeCommentaries ?? true;

  const [prev, next, comBundle] = await Promise.all([
    wantNeighbors && detail.prevRef
      ? fetchPasuk(env, detail.prevRef)
          .then((r) => r.detail)
          .catch(() => null)
      : Promise.resolve(null),
    wantNeighbors && detail.nextRef
      ? fetchPasuk(env, detail.nextRef)
          .then((r) => r.detail)
          .catch(() => null)
      : Promise.resolve(null),
    wantCommentaries
      ? getPasukCommentaryCached(env.CACHE, detail.ref).catch(
          (): PasukCommentaryBundle => ({ commentaries: {} }),
        )
      : Promise.resolve<PasukCommentaryBundle>({ commentaries: {} }),
  ]);

  const neighborLines: string[] = [];
  if (prev?.he || prev?.en) {
    neighborLines.push(
      `Previous (${prev.ref}): ${[prev.he && `"${prev.he}"`, prev.en && `(${prev.en})`].filter(Boolean).join(' ')}`,
    );
  }
  if (next?.he || next?.en) {
    neighborLines.push(
      `Next (${next.ref}): ${[next.he && `"${next.he}"`, next.en && `(${next.en})`].filter(Boolean).join(' ')}`,
    );
  }

  const comLines: string[] = [];
  let used = 0;
  const orderedBooks = Object.keys(comBundle.commentaries).sort((a, b) => {
    const ia = TANACH_COMMENTARY_ORDER.indexOf(a as (typeof TANACH_COMMENTARY_ORDER)[number]);
    const ib = TANACH_COMMENTARY_ORDER.indexOf(b as (typeof TANACH_COMMENTARY_ORDER)[number]);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  for (const book of orderedBooks) {
    const snip = comBundle.commentaries[book];
    if (!snip) continue;
    const parts = [`[${book}]`];
    if (snip.hebrew) parts.push(`  HE: ${capText(snip.hebrew, COMMENTARY_CAP)}`);
    if (snip.english) parts.push(`  EN: ${capText(snip.english, COMMENTARY_CAP)}`);
    const block = parts.join('\n');
    if (used + block.length > COMMENTARIES_TOTAL_CAP && comLines.length > 0) break;
    comLines.push(block);
    used += block.length + 2;
  }

  const tt = comBundle.torahTemimah;
  const torahTemimah = tt
    ? [
        `[Torah Temimah on ${detail.ref}]`,
        tt.hebrew && `  HE: ${capText(tt.hebrew, TORAH_TEMIMAH_CAP)}`,
        tt.english && `  EN: ${capText(tt.english, TORAH_TEMIMAH_CAP)}`,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return {
    he: detail.he,
    en: detail.en,
    neighbors: neighborLines.join('\n'),
    commentaries: comLines.join('\n\n'),
    torahTemimah,
  };
}
