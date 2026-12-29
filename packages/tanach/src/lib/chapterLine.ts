/** Which chapters the Chapter panel's line shows, and where a point on it ends. */

import { PARSHIYOT, type Parsha } from './parshiyot.ts';

/** A point in a chapter's story: the verse it starts at, and its name. */
export interface StoryPoint {
  verse: number;
  en: string;
  he: string;
}

export interface ChapterTitle {
  chapter: number;
  /** Null when the chapter has no saved overview yet. */
  titleEn: string | null;
  titleHe: string | null;
}

export interface ChapterTitles {
  book: string;
  chapters: ChapterTitle[];
}

export interface ChapterLine {
  book: string;
  from: number;
  /** May run past the end of the book. The server knows where the book stops. */
  to: number;
  /** The portion these chapters make up. Null outside the Torah. */
  parsha: Parsha | null;
}

/** The most chapters one line asks for. The longest parsha touches nine. */
export const LINE_MAX = 20;
/** Outside the Torah there is no weekly portion, so the line shows this many
 *  chapters on each side of the one being read. */
const EITHER_SIDE = 3;

/**
 * The line for a chapter: its parsha in the Torah, its neighbours elsewhere.
 * `parsha` is undefined until it is known.
 *
 * A line already on screen stays while the reader is still on it. Two parshiyot
 * often share a chapter, and choosing that chapter from one of them should not
 * swap the whole line for the other.
 */
export function chapterLine(
  book: string,
  chapter: number,
  parsha: Parsha | null | undefined,
  shown?: ChapterLine | null,
): ChapterLine | null {
  if (shown?.book === book && chapter >= shown.from && chapter <= shown.to) {
    const moreBeyond = (chapter === shown.from && shown.from > 1) || chapter === shown.to;
    if (shown.parsha || !moreBeyond) return shown;
  }
  if (parsha === undefined) return null;
  if (parsha === null) {
    const from = Math.max(1, chapter - EITHER_SIDE);
    return { book, from, to: chapter + EITHER_SIDE, parsha };
  }
  const next = PARSHIYOT[parsha.index + 1];
  const to =
    next?.book === book
      ? next.startVerse > 1
        ? next.startChapter
        : next.startChapter - 1
      : parsha.startChapter + LINE_MAX - 1;
  return { book, from: parsha.startChapter, to, parsha };
}

/** The last verse of the point at `index`: the verse before the next one starts. */
export function pointEnd(points: readonly StoryPoint[], index: number, verseCount: number): number {
  return index + 1 < points.length ? points[index + 1].verse - 1 : verseCount;
}

/** The point a verse falls in. Verses before the first point count as the first. */
export function pointAt(points: readonly StoryPoint[], verse: number): number {
  let at = 0;
  for (const [i, point] of points.entries()) if (point.verse <= verse) at = i;
  return at;
}
