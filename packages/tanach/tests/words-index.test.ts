import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BookWords, LemmaIndex } from '../src/lib/wordLens';

// The committed list itself, as the reader loads it. scripts/check-words.mjs
// measures it against the sources; these are the checks that need no download.
const dir = new URL('../static/words/', import.meta.url);
const index: LemmaIndex = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));

describe('the committed rare-word list', () => {
  it('shows a count equal to the number of places listed, for every word', () => {
    const wrong = Object.entries(index)
      .filter(([, row]) => row.c !== row.o.length)
      .map(([key, row]) => `${key}: count ${row.c}, places ${row.o.length}`);
    expect(wrong).toEqual([]);
  });

  it('lists no first word of a multi-word name', () => {
    expect(Object.keys(index).filter((key) => key.endsWith('+'))).toEqual([]);
  });

  it('keeps every word within the limit, and Aramaic words within the lower one', () => {
    const over = Object.entries(index)
      .filter(([, row]) => row.c < 1 || row.c > (row.a ? 2 : 10))
      .map(([key, row]) => `${key}: ${row.c}`);
    expect(over).toEqual([]);
  });

  it('gives every word a meaning to show', () => {
    expect(Object.keys(index).filter((key) => !index[key].g)).toEqual([]);
  });

  it('heads a word with a letter by its own form', () => {
    // 859 b is the old feminine "you" (אתי): seven uses, all written forms. Strong's
    // heads the number 859 with the masculine אַתָּה, which has hundreds of uses.
    // (NFC: the sources differ on the order of two marks on one letter.)
    expect(index['859 b'].h.normalize('NFC')).toBe('אתִּי'.normalize('NFC'));
    expect(index['859 b'].c).toBe(7);
    // Pitch, not the "cover" and "ransom" that share its number; the heading has no stress accent.
    expect(index['3724 b'].h.normalize('NFC')).toBe('כֹּפֶר'.normalize('NFC'));
    expect(index['3724 b']).toMatchObject({ g: 'pitch', c: 1 });
  });

  it('gives every word a Hebrew heading with vowels and no accent marks', () => {
    const bad = Object.entries(index)
      .filter(
        ([, row]) =>
          !row.h || /[\u0591-\u05AF]/.test(row.h) || !/[\u05B0-\u05BC\u05C7]/.test(row.h),
      )
      .map(([key, row]) => `${key}: ${row.h}`);
    expect(bad).toEqual([]);
  });

  it('underlines only listed words', () => {
    const unknown: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json')) {
      const book: BookWords = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
      for (const [ref, marks] of Object.entries(book.words)) {
        for (const mark of marks) {
          if (!index[mark[2]]) unknown.push(`${book.book} ${ref} ${mark[0]} (${mark[2]})`);
        }
      }
    }
    expect(unknown).toEqual([]);
  });
});
