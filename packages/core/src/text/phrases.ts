/**
 * Words and phrases of a mixed Hebrew/Latin paragraph. Every rule that looks
 * for a name or a term reads the text through here, so "the same word" means
 * one thing: the same fold (languages.ts for Latin letters, heKey for Hebrew).
 */
import type { ProseLanguage } from './languages';

export const HE_LETTER = /[א-ת\uFB1D-\uFB4F]/;
export const NIKUD = /[֑-ׇ]/g;

/** ר׳ before a name is short for רבי. */
export const fullTitle = (he: string): string => he.replace(/(^|\s)ר['׳’](?=\s|$)/g, '$1רבי');

/** Identity of a Hebrew phrase: no nikud, geresh or quote marks, single
 *  spaces, and רבי in full. "רַבִּי יוֹחָנָן" and "ר׳ יוחנן" are one key. */
export function heKey(s: string): string {
  return fullTitle(s.replace(NIKUD, ''))
    .replace(/["'׳״‘’“”]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Hebrew letters and no Latin letters or digits. */
export const isHebrewOnly = (s: string): boolean =>
  HE_LETTER.test(s) && !/[A-Za-z0-9\u0400-\u04FF]/.test(s);

export interface Word {
  start: number;
  end: number;
  he: boolean;
  /** The word folded: two spellings of one word have one key. */
  key: string;
  /** What stands before it: ' ' space, '-' hyphen, '.' an initial's full stop,
   *  or '' when anything else does, which no phrase may cross. */
  gap: ' ' | '-' | '.' | '';
}

/** Words that join the parts of one name, folded: ben, bar, brei, bereih. */
export const NAME_LINKS: ReadonlySet<string> = new Set([
  'ben',
  'bar',
  'b',
  'ibn',
  'bat',
  'bre',
  'bere',
]);

export const startsUpper = (text: string, w: Word): boolean =>
  /^(?:d['’])?\p{Lu}/u.test(text.slice(w.start, w.end));

const HE = '\\u05D0-\\u05EA\\uFB1D-\\uFB4F';
const HE_MARK = '\\u0591-\\u05C7';
// A Hebrew word keeps its inner quote marks (רש"י) and a closing geresh (ר׳);
// an ASCII apostrophe counts as a geresh only when more Hebrew follows (ר' מאיר).
const WORD = new RegExp(
  `[${HE}][${HE}${HE_MARK}]*(?:["'׳״‘’“”]+[${HE}][${HE}${HE_MARK}]*)*(?:׳|['’](?=\\s+[${HE}]))?` +
    `|(?:(?![\\u0590-\\u05FF\\uFB1D-\\uFB4F])[\\p{L}\\p{M}\\p{N}])+(?:['’ʼʿʾ](?!s(?![\\p{L}\\p{M}]))(?:(?![\\u0590-\\u05FF\\uFB1D-\\uFB4F])[\\p{L}\\p{M}\\p{N}])+)*`,
  'gu',
);

function gapOf(between: string, before: string): Word['gap'] {
  if (/^[^\S\n]+$/.test(between) || /^\n[^\S\n]*$/.test(between)) return ' ';
  if (between === '-') return '-';
  // "R. Acha", "b. Zakkai": the full stop of a one-letter word.
  if (/^\.\s*$/.test(between) && before.length === 1) return '.';
  return '';
}

export function wordsOf(text: string, language: ProseLanguage): Word[] {
  const out: Word[] = [];
  for (const m of text.matchAll(WORD)) {
    let start = m.index;
    let raw = m[0];
    const end = start + raw.length;
    const he = HE_LETTER.test(raw);
    const glued = he ? undefined : language.elision && raw.match(language.elision)?.[0];
    if (glued) {
      start += glued.length;
      raw = raw.slice(glued.length);
    }
    const prev = out[out.length - 1];
    out.push({
      start,
      end,
      he,
      key: he ? heKey(raw) : language.fold(raw),
      gap:
        prev && prev.he === he
          ? gapOf(text.slice(prev.end, m.index), text.slice(prev.start, prev.end))
          : '',
    });
  }
  return out;
}

/** The identity of a phrase, built from its words and the gaps between them. */
export function phraseKey(list: readonly Word[]): string {
  return list.map((w, i) => (i === 0 ? w.key : `${w.gap}${w.key}`)).join('');
}

/** Both sides of a comparison go through here: a phrase from a list. */
export const keyOf = (phrase: string, language: ProseLanguage): string =>
  phraseKey(wordsOf(phrase, language));

export interface Edit {
  at: number;
  del: number;
  ins: string;
}

export function applyEdits(text: string, edits: readonly Edit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.at - a.at)) {
    out = out.slice(0, e.at) + e.ins + out.slice(e.at + e.del);
  }
  return out;
}

/** Phrases to find in finished prose, for links and hints. */
export interface PhraseIndex<T> {
  get(key: string): T | undefined;
  longest: number;
}

export function indexPhrases<T>(
  entries: Iterable<readonly [string, T]>,
  language: ProseLanguage,
): PhraseIndex<T> {
  const map = new Map<string, T>();
  let longest = 0;
  for (const [phrase, value] of entries) {
    const list = wordsOf(phrase, language);
    const key = phraseKey(list);
    // The first owner of a phrase keeps it.
    if (key.length < 2 || map.has(key)) continue;
    map.set(key, value);
    longest = Math.max(longest, list.length);
  }
  return { get: (key) => map.get(key), longest };
}

export interface PhrasePart<T> {
  text: string;
  /** Set when this part is one of the phrases. */
  match?: T;
}

/** Cut text into plain parts and known phrases, longest phrase first. Joined
 *  back together, the parts are the text. */
export function splitPhrases<T>(
  text: string,
  index: PhraseIndex<T>,
  language: ProseLanguage,
): PhrasePart<T>[] {
  if (!text) return [];
  const out: PhrasePart<T>[] = [];
  const words = index.longest ? wordsOf(text, language) : [];
  let from = 0;
  for (let i = 0; i < words.length; ) {
    let n = 1;
    while (n < index.longest && words[i + n]?.gap) n++;
    let match: T | undefined;
    for (; n >= 1; n--) {
      match = index.get(phraseKey(words.slice(i, i + n)));
      if (match !== undefined) break;
    }
    if (match === undefined) {
      i++;
      continue;
    }
    if (words[i].start > from) out.push({ text: text.slice(from, words[i].start) });
    from = words[i + n - 1].end;
    out.push({ text: text.slice(words[i].start, from), match });
    i += n;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}
