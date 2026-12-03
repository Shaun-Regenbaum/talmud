import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  currentClause,
  exactQuoteRange,
  normalize,
  type Shiur,
  sourcePage,
} from '../src/client/shiur-demo/model';

const shiur: Shiur = JSON.parse(
  readFileSync(new URL('../demo/public/data/shiur.json', import.meta.url), 'utf8'),
);
describe('single-shiur demo real data', () => {
  it('covers the full recording and sorts seek points', () => {
    expect(shiur.duration).toBeGreaterThan(1000);
    expect(shiur.clauses).toHaveLength(279);
    for (let i = 1; i < shiur.clauses.length; i++)
      expect(shiur.clauses[i].audio_start).toBeGreaterThanOrEqual(shiur.clauses[i - 1].audio_start);
  });
  it('advances the English refusal to the negated Hebrew clause', () => {
    const clause = currentClause(shiur.clauses, 25.5);
    expect(clause?.raw).toContain("didn't return the greeting");
    expect(normalize(clause?.candidate?.source_quote || '')).toBe('ולא החזיר לו שלום');
    expect(sourcePage(clause?.candidate)).toBe('32b');
  });
  it('clears unsupported speech instead of carrying a previous match', () => {
    expect(currentClause(shiur.clauses, 610)?.candidate).toBeNull();
    expect(currentClause(shiur.clauses, 122)).toBeUndefined();
    expect(currentClause(shiur.clauses, 539)?.candidate).toBeNull();
  });
  it('uses real chapter start times and unique exact quote ranges', () => {
    expect(shiur.chapters[0].start).toBe(0);
    expect(shiur.chapters.every((c) => c.start >= 0 && c.start < shiur.duration)).toBe(true);
    expect(exactQuoteRange('ולא החזיר לו שלום', 'ולא החזיר')).toEqual([0, 9]);
    expect(exactQuoteRange('שלום שלום', 'שלום')).toBeNull();
  });
});
