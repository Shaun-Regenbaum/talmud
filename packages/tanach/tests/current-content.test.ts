import { describe, expect, it } from 'vitest';
import { biblicalSpread, currentChapter, currentReference } from '../src/client/currentContent';
import captured from './fixtures/words-placement.json';

const verse = captured.verses[0];
const [chapter, n] = verse.ref.split(':').map(Number);
const text = {
  book: verse.book,
  chapter,
  heRef: '',
  verses: [{ n, he: verse.html }],
};

describe('retained reader content', () => {
  it('keeps matching chapter content without waiting for another response', () => {
    expect(currentChapter(text, text.book, chapter)).toBe(text);
    expect(currentChapter(text, text.book, chapter + 1)).toBeNull();
    expect(currentChapter(text, 'Exodus', chapter)).toBeNull();
    expect(currentChapter(undefined, text.book, chapter)).toBeNull();
  });

  it('only retains content for the current reference', () => {
    expect(currentReference(verse, verse.ref)).toBe(verse);
    expect(currentReference(verse, undefined)).toBeNull();
    expect(currentReference(verse, '')).toBeNull();
    expect(currentReference(null, verse.ref)).toBeNull();
  });

  it('uses captured biblical text while commentary columns are empty', () => {
    const spread = biblicalSpread(text);
    expect(spread.verses[0].pasuk).toBe(verse.html);
    expect(spread.verses[0].n).toBe(n);
    expect(spread.verses[0].rashi).toBe('');
    expect(spread.verses[0].targum).toBe('');
    expect(text.verses[0].he).toBe(verse.html);
  });
});
