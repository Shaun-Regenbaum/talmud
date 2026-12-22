import { formatProse } from '@corpus/core/text/prose';
import { describe, expect, it } from 'vitest';
import { proseIn, proseText } from '../src/lib/prose';

// Name spellings from the existing dictionary; terms from parsha.test.ts.
const terms = [{ he: 'ברכה', en: 'blessing' }];

describe('Tanach generated prose', () => {
  it('uses the same formatter for known names', () => {
    const input = 'Rashi (רש"י); Ramban (רמב"ן)';
    expect(proseText(input, 'en')).toBe('רש״י (Rashi); רמב״ן (Ramban)');
    expect(proseText(input, 'en')).toBe(formatProse(input, { lang: 'en' }));
  });
  it('uses supplied Hebrew terms without guessing at ordinary English words', () => {
    expect(proseText('a blessing and a curse', 'en', terms)).toBe('a blessing and a curse');
    expect(proseText('ברכה (blessing); ברכה (blessing)', 'en', terms)).toBe(
      'ברכה (blessing); ברכה',
    );
    expect(proseText('blessing (ברכה)', 'en', terms)).toBe('ברכה (blessing)');
  });
  it('preserves Hebrew fields and follows the actual fallback language', () => {
    const hebrew = 'וזאת הברכה';
    expect(proseText(hebrew, 'he', terms)).toBe(hebrew);
    expect(proseIn('en', '', hebrew, terms)).toBe(hebrew);
    expect(proseIn('he', 'Rashi (רש"י)', '')).toBe('רש״י (Rashi)');
    expect(proseIn('he', 'Rashi', hebrew)).toBe(hebrew);
  });
  it('formats a copied multi-paragraph note with the same first mentions as its display', () => {
    expect(proseIn('en', 'Rashi; Rashi\n\nRashi; Rashi', '')).toBe(
      'רש״י (Rashi); רש״י\n\nרש״י (Rashi); רש״י',
    );
  });
});
