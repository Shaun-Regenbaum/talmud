import { describe, expect, it } from 'vitest';
import {
  frenchChecks,
  parseJsonLoose,
  rateWithInterval,
  ruleOf,
  scoreAbbrev,
  scoreHolds,
  scorePlanted,
  scoreRule,
} from '../../src/lib/eval/score';

describe('parseJsonLoose', () => {
  it('reads fenced and chatty replies', () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Sure! {"a":2} done')).toEqual({ a: 2 });
    expect(parseJsonLoose('no json here')).toBeNull();
  });
});

describe('rule answers', () => {
  it('accepts English, French and Hebrew spellings of one rule', () => {
    for (const a of ['gezera shava', 'Gezerah Shavah', 'guézéra chava', 'גזירה שוה', 'גז"ש'])
      expect(ruleOf(a)).toBe('gezera-shava');
    for (const a of ['kal vachomer', 'kal vehomer', 'קל וחומר', 'kal va-chomer'])
      expect(ruleOf(a)).toBe('kal-vachomer');
    expect(ruleOf('hekesh')).toBe('hekesh');
    expect(ruleOf('היקש')).toBe('hekesh');
    expect(ruleOf('none')).toBe('none');
  });
  it('does not confuse one rule with another', () => {
    expect(scoreRule('hekesh', 'gezera-shava')).toBe(false);
    expect(scoreRule('gezera-shava', 'gezera-shava')).toBe(true);
    expect(ruleOf('analogy')).toBeNull();
  });
});

describe('abbreviations', () => {
  it('matches the key ignoring vowels and quotes', () => {
    expect(scoreAbbrev('קל וחומר', 'קל וחומר')).toBe(true);
    expect(scoreAbbrev('קַל וָחוֹמֶר', 'קל וחומר')).toBe(true);
    expect(scoreAbbrev('it means קל וחומר here', 'קל וחומר')).toBe(true);
    expect(scoreAbbrev('גזירה שוה', 'קל וחומר')).toBe(false);
    expect(scoreAbbrev('', 'קל וחומר')).toBe(false);
    expect(scoreAbbrev('מנא לן', ['מנא ליה', 'מנא לן'])).toBe(true);
  });
});

describe('planted claims', () => {
  it('compares booleans', () => {
    expect(scorePlanted(true, true)).toBe(true);
    expect(scorePlanted(false, true)).toBe(false);
    expect(scorePlanted('false', false)).toBe(true);
  });
});

describe('who holds which view', () => {
  const key = { 'רמב"ם': 1, 'ר"ן': 0, 'ראב"ד': 0 };
  it('marks each authority on its own', () => {
    expect(scoreHolds({ 'רמב"ם': 1, 'ר"ן': 0, 'ראב"ד': 1 }, key)).toEqual({
      'רמב"ם': true,
      'ר"ן': true,
      'ראב"ד': false,
    });
  });
  it('takes numbers written as text and counts a missing authority as wrong', () => {
    expect(scoreHolds({ 'רמב"ם': '1', 'ר"ן': ' 0 ' }, key)).toEqual({
      'רמב"ם': true,
      'ר"ן': true,
      'ראב"ד': false,
    });
    expect(Object.values(scoreHolds(null, key)).every((x) => x === false)).toBe(true);
  });
});

describe('frenchChecks', () => {
  const good =
    'רבי יוחנן (Rabbi Yohanan) enseigne que la Guemara permet cela, selon Rachi et les Tossafot. Vous voyez que le verset le dit.';
  it('passes a clean French sentence', () => {
    const r = frenchChecks(good);
    expect(r.ok).toBe(true);
    expect(r.frenchShare).toBeGreaterThan(0.8);
  });
  it('flags English spellings the directive forbids', () => {
    const r = frenchChecks('La Gemara et Rashi disent que Tosafot demande pourquoi.');
    expect(r.forbiddenSpellings).toEqual(expect.arrayContaining(['Gemara', 'Rashi', 'Tosafot']));
    expect(r.ok).toBe(false);
  });
  it('flags a sage named in French letters first', () => {
    const r = frenchChecks(
      'Rabbi Akiva dit que le verset est clair. רבי עקיבא (Rabbi Akiva) répète.',
    );
    expect(r.hebrewFirstViolations).toContain('Rabbi Akiva');
    expect(
      frenchChecks('רבי עקיבא (Rabbi Akiva) dit que le verset est clair.').hebrewFirstViolations,
    ).toEqual([]);
  });
  it('allows tu inside a translated verse', () => {
    expect(
      frenchChecks('Le verset « tu ne mangeras pas » est cité par רבי עקיבא (Rabbi Akiva).')
        .informalYou,
    ).toBe(false);
  });
  it('flags English prose and tu', () => {
    expect(
      frenchChecks('The verse says that this is the rule and we are done.').frenchShare,
    ).toBeLessThan(0.2);
    expect(frenchChecks('Tu vois que le verset le dit.').informalYou).toBe(true);
  });
  it('flags Hebrew that is not in the source', () => {
    const src = 'המוציא מחבירו עליו הראיה';
    expect(
      frenchChecks('Le principe « המוציא מחבירו עליו הראיה » est cité.', src).invented,
    ).toEqual([]);
    expect(frenchChecks('Le principe « כל מה שלא כתוב כאן » est cité.', src).invented.length).toBe(
      1,
    );
  });
});

describe('rateWithInterval', () => {
  it('is repeatable and brackets the rate', () => {
    const hits = [true, true, true, false, false, true, false, true, true, true];
    const a = rateWithInterval(hits);
    expect(a).toEqual(rateWithInterval(hits));
    expect(a.rate).toBeCloseTo(0.7);
    expect(a.lo).toBeLessThanOrEqual(0.7);
    expect(a.hi).toBeGreaterThanOrEqual(0.7);
  });
});
