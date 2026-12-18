import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ReaderDaf, withCommentaryLinks } from '../src/client/dafCommentary';
import type { TalmudPageData } from '../src/lib/sefref';
import {
  keyForHebrewBooks,
  keyForSefariaBundle,
  keyForSefariaSegments,
} from '../src/worker/cache-keys';
import { registerDafSourcesRoutes } from '../src/worker/routes/daf-sources';
import type { Bindings } from '../src/worker/types';

// Real response captured from https://talmud.dev/api/daf/Berakhot/2a on
// 2026-12-18. Only storage and network behavior are replaced in these tests.
const captured = JSON.parse(
  readFileSync(new URL('./fixtures/berakhot-2a-reader.json', import.meta.url), 'utf8'),
) as TalmudPageData & { mainSegmentsHe: string[]; mainSegmentsEn: string[] };

function cache(includeCommentary: boolean) {
  const values = new Map<string, string>([
    [
      keyForHebrewBooks('Berakhot', '2a'),
      JSON.stringify({
        main: captured.mainText.hebrew,
        rashi: captured.rashi?.hebrew,
        tosafot: captured.tosafot?.hebrew,
      }),
    ],
    [
      keyForSefariaSegments('Berakhot', '2a'),
      JSON.stringify({
        he: captured.mainSegmentsHe,
        en: captured.mainSegmentsEn,
      }),
    ],
  ]);
  if (includeCommentary)
    values.set(keyForSefariaBundle('Berakhot', '2a'), JSON.stringify(captured));
  return { get: async (key: string) => values.get(key) ?? null } as KVNamespace;
}

const app = new Hono<{ Bindings: Bindings }>();
registerDafSourcesRoutes(app);
afterEach(() => vi.unstubAllGlobals());

describe('progressive daf commentary', () => {
  it('returns readable cached text without starting an optional upstream fetch', async () => {
    const upstream = vi.fn(() => {
      throw new Error('unexpected upstream request');
    });
    vi.stubGlobal('fetch', upstream);
    const response = await app.request(
      '/api/daf/Berakhot/2a?commentary=defer',
      {},
      { CACHE: cache(false) },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as ReaderDaf & {
      mainSegmentsHe: string[];
      mainSegmentsEn: string[];
    };
    expect(body.mainText).toEqual(captured.mainText);
    expect(body.mainSegmentsHe).toEqual(captured.mainSegmentsHe);
    expect(body.commentaryPending).toBe(true);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('includes saved commentary links in the first response', async () => {
    const response = await app.request(
      '/api/daf/Berakhot/2a?commentary=defer',
      {},
      { CACHE: cache(true) },
    );
    const body = (await response.json()) as ReaderDaf & {
      mainSegmentsHe: string[];
      mainSegmentsEn: string[];
    };
    expect(body.commentaryPending).toBeUndefined();
    expect(body.rashi?.pieces).toEqual(captured.rashi?.pieces);
    expect(body.rashi?.pieceKeys).toEqual(captured.rashi?.pieceKeys);
    expect(body.tosafot?.pieces).toEqual(captured.tosafot?.pieces);
  });

  it('preserves the complete response for callers that do not opt in', async () => {
    const response = await app.request('/api/daf/Berakhot/2a', {}, { CACHE: cache(true) });
    const body = (await response.json()) as ReaderDaf & {
      mainSegmentsHe: string[];
      mainSegmentsEn: string[];
    };
    expect(body.commentaryPending).toBeUndefined();
    expect(body.rashi?.pieces).toEqual(captured.rashi?.pieces);
    expect(body.mainSegmentsEn).toEqual(captured.mainSegmentsEn);
  });
});

describe('late commentary preserves the opened text', () => {
  it('recovers missing segment coordinates only for the same main text', () => {
    const initial = { ...captured, mainSegmentsHe: [], mainSegmentsEn: [] };
    expect(withCommentaryLinks(initial, captured).mainSegmentsHe).toEqual(captured.mainSegmentsHe);
  });

  it('keeps the initial main text and segment coordinates', () => {
    const initial = { ...captured, commentaryPending: true };
    const result = withCommentaryLinks(initial, captured);
    expect(result.mainText).toBe(initial.mainText);
    expect(result).toMatchObject({ mainSegmentsHe: initial.mainSegmentsHe });
    expect(result.commentaryPending).toBe(false);
    expect(result.rashi?.pieces).toEqual(captured.rashi?.pieces);
  });

  it('does not use commentary links from a different printed column', () => {
    const initial = { ...captured, commentaryPending: true };
    const result = withCommentaryLinks(initial, { ...captured, rashi: captured.tosafot });
    expect(result.rashi).toBe(initial.rashi);
  });
});
