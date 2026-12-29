/**
 * Is a note written in the language the reader asked for?
 *
 * Every recipe asks for an "en" and a "he" field, and for a French, Spanish,
 * Russian or Italian reader the "en" field is to be written in their language.
 * A model sometimes follows the field's name instead, and Russian readers got
 * "Did you notice?" in English. This tells the two apart without asking anyone:
 * Russian by its alphabet, the others by small words that only one of the two
 * languages has.
 */

import type { ContentLang } from '@corpus/core/cache/lang';

export type TranslatedLang = Exclude<ContentLang, 'en' | 'he'>;

export function isTranslatedLang(lang: string): lang is TranslatedLang {
  return lang === 'fr' || lang === 'es' || lang === 'ru' || lang === 'it';
}

const words = (list: string): ReadonlySet<string> => new Set(list.split(' '));
/** English words that are not words in French, Spanish or Italian. */
const ENGLISH = words(
  'the and of is that his was with from this which they their were has been when who what but not are it he she you',
);
const OWN: Record<Exclude<TranslatedLang, 'ru'>, ReadonlySet<string>> = {
  fr: words('le la les et des est dans une un du que qui de il elle pas pour sur au aux ce cette'),
  es: words('el la los las y que en una un del es de por no con su se lo al como para'),
  it: words('il la che di e un una del è non per con si gli le i della nel al come lo'),
};

/** Too short to judge: a title, or a line that is mostly names. */
const MIN_WORDS = 12;

/** True when a piece of prose is clearly English and was meant to be `lang`. */
export function readsAsEnglish(text: string, lang: TranslatedLang): boolean {
  // Hebrew, and anything quoted in parentheses, says nothing about the prose.
  const prose = text.replace(/\([^()]*\)/g, ' ').replace(/[\u0590-\u05FF]+/g, ' ');
  const found = prose.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (found.length < MIN_WORDS) return false;
  if (lang === 'ru') {
    return found.filter((w) => /[а-яё]/.test(w)).length < found.length / 2;
  }
  const english = found.filter((w) => ENGLISH.has(w)).length;
  const own = found.filter((w) => OWN[lang].has(w)).length;
  return english >= 3 && english > own;
}

/** The fields of a saved note that should be in the reader's language and are
 *  in English instead. Looks inside lists too. */
export function englishFields(parsed: unknown, lang: TranslatedLang, path = ''): string[] {
  if (!parsed || typeof parsed !== 'object') return [];
  return Object.entries(parsed).flatMap(([key, value]) => {
    const at = path ? `${path}.${key}` : key;
    if (typeof value === 'string') {
      const forReader = key === 'en' || key.endsWith('En');
      return forReader && readsAsEnglish(value, lang) ? [at] : [];
    }
    return englishFields(value, lang, at);
  });
}
