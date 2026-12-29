import { describe, expect, it } from 'vitest';
import { BOOKS } from '../src/lib/books';
import {
  CORPUS_WARM_ORDER,
  classifyWarmError,
  parseVerseCursor,
  VERSE_WARM_ORDER,
  verseNotesFor,
} from '../src/worker/warm-cron';

describe('warm-cron resilience and corpus order', () => {
  it('treats AI credit pauses, rate limits, and 503/502 outages as transient', () => {
    expect(classifyWarmError(new Error('OpenRouter HTTP 402 insufficient credits'))).toBe(
      'transient',
    );
    expect(classifyWarmError(new Error('HTTP 429 rate limit exceeded'))).toBe('transient');
    expect(classifyWarmError(new Error('HTTP 503 service unavailable'))).toBe('transient');
    expect(classifyWarmError(new Error('Request aborted due to timeout'))).toBe('transient');
  });

  it('treats non-transient schema or source errors as per-entry failures', () => {
    expect(classifyWarmError(new Error('Not enough commentary to synthesize'))).toBe('failed');
    expect(classifyWarmError(new Error('Unexpected token in JSON'))).toBe('failed');
  });

  it('covers every Tanach book exactly once with high-traffic books first', () => {
    expect(CORPUS_WARM_ORDER.slice(0, 4)).toEqual(['Genesis', 'Exodus', 'Psalms', 'Isaiah']);
    expect(new Set(CORPUS_WARM_ORDER).size).toBe(BOOKS.length);
    expect(CORPUS_WARM_ORDER.length).toBe(BOOKS.length);
  });
});

describe('writing "why this verse" notes ahead of readers', () => {
  it('walks the Torah first, then every other book once', () => {
    expect(VERSE_WARM_ORDER.slice(0, 5)).toEqual([
      'Genesis',
      'Exodus',
      'Leviticus',
      'Numbers',
      'Deuteronomy',
    ]);
    expect(new Set(VERSE_WARM_ORDER).size).toBe(BOOKS.length);
    expect(VERSE_WARM_ORDER.length).toBe(BOOKS.length);
  });

  it('plans one note for each verse the Gemara brings and one for each a Midrash brings', () => {
    const verse = (n: number, gemara: number, midrash: number) => ({
      verse: n,
      rishonim: 3,
      rich: false,
      gemara,
      midrash,
    });
    const plan = verseNotesFor({
      book: 'Exodus',
      chapter: 2,
      verses: [verse(3, 4, 2), verse(1, 0, 1), verse(2, 0, 0), verse(4, 1, 0)],
    });
    expect(plan).toEqual([
      { verse: 1, producer: 'midrash-question' },
      { verse: 3, producer: 'gemara-question' },
      { verse: 3, producer: 'midrash-question' },
      { verse: 4, producer: 'gemara-question' },
    ]);
  });

  it('starts from the beginning when its place is missing or unreadable', () => {
    const start = { bookIndex: 0, chapter: 1, done: 0 };
    expect(parseVerseCursor(null)).toEqual(start);
    expect(parseVerseCursor('not json')).toEqual(start);
    expect(parseVerseCursor('{"bookIndex":2,"chapter":0,"done":1}')).toEqual(start);
    expect(parseVerseCursor('{"bookIndex":2,"chapter":7,"done":12}')).toEqual({
      bookIndex: 2,
      chapter: 7,
      done: 12,
    });
    // How many ticks it has waited on a chapter whose sources would not load.
    expect(parseVerseCursor('{"bookIndex":2,"chapter":7,"done":0,"tries":2}')).toEqual({
      bookIndex: 2,
      chapter: 7,
      done: 0,
      tries: 2,
    });
  });
});
