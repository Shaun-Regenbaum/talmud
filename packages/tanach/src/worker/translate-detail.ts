/**
 * The tap-to-translate breakdown: one saved answer per word (or phrase) per
 * verse per language. Two callers share it, so they can never disagree about
 * where an answer is saved:
 *
 *   - the route, when a reader taps a word;
 *   - `warmVerseWords`, which prepares a verse's words before anyone taps them.
 *     The weekly job runs it over the portion, and a tap runs it over the rest
 *     of the tapped verse.
 *
 * A fresh answer takes 3 to 5 seconds, nearly all of it waiting for the model
 * host. A saved one takes well under one. A word costs about $0.00001 on the
 * cheapest host, so preparing words ahead is the real speed-up; the live call
 * also asks for a quick host instead of the cheapest.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { costSplitUsd } from '@corpus/core/llm/pricing';
import { isBook } from '../lib/books.ts';
import { extractVerseScopes } from '../lib/verseScope.ts';
import { shortHash, type TanachBreakdown } from '../lib/wordBreakdown.ts';
import { analyzeHebrew, type BreakdownContext } from './producers/word-breakdown.ts';
import type { TanachEnv } from './run-ports.ts';
import { recordUsage } from './usage.ts';

const SAVED_FOR_SECONDS = 60 * 60 * 24 * 30;

export interface DetailRequest {
  q: string;
  /** Surrounding text, used only when the verse itself is not known. */
  ctx?: string;
  lang: ContentLang;
  book?: string;
  chapter?: string;
  verse?: number;
}

type WaitUntil = (promise: Promise<unknown>) => void;

function normalizeKeyText(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '')
    .replace(/\u05BE/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Where a breakdown is saved. Vowels and cantillation do not matter; the verse
 *  does, because a word can mean different things in different verses. */
export async function detailKey(req: DetailRequest): Promise<string> {
  const norm = normalizeKeyText(req.q);
  const hasVerseRef =
    !!req.book &&
    isBook(req.book) &&
    /^\d+$/.test(req.chapter ?? '') &&
    Number.isInteger(req.verse) &&
    (req.verse as number) >= 1;
  const scopeTag = hasVerseRef
    ? `${req.book}:${Number(req.chapter)}:${req.verse}`
    : req.ctx
      ? shortHash(normalizeKeyText(req.ctx))
      : 'bare';
  const key = `xlate-detail:v1:${req.lang}:${norm}:${scopeTag}`;
  const bytes = new TextEncoder().encode(key);
  if (bytes.length <= 480) return key;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `xlate-detail:v1:h:${Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function readSaved(cache: KVNamespace, key: string): Promise<TanachBreakdown | null> {
  const saved = await cache.get(key);
  if (saved === null) return null;
  try {
    return JSON.parse(saved) as TanachBreakdown;
  } catch {
    return null; // A damaged entry is a miss; the fresh answer replaces it.
  }
}

/** One verse's Hebrew and English from the saved chapter (no Sefaria call). */
async function savedVerseContext(
  cache: KVNamespace | undefined,
  book: string,
  chapter: string,
  verse: number,
): Promise<BreakdownContext> {
  if (!cache || !isBook(book) || !/^\d+$/.test(chapter) || !Number.isInteger(verse) || verse < 1) {
    return {};
  }
  const ref = `${book} ${chapter}:${verse}`;
  const raw = await cache.get(`chapter:v2:${book}:${Number(chapter)}`);
  if (!raw) return { book, chapter, ref };
  try {
    const parsed = JSON.parse(raw) as { verses?: Array<{ n: number; he?: string; en?: string }> };
    const hit = parsed.verses?.find((v) => v.n === verse);
    if (!hit) return { book, chapter, ref };
    return { book, chapter, ref, verseHe: plainVerse(hit.he), verseEn: plainVerse(hit.en) };
  } catch {
    return { book, chapter, ref };
  }
}

function plainVerse(s?: string): string {
  return (s ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DetailResult {
  breakdown: TanachBreakdown | null;
  cached: boolean;
}

/** A breakdown, from the saved copy or freshly made. Throws what the model call
 *  throws, so the route can tell a paused AI from a failure. */
export async function translateDetail(
  env: TanachEnv,
  waitUntil: WaitUntil,
  req: DetailRequest,
  /** `live` is a reader waiting: use a quick host. Otherwise use the cheapest. */
  mode: 'live' | 'ahead' = 'live',
): Promise<DetailResult> {
  const key = await detailKey(req);
  const saved = await readSaved(env.CACHE, key);
  if (saved) return { breakdown: saved, cached: true };

  const verseCtx = await savedVerseContext(
    env.CACHE,
    req.book ?? '',
    req.chapter ?? '',
    req.verse ?? Number.NaN,
  );
  const result = await analyzeHebrew(env, req.q, req.ctx ?? '', req.lang, verseCtx, mode);
  if (!result.breakdown) return { breakdown: null, cached: false };

  const tokens = { prompt_tokens: result.inTokens, completion_tokens: result.outTokens };
  waitUntil(
    Promise.all([
      env.CACHE.put(key, JSON.stringify(result.breakdown), { expirationTtl: SAVED_FOR_SECONDS }),
      recordUsage(env.CACHE, {
        ts: Date.now(),
        ref: verseCtx.ref ?? normalizeKeyText(req.q).slice(0, 40),
        producer: 'translate-detail',
        model: result.model,
        tokensIn: result.inTokens,
        tokensOut: result.outTokens,
        costUsd: result.costUsd,
        ...costSplitUsd(result.model, tokens),
      }),
    ]),
  );
  return { breakdown: result.breakdown, cached: false };
}

/** Every different word of a verse, exactly as a tap on it would ask for it. */
export function verseWords(verseHtml: string): string[] {
  const words: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; ; i++) {
    const scopes = extractVerseScopes(verseHtml, i);
    if (!scopes) break;
    const norm = normalizeKeyText(scopes.word);
    if (!/[א-ת]/.test(norm) || seen.has(norm)) continue;
    seen.add(norm);
    words.push(scopes.word);
  }
  return words;
}

export interface WarmWordsResult {
  /** Words that now have a saved answer, including those that already did. */
  ready: number;
  /** Words newly paid for. */
  made: number;
  total: number;
}

/**
 * Save an answer for each word of a verse that has none. Stops at the first
 * paused or overloaded AI by throwing, so the weekly job can back off.
 */
export async function warmVerseWords(
  env: TanachEnv,
  waitUntil: WaitUntil,
  verse: { book: string; chapter: number; verse: number; he: string; lang: ContentLang },
  options: { parallel?: number; maxNew?: number } = {},
): Promise<WarmWordsResult> {
  const words = verseWords(verse.he);
  const parallel = options.parallel ?? 4;
  const missing: DetailRequest[] = [];
  const requests = words.map((q) => ({
    q,
    lang: verse.lang,
    book: verse.book,
    chapter: String(verse.chapter),
    verse: verse.verse,
  }));
  const saved = await Promise.all(
    requests.map(async (req) => (await env.CACHE.get(await detailKey(req))) !== null),
  );
  requests.forEach((req, i) => {
    if (!saved[i]) missing.push(req);
  });
  const todo = missing.slice(0, options.maxNew ?? missing.length);
  let made = 0;
  for (let i = 0; i < todo.length; i += parallel) {
    const results = await Promise.all(
      todo.slice(i, i + parallel).map((req) => translateDetail(env, waitUntil, req, 'ahead')),
    );
    made += results.filter((r) => r.breakdown).length;
  }
  return { ready: words.length - missing.length + made, made, total: words.length };
}

/** Most words one tap may prepare. A long verse finishes on the next tap. */
const TAP_WARM_MAX = 24;

/** After a tap on a new word, prepare the rest of its verse. Best effort: a
 *  failure here is never the reader's problem. */
export async function warmTappedVerse(
  env: TanachEnv,
  waitUntil: WaitUntil,
  req: DetailRequest,
): Promise<void> {
  if (!req.book || !req.chapter || !req.verse || !isBook(req.book)) return;
  try {
    const raw = await env.CACHE.get(`chapter:v2:${req.book}:${Number(req.chapter)}`);
    if (!raw) return;
    const { verses } = JSON.parse(raw) as { verses?: Array<{ n: number; he?: string }> };
    const he = verses?.find((v) => v.n === req.verse)?.he;
    if (!he) return;
    // One tap starts this per verse. Later taps on the same verse find it going.
    const marker = `xlate-verse:v1:${req.lang}:${req.book}:${Number(req.chapter)}:${req.verse}`;
    if ((await env.CACHE.get(marker)) !== null) return;
    await env.CACHE.put(marker, '1', { expirationTtl: 60 * 60 });
    await warmVerseWords(
      env,
      waitUntil,
      { book: req.book, chapter: Number(req.chapter), verse: req.verse, he, lang: req.lang },
      { parallel: 6, maxNew: TAP_WARM_MAX },
    );
  } catch (err) {
    console.warn('[translate-detail] could not prepare the rest of the verse:', err);
  }
}
