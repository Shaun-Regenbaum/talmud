import { describe, expect, it } from 'vitest';
import type { ProseLang } from '../src/text/languages';
import { findBackwards, turnRound } from '../src/text/wordOrder';

/** Turn every mention round at the phrase given, or leave it when null. */
const turn = (text: string, phrases: (string | null)[], lang: ProseLang = 'en') => {
  const found = findBackwards(text, lang);
  expect(found).toHaveLength(phrases.length);
  const picks = found.map((f, i) => {
    if (phrases[i] === null) return null;
    const at = f.options.findIndex((o) => o.text === phrases[i]);
    expect(at, `${phrases[i]} is offered`).toBeGreaterThanOrEqual(0);
    return at;
  });
  return turnRound(text, lang, found, picks);
};

describe('findBackwards', () => {
  it('offers every phrase ending at the Hebrew, inside its own clause', () => {
    const [f] = findBackwards('He ate, on Pesach, the flat unleavened loaf (מצה) at night.', 'en');
    expect(f.he).toBe('מצה');
    expect(f.options.map((o) => o.text)).toEqual([
      'loaf',
      'unleavened loaf',
      'flat unleavened loaf',
    ]);
  });

  it.each([
    ['already the right way round', 'eats מצה (unleavened bread) at night'],
    ['a name the reader’s rules place', 'as Rabbi Akiva (רבי עקיבא) holds'],
    ['a stray after a function word', 'the (מליקה) procedure'],
    ['a quotation', "the phrase 'from that day' (מאותו היום)"],
    ['a source reference', 'as he says (שבת 5b)'],
    ['the rule itself', 'states the rule (אינו מזה על הפרוכת אלא כנגד הפרוכת)'],
    ['a parenthesis on its own line', 'the unleavened loaf\n\n(מצה)'],
    ['no Hebrew at all', 'a rule (with a note)'],
  ])('finds nothing in %s', (_name, text) => {
    expect(findBackwards(text, 'en')).toEqual([]);
  });

  it('never looks at Hebrew notes', () => {
    expect(findBackwards('the flat unleavened loaf (מצה)', 'he')).toEqual([]);
  });
});

describe('turnRound', () => {
  it('keeps the article outside and everything else as it was', () => {
    expect(turn('This is a needless stringency (חומרא), he says.', ['needless stringency'])).toBe(
      'This is a חומרא (needless stringency), he says.',
    );
  });

  it('leaves a mention nobody is sure about', () => {
    const text = 'a loose bolt is a rabbinic one (תוספות) here';
    expect(turn(text, [null])).toBe(text);
  });

  it('follows the reader’s rule for a repeat', () => {
    expect(turn('a flat loaf (מצה), then the flat loaf (מצה)', ['flat loaf', 'flat loaf'])).toBe(
      'a מצה (flat loaf), then the מצה',
    );
    expect(turn('a loaf (מצה), then the loaf (מצה)', ['loaf', 'loaf'])).toBe(
      'a מצה (loaf), then the loaf',
    );
    expect(turn('a loaf (מצה)\n\nthe loaf (מצה)', ['loaf', 'loaf'])).toBe(
      'a מצה (loaf)\n\nthe מצה (loaf)',
    );
  });

  it('takes a glued French article in with its phrase', () => {
    expect(turn("le pouvoir de l'Ange de la Mort (מלאך המות) ici", ['Ange de la Mort'], 'fr')).toBe(
      "le pouvoir de מלאך המות (l'Ange de la Mort) ici",
    );
  });

  it('is done after one pass', () => {
    const once = turn('a needless stringency (חומרא) here', ['needless stringency']);
    expect(findBackwards(once, 'en')).toEqual([]);
  });
});
