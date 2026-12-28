/**
 * Instant Tanach navigation & search query parser.
 *
 * Parses:
 *  - Book + chapter + optional verse in English, Hebrew, French, Spanish,
 *    or common abbreviations ("Isaiah 53:5", "2 Kings 18", "Ps 23",
 *    "ישעיהו נג", "תהלים כג:א", "Genèse 1", "Éxodo 12").
 *  - Any of the 54 weekly Torah portions by English or Hebrew name
 *    ("Balak", "Yitro", "Lech Lecha", "שמות", "בלק").
 *  - Prefix matches for live autocomplete suggestions as the user types.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { BOOKS, bookTitle } from './books.ts';

export interface ParshaJump {
  en: string;
  he: string;
  aliases?: readonly string[];
  book: string;
  chapter: number;
  verse: number;
}

export const ALL_PARSHIYOT: readonly ParshaJump[] = [
  {
    en: 'Bereshit',
    he: 'בראשית',
    aliases: ['bereishit', 'bereshis'],
    book: 'Genesis',
    chapter: 1,
    verse: 1,
  },
  { en: 'Noach', he: 'נח', aliases: ['noah'], book: 'Genesis', chapter: 6, verse: 9 },
  {
    en: 'Lech-Lecha',
    he: 'לך לך',
    aliases: ['lech lecha', 'lekh lekha'],
    book: 'Genesis',
    chapter: 12,
    verse: 1,
  },
  { en: 'Vayera', he: 'וירא', aliases: ['vayeira'], book: 'Genesis', chapter: 18, verse: 1 },
  {
    en: 'Chayei Sara',
    he: 'חיי שרה',
    aliases: ['chayei sarah', 'haye sarah'],
    book: 'Genesis',
    chapter: 23,
    verse: 1,
  },
  {
    en: 'Toldot',
    he: 'תולדות',
    aliases: ['toledot', 'toldos'],
    book: 'Genesis',
    chapter: 25,
    verse: 19,
  },
  {
    en: 'Vayetzei',
    he: 'ויצא',
    aliases: ['vayetze', 'vayeitzei'],
    book: 'Genesis',
    chapter: 28,
    verse: 10,
  },
  { en: 'Vayishlach', he: 'וישלח', aliases: ['vayishlah'], book: 'Genesis', chapter: 32, verse: 4 },
  { en: 'Vayeshev', he: 'וישב', aliases: ['vayeishev'], book: 'Genesis', chapter: 37, verse: 1 },
  { en: 'Miketz', he: 'מקץ', aliases: ['mikeitz'], book: 'Genesis', chapter: 41, verse: 1 },
  { en: 'Vayigash', he: 'ויגש', book: 'Genesis', chapter: 44, verse: 18 },
  { en: 'Vayechi', he: 'ויחי', aliases: ['vayehi'], book: 'Genesis', chapter: 47, verse: 28 },
  { en: 'Shemot', he: 'שמות', aliases: ['shemos'], book: 'Exodus', chapter: 1, verse: 1 },
  { en: 'Vaera', he: 'וארא', aliases: ['vaeira'], book: 'Exodus', chapter: 6, verse: 2 },
  { en: 'Bo', he: 'בא', book: 'Exodus', chapter: 10, verse: 1 },
  { en: 'Beshalach', he: 'בשלח', aliases: ['beshallach'], book: 'Exodus', chapter: 13, verse: 17 },
  { en: 'Yitro', he: 'יתרו', aliases: ['yisro', 'jethro'], book: 'Exodus', chapter: 18, verse: 1 },
  { en: 'Mishpatim', he: 'משפטים', book: 'Exodus', chapter: 21, verse: 1 },
  { en: 'Terumah', he: 'תרומה', aliases: ['teruma'], book: 'Exodus', chapter: 25, verse: 1 },
  { en: 'Tetzaveh', he: 'תצוה', aliases: ['tetzave'], book: 'Exodus', chapter: 27, verse: 20 },
  { en: 'Ki Tisa', he: 'כי תשא', aliases: ['ki tissa'], book: 'Exodus', chapter: 30, verse: 11 },
  { en: 'Vayakhel', he: 'ויקהל', aliases: ['vayakel'], book: 'Exodus', chapter: 35, verse: 1 },
  { en: 'Pekudei', he: 'פקודי', aliases: ['pekude'], book: 'Exodus', chapter: 38, verse: 21 },
  { en: 'Vayikra', he: 'ויקרא', book: 'Leviticus', chapter: 1, verse: 1 },
  { en: 'Tzav', he: 'צו', book: 'Leviticus', chapter: 6, verse: 1 },
  { en: 'Shmini', he: 'שמיני', aliases: ['shemini'], book: 'Leviticus', chapter: 9, verse: 1 },
  { en: 'Tazria', he: 'תזריע', book: 'Leviticus', chapter: 12, verse: 1 },
  { en: 'Metzora', he: 'מצורע', aliases: ['metsora'], book: 'Leviticus', chapter: 14, verse: 1 },
  {
    en: 'Achrei Mot',
    he: 'אחרי מות',
    aliases: ['acharei mot', 'acharei mos'],
    book: 'Leviticus',
    chapter: 16,
    verse: 1,
  },
  { en: 'Kedoshim', he: 'קדושים', book: 'Leviticus', chapter: 19, verse: 1 },
  { en: 'Emor', he: 'אמור', book: 'Leviticus', chapter: 21, verse: 1 },
  { en: 'Behar', he: 'בהר', book: 'Leviticus', chapter: 25, verse: 1 },
  {
    en: 'Bechukotai',
    he: 'בחוקותי',
    aliases: ['bechukosai', 'behukotai'],
    book: 'Leviticus',
    chapter: 26,
    verse: 3,
  },
  { en: 'Bamidbar', he: 'במדבר', aliases: ['bemidbar'], book: 'Numbers', chapter: 1, verse: 1 },
  { en: 'Nasso', he: 'נשא', aliases: ['naso'], book: 'Numbers', chapter: 4, verse: 21 },
  {
    en: "Beha'alotcha",
    he: 'בהעלותך',
    aliases: ['behaalotcha', 'behaaloscha'],
    book: 'Numbers',
    chapter: 8,
    verse: 1,
  },
  {
    en: "Sh'lach",
    he: 'שלח',
    aliases: ['shlach', 'shelach'],
    book: 'Numbers',
    chapter: 13,
    verse: 1,
  },
  { en: 'Korach', he: 'קרח', aliases: ['korah'], book: 'Numbers', chapter: 16, verse: 1 },
  {
    en: 'Chukat',
    he: 'חוקת',
    aliases: ['chukkas', 'hukat'],
    book: 'Numbers',
    chapter: 19,
    verse: 1,
  },
  { en: 'Balak', he: 'בלק', book: 'Numbers', chapter: 22, verse: 2 },
  { en: 'Pinchas', he: 'פינחס', aliases: ['pinhas'], book: 'Numbers', chapter: 25, verse: 10 },
  { en: 'Matot', he: 'מטות', aliases: ['mattot', 'matos'], book: 'Numbers', chapter: 30, verse: 2 },
  { en: 'Masei', he: 'מסעי', aliases: ['massei'], book: 'Numbers', chapter: 33, verse: 1 },
  { en: 'Devarim', he: 'דברים', book: 'Deuteronomy', chapter: 1, verse: 1 },
  {
    en: 'Vaetchanan',
    he: 'ואתחנן',
    aliases: ['vaeschanan', 'vaethanan'],
    book: 'Deuteronomy',
    chapter: 3,
    verse: 23,
  },
  { en: 'Eikev', he: 'עקב', aliases: ['ekev'], book: 'Deuteronomy', chapter: 7, verse: 12 },
  { en: "Re'eh", he: 'ראה', aliases: ['reeh', 'ree'], book: 'Deuteronomy', chapter: 11, verse: 26 },
  { en: 'Shoftim', he: 'שופטים', book: 'Deuteronomy', chapter: 16, verse: 18 },
  {
    en: 'Ki Teitzei',
    he: 'כי תצא',
    aliases: ['ki tetze', 'ki teitze'],
    book: 'Deuteronomy',
    chapter: 21,
    verse: 10,
  },
  {
    en: 'Ki Tavo',
    he: 'כי תבוא',
    aliases: ['ki tavo'],
    book: 'Deuteronomy',
    chapter: 26,
    verse: 1,
  },
  {
    en: 'Nitzavim',
    he: 'ניצבים',
    aliases: ['nitzabim'],
    book: 'Deuteronomy',
    chapter: 29,
    verse: 9,
  },
  {
    en: 'Vayeilech',
    he: 'וילך',
    aliases: ['vayelech'],
    book: 'Deuteronomy',
    chapter: 31,
    verse: 1,
  },
  {
    en: "Ha'azinu",
    he: 'האזינו',
    aliases: ['haazinu'],
    book: 'Deuteronomy',
    chapter: 32,
    verse: 1,
  },
  {
    en: "V'Zot HaBerachah",
    he: 'וזאת הברכה',
    aliases: ['vzot haberacha', 'vezot haberacha', 'zot haberacha'],
    book: 'Deuteronomy',
    chapter: 33,
    verse: 1,
  },
];

const BOOK_ALIASES: Record<string, string> = {
  gen: 'Genesis',
  ex: 'Exodus',
  exod: 'Exodus',
  lev: 'Leviticus',
  num: 'Numbers',
  deut: 'Deuteronomy',
  deu: 'Deuteronomy',
  josh: 'Joshua',
  judg: 'Judges',
  '1 sam': 'I Samuel',
  '1 samuel': 'I Samuel',
  '1sam': 'I Samuel',
  'i sam': 'I Samuel',
  '2 sam': 'II Samuel',
  '2 samuel': 'II Samuel',
  '2sam': 'II Samuel',
  'ii sam': 'II Samuel',
  '1 kgs': 'I Kings',
  '1 kings': 'I Kings',
  '1kings': 'I Kings',
  'i kgs': 'I Kings',
  '2 kgs': 'II Kings',
  '2 kings': 'II Kings',
  '2kings': 'II Kings',
  'ii kgs': 'II Kings',
  isa: 'Isaiah',
  jer: 'Jeremiah',
  ezek: 'Ezekiel',
  hos: 'Hosea',
  mic: 'Micah',
  nah: 'Nahum',
  hab: 'Habakkuk',
  zeph: 'Zephaniah',
  hag: 'Haggai',
  zech: 'Zechariah',
  mal: 'Malachi',
  ps: 'Psalms',
  psa: 'Psalms',
  psalm: 'Psalms',
  prov: 'Proverbs',
  pro: 'Proverbs',
  song: 'Song of Songs',
  shir: 'Song of Songs',
  lam: 'Lamentations',
  eccl: 'Ecclesiastes',
  kohelet: 'Ecclesiastes',
  qohelet: 'Ecclesiastes',
  est: 'Esther',
  dan: 'Daniel',
  neh: 'Nehemiah',
  '1 chr': 'I Chronicles',
  '1 chron': 'I Chronicles',
  '1 chronicles': 'I Chronicles',
  '1chr': 'I Chronicles',
  '2 chr': 'II Chronicles',
  '2 chron': 'II Chronicles',
  '2 chronicles': 'II Chronicles',
  '2chr': 'II Chronicles',
};

const HE_LETTER_VAL: Record<string, number> = {
  א: 1,
  ב: 2,
  ג: 3,
  ד: 4,
  ה: 5,
  ו: 6,
  ז: 7,
  ח: 8,
  ט: 9,
  י: 10,
  כ: 20,
  ך: 20,
  ל: 30,
  מ: 40,
  ם: 40,
  נ: 50,
  ן: 50,
  ס: 60,
  ע: 70,
  פ: 80,
  ף: 80,
  צ: 90,
  ץ: 90,
  ק: 100,
  ר: 200,
};

function stripDiacritics(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u0591-\u05c7]/g, '')
    .replace(/['"׳״’‘-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Parse either an Arabic integer ("53") or Hebrew gematria ("נג", "כ״ג"). */
export function parseNumToken(raw: string): number | null {
  const clean = raw.replace(/['"׳״]/g, '').trim();
  if (/^\d+$/.test(clean)) {
    const n = Number(clean);
    return Number.isInteger(n) && n >= 1 && n <= 200 ? n : null;
  }
  if (!/^[א-ת]+$/.test(clean)) return null;
  let sum = 0;
  for (const ch of clean) {
    const v = HE_LETTER_VAL[ch];
    if (!v) return null;
    sum += v;
  }
  return sum >= 1 && sum <= 200 ? sum : null;
}

function resolveBookName(raw: string): string | null {
  const norm = stripDiacritics(raw);
  if (!norm) return null;
  if (BOOK_ALIASES[norm]) return BOOK_ALIASES[norm];
  for (const b of BOOKS) {
    if (
      stripDiacritics(b.name) === norm ||
      stripDiacritics(b.he) === norm ||
      stripDiacritics(b.fr) === norm ||
      stripDiacritics(b.es) === norm ||
      stripDiacritics(b.ru) === norm ||
      stripDiacritics(b.it) === norm
    ) {
      return b.name;
    }
  }
  // Unique prefix match (at least 3 chars)
  if (norm.length >= 3) {
    const hits = BOOKS.filter(
      (b) =>
        stripDiacritics(b.name).startsWith(norm) ||
        stripDiacritics(b.he).startsWith(norm) ||
        stripDiacritics(b.fr).startsWith(norm) ||
        stripDiacritics(b.es).startsWith(norm) ||
        stripDiacritics(b.ru).startsWith(norm) ||
        stripDiacritics(b.it).startsWith(norm),
    );
    if (hits.length === 1) return hits[0].name;
  }
  return null;
}

export interface JumpSuggestion {
  kind: 'ref' | 'parsha' | 'book';
  label: string;
  detail: string;
  book: string;
  chapter: number;
  verse?: number;
}

/** Parse a direct book/chapter/verse jump ("Isaiah 53:5", "2 Kings 18", "ישעיהו נג"). */
export function parseDirectRef(query: string): JumpSuggestion | null {
  const trimmed = query.trim();
  if (!trimmed) return null;
  // Match "<book> <chapter>[:<verse>]" where chapter/verse can be digits or Hebrew letters
  const m = trimmed.match(/^(.+?)\s+([0-9א-ת"'׳״]+)(?:\s*[:.,]\s*([0-9א-ת"'׳״]+))?$/);
  if (!m) return null;
  const book = resolveBookName(m[1]);
  if (!book) return null;
  const chapter = parseNumToken(m[2]);
  if (!chapter) return null;
  const verse = m[3] ? parseNumToken(m[3]) : undefined;
  if (m[3] && !verse) return null;
  return {
    kind: 'ref',
    label: verse ? `${book} ${chapter}:${verse}` : `${book} ${chapter}`,
    detail: verse ? `Verse ${verse}` : `Chapter ${chapter}`,
    book,
    chapter,
    verse: verse ?? undefined,
  };
}

/** Return instant client-side jump suggestions (direct ref, matching parshiyot, matching books). */
export function instantSuggestions(query: string, lang: ContentLang): JumpSuggestion[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const norm = stripDiacritics(trimmed);
  const out: JumpSuggestion[] = [];

  const direct = parseDirectRef(trimmed);
  if (direct) {
    out.push({
      ...direct,
      label: direct.verse
        ? `${bookTitle(direct.book, lang)} ${direct.chapter}:${direct.verse}`
        : `${bookTitle(direct.book, lang)} ${direct.chapter}`,
    });
  }

  // Parsha matches
  for (const p of ALL_PARSHIYOT) {
    const names = [p.en, p.he, ...(p.aliases ?? [])].map(stripDiacritics);
    if (names.some((n) => n === norm || (norm.length >= 2 && n.includes(norm)))) {
      out.push({
        kind: 'parsha',
        label: lang === 'he' ? `פרשת ${p.he}` : `Parshat ${p.en}`,
        detail: `${bookTitle(p.book, lang)} ${p.chapter}:${p.verse}`,
        book: p.book,
        chapter: p.chapter,
        verse: p.verse,
      });
    }
  }

  // Book matches (only when no direct ref already matched)
  if (!direct && norm.length >= 2) {
    for (const b of BOOKS) {
      const names = [b.name, b.he, b.fr, b.es, b.ru, b.it].map(stripDiacritics);
      if (names.some((n) => n.includes(norm))) {
        out.push({
          kind: 'book',
          label: bookTitle(b.name, lang),
          detail: `${b.he} · 1`,
          book: b.name,
          chapter: 1,
        });
      }
    }
  }

  return out.slice(0, 8);
}
