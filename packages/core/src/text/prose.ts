/**
 * The one formatter for generated prose, in both readers and in every language
 * but Hebrew. See docs/prose.md.
 *
 * It is a plain function of the saved text and the page's list, so a paragraph
 * has one final form and it is known before the paragraph is drawn. Nothing
 * here waits, asks a model, or corrects text that is already on screen. Always
 * give it the saved text, never its own output.
 */
import type { ContentLang } from '../cache/lang';
import { dropRepeatedGlosses, type GlossedTerm, type GlossIndex, indexGlosses } from './glosses';
import {
  capitalizeFirst,
  dictionaryHebrew,
  dropEchoes,
  dropStrayParens,
  fixedSpellings,
} from './hebraize';
import { CANONICAL_HEBREW_TERMS } from './hebrewTerms';
import { PROSE_LANGUAGES, type ProseLang, type ProseLanguage, respell } from './languages';
import { hebrewFirst, type ItemIndex, indexItems, type ProseItem } from './mentions';
import { hebrewInsideQuotes, type NamedSage, pagePairs, pairsIn } from './pairs';

export type { GlossedTerm } from './glosses';
export { respell } from './languages';
export type { ProseItem } from './mentions';
export type { NamedSage } from './pairs';

/** What a page tells the formatter: its names and terms, and the meanings its
 *  glossary gives. Build it once, when the page's text arrives. */
export interface ProseList {
  lang: ContentLang;
  items: ItemIndex | null;
  glosses: GlossIndex | null;
}

export interface ProseListInput {
  /** The page's saved prose: a name paired with Hebrew in one paragraph gets
   *  that Hebrew in all of them. */
  texts?: Iterable<string>;
  sages?: readonly NamedSage[];
  /** Names and terms the caller already knows. They win over the rest. */
  items?: readonly ProseItem[];
  glosses?: readonly GlossedTerm[];
}

export function buildProseList(lang: ContentLang, input: ProseListInput): ProseList {
  if (lang === 'he') return { lang, items: null, glosses: null };
  const language = PROSE_LANGUAGES[lang];
  const texts: string[] = [];
  // Only a paragraph with a parenthesis can pair anything.
  for (const t of input.texts ?? []) if (t.includes('(')) texts.push(respell(t, lang));
  const items = [
    ...(input.items ?? []),
    ...pagePairs(
      texts,
      (input.sages ?? []).map((s) => ({ ...s, name: respell(s.name ?? '', lang) })),
      language,
    ),
  ];
  return {
    lang,
    items: items.length ? indexItems(items, language) : null,
    glosses: input.glosses?.length ? indexGlosses(input.glosses, language) : null,
  };
}

/** What every paragraph in a language uses, built once. */
interface Shared {
  items: ItemIndex;
  glosses: GlossIndex;
}
const shared = new Map<ProseLang, Shared>();
function sharedFor(lang: ProseLang, language: ProseLanguage): Shared {
  let s = shared.get(lang);
  if (!s) {
    s = {
      items: indexItems(fixedSpellings(language, lang), language),
      glosses: indexGlosses(
        CANONICAL_HEBREW_TERMS.map((t) => ({
          surfaces: t.en ? [t.hebrew, t.en] : [t.hebrew],
          gloss: t.gloss,
        })),
        language,
      ),
    };
    shared.set(lang, s);
  }
  return s;
}

export interface FormatOptions {
  lang: ContentLang;
  /** The page's list. A list built for another language is ignored. */
  list?: ProseList | null;
  /** Start with a capital letter. */
  capitalize?: boolean;
}

/** Saved prose to the text a reader sees. */
export function formatProse(text: string, options: FormatOptions): string {
  const { lang } = options;
  // Text with no Latin or Cyrillic letters is Hebrew, whichever language was asked for.
  if (!text || lang === 'he' || !/[A-Za-z\u0400-\u04FF]/.test(text)) return text;
  // First mentions start again in each paragraph.
  if (/\n\s*\n/.test(text)) {
    return text
      .split(/(\n\s*\n)/)
      .map((part, i) => (i % 2 ? part : formatProse(part, options)))
      .join('');
  }
  const language = PROSE_LANGUAGES[lang];
  const list = options.list?.lang === lang ? options.list : null;
  const common = sharedFor(lang, language);

  let out = respell(text, lang);
  out = dictionaryHebrew(out, lang);
  out = dropStrayParens(out, language);
  out = dropEchoes(out);
  out = hebrewInsideQuotes(out);
  const own = pairsIn(out, language);
  const indexes = [common.items];
  if (list?.items) indexes.unshift(list.items);
  if (own.length) indexes.unshift(indexItems(own, language));
  out = hebrewFirst(out, indexes, language);
  // The page's own meaning of a term comes before the general one.
  if (list?.glosses) out = dropRepeatedGlosses(out, list.glosses, language);
  out = dropRepeatedGlosses(out, common.glosses, language);
  out = tidyDashes(out, language);
  return options.capitalize ? capitalizeFirst(out) : out;
}

/** Models overuse the long dash. Between numbers it is a range. */
function tidyDashes(text: string, language: ProseLanguage): string {
  return text
    .replace(/(\d+[ab]?)\s*—\s*(\d+[ab]?)/gi, `$1 ${language.to} $2`)
    .replace(/\s*—\s*/g, ', ');
}
