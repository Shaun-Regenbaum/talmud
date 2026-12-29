import { describe, expect, it } from 'vitest';
import { chapterLine, pointAt, pointEnd } from '../src/lib/chapterLine';
import { parshaBySection } from '../src/lib/parshiyot';

const shemot = parshaBySection('Shemot')!;
const vaera = parshaBySection('Vaera')!;
const range = (line: ReturnType<typeof chapterLine>) => line && [line.from, line.to];

describe('chapterLine', () => {
  it('is the whole portion in the Torah', () => {
    // Shemot ends at 6:1, so it reaches into chapter 6.
    expect(range(chapterLine('Exodus', 3, shemot))).toEqual([1, 6]);
    // Vayera ends with chapter 22, and the next portion starts at 23:1.
    expect(range(chapterLine('Genesis', 20, parshaBySection('Vayera')))).toEqual([18, 22]);
  });

  it('leaves the end of the last portion in a book to the server', () => {
    const line = chapterLine('Genesis', 48, parshaBySection('Vayechi'))!;
    expect(line.from).toBe(47);
    expect(line.to).toBeGreaterThan(50);
  });

  it('stays put on a chapter two portions share', () => {
    const line = chapterLine('Exodus', 5, shemot);
    expect(chapterLine('Exodus', 6, vaera, line)).toBe(line);
    // Moving past it does change the line.
    expect(chapterLine('Exodus', 7, vaera, line)?.from).toBe(6);
  });

  it('is the chapters on either side outside the Torah, and moves on at its ends', () => {
    const line = chapterLine('Isaiah', 30, null);
    expect(range(line)).toEqual([27, 33]);
    expect(chapterLine('Isaiah', 32, null, line)).toBe(line);
    expect(range(chapterLine('Isaiah', 33, null, line))).toEqual([30, 36]);
    expect(range(chapterLine('Isaiah', 27, null, line))).toEqual([24, 30]);
    expect(range(chapterLine('Jonah', 1, null))).toEqual([1, 4]);
  });

  it('waits when the portion is not known yet, and keeps what is on screen', () => {
    expect(chapterLine('Exodus', 3, undefined)).toBeNull();
    const line = chapterLine('Exodus', 3, shemot);
    expect(chapterLine('Exodus', 4, undefined, line)).toBe(line);
    expect(chapterLine('Leviticus', 3, undefined, line)).toBeNull();
  });
});

describe('points', () => {
  const points = [1, 4, 6].map((verse) => ({ verse, en: '', he: '' }));
  it('end where the next one starts, and the last at the end of the chapter', () => {
    expect([0, 1, 2].map((i) => pointEnd(points, i, 22))).toEqual([3, 5, 22]);
  });
  it('hold every verse up to the next point', () => {
    expect([1, 3, 4, 5, 6, 22].map((v) => pointAt(points, v))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(pointAt([], 5)).toBe(0);
  });
});
