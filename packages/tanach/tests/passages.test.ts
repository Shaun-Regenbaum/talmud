import { describe, expect, it } from 'vitest';
import { groupPassages } from '../src/lib/passages';

const verses = (count: number, ends: number[] = []) =>
  Array.from({ length: count }, (_, i) => ({ n: i + 1, ends: ends.includes(i + 1) }));
const sizes = (count: number, ends: number[], sections: number[]) =>
  groupPassages(verses(count, ends), new Set(sections)).map((p) => p.length);

describe('groupPassages', () => {
  it('always follows the scroll’s own breaks', () => {
    expect(sizes(6, [1, 3], [])).toEqual([1, 2, 3]);
  });

  it('starts a passage at a titled section, but not after only a verse or two', () => {
    // Exodus 1: titles at 1, 5, 6, 7 and 8, and a break in the scroll after 7.
    expect(sizes(14, [7], [1, 5, 6, 7, 8, 9, 11])).toEqual([4, 3, 7]);
  });

  it('splits a long stretch that has neither, and loses no verse', () => {
    expect(sizes(20, [], [])).toEqual([9, 9, 2]);
    const all = groupPassages(verses(67), new Set([10, 15, 29])).flat();
    expect(all.map((v) => v.n)).toEqual(verses(67).map((v) => v.n));
  });

  it('has nothing to show for an empty chapter', () => {
    expect(groupPassages([], new Set())).toEqual([]);
  });
});
