/**
 * The Tanach corpus registry — the addressable books of the Hebrew Bible, in
 * Sefaria's English ref names (what `getText('Genesis 1')` expects) plus their
 * Hebrew, French, Spanish, Russian, and Italian names. Grouped Torah / Nevi'im / Ketuvim.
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
  /** Russian name, e.g. "Берешит (Бытие)". */
  ru: string;
  /** Italian name, e.g. "Genesi". */
  it: string;
  section: Section;
}

export const SECTION_LABELS: Record<Section, Record<ContentLang, string>> = {
  Torah: { en: 'Torah', he: 'תורה', fr: 'Torah', es: 'Torá', ru: 'Тора', it: 'Torà' },
  "Nevi'im": {
    en: "Nevi'im",
    he: 'נביאים',
    fr: 'Néviim',
    es: 'Neviím',
    ru: 'Невиим (Пророки)',
    it: 'Neviìm',
  },
  Ketuvim: {
    en: 'Ketuvim',
    he: 'כתובים',
    fr: 'Kétouvim',
    es: 'Ketuvim',
    ru: 'Ктувим (Писания)',
    it: 'Ketuvìm',
  },
};

export const BOOKS: TanachBook[] = [
  // Torah
  {
    name: 'Genesis',
    he: 'בְּרֵאשִׁית',
    fr: 'Genèse',
    es: 'Génesis',
    ru: 'Берешит',
    it: 'Genesi',
    section: 'Torah',
  },
  {
    name: 'Exodus',
    he: 'שְׁמוֹת',
    fr: 'Exode',
    es: 'Éxodo',
    ru: 'Шмот',
    it: 'Esodo',
    section: 'Torah',
  },
  {
    name: 'Leviticus',
    he: 'וַיִּקְרָא',
    fr: 'Lévitique',
    es: 'Levítico',
    ru: 'Ваикра',
    it: 'Levitico',
    section: 'Torah',
  },
  {
    name: 'Numbers',
    he: 'בְּמִדְבַּר',
    fr: 'Nombres',
    es: 'Números',
    ru: 'Бемидбар',
    it: 'Numeri',
    section: 'Torah',
  },
  {
    name: 'Deuteronomy',
    he: 'דְּבָרִים',
    fr: 'Deutéronome',
    es: 'Deuteronomio',
    ru: 'Дварим',
    it: 'Deuteronomio',
    section: 'Torah',
  },
  // Nevi'im
  {
    name: 'Joshua',
    he: 'יְהוֹשֻׁעַ',
    fr: 'Josué',
    es: 'Josué',
    ru: 'Йехошуа',
    it: 'Giosuè',
    section: "Nevi'im",
  },
  {
    name: 'Judges',
    he: 'שׁוֹפְטִים',
    fr: 'Juges',
    es: 'Jueces',
    ru: 'Шофтим',
    it: 'Giudici',
    section: "Nevi'im",
  },
  {
    name: 'I Samuel',
    he: 'שְׁמוּאֵל א׳',
    fr: 'I Samuel',
    es: 'I Samuel',
    ru: 'Шмуэль I',
    it: 'I Samuele',
    section: "Nevi'im",
  },
  {
    name: 'II Samuel',
    he: 'שְׁמוּאֵל ב׳',
    fr: 'II Samuel',
    es: 'II Samuel',
    ru: 'Шмуэль II',
    it: 'II Samuele',
    section: "Nevi'im",
  },
  {
    name: 'I Kings',
    he: 'מְלָכִים א׳',
    fr: 'I Rois',
    es: 'I Reyes',
    ru: 'Млахим I',
    it: 'I Re',
    section: "Nevi'im",
  },
  {
    name: 'II Kings',
    he: 'מְלָכִים ב׳',
    fr: 'II Rois',
    es: 'II Reyes',
    ru: 'Млахим II',
    it: 'II Re',
    section: "Nevi'im",
  },
  {
    name: 'Isaiah',
    he: 'יְשַׁעְיָהוּ',
    fr: 'Isaïe',
    es: 'Isaías',
    ru: 'Йешаягу',
    it: 'Isaia',
    section: "Nevi'im",
  },
  {
    name: 'Jeremiah',
    he: 'יִרְמְיָהוּ',
    fr: 'Jérémie',
    es: 'Jeremías',
    ru: 'Ирмеягу',
    it: 'Geremia',
    section: "Nevi'im",
  },
  {
    name: 'Ezekiel',
    he: 'יְחֶזְקֵאל',
    fr: 'Ézéchiel',
    es: 'Ezequiel',
    ru: 'Йехезкель',
    it: 'Ezechiele',
    section: "Nevi'im",
  },
  {
    name: 'Hosea',
    he: 'הוֹשֵׁעַ',
    fr: 'Osée',
    es: 'Oseas',
    ru: 'Ошеа',
    it: 'Osea',
    section: "Nevi'im",
  },
  {
    name: 'Joel',
    he: 'יוֹאֵל',
    fr: 'Joël',
    es: 'Joel',
    ru: 'Йоэль',
    it: 'Gioele',
    section: "Nevi'im",
  },
  {
    name: 'Amos',
    he: 'עָמוֹס',
    fr: 'Amos',
    es: 'Amós',
    ru: 'Амос',
    it: 'Amos',
    section: "Nevi'im",
  },
  {
    name: 'Obadiah',
    he: 'עֹבַדְיָה',
    fr: 'Abdias',
    es: 'Abdías',
    ru: 'Овадья',
    it: 'Abdia',
    section: "Nevi'im",
  },
  {
    name: 'Jonah',
    he: 'יוֹנָה',
    fr: 'Jonas',
    es: 'Jonás',
    ru: 'Йона',
    it: 'Giona',
    section: "Nevi'im",
  },
  {
    name: 'Micah',
    he: 'מִיכָה',
    fr: 'Michée',
    es: 'Miqueas',
    ru: 'Миха',
    it: 'Michea',
    section: "Nevi'im",
  },
  {
    name: 'Nahum',
    he: 'נַחוּם',
    fr: 'Nahoum',
    es: 'Nahúm',
    ru: 'Нахум',
    it: 'Naum',
    section: "Nevi'im",
  },
  {
    name: 'Habakkuk',
    he: 'חֲבַקּוּק',
    fr: 'Habacuc',
    es: 'Habacuc',
    ru: 'Хавакук',
    it: 'Abacuc',
    section: "Nevi'im",
  },
  {
    name: 'Zephaniah',
    he: 'צְפַנְיָה',
    fr: 'Sophonie',
    es: 'Sofonías',
    ru: 'Цфанья',
    it: 'Sofonia',
    section: "Nevi'im",
  },
  {
    name: 'Haggai',
    he: 'חַגַּי',
    fr: 'Aggée',
    es: 'Hageo',
    ru: 'Хагай',
    it: 'Aggeo',
    section: "Nevi'im",
  },
  {
    name: 'Zechariah',
    he: 'זְכַרְיָה',
    fr: 'Zacharie',
    es: 'Zacarías',
    ru: 'Зхарья',
    it: 'Zaccaria',
    section: "Nevi'im",
  },
  {
    name: 'Malachi',
    he: 'מַלְאָכִי',
    fr: 'Malachie',
    es: 'Malaquías',
    ru: 'Малахи',
    it: 'Malachia',
    section: "Nevi'im",
  },
  // Ketuvim
  {
    name: 'Psalms',
    he: 'תְּהִלִּים',
    fr: 'Psaumes',
    es: 'Salmos',
    ru: 'Тегилим',
    it: 'Salmi',
    section: 'Ketuvim',
  },
  {
    name: 'Proverbs',
    he: 'מִשְׁלֵי',
    fr: 'Proverbes',
    es: 'Proverbios',
    ru: 'Мишлей',
    it: 'Proverbi',
    section: 'Ketuvim',
  },
  {
    name: 'Job',
    he: 'אִיּוֹב',
    fr: 'Job',
    es: 'Job',
    ru: 'Иов',
    it: 'Giobbe',
    section: 'Ketuvim',
  },
  {
    name: 'Song of Songs',
    he: 'שִׁיר הַשִּׁירִים',
    fr: 'Cantique des cantiques',
    es: 'Cantar de los Cantares',
    ru: 'Шир ха-Ширим',
    it: 'Cantico dei Cantici',
    section: 'Ketuvim',
  },
  {
    name: 'Ruth',
    he: 'רוּת',
    fr: 'Ruth',
    es: 'Rut',
    ru: 'Рут',
    it: 'Rut',
    section: 'Ketuvim',
  },
  {
    name: 'Lamentations',
    he: 'אֵיכָה',
    fr: 'Lamentations',
    es: 'Lamentaciones',
    ru: 'Эйха',
    it: 'Lamentazioni',
    section: 'Ketuvim',
  },
  {
    name: 'Ecclesiastes',
    he: 'קֹהֶלֶת',
    fr: 'Ecclésiaste',
    es: 'Eclesiastés',
    ru: 'Коэлет',
    it: 'Qoèlet',
    section: 'Ketuvim',
  },
  {
    name: 'Esther',
    he: 'אֶסְתֵּר',
    fr: 'Esther',
    es: 'Ester',
    ru: 'Эстер',
    it: 'Ester',
    section: 'Ketuvim',
  },
  {
    name: 'Daniel',
    he: 'דָּנִיֵּאל',
    fr: 'Daniel',
    es: 'Daniel',
    ru: 'Даниэль',
    it: 'Daniele',
    section: 'Ketuvim',
  },
  {
    name: 'Ezra',
    he: 'עֶזְרָא',
    fr: 'Esdras',
    es: 'Esdras',
    ru: 'Эзра',
    it: 'Esdra',
    section: 'Ketuvim',
  },
  {
    name: 'Nehemiah',
    he: 'נְחֶמְיָה',
    fr: 'Néhémie',
    es: 'Nehemías',
    ru: 'Нехемья',
    it: 'Neemia',
    section: 'Ketuvim',
  },
  {
    name: 'I Chronicles',
    he: 'דִּבְרֵי הַיָּמִים א׳',
    fr: 'I Chroniques',
    es: 'I Crónicas',
    ru: 'Диврей ха-Ямим I',
    it: 'I Cronache',
    section: 'Ketuvim',
  },
  {
    name: 'II Chronicles',
    he: 'דִּבְרֵי הַיָּמִים ב׳',
    fr: 'II Chroniques',
    es: 'II Crónicas',
    ru: 'Диврей ха-Ямим II',
    it: 'II Cronache',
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
