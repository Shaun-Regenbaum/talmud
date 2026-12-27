import type { ProducerKeyInfo } from '@corpus/core/store/key-schemes';
import { describe, expect, it } from 'vitest';
import { ARCHAEOLOGY_CATALOG, archaeologyForChapter, hasArchaeology } from '../src/lib/archaeology';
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
  it('uses unique IDs, valid Sefaria book names, positive chapters, and https URLs', () => {
    const ids = new Set<string>();
    for (const find of ARCHAEOLOGY_CATALOG) {
      expect(ids.has(find.id)).toBe(false);
      ids.add(find.id);
      expect(find.nameEn.trim().length).toBeGreaterThan(0);
      expect(find.nameHe.trim().length).toBeGreaterThan(0);
      expect(find.factEn.trim().length).toBeGreaterThan(20);
      expect(find.factHe.trim().length).toBeGreaterThan(10);
      expect(find.url.startsWith('https://')).toBe(true);
      expect(find.chapters.length).toBeGreaterThan(0);
      for (const ref of find.chapters) {
        expect(isBook(ref.book)).toBe(true);
        expect(ref.chapters.length).toBeGreaterThan(0);
        for (const ch of ref.chapters) {
          expect(Number.isInteger(ch) && ch >= 1).toBe(true);
        }
      }
    }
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
  it('derives archaeology:v1:{book}:{chapter}', () => {
    const def = enrichRunDefOf('archaeology');
    const info: ProducerKeyInfo = {
      id: def.id,
      cacheVersion: def.cache_version,
      scope: 'local',
      key_shape: 'enrich',
    };
    expect(
      TANACH_KEY_SCHEME.key(info, enrichmentAddress('archaeology', 'perek', 'II Kings', '18')),
    ).toBe('archaeology:v1:II Kings:18');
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
        limitsEn: 'Neither side records how the siege ended.',
        limitsHe: 'שני הצדדים אינם מסבירים באותו אופן את סיום המצור.',
      },
      ['sennacherib-prism'],
    );
    expect(grounded.connections).toHaveLength(1);
    expect(grounded.connections[0].findId).toBe('sennacherib-prism');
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
