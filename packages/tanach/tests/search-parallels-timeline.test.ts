import { describe, expect, it, vi } from 'vitest';
import { isBook } from '../src/lib/books';
import { timelineForChapter } from '../src/lib/kingsTimeline';
import { hasParallels, parallelsForChapter, TANACH_PARALLELS } from '../src/lib/parallels';
import {
  ALL_PARSHIYOT,
  instantSuggestions,
  parseDirectRef,
  parseNumToken,
} from '../src/lib/search';
import worker from '../src/worker/index';

describe('Tanach search and jump parser', () => {
  it('contains all 54 weekly Torah portions with valid book names', () => {
    expect(ALL_PARSHIYOT).toHaveLength(54);
    for (const p of ALL_PARSHIYOT) {
      expect(isBook(p.book)).toBe(true);
      expect(p.chapter).toBeGreaterThanOrEqual(1);
      expect(p.verse).toBeGreaterThanOrEqual(1);
    }
  });

  it('parses Arabic and Hebrew numeral tokens', () => {
    expect(parseNumToken('53')).toBe(53);
    expect(parseNumToken('נג')).toBe(53);
    expect(parseNumToken('כ״ג')).toBe(23);
    expect(parseNumToken('א')).toBe(1);
    expect(parseNumToken('0')).toBeNull();
  });

  it('parses direct references in English, abbreviations, Hebrew, French, and Spanish', () => {
    expect(parseDirectRef('Isaiah 53:5')).toMatchObject({
      book: 'Isaiah',
      chapter: 53,
      verse: 5,
    });
    expect(parseDirectRef('2 Kings 18')).toMatchObject({ book: 'II Kings', chapter: 18 });
    expect(parseDirectRef('Ps 23:1')).toMatchObject({ book: 'Psalms', chapter: 23, verse: 1 });
    expect(parseDirectRef('ישעיהו נג')).toMatchObject({ book: 'Isaiah', chapter: 53 });
    expect(parseDirectRef('Genèse 1:1')).toMatchObject({ book: 'Genesis', chapter: 1, verse: 1 });
    expect(parseDirectRef('Éxodo 12')).toMatchObject({ book: 'Exodus', chapter: 12 });
  });

  it('suggests parshiyot by English or Hebrew name', () => {
    const balak = instantSuggestions('Balak', 'en');
    expect(balak[0]).toMatchObject({ kind: 'parsha', book: 'Numbers', chapter: 22, verse: 2 });

    const yitro = instantSuggestions('יתרו', 'he');
    expect(yitro[0]).toMatchObject({ kind: 'parsha', book: 'Exodus', chapter: 18, verse: 1 });
  });

  it('validates and deduplicates results on GET /api/search', async () => {
    const bad = await worker.fetch(
      new Request('http://test.local/api/search?q=a'),
      {} as never,
      {
        waitUntil: () => {},
      } as never,
    );
    expect(bad.status).toBe(400);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          hits: {
            hits: [
              {
                _id: 'Exodus 10:4 (JPS [en])',
                highlight: { naive_lemmatizer: ['refuse to <b>let My people go</b>'] },
              },
              {
                _id: 'Exodus 10:4 (Second Translation [en])',
                highlight: { naive_lemmatizer: ['duplicate verse'] },
              },
              {
                _id: 'NotABook 1:1 (Other)',
                highlight: { naive_lemmatizer: ['ignored'] },
              },
            ],
          },
        }),
      ),
    );
    const res = await worker.fetch(
      new Request('http://test.local/api/search?q=let%20my%20people%20go'),
      {} as never,
      { waitUntil: () => {} } as never,
    );
    vi.unstubAllGlobals();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: Array<{ ref: string; snippet: string }> };
    expect(body.results).toHaveLength(1);
    expect(body.results[0]).toMatchObject({
      ref: 'Exodus 10:4',
      snippet: 'refuse to let My people go',
    });
  });
});

describe('Tanach parallels catalog', () => {
  it('uses unique IDs, valid book names, and at least two passages per entry', () => {
    const ids = new Set<string>();
    for (const p of TANACH_PARALLELS) {
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.passages.length).toBeGreaterThanOrEqual(2);
      for (const ref of p.passages) {
        expect(isBook(ref.book)).toBe(true);
        expect(ref.chapter).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('connects famous twins bidirectionally', () => {
    expect(hasParallels('Exodus', 20)).toBe(true);
    expect(hasParallels('Deuteronomy', 5)).toBe(true);
    expect(parallelsForChapter('II Kings', 18).map((p) => p.id)).toContain('sennacherib-hezekiah');
    expect(parallelsForChapter('Isaiah', 36).map((p) => p.id)).toContain('sennacherib-hezekiah');
    expect(parallelsForChapter('Psalms', 18).map((p) => p.id)).toContain('david-song-deliverance');
    expect(hasParallels('Genesis', 1)).toBe(false);
  });
});

describe('Prophets and Chronicles timeline card', () => {
  it('identifies kings, prophets, and empires for historical chapters and stays null on Torah/Psalms', () => {
    const hezekiah = timelineForChapter('II Kings', 18);
    expect(hezekiah?.judahEn).toContain('Hezekiah');
    expect(hezekiah?.prophetsEn).toContain('Isaiah');
    expect(hezekiah?.empireEn).toContain('Assyrian');

    const amos = timelineForChapter('Amos', 4);
    expect(amos?.israelEn).toContain('Jeroboam II');
    expect(amos?.judahEn).toContain('Uzziah');

    const nehemiah = timelineForChapter('Nehemiah', 2);
    expect(nehemiah?.empireEn).toContain('Persian');

    expect(timelineForChapter('Genesis', 1)).toBeNull();
    expect(timelineForChapter('Psalms', 23)).toBeNull();
  });
});
