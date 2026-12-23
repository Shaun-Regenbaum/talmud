import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_CATEGORY_ORDER,
  type BackgroundGroup,
  orderBackgroundGroups,
  partitionBackgroundTerms,
} from '../src/client/backgroundGroups';
import { CODE_ENRICHMENTS, CODE_MARKS } from '../src/worker/code-marks';
import { DAF_BACKGROUND_CONCEPTS_OUTPUT_SCHEMA } from '../src/worker/output-schemas';

const term = (t: string, gloss = 'a gloss') => ({ term: t, termHe: '', gloss });

describe('orderBackgroundGroups — normalize the daf-background.concepts output', () => {
  it('orders groups into the canonical category order regardless of input order', () => {
    const input: BackgroundGroup[] = [
      { category: 'assumed-prior', terms: [term('prior')] },
      { category: 'realia', terms: [term('maneh')] },
      { category: 'legal-concepts', terms: [term('shemira')] },
    ];
    expect(orderBackgroundGroups(input).map((g) => g.category)).toEqual([
      'legal-concepts',
      'realia',
      'assumed-prior',
    ]);
  });

  it('drops groups with no usable terms (empty array stays out)', () => {
    const input: BackgroundGroup[] = [
      { category: 'legal-concepts', terms: [] },
      { category: 'realia', terms: [term('maneh')] },
    ];
    expect(orderBackgroundGroups(input).map((g) => g.category)).toEqual(['realia']);
  });

  it('drops terms missing a label or a gloss', () => {
    const input: BackgroundGroup[] = [
      {
        category: 'realia',
        terms: [
          term('maneh'),
          { term: '', termHe: '', gloss: 'x' },
          { term: 'ox', termHe: '', gloss: '' },
        ],
      },
    ];
    const out = orderBackgroundGroups(input);
    expect(out).toHaveLength(1);
    expect(out[0].terms.map((t) => t.term)).toEqual(['maneh']);
  });

  it('ignores unknown categories the LLM might invent', () => {
    const input = [
      { category: 'mysticism', terms: [term('sefirot')] },
      { category: 'realia', terms: [term('maneh')] },
    ] as unknown as BackgroundGroup[];
    expect(orderBackgroundGroups(input).map((g) => g.category)).toEqual(['realia']);
  });

  it('drops the retired "persons" category (who-argues-what belongs to Overview)', () => {
    const input = [
      { category: 'persons', terms: [term('Rava')] },
      { category: 'legal-concepts', terms: [term('shemira')] },
    ] as unknown as BackgroundGroup[];
    expect(orderBackgroundGroups(input).map((g) => g.category)).toEqual(['legal-concepts']);
    expect(BACKGROUND_CATEGORY_ORDER).not.toContain('persons');
  });

  it('merges duplicate emissions of the same category', () => {
    const input: BackgroundGroup[] = [
      { category: 'legal-concepts', terms: [term('a')] },
      { category: 'legal-concepts', terms: [term('b')] },
    ];
    const out = orderBackgroundGroups(input);
    expect(out).toHaveLength(1);
    expect(out[0].terms.map((t) => t.term)).toEqual(['a', 'b']);
  });

  it('empty / undefined / non-array in -> empty out', () => {
    expect(orderBackgroundGroups([])).toEqual([]);
    expect(orderBackgroundGroups(undefined)).toEqual([]);
    expect(orderBackgroundGroups('nope' as unknown as BackgroundGroup[])).toEqual([]);
  });
});

describe('daf-background registry wiring', () => {
  const mark = CODE_MARKS.find((m) => m.id === 'daf-background');
  const concepts = CODE_ENRICHMENTS.find((e) => e.id === 'daf-background.concepts');
  const synthesis = CODE_ENRICHMENTS.find((e) => e.id === 'daf-background.synthesis');

  const depKey = (d: unknown): string =>
    typeof d === 'string'
      ? d
      : d && typeof d === 'object' && 'enrichment' in d
        ? `e:${(d as { enrichment: string }).enrichment}`
        : d && typeof d === 'object' && 'mark' in d
          ? `m:${(d as { mark: string }).mark}`
          : '?';

  it('the mark exists, is reader-visible (not experimental), and renders as a chip', () => {
    expect(mark).toBeTruthy();
    expect(mark!.experimental).toBeFalsy();
    expect((mark!.render as { kind?: string }).kind).toBe('chip');
    expect(mark!.anchor).toBe('whole-daf');
  });

  it('concepts is an augment-content leaf grounded on gemara + context + argument sections', () => {
    expect(concepts).toBeTruthy();
    expect(concepts!.mode).toBe('augment-content');
    expect(concepts!.target_mark).toBe('daf-background');
    const deps = (concepts!.dependencies ?? []).map(depKey);
    expect(deps).toContain('gemara');
    expect(deps).toContain('context');
    expect(deps).toContain('m:argument');
  });

  it('synthesis is an aggregate that depends on the concepts leaf', () => {
    expect(synthesis).toBeTruthy();
    expect(synthesis!.mode).toBe('aggregate');
    const deps = (synthesis!.dependencies ?? []).map(depKey);
    expect(deps).toContain('e:daf-background.concepts');
  });
});

describe('DAF_BACKGROUND_CONCEPTS_OUTPUT_SCHEMA contract', () => {
  it('is a strict response format with the expected name', () => {
    expect(DAF_BACKGROUND_CONCEPTS_OUTPUT_SCHEMA.name).toBe('daf_background_concepts');
    expect(DAF_BACKGROUND_CONCEPTS_OUTPUT_SCHEMA.strict).toBe(true);
  });

  it('locks the four categories and the term fields', () => {
    const json = JSON.stringify(DAF_BACKGROUND_CONCEPTS_OUTPUT_SCHEMA.schema);
    for (const cat of BACKGROUND_CATEGORY_ORDER) expect(json).toContain(cat);
    for (const key of ['groups', 'terms', 'term', 'termHe', 'gloss']) expect(json).toContain(key);
  });
});

describe('partitionBackgroundTerms — prioritize core concepts and collapse the rest', () => {
  it('keeps small lists (<= 5 terms) flat and uncollapsed', () => {
    const groups: BackgroundGroup[] = [
      { category: 'legal-concepts', terms: [term('A'), term('B'), term('C')] },
      { category: 'realia', terms: [term('D')] },
    ];
    const out = partitionBackgroundTerms(groups, { introText: 'A and B' });
    expect(out.prioritized).toBe(false);
    expect(out.essential).toEqual([]);
    expect(out.restGroups).toEqual(groups);
  });

  it('promotes concepts named in the intro sentence first (in order) and removes duplicates from restGroups', () => {
    const groups: BackgroundGroup[] = [
      {
        category: 'legal-concepts',
        terms: [
          { term: 'Verbal analogy', termHe: 'גזירה שווה', gloss: 'g1' },
          { term: 'Lashes', termHe: 'מלקות', gloss: 'g2' },
          { term: 'Substitution', termHe: 'תמורה', gloss: 'g3' },
          { term: 'Misuse', termHe: 'מעילה', gloss: 'g4' },
          { term: 'Prohibition without an action', termHe: 'לאו שאין בו מעשה', gloss: 'g5' },
          { term: 'Piggul', termHe: 'פיגול', gloss: 'g6' },
        ],
      },
      {
        category: 'realia',
        terms: [{ term: 'Libations', termHe: 'נסכים', gloss: 'g7' }],
      },
      {
        category: 'assumed-prior',
        terms: [
          { term: 'Leviticus 27:10', termHe: 'ויקרא כז:י', gloss: 'g8' },
          { term: 'Leviticus 5:15', termHe: 'ויקרא ה:טו', gloss: 'g9' },
        ],
      },
    ];

    const out = partitionBackgroundTerms(groups, {
      introText:
        'This daf assumes you know תמורה, מעילה, and that a לאו שאין בו מעשה is exempt from מלקות.',
    });

    expect(out.prioritized).toBe(true);
    expect(out.essential.map((t) => t.termHe)).toEqual([
      'תמורה',
      'מעילה',
      'לאו שאין בו מעשה',
      'מלקות',
    ]);
    // None of the essential items repeat inside restGroups
    const restNames = out.restGroups.flatMap((g) => g.terms.map((t) => t.termHe));
    for (const he of ['תמורה', 'מעילה', 'לאו שאין בו מעשה', 'מלקות']) {
      expect(restNames).not.toContain(he);
    }
    expect(out.restGroups.map((g) => g.category)).toEqual([
      'legal-concepts',
      'realia',
      'assumed-prior',
    ]);
    expect(out.restGroups[0].terms.map((t) => t.term)).toEqual(['Verbal analogy', 'Piggul']);
  });

  it('pads to 4 essential items from legal-concepts when intro names fewer', () => {
    const groups: BackgroundGroup[] = [
      {
        category: 'legal-concepts',
        terms: [term('One'), term('Two'), term('Three'), term('Four'), term('Five'), term('Six')],
      },
      { category: 'assumed-prior', terms: [term('Verse 1'), term('Verse 2')] },
    ];
    const out = partitionBackgroundTerms(groups, { introText: 'This daf mentions Five.' });
    expect(out.prioritized).toBe(true);
    expect(out.essential.map((t) => t.term)).toEqual(['Five', 'One', 'Two', 'Three']);
    expect(out.restGroups[0].terms.map((t) => t.term)).toEqual(['Four', 'Six']);
  });

  it('falls back to flat view when no essential terms can be selected', () => {
    const groups: BackgroundGroup[] = [
      {
        category: 'assumed-prior',
        terms: [
          term('Verse 1'),
          term('Verse 2'),
          term('Verse 3'),
          term('Verse 4'),
          term('Verse 5'),
          term('Verse 6'),
        ],
      },
    ];
    const out = partitionBackgroundTerms(groups, { introText: 'Unrelated intro text.' });
    expect(out.prioritized).toBe(false);
    expect(out.essential).toEqual([]);
    expect(out.restGroups).toEqual(groups);
  });

  it('strips nikud, handles maqaf as space, and avoids partial Latin word matches', () => {
    const groups: BackgroundGroup[] = [
      {
        category: 'legal-concepts',
        terms: [
          { term: 'Vow', termHe: 'בֵּית־דִּין', gloss: 'g2' },
          { term: 'Three', termHe: '', gloss: 'g3' },
          { term: 'Four', termHe: '', gloss: 'g4' },
          { term: 'Five', termHe: '', gloss: 'g5' },
          { term: 'Six', termHe: '', gloss: 'g6' },
        ],
      },
      {
        category: 'realia',
        terms: [{ term: 'Ram', termHe: '', gloss: 'g1' }],
      },
    ];
    const out = partitionBackgroundTerms(groups, {
      introText: 'This framework discusses בית דין rulings.',
      overviewText: 'Overview mentions Six.',
    });
    expect(out.essential[0].term).toBe('Vow');
    expect(out.essential[1].term).toBe('Six');
    // "Ram" must NOT match inside "framework"
    expect(out.essential.map((t) => t.term)).not.toContain('Ram');
  });
});
