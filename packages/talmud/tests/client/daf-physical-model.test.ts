// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DafViewPiece } from '../../src/client/dafViewStore';
import { gutterSideFor } from '../../src/client/GutterIcons';

const mockPieces = new Map<string, DafViewPiece>();

vi.mock('../../src/client/dafViewStore', () => ({
  dafViewVersion: () => 1,
  dafViewWholeDafResult: (producerId: string) => {
    const piece = mockPieces.get(producerId);
    return piece ? { parsed: piece.parsed, content: '' } : undefined;
  },
  dafViewPiecesByProducer: (producerId: string) =>
    Array.from(mockPieces.values()).filter((p) => p.producerId === producerId),
}));

import { buildDafPhysicalSummary, readDafOverviewBrief } from '../../src/client/dafPhysicalModel';

function setPiece(key: string, producerId: string, parsed: unknown, instanceId?: string) {
  mockPieces.set(key, {
    producerId,
    kind: 'mark',
    label: producerId,
    instanceId,
    parsed,
  });
}

describe('dafPhysicalModel', () => {
  beforeEach(() => {
    mockPieces.clear();
  });

  it('computes coverage, kinds, and Rishonim/Halacha/Aggadah weights per section', () => {
    setPiece('rishonim', 'rishonim', {
      instances: [
        { segIdx: 0, fields: { commentCount: 6, works: ['Rashi', 'Tosafot', 'Rashba', 'Rif'] } },
        { segIdx: 1, fields: { commentCount: 2, works: ['Rashi'] } },
      ],
    });
    setPiece('halacha', 'halacha', {
      instances: [
        {
          startSegIdx: 0,
          endSegIdx: 0,
          fields: { topic: 'Entering a ruin', summary: 'One may not pray in a ruin.' },
        },
      ],
    });
    setPiece(
      'halacha.codification::entering_a_ruin',
      'halacha.codification',
      {
        mishnehTorah: { ref: 'MT 1:1' },
        shulchanAruch: { ref: 'OC 90:5' },
      },
      'entering_a_ruin',
    );
    setPiece('aggadata', 'aggadata', {
      instances: [
        {
          startSegIdx: 2,
          endSegIdx: 3,
          fields: { title: 'Elijah in a ruin', summary: 'Rabbi Yosei meets Elijah.' },
        },
      ],
    });

    const summary = buildDafPhysicalSummary({
      tractate: 'Berakhot',
      page: '3a',
      sections: [
        {
          title: 'Opening Mishnah',
          startSegIdx: 0,
          endSegIdx: 0,
          summary: '',
          excerpt: '',
          rabbis: [],
        },
        {
          title: 'Gemara analysis',
          startSegIdx: 1,
          endSegIdx: 1,
          summary: '',
          excerpt: '',
          rabbis: [],
        },
        {
          title: 'Story of Rabbi Yosei',
          startSegIdx: 2,
          endSegIdx: 3,
          summary: '',
          excerpt: '',
          rabbis: [],
        },
      ],
      spines: [],
      profiles: [],
      segLengths: [200, 100, 300, 300],
    });

    expect(summary.realPartCount).toBe(3);
    expect(summary.hasCommentaryData).toBe(true);
    expect(summary.hasHalachaData).toBe(true);
    expect(summary.hasAggadahData).toBe(true);

    expect(summary.regions[0].kind).toBe('mishnah');
    expect(summary.regions[0].rishonimWorks).toEqual(['Rashba', 'Rif']);
    expect(summary.regions[0].halachaCodes).toEqual(['Rambam', 'Shulchan Aruch']);
    expect(summary.regions[0].halachaWeight).toBeGreaterThan(0);

    expect(summary.regions[2].kind).toBe('story');
    expect(summary.regions[2].aggadahWeight).toBeGreaterThan(0);
    expect(summary.regions[2].pct).toBeGreaterThan(summary.regions[1].pct);
  });

  it('deduplicates overlapping concepts, halacha, and stories and orders by overview mentions', () => {
    setPiece('argument-overview.synthesis', 'argument-overview.synthesis', {
      synthesis:
        'This daf discusses entering a ruin, then the night watches, and ends with David and Ahitophel.',
    });
    setPiece('daf-background.concepts', 'daf-background.concepts', {
      groups: [
        {
          category: 'legal-concepts',
          terms: [
            { term: 'The three watches of the night', gloss: 'Three equal watches.' },
            { term: 'The four watches of the night', gloss: 'Four equal watches.' },
            { term: 'Prohibition of entering a ruin', gloss: 'Do not enter a ruin.' },
          ],
        },
        {
          category: 'realia',
          terms: [{ term: 'A ruin', gloss: 'A collapsed building.' }],
        },
      ],
    });
    setPiece('halacha', 'halacha', {
      instances: [
        {
          startSegIdx: 0,
          endSegIdx: 2,
          fields: { topic: 'Reciting Shema in a ruin', summary: 'Do not pray in a ruin.' },
        },
      ],
    });
    setPiece('aggadata', 'aggadata', {
      instances: [
        {
          startSegIdx: 6,
          endSegIdx: 7,
          fields: {
            title: "David's harp and the midnight wind",
            summary: 'David rose at midnight.',
          },
        },
      ],
    });
    setPiece('questions.starter', 'questions.starter', {
      questions: [
        {
          level: 'beginner',
          q: 'What is the main topic the Gemara discusses on this daf?',
          claims: [{ text: 'Generic filler.' }],
        },
      ],
    });

    const brief = readDafOverviewBrief('Berakhot', '3b');
    const titles = brief.contextItems.map((i) => i.title);

    // Three/four watches merged into one row; ruin concept + realia + halacha merged into one row
    expect(titles.filter((t) => /watch/i.test(t))).toHaveLength(1);
    expect(titles.filter((t) => /ruin/i.test(t))).toHaveLength(1);
    // Generic meta-question filtered out
    expect(titles.some((t) => /main topic/i.test(t))).toBe(false);
    // Ordered to match the overview paragraph: ruin -> watches -> David
    const ruinIdx = titles.findIndex((t) => /ruin/i.test(t));
    const watchIdx = titles.findIndex((t) => /watch/i.test(t));
    const davidIdx = titles.findIndex((t) => /david/i.test(t));
    expect(ruinIdx).toBeLessThan(watchIdx);
    expect(watchIdx).toBeLessThan(davidIdx);
  });

  it('places all gutter icon kinds on the right side', () => {
    for (const kind of [
      'argument',
      'pesuk',
      'halacha',
      'chart',
      'aggadata',
      'yerushalmi',
      'rishonim',
    ] as const) {
      expect(gutterSideFor(kind)).toBe('right');
    }
  });
});
