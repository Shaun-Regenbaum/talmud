/**
 * How Tanach turns a saved note into the text on screen. The rules are the ones
 * the Talmud reader uses (@corpus/core/text/prose); this file only hands them
 * the words to look for: Tanach's own names and standing words (tanachNames.ts),
 * and the portion's terms when there are some. Verses, commentaries and Hebrew
 * notes stay as saved.
 *
 * Use `noteText` and `noteIn` for a paragraph someone reads. Use `proseText` and
 * `proseIn` for a title, a button or a map label, where "משה (Moses)" would not
 * fit.
 */
import type { ContentLang } from '@corpus/core/cache/lang';
import { buildProseList, formatProse, type ProseList } from '@corpus/core/text/prose';
import { type ParshaTerm, sanitizeParshaTerms } from './parsha';
import { tanachItems } from './tanachNames';

type PerLang = Partial<Record<ContentLang, ProseList>>;
const lists = { label: new WeakMap<object, PerLang>(), note: new WeakMap<object, PerLang>() };
const NO_TERMS: readonly ParshaTerm[] = [];

function listFor(
  terms: readonly ParshaTerm[],
  lang: ContentLang,
  use: keyof typeof lists,
): ProseList | null {
  if (lang === 'he' || (!terms.length && use === 'label')) return null;
  const key = terms.length ? terms : NO_TERMS;
  let perLang = lists[use].get(key);
  if (!perLang) {
    perLang = {};
    lists[use].set(key, perLang);
  }
  let list = perLang[lang];
  if (!list) {
    list = buildProseList(lang, {
      // Meanings like "blessing" are ordinary words, so they match only right
      // beside their own Hebrew.
      items: [
        ...sanitizeParshaTerms(terms).map(({ en, he }) => ({
          local: en,
          he,
          kind: 'term' as const,
          requireGloss: true,
        })),
        ...(use === 'note' ? tanachItems(lang) : []),
      ],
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
  return formatProse(text, { lang: language, list: listFor(terms, language, 'label') });
}

/** A paragraph of a note: names and standing words get their Hebrew. */
export function noteText(
  text: string,
  language: ContentLang,
  terms: readonly ParshaTerm[] = [],
): string {
  return formatProse(text, { lang: language, list: listFor(terms, language, 'note') });
}

/** The language a note is really shown in: the reader's, or the other one when
 *  that is missing. */
function shownIn(language: ContentLang, en: string, he: string): ContentLang {
  if (language === 'he') return he ? 'he' : 'en';
  return en ? language : 'he';
}

/** `noteText` in the reader's language, or in the other one when it is missing. */
export function noteIn(
  language: ContentLang,
  en: string,
  he: string,
  terms: readonly ParshaTerm[] = [],
): string {
  const shown = shownIn(language, en, he);
  return noteText(shown === 'he' ? he : en, shown, terms);
}

/** The note in the reader's language, or in the other one when it is missing.
 *  Formatting follows the language actually shown. */
export function proseIn(
  language: ContentLang,
  en: string,
  he: string,
  terms: readonly ParshaTerm[] = [],
): string {
  const shown = shownIn(language, en, he);
  return proseText(shown === 'he' ? he : en, shown, terms);
}
