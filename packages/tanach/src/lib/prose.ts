/**
 * How Tanach turns a saved note into the text on screen. The rules are the ones
 * the Talmud reader uses (@corpus/core/text/prose); this file only hands them
 * the portion's own terms. Verses, commentaries and Hebrew notes stay as saved.
 */
import { buildProseList, formatProse, type ProseList } from '@corpus/core/text/prose';
import { type ParshaTerm, sanitizeParshaTerms } from './parsha';

const lists = new WeakMap<readonly ParshaTerm[], ProseList>();

function listFor(terms: readonly ParshaTerm[]): ProseList | null {
  if (!terms.length) return null;
  let list = lists.get(terms);
  if (!list) {
    list = buildProseList('en', {
      // Meanings like "blessing" are ordinary words, so they match only right
      // beside their own Hebrew.
      items: sanitizeParshaTerms(terms).map(({ en, he }) => ({
        local: en,
        he,
        kind: 'term',
        requireGloss: true,
      })),
    });
    lists.set(terms, list);
  }
  return list;
}

export function proseText(
  text: string,
  language: 'en' | 'he',
  terms: readonly ParshaTerm[] = [],
): string {
  return formatProse(text, { lang: language, list: listFor(terms) });
}

/** The note in the reader's language, or in the other one when it is missing.
 *  Formatting follows the language actually shown. */
export function proseIn(
  language: 'en' | 'he',
  en: string,
  he: string,
  terms: readonly ParshaTerm[] = [],
): string {
  const shown = language === 'he' ? (he ? 'he' : 'en') : en ? 'en' : 'he';
  return proseText(shown === 'he' ? he : en, shown, terms);
}
