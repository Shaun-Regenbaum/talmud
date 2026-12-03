import { describe, expect, it } from 'vitest';
import { printedWordRange } from '../src/client/shiur-demo/printedMatch';
import { shouldReveal, visibleTargetTop } from '../src/client/shiur-demo/scroll';

describe('speech reveal', () => {
  it('reveals only first highlight on a new page while following', () => {
    expect(shouldReveal({ revealedPage: null }, '32b', true, true, true)).toBe(true);
    expect(shouldReveal({ revealedPage: '32b' }, '32b', true, true, true)).toBe(false);
    expect(shouldReveal({ revealedPage: '32b' }, '33a', true, true, true)).toBe(true);
    expect(shouldReveal({ revealedPage: null }, '32b', true, false, true)).toBe(false);
    expect(shouldReveal({ revealedPage: null }, '32b', false, true, true)).toBe(false);
    expect(shouldReveal({ revealedPage: null }, '32b', true, true, false)).toBe(false);
  });
  it('targets visible area between sticky header and bottom player', () => {
    const top = visibleTargetTop(844, 60, 650);
    expect(top).toBeGreaterThan(60);
    expect(top).toBeLessThan(650);
  });
});
describe('printed edition quotations', () => {
  it('expands only listed standard abbreviations and preserves word bounds', () => {
    expect(printedWordRange(['א"ל', 'והלא', 'דברים', 'ק"ו'], 'אמר לו והלא דברים קל וחומר')).toEqual(
      [0, 4],
    );
    expect(
      printedWordRange(
        ['לפני', 'מלך', 'מלכי', 'המלכים', 'הקב"ה'],
        'לפני מלך מלכי המלכים הקדוש ברוך הוא',
      ),
    ).toEqual([0, 5]);
    expect(printedWordRange(['לפיכך', 'כך', 'אני'], 'כך')).toEqual([1, 2]);
    expect(printedWordRange(['כך', 'כך'], 'כך')).toBeNull();
    expect(printedWordRange(['השר'], 'הגמון')).toBeNull();
    expect(printedWordRange(['א"ל', 'והלא'], 'לו והלא')).toBeNull();
  });
});
