/**
 * Today's Nach Yomi: one chapter of Nevi'im and Ketuvim a day, every day of the
 * year, then back to Joshua 1. This is the Orthodox Union's schedule.
 *
 * It is worked out here because Sefaria's calendar, which the Talmud app asks
 * for the Daf Yomi, has no Nach Yomi entry. Its "929" includes the Torah and
 * skips Fridays and Shabbat, and its "Tanakh Yomi" is not split by chapter.
 */

/** A day the cycle began with Joshua 1. The OU's list for 2026-2028 starts here. */
const CYCLE_START = { year: 2026, month: 2, day: 12 };

/** The books in the order they are read, and how many chapters each has. */
const NACH_CHAPTERS: readonly (readonly [book: string, chapters: number])[] = [
  ['Joshua', 24],
  ['Judges', 21],
  ['I Samuel', 31],
  ['II Samuel', 24],
  ['I Kings', 22],
  ['II Kings', 25],
  ['Isaiah', 66],
  ['Jeremiah', 52],
  ['Ezekiel', 48],
  ['Hosea', 14],
  ['Joel', 4],
  ['Amos', 9],
  ['Obadiah', 1],
  ['Jonah', 4],
  ['Micah', 7],
  ['Nahum', 3],
  ['Habakkuk', 3],
  ['Zephaniah', 3],
  ['Haggai', 2],
  ['Zechariah', 14],
  ['Malachi', 3],
  ['Psalms', 150],
  ['Proverbs', 31],
  ['Job', 42],
  ['Song of Songs', 8],
  ['Ruth', 4],
  ['Lamentations', 5],
  ['Ecclesiastes', 12],
  ['Esther', 10],
  ['Daniel', 12],
  ['Ezra', 10],
  ['Nehemiah', 13],
  ['I Chronicles', 29],
  ['II Chronicles', 36],
];

export interface NachYomiChapter {
  /** The book's name as in books.ts. */
  book: string;
  chapter: number;
}

/** Every chapter of the cycle in order: the first is day 1, the last day 742. */
export const NACH_YOMI_CYCLE: readonly NachYomiChapter[] = NACH_CHAPTERS.flatMap(
  ([book, chapters]) => Array.from({ length: chapters }, (_, i) => ({ book, chapter: i + 1 })),
);

/** The chapter for the reader's own calendar day. */
export function nachYomi(now = new Date()): NachYomiChapter {
  // Both days are read as UTC midnights, so a clock change never makes a day
  // longer or shorter than 24 hours.
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const start = Date.UTC(CYCLE_START.year, CYCLE_START.month - 1, CYCLE_START.day);
  const days = Math.round((today - start) / 86_400_000);
  const length = NACH_YOMI_CYCLE.length;
  // The second % keeps days before CYCLE_START in range.
  return NACH_YOMI_CYCLE[((days % length) + length) % length];
}
