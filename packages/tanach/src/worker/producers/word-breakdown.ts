/**
 * Rich single-word and multi-word/sentence translation with shoresh, morpheme,
 * grammar, and word-by-word breakdown for Tanach.
 *
 * Grounded in Sefaria's dictionary (BDB / Klein) for single words and the
 * chapter's Sefaria verse text when available. Every proposed shoresh is
 * validated through `breakdownFromModel` (`rootFitsWord`) before caching or
 * returning to the reader.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { type LLMEnv, runLLM } from '@corpus/core/llm/llm';
import { costUsd } from '@corpus/core/llm/pricing';
import {
  breakdownFromModel,
  type LexiconEntry,
  lexiconNotes,
  plainWord,
  type TanachBreakdown,
  wordBreakdownEligible,
} from '../../lib/wordBreakdown.ts';

export interface WordBreakdownResult {
  breakdown: TanachBreakdown | null;
  model: string;
  costUsd: number | null;
  inTokens: number;
  outTokens: number;
}

const TARGET_LABEL: Record<ContentLang, string> = {
  en: 'plain English',
  he: 'clear modern Hebrew (עברית מודרנית)',
  fr: 'clear, natural French',
  es: 'clear, natural Spanish',
  ru: 'clear, natural Russian',
  it: 'clear, natural Italian',
};

function singleWordSystem(lang: ContentLang): string {
  const target = TARGET_LABEL[lang];
  return `You explain one Biblical Hebrew or Biblical Aramaic word from Tanach for a student who tapped it. Reply with ONE JSON object and nothing else:

{
  "translation": string,
  "root": null | string,
  "root_meaning": null | string,
  "lemma": null | string,
  "grammar": null | string,
  "language": "Hebrew" | "Aramaic" | "Hebrew or Aramaic",
  "origin": null | "Egyptian" | "Persian" | "Akkadian" | "Sumerian" | "Greek" | "Latin" | "Arabic",
  "origin_word": null | string,
  "kind": "word" | "name",
  "parts": [{ "he": string, "role": "prefix" | "root" | "suffix", "gloss": string }]
}

Write all reader-facing prose ("translation", "root_meaning", "grammar", and every "parts[].gloss") in ${target}.
- translation: concise meaning of the word in this exact verse context.
- root: the shoresh as bare Hebrew letters (3 or 4 letters, no vowels, dots, or spaces). Strip prefixes (ו/ה/ב/כ/ל/מ/ש and verb prefixes) and suffixes first. Give the true dictionary root even when a weak letter or initial נ dropped out (וַיֵּלֶךְ -> הלך, וַיַּךְ -> נכה, לְהַצִּילָם -> נצל, וַיָּשָׁב -> שוב). Use null for proper names, borrowed words, particles, pronouns, or if unsure. Never guess.
- root_meaning: short core meaning of the shoresh (2-5 words) when root is set, else null.
- lemma: the base Hebrew dictionary form (pointed if standard, e.g. אָמַר, הָלַךְ, בֵּן) when helpful, else null.
- grammar: compact plain-language form separated by " · " (for verbs: part of speech, binyan, tense/aspect including vav-conversive when present, person/gender/number; for nouns: part of speech, gender/number, construct state when in smichut). Use plain words in ${target}, not cryptic abbreviations.
- language: "Aramaic" for Biblical Aramaic passages (Daniel, Ezra, Jeremiah 10:11, etc.), otherwise "Hebrew".
- origin / origin_word: only for a clear loanword from outside Hebrew/Aramaic (e.g. Egyptian, Persian, Akkadian); otherwise null.
- kind: "name" for a person, nation, or place name, else "word".
- parts: break the word into its right-to-left building blocks (prefixes, root, suffixes) when the word has prefixes, suffixes, or a verb pattern worth showing. Keep each gloss to 1-3 words. Use [] for bare uninflected words or proper names.`;
}

function phraseSystem(lang: ContentLang): string {
  const target = TARGET_LABEL[lang];
  return `You translate a Biblical Hebrew or Biblical Aramaic phrase, clause, or verse from Tanach and give a concise word-by-word breakdown. Reply with ONE JSON object and nothing else:

{
  "translation": string,
  "words": [{ "he": string, "gloss": string, "root": null | string }]
}

Write "translation" and every "words[].gloss" in ${target}.
- translation: natural, accurate translation of the full Hebrew selection as it functions in this verse. Use the supplied English verse translation (when given) to anchor the local sense, then express it naturally in ${target}.
- words: ordered word-by-word breakdown of the Hebrew selection (up to 18 items). For each item:
  - he: the Hebrew word as written in the selection.
  - gloss: short in-context meaning (1-5 words) in ${target}.
  - root: bare 3- or 4-letter Hebrew shoresh (no vowels or spaces), or null for names, particles, pronouns, or if unsure. Never guess a root.`;
}

/** Sefaria's dictionary lookup for one bare Hebrew/Aramaic word. */
function sefariaWordsUrl(word: string): string {
  return `https://www.sefaria.org/api/words/${encodeURIComponent(word)}?lookup_ref=&never_split=1&always_split=0`;
}

/** Fetch Sefaria BDB/Klein lexicon entries for a word, cached for a year. */
async function getLexiconNotes(word: string, cache: KVNamespace | undefined): Promise<string> {
  const clean = plainWord(word);
  if (!clean) return '';
  const key = `lexicon:v1:${clean}`;
  if (cache) {
    const hit = await cache.get(key);
    if (hit !== null) return hit;
  }
  try {
    const res = await fetch(sefariaWordsUrl(clean), {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return '';
    const entries: unknown = await res.json();
    const notes = Array.isArray(entries) ? lexiconNotes(entries as LexiconEntry[], clean) : '';
    if (cache) {
      await cache.put(key, notes, { expirationTtl: 60 * 60 * 24 * (notes ? 365 : 7) });
    }
    return notes;
  } catch {
    return '';
  }
}

export interface BreakdownContext {
  verseHe?: string;
  verseEn?: string;
  ref?: string;
  book?: string;
  chapter?: string;
}

export async function analyzeHebrew(
  env: LLMEnv & { CACHE?: KVNamespace },
  q: string,
  ctx: string,
  lang: ContentLang = 'en',
  verseCtx: BreakdownContext = {},
  /** `live` is a reader waiting on the answer; `ahead` is preparing it early. */
  mode: 'live' | 'ahead' = 'live',
): Promise<WordBreakdownResult> {
  const isSingleWord = wordBreakdownEligible(q);
  const wordCount = q.split(/[\s\u05BE]+/).filter(Boolean).length;
  const notes = isSingleWord ? await getLexiconNotes(q, env.CACHE) : '';

  const userParts: string[] = [];
  if (verseCtx.ref) userParts.push(`Reference: ${verseCtx.ref}`);
  if (verseCtx.verseHe || verseCtx.verseEn) {
    const lines = [];
    if (verseCtx.verseHe) lines.push(`Hebrew: ${verseCtx.verseHe}`);
    if (verseCtx.verseEn) lines.push(`English (Sefaria): ${verseCtx.verseEn}`);
    userParts.push(`Verse context:\n${lines.join('\n')}`);
  } else if (ctx) {
    userParts.push(`Verse context:\n${ctx}`);
  }
  if (notes) {
    userParts.push(`Dictionary entries (Sefaria BDB/Klein):\n${notes}`);
  }
  userParts.push(`${isSingleWord ? 'Word' : 'Selection'}: ${q}`);

  const maxTokens = isSingleWord ? 480 : Math.min(1800, Math.max(360, wordCount * 75));

  const res = await runLLM(env, {
    messages: [
      { role: 'system', content: isSingleWord ? singleWordSystem(lang) : phraseSystem(lang) },
      { role: 'user', content: userParts.join('\n\n') },
    ],
    max_tokens: maxTokens,
    temperature: isSingleWord ? 0.1 : 0.15,
    thinking: false,
    response_format: { type: 'json_object' },
    // The usual route is the cheapest host. With a reader waiting, ask for the
    // quickest one our price ceiling allows: about 2.0 s a word instead of
    // 2.9 s, for $0.00005 instead of $0.00001 (measured December 2026).
    ...(mode === 'live'
      ? { provider: { sort: 'throughput', allow_fallbacks: true, require_parameters: true } }
      : {}),
    tag: 'tanach:translate-detail',
    attribution: {
      kind: 'translate',
      tractate: verseCtx.book,
      page: verseCtx.chapter,
      lang,
    },
  });

  const breakdown = breakdownFromModel(res.content, q, isSingleWord);
  return {
    breakdown,
    model: res.model,
    costUsd: costUsd(res.model, res.usage),
    inTokens: res.usage?.prompt_tokens ?? 0,
    outTokens: res.usage?.completion_tokens ?? 0,
  };
}
