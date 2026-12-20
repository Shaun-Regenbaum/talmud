/**
 * Commentary that runs over onto the next page, the way a printed page does.
 *
 * Sefaria files each commentary note under the passage it explains, and says
 * nothing about where the printed page breaks. Shown by passage alone, a page
 * that prints a heavily commented passage (Berakhot 1a, the first Mishnah) gets
 * a column ten times longer than its text. A printed book instead fills each
 * page and carries the rest onto the next one.
 *
 * This file holds the pure part: given every note in order with the page that
 * owns it, decide which notes each page shows. A page has a fixed amount of
 * room. Its main text takes some, and the commentaries share the rest, so a page
 * with little text shows more commentary. Notes that do not fit wait for the
 * next page, in order. The last page shows whatever is left.
 *
 * The plan is built once per tractate from Sefaria (scripts/build-yerushalmi-flow.mjs)
 * and saved under src/lib/data. Only the reader's side columns use it; the note
 * writers still read the commentary on each page's own passages.
 */
import { z } from 'zod';

export interface FlowNote {
  /** The note's address after the tractate name, "chapter:halakhah:segment:note". */
  address: string;
  /** Index of the page that owns the note (prints the words it explains). */
  owner: number;
  /** Words in the note, for measuring how much room it takes. */
  words: number;
}

export interface FlowRoom {
  /** Words a printed page holds in all: main text plus both side columns. */
  pageWords: number;
  /** This column's share of the room the main text leaves, 0 to 1. */
  share: number;
  /** A column always gets at least this many words when notes are waiting. */
  minWords: number;
}

/** How many words of this column fit beside a page with `mainWords` of text. */
export function columnRoom(room: FlowRoom, mainWords: number): number {
  return Math.max(room.minWords, Math.round(room.share * (room.pageWords - mainWords)));
}

/**
 * Which notes each page shows, as addresses in reading order. `notes` must be in
 * reading order (by passage, then note number) with owners that never go
 * backwards. A page always shows at least one waiting note, so a single note
 * longer than the room still appears. Nothing is dropped or repeated: every
 * note appears on exactly one page, on or after its owner.
 */
export function flowColumn(
  notes: readonly FlowNote[],
  mainWords: readonly number[],
  room: FlowRoom,
): string[][] {
  const pages: string[][] = mainWords.map(() => []);
  const waiting: FlowNote[] = [];
  let next = 0;
  for (let p = 0; p < mainWords.length; p++) {
    while (next < notes.length && notes[next].owner <= p) waiting.push(notes[next++]);
    const last = p === mainWords.length - 1;
    const limit = columnRoom(room, mainWords[p]);
    let used = 0;
    while (waiting.length) {
      const note = waiting[0];
      if (!last && pages[p].length > 0 && used + note.words > limit) break;
      pages[p].push(note.address);
      used += note.words;
      waiting.shift();
    }
  }
  return pages;
}

/**
 * Room for one page: a fixed page size `slack` times the tractate's average
 * page (text plus both columns), shared between the columns by their share of
 * all commentary. Slack 1.5 was chosen on Berakhot (2026-12-20): the largest
 * column fell from 1,461 words (Sirilio, 1a) to about 650, and no note shows
 * more than two pages after its text. A tighter page let Sirilio fall up to
 * five pages behind.
 */
export const FLOW_SLACK = 1.5;
export const FLOW_MIN_WORDS = 40;

export function flowRoom(
  mainWords: readonly number[],
  innerWords: number,
  outerWords: number,
): { inner: FlowRoom; outer: FlowRoom } {
  const pages = Math.max(1, mainWords.length);
  const mainTotal = mainWords.reduce((a, b) => a + b, 0);
  const pageWords = Math.round((FLOW_SLACK * (mainTotal + innerWords + outerWords)) / pages);
  const all = Math.max(1, innerWords + outerWords);
  const room = (words: number): FlowRoom => ({
    pageWords,
    share: Math.round((words / all) * 1000) / 1000,
    minWords: FLOW_MIN_WORDS,
  });
  return { inner: room(innerWords), outer: room(outerWords) };
}

/** One page's share of a column: the first and last note it shows, or null. */
export type FlowRange = [first: string, last: string] | null;

/** The saved plan for one tractate: for each page, the run of notes each side
 *  column shows, and the earliest page whose passages those notes explain. */
export interface YerushalmiFlowPlan {
  tractate: string;
  /** Commentary titles, inner then outer, as Sefaria names them. */
  titles: { inner: string; outer: string };
  /** How the plan was built, so a rebuild can be compared. */
  room: { inner: FlowRoom; outer: FlowRoom };
  /** Page -> each column's run of notes ("c:h:s:n" addresses, inclusive). */
  pages: Record<string, { from: string; inner: FlowRange; outer: FlowRange }>;
}

/** Order of two note addresses "c:h:s:n", by chapter, halakhah, passage, note. */
export function compareNoteAddress(a: string, b: string): number {
  const x = a.split(':').map(Number);
  const y = b.split(':').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  }
  return 0;
}

const address = z.string().regex(/^\d+:\d+:\d+:\d+$/);
const range = z.tuple([address, address]).nullable();
const room = z.object({ pageWords: z.number(), share: z.number(), minWords: z.number() });
const planShape = z.object({
  tractate: z.string(),
  titles: z.object({ inner: z.string(), outer: z.string() }),
  room: z.object({ inner: room, outer: room }),
  pages: z.record(
    z.string().regex(/^\d+[ab]$/),
    z.object({ from: z.string().regex(/^\d+[ab]$/), inner: range, outer: range }),
  ),
});

/** A saved plan, checked: a malformed file throws rather than misplacing notes. */
export function parseFlowPlan(raw: unknown): YerushalmiFlowPlan {
  return planShape.parse(raw);
}
