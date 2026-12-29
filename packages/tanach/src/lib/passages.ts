/**
 * Group a chapter's verses into passages for reading beside a translation.
 *
 * The two columns flow as paragraphs, like a printed chumash, and line up again
 * at the start of every passage. A passage ends where the scroll itself breaks,
 * and at a titled section once there is enough text to stand on its own. A long
 * stretch with neither is split so the columns never drift far apart.
 */

export interface PassageVerse {
  n: number;
  /** The scroll has a paragraph break after this verse. */
  ends: boolean;
}

/** A titled section starts a new passage only after this many verses. */
const MIN_BEFORE_SECTION = 4;
/** The most verses in one passage. */
const MAX_VERSES = 9;

export function groupPassages<T extends PassageVerse>(
  verses: readonly T[],
  sectionStarts: ReadonlySet<number>,
): T[][] {
  const passages: T[][] = [];
  let current: T[] = [];
  for (const verse of verses) {
    const last = current.at(-1);
    const splits =
      !!last &&
      (last.ends ||
        current.length >= MAX_VERSES ||
        (current.length >= MIN_BEFORE_SECTION && sectionStarts.has(verse.n)));
    if (splits) {
      passages.push(current);
      current = [];
    }
    current.push(verse);
  }
  if (current.length) passages.push(current);
  return passages;
}
