import type { ContextItem } from '@corpus/core/context/types';
import { describe, expect, it } from 'vitest';
import {
  formatSectionContextForSegment,
  formatSegmentStudyAids,
  formatStorySages,
} from '../src/lib/note-context';

describe('formatStorySages', () => {
  it('resolves sages within the story range (+1 line margin) and deduplicates by slug', () => {
    const out = formatStorySages(
      [
        { startSegIdx: 3, endSegIdx: 3, fields: { name: 'Rabban Gamliel', nameHe: 'רבן גמליאל' } },
        { startSegIdx: 3, endSegIdx: 3, fields: { name: 'Rabban Gamliel', nameHe: 'רבן גמליאל' } },
        { startSegIdx: 12, endSegIdx: 12, fields: { name: 'Abaye', nameHe: 'אביי' } },
      ],
      { start: 3, end: 3 },
      (name) =>
        name === 'Rabban Gamliel'
          ? {
              slug: 'rabban-gamliel-of-yavneh',
              entry: {
                canonical: 'Rabban Gamliel of Yavneh',
                canonicalHe: 'רבן גמליאל',
                generation: 'T2',
                region: 'israel',
                places: ['Yavneh'],
                bio: 'Nasi of the Sanhedrin in Yavneh after the destruction of the Second Temple.',
              },
            }
          : null,
      (slug) =>
        slug === 'rabban-gamliel-of-yavneh'
          ? {
              data: {
                teachers: [{ name: 'Rabban Yochanan ben Zakkai' }],
                students: [{ name: 'Rabbi Akiva' }],
                family: [{ name: 'Rabbi Eliezer', relation: 'brother-in-law' }],
              },
            }
          : null,
    );
    expect(out).toContain('Rabban Gamliel of Yavneh (רבן גמליאל)');
    expect(out).toContain('T2 · Eretz Yisrael · places: Yavneh');
    expect(out).toContain('teachers: Rabban Yochanan ben Zakkai');
    expect(out).toContain('brother-in-law: Rabbi Eliezer');
    expect(out).not.toContain('Abaye');
    expect(out.split('\n')).toHaveLength(1);
  });

  it('returns a clear sentinel when no sages match', () => {
    expect(
      formatStorySages(
        [],
        { start: 0, end: 1 },
        () => null,
        () => null,
      ),
    ).toBe('(no sage registry entries matched these lines)');
  });
});

describe('formatSectionContextForSegment', () => {
  it('returns the title and summary of the section containing the segment', () => {
    const out = formatSectionContextForSegment(
      [
        { startSegIdx: 0, endSegIdx: 2, fields: { title: 'Opening', summary: 'First topic.' } },
        {
          startSegIdx: 3,
          endSegIdx: 6,
          fields: { title: 'Time of Shema', summary: 'Debates when evening Shema ends.' },
        },
      ],
      4,
    );
    expect(out).toBe('Section "Time of Shema": Debates when evening Shema ends.');
  });

  it('returns empty string when no section covers the segment', () => {
    expect(formatSectionContextForSegment([], 0)).toBe('');
  });
});

describe('formatSegmentStudyAids', () => {
  const items: ContextItem[] = [
    {
      source: 'dafyomi:tosfos',
      sourceLabel: 'Tosafot explanation',
      kind: 'tosfos',
      key: 't1',
      segs: [0],
      title: { en: 'From when' },
      body: { en: 'Tosafot ask why we read Shema before nightfall.' },
    },
    {
      source: 'dafyomi:insights',
      sourceLabel: 'Insights',
      kind: 'insights',
      key: 'i1',
      segs: [2],
      title: { en: 'Later line' },
      body: { en: 'Different segment.' },
    },
    {
      source: 'sefaria-rashi',
      sourceLabel: 'Rashi',
      kind: 'rashi',
      key: 'r1',
      segs: [0],
      body: { he: 'רש"י' },
    },
  ];

  it('keeps only allowed sources anchored to the target segment(s)', () => {
    const out = formatSegmentStudyAids(items, [0], new Set(['dafyomi:tosfos', 'dafyomi:insights']));
    expect(out).toContain('[Tosafot explanation: From when]');
    expect(out).toContain('Tosafot ask why we read Shema before nightfall.');
    expect(out).not.toContain('Different segment');
    expect(out).not.toContain('Rashi');
  });
});
