import { describe, expect, it } from 'vitest';
import { dropRepeatedGlosses, type GlossedTerm, glossKey, indexGlosses } from '../src/text/glosses';
import { CANONICAL_HEBREW_TERMS } from '../src/text/hebrewTerms';
import { PROSE_LANGUAGES } from '../src/text/languages';

// A term is explained in parentheses once per paragraph; the hover card carries
// the meaning after that. Only a parenthesis that restates the term's own
// meaning is ever removed.

const en = PROSE_LANGUAGES.en;
const KOHEN: GlossedTerm = { surfaces: ['כהן', 'Kohen'], gloss: 'a Temple priest' };
const drop = (text: string, terms: readonly GlossedTerm[] = [KOHEN]) =>
  dropRepeatedGlosses(text, indexGlosses(terms, en), en);
const GENERAL = CANONICAL_HEBREW_TERMS.map((t) => ({ surfaces: [t.hebrew], gloss: t.gloss }));

it('compares meanings without case, articles or closing punctuation', () => {
  expect(glossKey('The Binding Law.', en)).toBe('binding law');
  expect(glossKey('  "after the fact"  ', en)).toBe('after the fact');
  expect(glossKey('a Temple priest', en)).toBe('temple priest');
});

describe('dropRepeatedGlosses', () => {
  it.each([
    [
      'keeps the first and drops a later repeat',
      'A Kohen (a Temple priest) serves; later the Kohen (a Temple priest) eats.',
      'A Kohen (a Temple priest) serves; later the Kohen eats.',
    ],
    [
      'keeps the first explanation even when the first mention had none',
      'The Kohen serves; a Kohen (a Temple priest) eats.',
      'The Kohen serves; a Kohen (a Temple priest) eats.',
    ],
    [
      'counts the Hebrew and the English as one term',
      'A Kohen (a Temple priest) serves; כהן (a Temple priest) again.',
      'A Kohen (a Temple priest) serves; כהן again.',
    ],
    [
      'drops a shorter form of the same meaning',
      'A Kohen (a Temple priest) serves; the Kohen (priest) eats.',
      'A Kohen (a Temple priest) serves; the Kohen eats.',
    ],
    [
      'closes the gap before punctuation',
      'A Kohen (a Temple priest) serves; the Kohen (a Temple priest), too.',
      'A Kohen (a Temple priest) serves; the Kohen, too.',
    ],
    [
      'touches nothing further along',
      'A Kohen (a Temple priest) serves; later Kohen (a Temple priest) quotes "A  B".',
      'A Kohen (a Temple priest) serves; later Kohen quotes "A  B".',
    ],
  ])('%s', (_name, input, expected) => {
    expect(drop(input)).toBe(expected);
    expect(drop(expected)).toBe(expected);
  });

  it.each([
    'A Kohen (a Temple priest) serves; the Kohen (according to Rashi) may.',
    'Plain text, nothing to do.',
  ])('keeps a real qualifier: %s', (input) => {
    expect(drop(input)).toBe(input);
  });

  it('keeps a qualifier that repeats or contains the meaning', () => {
    for (const input of [
      'הלכה (according to Rashi) is strict; later הלכה (according to Rashi) is lenient.',
      'הלכה (binding law) applies; later הלכה (not binding law in this case) is only custom.',
    ])
      expect(drop(input, GENERAL)).toBe(input);
  });

  it('handles a meaning with parentheses of its own, and adjacent repeats', () => {
    expect(
      drop(
        'סימן (a shechita organ (trachea / esophagus)) is cut; another סימן (a shechita organ (trachea / esophagus)) is checked.',
        GENERAL,
      ),
    ).toBe('סימן (a shechita organ (trachea / esophagus)) is cut; another סימן is checked.');
    expect(drop('הלכה (binding law); later הלכה (binding law) (binding law).', GENERAL)).toBe(
      'הלכה (binding law); later הלכה.',
    );
  });

  it('is quick on a parenthesis that never closes', () => {
    const input = `A Kohen (${'a'.repeat(5000)}`;
    const start = Date.now();
    expect(drop(input)).toBe(input);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
