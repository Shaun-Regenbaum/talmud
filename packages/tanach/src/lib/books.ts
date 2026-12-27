/**
 * The Tanach corpus registry — the addressable books of the Hebrew Bible, in
 * Sefaria's English ref names (what `getText('Genesis 1')` expects) plus their
 * Hebrew, French, and Spanish names. Grouped Torah / Nevi'im / Ketuvim.
 *
 * Chapter COUNTS are intentionally omitted: chapter nav is driven by Sefaria's
 * own `next`/`prev` section refs in the text response, so we never hand-maintain
 * (and risk drifting) per-book chapter totals. This list only needs to name the
 * books for the picker and validate an incoming book param.
 *
 * This is the Tanach analogue of the Talmud app's TRACTATE_OPTIONS. In the
 * shared coordinate model a verse maps as book -> tractate, chapter -> page,
 * verse -> seg, so @corpus/core's coordLabel renders "Genesis 1:3" unchanged.
 */

import type { ContentLang } from '@corpus/core/cache/lang';

export type Section = 'Torah' | "Nevi'im" | 'Ketuvim';

export interface TanachBook {
  /** Sefaria English ref name, e.g. "Genesis", "I Samuel". */
  name: string;
  /** Hebrew name, e.g. "בְּרֵאשִׁית". */
  he: string;
  /** French name, e.g. "Genèse". */
  fr: string;
  /** Spanish name, e.g. "Génesis". */
  es: string;
  section: Section;
}

export const SECTION_LABELS: Record<Section, Record<ContentLang, string>> = {
  Torah: { en: 'Torah', he: 'תורה', fr: 'Torah', es: 'Torá' },
  "Nevi'im": { en: "Nevi'im", he: 'נביאים', fr: 'Néviim', es: 'Neviím' },
  Ketuvim: { en: 'Ketuvim', he: 'כתובים', fr: 'Kétouvim', es: 'Ketuvim' },
};

export const BOOKS: TanachBook[] = [
  // Torah
  { name: 'Genesis', he: 'בְּרֵאשִׁית', fr: 'Genèse', es: 'Génesis', section: 'Torah' },
  { name: 'Exodus', he: 'שְׁמוֹת', fr: 'Exode', es: 'Éxodo', section: 'Torah' },
  { name: 'Leviticus', he: 'וַיִּקְרָא', fr: 'Lévitique', es: 'Levítico', section: 'Torah' },
  { name: 'Numbers', he: 'בְּמִדְבַּר', fr: 'Nombres', es: 'Números', section: 'Torah' },
  { name: 'Deuteronomy', he: 'דְּבָרִים', fr: 'Deutéronome', es: 'Deuteronomio', section: 'Torah' },
  // Nevi'im
  { name: 'Joshua', he: 'יְהוֹשֻׁעַ', fr: 'Josué', es: 'Josué', section: "Nevi'im" },
  { name: 'Judges', he: 'שׁוֹפְטִים', fr: 'Juges', es: 'Jueces', section: "Nevi'im" },
  { name: 'I Samuel', he: 'שְׁמוּאֵל א׳', fr: 'I Samuel', es: 'I Samuel', section: "Nevi'im" },
  { name: 'II Samuel', he: 'שְׁמוּאֵל ב׳', fr: 'II Samuel', es: 'II Samuel', section: "Nevi'im" },
  { name: 'I Kings', he: 'מְלָכִים א׳', fr: 'I Rois', es: 'I Reyes', section: "Nevi'im" },
  { name: 'II Kings', he: 'מְלָכִים ב׳', fr: 'II Rois', es: 'II Reyes', section: "Nevi'im" },
  { name: 'Isaiah', he: 'יְשַׁעְיָהוּ', fr: 'Isaïe', es: 'Isaías', section: "Nevi'im" },
  { name: 'Jeremiah', he: 'יִרְמְיָהוּ', fr: 'Jérémie', es: 'Jeremías', section: "Nevi'im" },
  { name: 'Ezekiel', he: 'יְחֶזְקֵאל', fr: 'Ézéchiel', es: 'Ezequiel', section: "Nevi'im" },
  { name: 'Hosea', he: 'הוֹשֵׁעַ', fr: 'Osée', es: 'Oseas', section: "Nevi'im" },
  { name: 'Joel', he: 'יוֹאֵל', fr: 'Joël', es: 'Joel', section: "Nevi'im" },
  { name: 'Amos', he: 'עָמוֹס', fr: 'Amos', es: 'Amós', section: "Nevi'im" },
  { name: 'Obadiah', he: 'עֹבַדְיָה', fr: 'Abdias', es: 'Abdías', section: "Nevi'im" },
  { name: 'Jonah', he: 'יוֹנָה', fr: 'Jonas', es: 'Jonás', section: "Nevi'im" },
  { name: 'Micah', he: 'מִיכָה', fr: 'Michée', es: 'Miqueas', section: "Nevi'im" },
  { name: 'Nahum', he: 'נַחוּם', fr: 'Nahoum', es: 'Nahúm', section: "Nevi'im" },
  { name: 'Habakkuk', he: 'חֲבַקּוּק', fr: 'Habacuc', es: 'Habacuc', section: "Nevi'im" },
  { name: 'Zephaniah', he: 'צְפַנְיָה', fr: 'Sophonie', es: 'Sofonías', section: "Nevi'im" },
  { name: 'Haggai', he: 'חַגַּי', fr: 'Aggée', es: 'Hageo', section: "Nevi'im" },
  { name: 'Zechariah', he: 'זְכַרְיָה', fr: 'Zacharie', es: 'Zacarías', section: "Nevi'im" },
  { name: 'Malachi', he: 'מַלְאָכִי', fr: 'Malachie', es: 'Malaquías', section: "Nevi'im" },
  // Ketuvim
  { name: 'Psalms', he: 'תְּהִלִּים', fr: 'Psaumes', es: 'Salmos', section: 'Ketuvim' },
  { name: 'Proverbs', he: 'מִשְׁלֵי', fr: 'Proverbes', es: 'Proverbios', section: 'Ketuvim' },
  { name: 'Job', he: 'אִיּוֹב', fr: 'Job', es: 'Job', section: 'Ketuvim' },
  {
    name: 'Song of Songs',
    he: 'שִׁיר הַשִּׁירִים',
    fr: 'Cantique des cantiques',
    es: 'Cantar de los Cantares',
    section: 'Ketuvim',
  },
  { name: 'Ruth', he: 'רוּת', fr: 'Ruth', es: 'Rut', section: 'Ketuvim' },
  { name: 'Lamentations', he: 'אֵיכָה', fr: 'Lamentations', es: 'Lamentaciones', section: 'Ketuvim' },
  { name: 'Ecclesiastes', he: 'קֹהֶלֶת', fr: 'Ecclésiaste', es: 'Eclesiastés', section: 'Ketuvim' },
  { name: 'Esther', he: 'אֶסְתֵּר', fr: 'Esther', es: 'Ester', section: 'Ketuvim' },
  { name: 'Daniel', he: 'דָּנִיֵּאל', fr: 'Daniel', es: 'Daniel', section: 'Ketuvim' },
  { name: 'Ezra', he: 'עֶזְרָא', fr: 'Esdras', es: 'Esdras', section: 'Ketuvim' },
  { name: 'Nehemiah', he: 'נְחֶמְיָה', fr: 'Néhémie', es: 'Nehemías', section: 'Ketuvim' },
  {
    name: 'I Chronicles',
    he: 'דִּבְרֵי הַיָּמִים א׳',
    fr: 'I Chroniques',
    es: 'I Crónicas',
    section: 'Ketuvim',
  },
  {
    name: 'II Chronicles',
    he: 'דִּבְרֵי הַיָּמִים ב׳',
    fr: 'II Chroniques',
    es: 'II Crónicas',
    section: 'Ketuvim',
  },
];

const BY_NAME = new Map(BOOKS.map((b) => [b.name, b]));

/** Look up a book by its Sefaria English name. */
export function bookByName(name: string): TanachBook | undefined {
  return BY_NAME.get(name);
}

/** Localized display name of a book in the reader's language. */
export function bookTitle(name: string, lang: ContentLang): string {
  const book = BY_NAME.get(name);
  if (!book) return name;
  return lang === 'en' ? book.name : book[lang];
}

/** Whether `name` is a valid addressable Tanach book. */
export function isBook(name: string): boolean {
  return BY_NAME.has(name);
}

export const SECTIONS: Section[] = ['Torah', "Nevi'im", 'Ketuvim'];

const BOOKS_LONGEST_FIRST = [...BOOKS].sort((a, b) => b.name.length - a.name.length);

/** A reference like "Deuteronomy 14:22-16:17" with the book named in the
 *  reader's language. In Hebrew, numbers are wrapped in a left-to-right isolate
 *  so the verse range keeps its order inside a right-to-left line. Refs that do
 *  not start with a Tanach book (Rashi on ..., Talmud pages) come back unchanged. */
export function localizeRef(ref: string, lang: ContentLang): string {
  if (lang === 'en') return ref;
  const book = BOOKS_LONGEST_FIRST.find((b) => ref === b.name || ref.startsWith(`${b.name} `));
  if (!book) return ref;
  const localized = book[lang];
  const rest = ref.slice(book.name.length).trim();
  if (!rest) return localized;
  return lang === 'he' ? `${localized} ⁦${rest}⁩` : `${localized} ${rest}`;
}
