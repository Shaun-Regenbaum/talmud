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
