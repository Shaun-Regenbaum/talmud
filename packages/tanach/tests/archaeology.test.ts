import type { ProducerKeyInfo } from '@corpus/core/store/key-schemes';
import { describe, expect, it } from 'vitest';
import {
  ARCHAEOLOGY_CATALOG,
  ARCHAEOLOGY_ERAS,
  archaeologyForChapter,
  archaeologyStats,
  archaeologyVersesFor,
  hasArchaeology,
} from '../src/lib/archaeology';
import { isBook } from '../src/lib/books';
import app from '../src/worker/index';
import { chapterRuns } from '../src/worker/inspect';
import { enrichRunDefOf } from '../src/worker/producers/defs';
import {
  enrichmentAddress,
  groundArchaeologyNote,
  TANACH_KEY_SCHEME,
} from '../src/worker/run-ports';

describe('archaeology catalog', () => {
  it('uses unique IDs, valid Sefaria book names, positive chapters, coordinates, and https URLs', () => {
    const ids = new Set<string>();
    for (const find of ARCHAEOLOGY_CATALOG) {
      expect(ids.has(find.id)).toBe(false);
      ids.add(find.id);
      expect(ARCHAEOLOGY_ERAS).toContain(find.era);
      expect(Number.isFinite(find.lat) && find.lat >= 20 && find.lat <= 45).toBe(true);
      expect(Number.isFinite(find.lng) && find.lng >= 25 && find.lng <= 60).toBe(true);
      expect(find.nameEn.trim().length).toBeGreaterThan(0);
      expect(find.nameHe.trim().length).toBeGreaterThan(0);
      expect(find.factEn.trim().length).toBeGreaterThan(20);
      expect(find.factHe.trim().length).toBeGreaterThan(10);
      expect(find.url.startsWith('https://')).toBe(true);
      if (find.imageUrl) {
        expect(find.imageUrl.startsWith('https://')).toBe(true);
      }
      if (find.quote) {
        expect(find.quote.en.trim().length).toBeGreaterThan(10);
        expect(find.quote.he.trim().length).toBeGreaterThan(5);
      }
      expect(find.chapters.length).toBeGreaterThan(0);
      for (const ref of find.chapters) {
        expect(isBook(ref.book)).toBe(true);
        expect(ref.chapters.length).toBeGreaterThan(0);
        for (const ch of ref.chapters) {
          expect(Number.isInteger(ch) && ch >= 1).toBe(true);
        }
      }
    }
    const stats = archaeologyStats();
    expect(stats.finds).toBeGreaterThanOrEqual(70);
    expect(stats.books).toBeGreaterThanOrEqual(30);
    expect(stats.chapters).toBeGreaterThanOrEqual(180);
  });

  it('returns exact verse highlights for finds tied to specific verses', () => {
    const prism = archaeologyForChapter('II Kings', 18).find((f) => f.id === 'sennacherib-prism');
    expect(prism).toBeDefined();
    expect(archaeologyVersesFor(prism!, 'II Kings', 18)).toEqual([13, 14, 15, 16, 17]);

    const ketef = archaeologyForChapter('Numbers', 6).find((f) => f.id === 'ketef-hinnom');
    expect(ketef).toBeDefined();
    expect(archaeologyVersesFor(ketef!, 'Numbers', 6)).toEqual([24, 25, 26]);
  });

  it('matches known chapters and stays empty on uncataloged chapters', () => {
    expect(hasArchaeology('Exodus', 1)).toBe(true);
    expect(archaeologyForChapter('Exodus', 1).map((f) => f.id)).toContain('merneptah-stele');

    expect(hasArchaeology('II Kings', 18)).toBe(true);
    expect(archaeologyForChapter('II Kings', 18).map((f) => f.id)).toContain('sennacherib-prism');

    expect(hasArchaeology('Numbers', 6)).toBe(true);
    expect(archaeologyForChapter('Numbers', 6).map((f) => f.id)).toContain('ketef-hinnom');

    expect(hasArchaeology('Psalms', 23)).toBe(false);
    expect(archaeologyForChapter('Psalms', 23)).toEqual([]);
  });
});

describe('archaeology cache key and grounding', () => {
  it('derives archaeology:v3:{book}:{chapter}', () => {
    const def = enrichRunDefOf('archaeology');
    const info: ProducerKeyInfo = {
      id: def.id,
      cacheVersion: def.cache_version,
      scope: 'local',
      key_shape: 'enrich',
    };
    expect(
      TANACH_KEY_SCHEME.key(info, enrichmentAddress('archaeology', 'perek', 'II Kings', '18')),
    ).toBe('archaeology:v3:II Kings:18');
  });

  it('drops invented or duplicate findIds during grounding', () => {
    const grounded = groundArchaeologyNote(
      {
        summaryEn: 'Assyria invaded Judah in 701 BCE.',
        summaryHe: 'אשור פלשה ליהודה בשנת 701 לפנה״ס.',
        connections: [
          {
            findId: 'sennacherib-prism',
            en: 'The prism boasts of shutting Hezekiah in Jerusalem.',
            he: 'המנסרה מתפארת בכליאת חזקיהו בירושלים.',
          },
          {
            findId: 'invented-tablet',
            en: 'Fabricated inscription not in the catalog.',
            he: 'כתובת בדויה.',
          },
          {
            findId: 'sennacherib-prism',
            en: 'Duplicate entry should be dropped.',
            he: 'כפילות.',
          },
        ],
      },
      ['sennacherib-prism'],
    );
    expect(grounded.connections).toHaveLength(1);
    expect(grounded.connections[0].findId).toBe('sennacherib-prism');
  });

  it('files an entry under the find in its position when the model repeats an id', () => {
    // Seen on Genesis 12: two entries in the supplied order, both labelled
    // "mari-letters". The first is about the Beni Hasan painting.
    const grounded = groundArchaeologyNote(
      {
        summaryEn: 'Abram leaves Haran for Canaan and goes down to Egypt.',
        summaryHe: 'אברם יוצא מחרן לכנען ויורד מצרימה.',
        connections: [
          {
            findId: 'mari-letters',
            en: 'A wall painting at Beni Hasan shows travelers arriving in Egypt.',
            he: '',
          },
          { findId: 'mari-letters', en: 'The archives of Mari name Haran and Nahor.', he: '' },
        ],
      },
      ['beni-hasan-tomb', 'mari-letters'],
    );
    expect(grounded.connections.map((c) => [c.findId, c.en])).toEqual([
      ['beni-hasan-tomb', 'A wall painting at Beni Hasan shows travelers arriving in Egypt.'],
      ['mari-letters', 'The archives of Mari name Haran and Nahor.'],
    ]);
  });

  it('does not move an entry that is really about the find it names', () => {
    // Two entries about Mari and none about Beni Hasan. Position alone would
    // file the first under Beni Hasan; its text does not name that find.
    const grounded = groundArchaeologyNote(
      {
        summaryEn: 'Abram leaves Haran for Canaan.',
        summaryHe: '',
        connections: [
          { findId: 'mari-letters', en: 'The archives of Mari name Haran.', he: '' },
          { findId: 'mari-letters', en: 'Mari also records covenant rituals.', he: '' },
        ],
      },
      ['beni-hasan-tomb', 'mari-letters'],
    );
    expect(grounded.connections).toEqual([
      { findId: 'mari-letters', en: 'The archives of Mari name Haran.', he: '' },
    ]);
  });

  it('never turns a repeated invented id into a real find', () => {
    const grounded = groundArchaeologyNote(
      {
        summaryEn: 'Abram leaves Haran for Canaan.',
        summaryHe: '',
        connections: [
          { findId: 'made-up', en: 'A painting at Beni Hasan shows travelers.', he: '' },
          { findId: 'made-up', en: 'The archives of Mari name Haran.', he: '' },
        ],
      },
      ['beni-hasan-tomb', 'mari-letters'],
    );
    expect(grounded.connections).toEqual([]);
  });

  it('keeps the first entry when one find is written up twice', () => {
    const grounded = groundArchaeologyNote(
      {
        summaryEn: 'Joseph is brought down to Egypt.',
        summaryHe: '',
        connections: [
          { findId: 'papyrus-brooklyn', en: 'An estate register lists Semitic servants.', he: '' },
          { findId: 'papyrus-brooklyn', en: 'The same register names a steward.', he: '' },
        ],
      },
      ['papyrus-brooklyn'],
    );
    expect(grounded.connections).toEqual([
      { findId: 'papyrus-brooklyn', en: 'An estate register lists Semitic servants.', he: '' },
    ]);
  });

  it('does not guess from position when the entries are out of order', () => {
    const grounded = groundArchaeologyNote(
      {
        summaryEn: 'Abram leaves Haran.',
        summaryHe: '',
        connections: [
          { findId: 'mari-letters', en: 'First.', he: '' },
          { findId: 'ebla-tablets', en: 'Second.', he: '' },
          { findId: 'mari-letters', en: 'Third.', he: '' },
        ],
      },
      ['ebla-tablets', 'beni-hasan-tomb', 'mari-letters'],
    );
    expect(grounded.connections.map((c) => [c.findId, c.en])).toEqual([
      ['mari-letters', 'First.'],
      ['ebla-tablets', 'Second.'],
    ]);
  });

  it('returns 404 from /api/archaeology/:book/:chapter when a chapter has no catalog finds', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/archaeology/Psalms/23'),
      {
        CACHE: {
          get: async () => null,
          put: async () => {},
          delete: async () => {},
          list: async () => ({ keys: [], list_complete: true, cacheStatus: null }),
        },
      } as never,
      { waitUntil: () => {} } as never,
    );
    expect(res.status).toBe(404);
  });

  it('includes archaeology in Inspector chapterRuns only for cataloged chapters', async () => {
    const emptyCache = {
      get: async () => null,
      list: async () => ({ keys: [] }),
    };
    const kings = await chapterRuns(emptyCache, 'II Kings', '18');
    expect(kings.runs.map((r) => r.id)).toContain('archaeology');

    const psalms = await chapterRuns(emptyCache, 'Psalms', '23');
    expect(psalms.runs.map((r) => r.id)).not.toContain('archaeology');
  });
});
