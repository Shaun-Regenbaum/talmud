/**
 * Study notes for Yerushalmi pages: a staging-only trial on four Berakhot pages.
 * Shared by the worker (generation and checks) and the reader (display).
 */

export type YerushalmiAidId = 'sages' | 'argument';
export const YERUSHALMI_AID_IDS: readonly YerushalmiAidId[] = ['sages', 'argument'];

/** Pages that may generate notes during the trial. Every other page reads only. */
export const YERUSHALMI_AID_TRIAL_PAGES: Readonly<Record<string, readonly string[]>> = {
  Berakhot: ['1a', '1b', '2a', '2b'],
};

export function isYerushalmiAidTrialPage(tractate: string, page: string): boolean {
  return (
    Object.hasOwn(YERUSHALMI_AID_TRIAL_PAGES, tractate) &&
    YERUSHALMI_AID_TRIAL_PAGES[tractate].includes(page)
  );
}

export interface YerushalmiSage {
  name: string;
  nameHe: string;
  /** A generation id from client/generations.ts, or 'unknown'. */
  generation: string;
  /** 'registry': a full name that matched one sage in our list. 'model': the model's estimate. */
  basis: 'registry' | 'model';
  /** Every spelling of this sage that appears word for word in the main text. */
  forms: string[];
}
export interface YerushalmiSagesNote {
  sages: YerushalmiSage[];
  /** Names the model gave that are not in the main text, so were left out. */
  dropped: number;
}

export interface YerushalmiArgumentSection {
  /** Inclusive passage indexes into the page's main-text fragments. */
  start: number;
  end: number;
  title: string;
  titleHe: string;
  summary: string;
  summaryHe: string;
  /** Who speaks in the section, in order: named sages and anonymous moves. */
  voices: string[];
}
export interface YerushalmiArgumentNote {
  summary: string;
  summaryHe: string;
  sections: YerushalmiArgumentSection[];
}

export interface YerushalmiAidResponse<T> {
  tractate: string;
  page: string;
  aid: YerushalmiAidId;
  note: T;
  model: string;
  createdAt: string;
}

/**
 * Normalize Hebrew for exact-word matching: no markup, vowels or cantillation,
 * one kind of quote mark, no other punctuation. The edition prints full vowels
 * ("רִבִּי"), while a model usually returns bare letters ("רבי").
 */
export function normalizeHebrewWords(text: string): string[] {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[־‐-―]/g, ' ')
    .replace(/[֑-ֽֿ-ׇ]/g, '')
    .replace(/[׳‘’`]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/[^א-ת'"\s]/g, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^['"]+/, '').replace(/"+$/, ''))
    .filter((word) => /[א-ת]/.test(word));
}

const ATTACHED_PREFIX = /^[ודלבהכשמ]{1,2}$/;

/**
 * Start indexes where `phrase` occurs as whole consecutive words in `words`.
 * With `prefix`, the first word may carry one or two attached prefix letters
 * ("ורבי" for "רבי"); every other word must match exactly.
 */
export function findPhrase(
  words: readonly string[],
  phrase: string,
  opts: { prefix?: boolean } = {},
): number[] {
  const target = normalizeHebrewWords(phrase);
  if (!target.length) return [];
  const first = (word: string) =>
    word === target[0] ||
    (opts.prefix === true &&
      word.endsWith(target[0]) &&
      ATTACHED_PREFIX.test(word.slice(0, word.length - target[0].length)));
  const hits: number[] = [];
  for (let i = 0; i + target.length <= words.length; i++) {
    if (first(words[i]) && target.every((word, j) => j === 0 || words[i + j] === word))
      hits.push(i);
  }
  return hits;
}
