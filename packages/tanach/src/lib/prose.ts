/**
 * How Tanach turns a saved note into the text on screen. The rules are the ones
 * the Talmud reader uses (@corpus/core/text/prose); this file only hands them
 * the portion's own terms. Verses, commentaries and Hebrew notes stay as saved.
 */
import type { ContentLang } from '@corpus/core/cache/lang';
import { buildProseList, formatProse, type ProseList } from '@corpus/core/text/prose';
import { type ParshaTerm, sanitizeParshaTerms } from './parsha';

const lists = new WeakMap<readonly ParshaTerm[], Partial<Record<ContentLang, ProseList>>>();

function listFor(terms: readonly ParshaTerm[], lang: ContentLang): ProseList | null {
  if (!terms.length || lang === 'he') return null;
  let perLang = lists.get(terms);
  if (!perLang) {
    perLang = {};
    lists.set(terms, perLang);
  }
  let list = perLang[lang];
  if (!list) {
    list = buildProseList(lang, {
      // Meanings like "blessing" are ordinary words, so they match only right
      // beside their own Hebrew.
      items: sanitizeParshaTerms(terms).map(({ en, he }) => ({
        local: en,
        he,
        kind: 'term',
        requireGloss: true,
      })),
    });
    perLang[lang] = list;
  }
  return list;
}

export function proseText(
  text: string,
  language: ContentLang,
  terms: readonly ParshaTerm[] = [],
): string {
  return formatProse(text, { lang: language, list: listFor(terms, language) });
}

/** The note in the reader's language, or in the other one when it is missing.
 *  Formatting follows the language actually shown. */
export function proseIn(
  language: ContentLang,
  en: string,
  he: string,
  terms: readonly ParshaTerm[] = [],
): string {
  const shown: ContentLang = language === 'he' ? (he ? 'he' : 'en') : en ? language : 'he';
  return proseText(shown === 'he' ? he : en, shown, terms);
}
