import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script, no types
import { remapVerseMarks } from '../scripts/words-align.mjs';
// @ts-expect-error plain .mjs script, no types
import { parseOshbBook } from '../scripts/words-lib.mjs';
// @ts-expect-error plain .mjs script, no types
import { checkVerse, locateSpans, stripFootnotes } from '../scripts/words-measure.mjs';
import { markVerseHtml, splitVerseHtml, type WordMark } from '../src/lib/wordLens';
import sample from './fixtures/words-alignment.json';

function load(book: string, ref: string) {
  const row = sample.verses.find((v) => v.book === book && v.ref === ref)!;
  const words = parseOshbBook(row.oshb)[0].words;
  const html = stripFootnotes(row.html);
  const old = row.marks as WordMark[];
  const result: {
    marks: WordMark[];
    changes: { from: WordMark; to: WordMark }[];
    unresolved: { mark: WordMark; reason: string }[];
  } = remapVerseMarks(words, html, old);
  return { ...result, old, html, words, notes: row.notes };
}

describe('placing rare words in the displayed edition', () => {
  it.each([
    ['Exodus', '26:24', 'תאמים', 'תאמם'],
    ['Exodus', '39:13', 'משבצות', 'משבצת'],
    ['Judges', '8:26', 'והנטפות', 'והנטיפות'],
    ['I Kings', '6:4', 'אטמים', 'אטומים'],
  ])('handles vav and yod in %s %s', (book, ref, from, to) => {
    const { changes, marks, html, words } = load(book, ref);
    expect(changes).toHaveLength(1);
    expect(changes[0].from[0]).toBe(from);
    expect(changes[0].to[0]).toBe(to);
    expect(changes[0].to[5]).toEqual([from, 1]);
    expect(
      checkVerse({ html, marks, oshbWords: words, markVerseHtml }).results.every(
        (r: { status: string }) => r.status === 'landed',
      ),
    ).toBe(true);
  });

  it.each([
    ['II Kings', '18:27', 'שניהם', 'k'],
    ['Judges', '16:26', 'והמישני', 'q'],
  ])('keeps the written/read label in %s %s', (book, ref, letters, role) => {
    const { changes, html, marks } = load(book, ref);
    const change = changes.find((x) => x.to[0] === letters)!;
    expect(change.to[4]).toBe(role);
    expect(markVerseHtml(html, marks)).toContain(
      `data-w="${letters}" data-k="1" data-kq="${role}"`,
    );
  });

  it('distinguishes both newly spelled copies in Song of Songs 2:15', () => {
    const { changes } = load('Song of Songs', '2:15');
    expect(changes.map((c) => c.to.slice(0, 2))).toEqual([
      ['שעלים', 1],
      ['שעלים', 2],
    ]);
  });

  it('counts earlier copies of the displayed spelling in Song of Songs 4:9', () => {
    const { changes } = load('Song of Songs', '4:9');
    expect(changes.map((c) => c.to)).toContainEqual([
      'לבבתני',
      2,
      '3823 a',
      1,
      null,
      ['לבבתיני', 1],
    ]);
  });

  it('puts the last צורתו on the third displayed copy in Ezekiel 43:11', () => {
    const { changes, old, marks, html, words } = load('Ezekiel', '43:11');
    expect(changes.map((c) => c.to)).toContainEqual(['צורתו', 3, '6699', 2, null, ['צורתו', 2]]);
    const check = (list: WordMark[]) =>
      checkVerse({ html, marks: list, oshbWords: words, markVerseHtml }).results;
    expect(check(old).filter((r: { status: string }) => r.status === 'misplaced')).toHaveLength(1);
    expect(check(marks).filter((r: { status: string }) => r.status === 'misplaced')).toHaveLength(
      0,
    );
  });

  it('leaves a word split by maqaf unchanged instead of underlining half of it', () => {
    const { old, marks, html, unresolved } = load('Daniel', '1:8');
    const letters = splitVerseHtml(html).words.map((w) => w.letters);
    expect(letters).toContain('בפת');
    expect(letters).toContain('בג');
    expect(letters).not.toContain('בפתבג');
    expect(marks).toEqual(old);
    expect(unresolved.some((r) => r.mark[0] === 'בפתבג')).toBe(true);
  });

  it('refuses a dalet/resh change even with exact neighbors in Isaiah 27:2', () => {
    const { old, marks, unresolved } = load('Isaiah', '27:2');
    expect(marks).toEqual(old);
    expect(unresolved.some((r) => r.mark[0] === 'חמד')).toBe(true);
  });

  it('does not give a missing read form its written form’s underline', () => {
    const { old, marks } = load('Genesis', '49:11');
    expect(marks).toEqual(old);
    expect(marks.filter((m) => m[4] === 'q').every((m) => !m[5])).toBe(true);
  });

  it('refuses a vav change when the neighboring words do not line up', () => {
    const { old, marks, unresolved } = load('Psalms', '149:7');
    expect(marks).toEqual(old);
    expect(unresolved.some((r) => r.mark[0] === 'תוכחת')).toBe(true);
  });

  it('keeps every real note on exactly the same part of each captured verse', () => {
    let checked = 0;
    for (const row of sample.verses) {
      const { old, marks, html, notes } = load(row.book, row.ref);
      const spans = (list: WordMark[]) => locateSpans(html, markVerseHtml(html, list, notes)).spans;
      const before = spans(old);
      const after = spans(marks);
      for (const note of notes) {
        const find = (list: { letters: string; k: number; start: number; end: number }[]) => {
          const span = list.find((s) => s.letters === note.letters && s.k === note.k);
          return span ? [span.start, span.end, html.slice(span.start, span.end)] : null;
        };
        expect(find(after)).toEqual(find(before));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('keeps source spelling counts and dictionary keys for every remapped mark', () => {
    for (const row of sample.verses) {
      for (const { from, to } of load(row.book, row.ref).changes) {
        expect(to.slice(2, 4)).toEqual(from.slice(2, 4));
        expect(to[5]).toEqual(from.slice(0, 2));
      }
    }
  });
});
