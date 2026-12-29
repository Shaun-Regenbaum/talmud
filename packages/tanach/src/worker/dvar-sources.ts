/**
 * What the Dvar Torah and haftarah recipes read: the parsha and the haftarah in
 * Hebrew and English, and real teachings on the parsha from Sefaria.
 */

import { pickV3Version } from '@corpus/core/sefaria/client';
import { type DvarKind, TEACHERS } from '../lib/dvar.ts';
import { stripFootnotes } from '../lib/footnotes.ts';
import type { ParshaRange } from '../lib/parsha.ts';
import type { Parsha } from '../lib/parshiyot.ts';
import { sefaria } from './sefaria-sources.ts';

/** A complete teaching. Shorter is a passing remark, longer is an essay, and a
 *  teaching cut off in the middle would misstate its teacher. */
const MIN_TEACHING = 350;
const MAX_TEACHING = 2600;
const TEACHINGS_PER_TEACHER = { plain: 4, chassidic: 7 } as const;
const MAX_ENGLISH = 2800;

export interface Teaching {
  ref: string;
  /** "Kli Yakar (כלי יקר)": both names, so neither is spelled from memory. */
  teacher: string;
  he: string;
  en: string;
}

export function plainHebrew(value: string): string {
  return stripFootnotes(value)
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\{[פס]\}/g, ' ')
    .replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C7]/g, '')
    .replace(/\u05BE/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function plainEnglish(value: string): string {
  return stripFootnotes(value)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[\u200e\u200f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface BilingualVerse {
  chapter: number;
  verse: number;
  he: string;
  en: string;
}

/** Sefaria's name for a range of verses: "Exodus 1:1-6:1". */
function rangeRef(range: ParshaRange): string {
  const { book, startChapter, startVerse, endChapter, endVerse } = range;
  return startChapter === endChapter
    ? `${book} ${startChapter}:${startVerse}-${endVerse}`
    : `${book} ${startChapter}:${startVerse}-${endChapter}:${endVerse}`;
}

/** Real chapter and verse for a place in a range's text. Sefaria numbers a
 *  range from its own beginning, and leaves out the chapter level when the
 *  range stays inside one chapter. */
export function placeInRange(
  range: ParshaRange,
  path: readonly number[],
): { chapter: number; verse: number; rest: number[] } {
  const [c, v, ...rest] = range.startChapter === range.endChapter ? [1, ...path] : path;
  return {
    chapter: range.startChapter + c - 1,
    verse: c === 1 ? range.startVerse + v - 1 : v,
    rest,
  };
}

/** The verses of a range, in both languages, with one request. */
export async function bilingualVerses(range: ParshaRange): Promise<BilingualVerse[]> {
  const body = await sefaria.getTextV3(rangeRef(range));
  const english = new Map(
    leaves(pickV3Version(body.versions, 'en')).map((leaf) => [leaf.path.join(':'), leaf.text]),
  );
  return leaves(pickV3Version(body.versions, 'he')).map(({ path, text }) => {
    const { chapter, verse } = placeInRange(range, path);
    return {
      chapter,
      verse,
      he: plainHebrew(text),
      en: plainEnglish(english.get(path.join(':')) ?? ''),
    };
  });
}

export function versesForWriting(verses: readonly BilingualVerse[]): string {
  return verses.map((v) => `${v.chapter}:${v.verse} ${v.he}\n${v.en}`).join('\n');
}

/** Every string in a nested Sefaria text, with its place: [[a, b], [c]] gives
 *  1:1 a, 1:2 b, 2:1 c. */
export function leaves(value: unknown, path: number[] = []): { path: number[]; text: string }[] {
  if (typeof value === 'string') return value.trim() ? [{ path, text: value }] : [];
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, i) => leaves(item, [...path, i + 1]));
}

/** `count` items spread evenly over a list, so a long parsha is not judged by
 *  its opening verses alone. */
export function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  return Array.from({ length: count }, (_, i) => items[Math.floor((i * items.length) / count)]);
}

async function teachingsAt(
  ref: string,
  teacher: string,
  placeOf: (path: number[]) => string,
): Promise<Teaching[]> {
  try {
    const body = await sefaria.getTextV3(ref);
    const english = new Map(
      leaves(pickV3Version(body.versions, 'en')).map((leaf) => [leaf.path.join(':'), leaf.text]),
    );
    return leaves(pickV3Version(body.versions, 'he'))
      .map(({ path, text }) => ({
        ref: placeOf(path),
        teacher,
        he: plainHebrew(text),
        en: plainEnglish(english.get(path.join(':')) ?? '').slice(0, MAX_ENGLISH),
      }))
      .filter(({ he }) => he.length >= MIN_TEACHING && he.length <= MAX_TEACHING);
  } catch {
    return []; // A teacher with nothing on this parsha is simply left out.
  }
}

/** Real teachings on a parsha, several from each teacher of the kind asked for. */
export async function parshaTeachings(
  parsha: Parsha,
  range: ParshaRange,
  kind: DvarKind,
): Promise<Teaching[]> {
  const lists = await Promise.all(
    TEACHERS[kind].map(({ title, en, he }) => {
      const name = `${en} (${he})`;
      if (kind === 'chassidic') {
        const section = `${title}, ${parsha.book}, ${parsha.section}`;
        return teachingsAt(section, name, (path) => `${section} ${path.join(':')}`);
      }
      return teachingsAt(`${title} on ${rangeRef(range)}`, name, (path) => {
        const { chapter, verse, rest } = placeInRange(range, path);
        return `${title} on ${parsha.book} ${[chapter, verse, ...rest].join(':')}`;
      });
    }),
  );
  return lists.flatMap((list) => spread(list, TEACHINGS_PER_TEACHER[kind]));
}

export function teachingsForWriting(teachings: readonly Teaching[]): string {
  return teachings
    .map(
      (t) =>
        `REF: ${t.ref}\nTEACHER: ${t.teacher}\nHEBREW: ${t.he}${t.en ? `\nENGLISH: ${t.en}` : ''}`,
    )
    .join('\n\n');
}
