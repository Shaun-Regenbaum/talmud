/**
 * The 54 parshiyot as places to study: where each begins and ends, and where
 * three teachers wrote about it. Sefat Emet, Kedushat Levi and Rabbi Sacks's
 * Covenant & Conversation are all filed on Sefaria under the same parsha names
 * (`section`), so one table serves them all.
 */

import type { ParshaRange } from './parsha.ts';
import { ALL_PARSHIYOT } from './search.ts';

/** One essay from Covenant & Conversation for each parsha, in order. Its text is
 *  licensed for non-commercial use, so the site names it and links to it and
 *  never copies it. */
const SACKS_ESSAYS: readonly string[] = [
  'The Essence of Man',
  'Beyond Obedience',
  'A New Kind of Hero',
  'God and Strangers',
  'Prayer and Conversation',
  'The Courage of Persistence',
  'The Ladder of Prayer',
  'Physical Fear, Moral Distress',
  'Refusing Comfort, Keeping Hope',
  'Between Freedom and Providence',
  'Forgiveness',
  'Jewish Time',
  'The Light at the Heart of Darkness',
  'The Cup of Hope',
  'Schools of Freedom',
  'The Turning Point',
  'A Holy Nation',
  'Loving the Stranger',
  'The Home We Make for God',
  'Priests and Prophets',
  'Counting Jews',
  'Three Kinds of Community',
  'Encampments and Journeys',
  'The Gift of Being Able to Give',
  'Giving Thanks',
  'The Eighth Day',
  'The General and the Prophet',
  'The Power of Speech',
  'Thinking Fast and Slow',
  'Being Holy',
  'Sanctifying the Name',
  'The Chronological Imagination',
  'The Birth of Hope',
  'Wilderness and Word',
  'Pursuing Peace',
  'Camp and Congregation',
  'What Made Joshua and Caleb Different?',
  'Servant Leadership',
  'Losing Miriam',
  'A People That Dwells Alone',
  'Lessons of a Leader',
  'The World We Make with Words',
  'The Long Walk to Freedom',
  'The Teacher as Hero',
  'Listening Is an Art',
  'Greatness and Humility',
  'Collective Joy',
  'The Three Crowns',
  'Letting Go',
  'Listening and Moral Growth',
  'Not in Heaven',
  'To Renew Our Days',
  'The Spirituality of Song',
  'Moses the Man',
];

const SACKS_BOOKS: Record<string, string> = {
  Genesis: 'The Book of the Beginnings',
  Exodus: 'The Book of Redemption',
  Leviticus: 'The Book of Holiness',
  Numbers: 'The Wilderness Years',
  Deuteronomy: 'Renewal of the Sinai Covenant',
};

export interface Parsha {
  /** Place in the yearly order, from 0. */
  index: number;
  en: string;
  he: string;
  /** Sefaria's name for the parsha, also our address for it. */
  section: string;
  book: string;
  startChapter: number;
  startVerse: number;
  essay: { title: string; ref: string };
}

const SECTION_NAMES: Record<string, string> = {
  'Lech-Lecha': 'Lech Lecha',
  "Ha'azinu": "Ha'Azinu",
};

export const PARSHIYOT: readonly Parsha[] = ALL_PARSHIYOT.map((p, index) => {
  const section = SECTION_NAMES[p.en] ?? p.en;
  const title = SACKS_ESSAYS[index];
  return {
    index,
    en: p.en,
    he: p.he,
    section,
    book: p.book,
    startChapter: p.chapter,
    startVerse: p.verse,
    essay: {
      title,
      ref: `Covenant and Conversation; ${p.book}; ${SACKS_BOOKS[p.book]}, ${section}, ${title}`,
    },
  };
});

export function parshaBySection(section: string): Parsha | undefined {
  return PARSHIYOT.find((p) => p.section === section);
}

/** The parshiyot a weekly reading holds: one, or two in a joined week. */
export function parshiyotIn(weekly: ParshaRange): Parsha[] {
  return PARSHIYOT.filter((p) => {
    if (p.book !== weekly.book) return false;
    const starts = { chapter: p.startChapter, verse: p.startVerse };
    return (
      !before(starts, { chapter: weekly.startChapter, verse: weekly.startVerse }) &&
      !before({ chapter: weekly.endChapter, verse: weekly.endVerse }, starts)
    );
  });
}

/** First verse to last verse. `chapterLengths` is the book's verse counts. */
export function parshaRange(parsha: Parsha, chapterLengths: readonly number[]): ParshaRange {
  const { book, startChapter, startVerse, index } = parsha;
  const next = PARSHIYOT[index + 1];
  if (!next || next.book !== book) {
    const endChapter = chapterLengths.length;
    return { book, startChapter, startVerse, endChapter, endVerse: chapterLengths[endChapter - 1] };
  }
  const end =
    next.startVerse > 1
      ? { endChapter: next.startChapter, endVerse: next.startVerse - 1 }
      : { endChapter: next.startChapter - 1, endVerse: chapterLengths[next.startChapter - 2] };
  return { book, startChapter, startVerse, ...end };
}

const before = (
  a: { chapter: number; verse: number },
  b: { chapter: number; verse: number },
): boolean => a.chapter < b.chapter || (a.chapter === b.chapter && a.verse < b.verse);

/**
 * The parsha a chapter belongs to. A chapter split between two goes to this
 * week's if it is one of them, and otherwise to the one with more of its verses.
 */
export function parshaForChapter(
  book: string,
  chapter: number,
  verseCount: number,
  weekly?: ParshaRange | null,
): Parsha | null {
  let best: { parsha: Parsha; verses: number } | null = null;
  for (const parsha of PARSHIYOT) {
    if (parsha.book !== book) continue;
    const next = PARSHIYOT[parsha.index + 1];
    const starts = { chapter: parsha.startChapter, verse: parsha.startVerse };
    const ends =
      next && next.book === book ? { chapter: next.startChapter, verse: next.startVerse } : null;
    // The parsha's part of this chapter: from `first` up to, not including, `stop`.
    const first = starts.chapter < chapter ? 1 : starts.chapter === chapter ? starts.verse : null;
    if (first === null) break;
    const stop =
      !ends || ends.chapter > chapter
        ? verseCount + 1
        : ends.chapter === chapter
          ? ends.verse
          : null;
    if (stop === null || stop <= first) continue;
    if (weekly && parshiyotIn(weekly).includes(parsha)) return parsha;
    if (!best || stop - first > best.verses) best = { parsha, verses: stop - first };
  }
  return best?.parsha ?? null;
}
