/**
 * Text normalization and quote verification for both Hebrew/Aramaic and Latin scripts.
 *
 * Standing rule: precision over recall. Never fabricate or alter source text;
 * verified quotes are always verbatim slices of the supplied segment text.
 */

import type { QuoteValidationStatus } from '../types.ts';

export interface WordToken {
  text: string;
  startChar: number;
  endChar: number;
}

const HEBREW_MARKS = /[\u0591-\u05BD\u05BF-\u05C7]/g;
const HTML_FOOTNOTE =
  /<sup[^>]*class="footnote-marker"[^>]*>.*?<\/sup>\s*<i[^>]*class="footnote"[^>]*>.*?<\/i>/gis;
const HTML_TAG = /<[^>]+>/g;

/** Strip HTML markup (including Sefaria inline footnotes) to clean plain text. */
export function stripHtml(raw: string): string {
  return raw
    .replace(HTML_FOOTNOTE, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(HTML_TAG, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Remove Hebrew nikud and cantillation marks. */
export function stripHebrewMarks(text: string): string {
  return text.normalize('NFD').replace(HEBREW_MARKS, '');
}

/** Standard unambiguous printed Talmud abbreviations expanded during word matching. */
const HEBREW_ABBREVIATIONS: Record<string, readonly string[]> = {
  'א"ל': ['אמר', 'לו'],
  'א"ר': ['אמר', 'רבי'],
  'ק"ו': ['קל', 'וחומר'],
  'הקב"ה': ['הקדוש', 'ברוך', 'הוא'],
  'ת"ר': ['תנו', 'רבנן'],
  'ת"ש': ['תא', 'שמע'],
  'מ"ט': ['מאי', 'טעמא'],
};

/** Split text into word tokens with exact character offsets into the original string. */
export function tokenizeWords(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    const startChar = match.index ?? 0;
    tokens.push({
      text: match[0],
      startChar,
      endChar: startChar + match[0].length,
    });
  }
  return tokens;
}

/** Normalize one surface word into one or more canonical comparable tokens. */
export function normalizeWordTokens(word: string): string[] {
  const plain = stripHebrewMarks(word)
    .replace(/[״”‟]/g, '"')
    .replace(/[׳’‘]/g, "'")
    .replace(/^[.,:;!?()[\]{}<>«»—–-]+|[.,:;!?()[\]{}<>«»—–-]+$/g, '');

  const abbrev = HEBREW_ABBREVIATIONS[plain];
  if (abbrev) return [...abbrev];

  // Keep Hebrew letters, Latin letters, digits, and internal apostrophes.
  const cleaned = plain
    .toLowerCase()
    .replace(/[^\u05D0-\u05EAa-z0-9']/g, '')
    .replace(/^'+|'+$/g, '');

  return cleaned ? [cleaned] : [];
}

/** Normalize an entire string to space-joined canonical tokens. */
export function normalizeText(text: string): string {
  return text.split(/\s+/).flatMap(normalizeWordTokens).filter(Boolean).join(' ');
}

export interface VerifiedQuoteResult {
  status: QuoteValidationStatus;
  quote: string;
  charRange: [number, number];
  wordRange: [number, number] | null;
}

function wordRangeForCharSpan(
  words: WordToken[],
  charStart: number,
  charEnd: number,
): [number, number] | null {
  let first = -1;
  let last = -1;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.endChar > charStart && w.startChar < charEnd) {
      if (first < 0) first = i;
      last = i;
    }
  }
  return first >= 0 ? [first, last + 1] : null;
}

/**
 * Verify that `quote` genuinely occurs in `segmentText` and return the exact verbatim
 * slice from `segmentText` along with character and word ranges.
 *
 * When a quote appears more than once in the segment, returns null unless
 * `preferWordIndex` breaks the tie cleanly, preserving precision over recall.
 */
export function verifyQuoteInSegment(
  segmentText: string,
  quote: string,
  options?: { preferWordIndex?: number },
): VerifiedQuoteResult | null {
  const trimmed = quote.trim();
  if (!trimmed || !segmentText.trim()) return null;

  const words = tokenizeWords(segmentText);

  // 1. Normalized complete-word scan first so case/nikud variants cannot hide a duplicate occurrence.
  const flat: Array<{ token: string; wordIndex: number }> = [];
  for (let wi = 0; wi < words.length; wi++) {
    for (const tok of normalizeWordTokens(words[wi].text)) {
      flat.push({ token: tok, wordIndex: wi });
    }
  }

  const wanted = trimmed.split(/\s+/).flatMap(normalizeWordTokens).filter(Boolean);
  const wordSpanHits: Array<[number, number]> = [];
  if (wanted.length > 0 && wanted.length <= flat.length) {
    for (let i = 0; i <= flat.length - wanted.length; i++) {
      let allMatch = true;
      for (let j = 0; j < wanted.length; j++) {
        if (flat[i + j].token !== wanted[j]) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
      const startsOnBoundary = i === 0 || flat[i - 1].wordIndex !== flat[i].wordIndex;
      const endsOnBoundary =
        i + wanted.length === flat.length ||
        flat[i + wanted.length - 1].wordIndex !== flat[i + wanted.length].wordIndex;
      if (!startsOnBoundary || !endsOnBoundary) continue;

      wordSpanHits.push([flat[i].wordIndex, flat[i + wanted.length - 1].wordIndex + 1]);
    }
  }

  // 2. Direct NFD-exact substring check when there is no normalized ambiguity.
  if (wordSpanHits.length <= 1) {
    const nfdSeg = segmentText.normalize('NFD');
    const nfdQuote = trimmed.normalize('NFD');
    const exactHits: number[] = [];
    let searchFrom = 0;
    while (searchFrom <= nfdSeg.length - nfdQuote.length) {
      const idx = nfdSeg.indexOf(nfdQuote, searchFrom);
      if (idx < 0) break;
      exactHits.push(idx);
      searchFrom = idx + 1;
    }

    if (exactHits.length === 1) {
      const hit = exactHits[0];
      const [charStart, charEnd] = mapNfdRangeToOriginal(segmentText, hit, hit + nfdQuote.length);
      if (charStart >= 0 && charEnd > charStart) {
        return {
          status: 'verified_exact',
          quote: segmentText.slice(charStart, charEnd),
          charRange: [charStart, charEnd],
          wordRange: wordRangeForCharSpan(words, charStart, charEnd),
        };
      }
    }
  }

  if (wordSpanHits.length === 0) return null;

  let chosen: [number, number] | null = null;
  if (wordSpanHits.length === 1) {
    chosen = wordSpanHits[0];
  } else if (options?.preferWordIndex !== undefined) {
    // Only disambiguate if one hit is strictly closer to the expected reading position.
    const sorted = [...wordSpanHits].sort(
      (a, b) =>
        Math.abs(a[0] - options.preferWordIndex!) - Math.abs(b[0] - options.preferWordIndex!),
    );
    const d0 = Math.abs(sorted[0][0] - options.preferWordIndex);
    const d1 = Math.abs(sorted[1][0] - options.preferWordIndex);
    if (d0 < d1) chosen = sorted[0];
  }

  if (!chosen) return null;
  const charStart = words[chosen[0]].startChar;
  const charEnd = words[chosen[1] - 1].endChar;

  return {
    status: 'verified_normalized',
    quote: segmentText.slice(charStart, charEnd),
    charRange: [charStart, charEnd],
    wordRange: chosen,
  };
}

function mapNfdRangeToOriginal(
  original: string,
  nfdStart: number,
  nfdEnd: number,
): [number, number] {
  let acc = 0;
  let origStart = -1;
  let origEnd = -1;
  for (let i = 0; i <= original.length; i++) {
    if (acc === nfdStart && origStart < 0) origStart = i;
    if (acc === nfdEnd) {
      origEnd = i;
      break;
    }
    if (i < original.length) {
      acc += original[i].normalize('NFD').length;
    }
  }
  return [origStart, origEnd];
}
