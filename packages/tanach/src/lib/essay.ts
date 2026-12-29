/** A parsha's modern essay, as the worker sends it and the reader shows it. */
export interface Essay {
  parsha: string;
  title: string;
  ref: string;
  licence: string;
  /** Paragraphs as printed, with footnote markers. HTML: clean before showing. */
  paragraphs: string[];
  notes: string[];
}

const OPENING_WORDS = 110;

/** How many paragraphs show before the reader unfolds the rest: enough to be
 *  drawn in, whether the paragraphs are long or short. Never stops on a line
 *  that introduces the next one ("This is what follows:"). */
export function openingCount(paragraphs: readonly string[]): number {
  const plain = paragraphs.map((p) => p.replace(/<[^>]+>/g, '').trim());
  let words = 0;
  for (const [i, paragraph] of plain.entries()) {
    words += paragraph.split(/\s+/).filter(Boolean).length;
    if (words < OPENING_WORDS) continue;
    let count = i + 1;
    while (count > 1 && plain[count - 1].endsWith(':')) count--;
    return count;
  }
  return paragraphs.length;
}
