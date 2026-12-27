import { describe, expect, it } from 'vitest';
import {
  GEMARA_MIN,
  MIDRASH_MIN,
  passageHref,
  standoutMarginIcons,
  verseKinds,
} from '../src/lib/sources';

const verse = (over: Partial<Parameters<typeof verseKinds>[0]>) => ({
  verse: 1,
  rishonim: 0,
  rich: false,
  gemara: 0,
  midrash: 0,
  ...over,
});

describe('verseKinds', () => {
  it('gives nothing for a bare verse', () => {
    expect(verseKinds(verse({}))).toEqual([]);
  });

  it('flags rishonim on rich, regardless of count', () => {
    expect(verseKinds(verse({ rich: true }))).toEqual(['rishonim']);
    expect(verseKinds(verse({ rishonim: 7, rich: false }))).toEqual([]);
  });

  it('applies the gemara and midrash thresholds exactly', () => {
    expect(verseKinds(verse({ gemara: GEMARA_MIN - 1 }))).toEqual([]);
    expect(verseKinds(verse({ gemara: GEMARA_MIN }))).toEqual(['gemara']);
    expect(verseKinds(verse({ midrash: MIDRASH_MIN - 1 }))).toEqual([]);
    expect(verseKinds(verse({ midrash: MIDRASH_MIN }))).toEqual(['midrash']);
  });

  it('keeps display order rishonim, gemara, midrash', () => {
    expect(verseKinds(verse({ rich: true, gemara: 9, midrash: 9 }))).toEqual([
      'rishonim',
      'gemara',
      'midrash',
    ]);
  });
});

describe('standoutMarginIcons', () => {
  it('caps margin icons on dense chapters to the highest-signal verses', () => {
    const dense = Array.from({ length: 22 }, (_, i) =>
      verse({ verse: i + 1, rich: true, gemara: i + 1, midrash: 10 }),
    );
    const picked = standoutMarginIcons(dense, 6);
    expect(picked.size).toBe(6);
    expect([...picked.keys()].sort((a, b) => a - b)).toEqual([17, 18, 19, 20, 21, 22]);
  });
});

describe('passageHref', () => {
  it('links Bavli references straight to talmud.dev', () => {
    expect(passageHref('Sotah 11b:4')).toBe('https://talmud.dev/daf/Sotah/11b');
    expect(passageHref('Bava Metzia 86b:2-5')).toBe('https://talmud.dev/daf/Bava_Metzia/86b');
    expect(passageHref('Berakhot 2a')).toBe('https://talmud.dev/daf/Berakhot/2a');
  });

  it('keeps non-Bavli references on Sefaria', () => {
    expect(passageHref('Jerusalem Talmud Berakhot 1:1')).toBe(
      'https://www.sefaria.org/Jerusalem.Talmud.Berakhot.1.1',
    );
    expect(passageHref('Exodus Rabbah 1:8')).toBe('https://www.sefaria.org/Exodus.Rabbah.1.8');
  });
});
