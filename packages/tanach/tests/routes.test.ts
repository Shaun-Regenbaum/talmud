import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  alignHref,
  bookFromSlug,
  bookToSlug,
  chapterHref,
  legacyPath,
  pageHref,
} from '../src/lib/routes';
import worker from '../src/worker/index';
import weeklyFixture from './fixtures/weekly-parsha.json';
import midChapterFixture from './fixtures/weekly-parsha-midchapter.json';

const legacy = (address: string) => legacyPath(new URL(address, 'https://tanach.dev'));

describe('addresses', () => {
  it('writes a chapter with underscores for spaces', () => {
    expect(chapterHref('Genesis', 1)).toBe('/chapter/Genesis/1');
    expect(chapterHref('I Samuel', 3)).toBe('/chapter/I_Samuel/3');
    expect(chapterHref('Song of Songs', '2')).toBe('/chapter/Song_of_Songs/2');
    expect(chapterHref('Exodus')).toBe('/chapter/Exodus');
    expect(bookFromSlug(bookToSlug('II Chronicles'))).toBe('II Chronicles');
  });

  it('writes the other pages as paths, with their options in the query', () => {
    expect(pageHref('usage')).toBe('/usage');
    expect(pageHref('usage', 'cost')).toBe('/usage/cost');
    expect(pageHref('connect')).toBe('/connect');
    expect(alignHref('I Samuel', 3)).toBe('/align?book=I+Samuel&chapter=3');
    expect(alignHref('Genesis', 1, 'he')).toBe('/align?book=Genesis&chapter=1&lang=he');
  });
});

describe('old addresses', () => {
  it('moves the old chapter address to the new one and keeps other options', () => {
    expect(legacy('/?book=Genesis&chapter=1')).toBe('/chapter/Genesis/1');
    expect(legacy('/?book=I%20Samuel&chapter=3&lang=he&nikud=0')).toBe(
      '/chapter/I_Samuel/3?lang=he&nikud=0',
    );
    expect(legacy('/?book=Exodus')).toBe('/chapter/Exodus');
  });

  it('drops a chapter without a book, which the reader never used', () => {
    expect(legacy('/?chapter=5&lang=he')).toBe('/?lang=he');
  });

  it('moves the usage dashboard tab out of the #', () => {
    expect(legacy('/usage#usage/cost')).toBe('/usage/cost');
    expect(legacy('/usage?lang=he#usage/health')).toBe('/usage/health?lang=he');
  });

  it('leaves current addresses alone', () => {
    expect(legacy('/')).toBeNull();
    expect(legacy('/?lang=he')).toBeNull();
    expect(legacy('/chapter/Genesis/1')).toBeNull();
    expect(legacy('/usage')).toBeNull();
    expect(legacy('/usage/cost')).toBeNull();
    expect(legacy('/align?book=Genesis&chapter=1')).toBeNull();
  });
});

describe('the Worker', () => {
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const assets = { fetch: async () => new Response('<!doctype html>') };
  // biome-ignore lint/suspicious/noExplicitAny: the redirect needs only the ASSETS binding.
  const fetchAs = (url: string) => worker.fetch(new Request(url), { ASSETS: assets } as any, ctx);

  it('sends an old chapter link on to its current address for good', async () => {
    const res = await fetchAs('https://tanach.dev/?book=I%20Samuel&chapter=3&lang=he');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/chapter/I_Samuel/3?lang=he');
  });

  it('serves the app for a bare visit when no cache is bound', async () => {
    const res = await fetchAs('https://tanach.dev/');
    expect(res.status).toBe(200);
  });

  describe('with KV cache', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    function memKv(seed: Record<string, string> = {}) {
      const store = new Map(Object.entries(seed));
      const puts: { key: string; value: string; options?: unknown }[] = [];
      return {
        store,
        puts,
        kv: {
          get: async (key: string) => store.get(key) ?? null,
          put: async (key: string, value: string, options?: unknown) => {
            store.set(key, value);
            puts.push({ key, value, options });
          },
        } as unknown as KVNamespace,
      };
    }

    it('redirects "/" to this week’s parsha without caching the redirect', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { kv } = memKv({
        [`parsha:day2:gola:${today}`]: JSON.stringify(weeklyFixture.response),
      });
      const res = await worker.fetch(
        new Request('https://tanach.dev/?lang=he'),
        // biome-ignore lint/suspicious/noExplicitAny: minimal test env bindings.
        { ASSETS: assets, CACHE: kv } as any,
        ctx,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(
        `${chapterHref(weeklyFixture.response.book, weeklyFixture.response.chapter)}?lang=he`,
      );
      expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('includes ?v= when this week’s parsha starts partway through a chapter', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { kv } = memKv({
        [`parsha:day2:gola:${today}`]: JSON.stringify(midChapterFixture.parsha),
      });
      const res = await worker.fetch(
        new Request('https://tanach.dev/'),
        // biome-ignore lint/suspicious/noExplicitAny: minimal test env bindings.
        { ASSETS: assets, CACHE: kv } as any,
        ctx,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(
        `${chapterHref(midChapterFixture.parsha.book, midChapterFixture.parsha.chapter)}?v=${midChapterFixture.parsha.startVerse}`,
      );
    });

    it('falls back to the app shell when the calendar cannot be fetched', async () => {
      const { kv } = memKv();
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
      const res = await worker.fetch(
        new Request('https://tanach.dev/'),
        // biome-ignore lint/suspicious/noExplicitAny: minimal test env bindings.
        { ASSETS: assets, CACHE: kv } as any,
        ctx,
      );
      expect(res.status).toBe(200);
    });

    it('serves cached chapters from KV without hitting Sefaria', async () => {
      const { kv } = memKv({
        [`chapter:v1:${midChapterFixture.chapter.book}:${midChapterFixture.chapter.chapter}`]:
          JSON.stringify(midChapterFixture.chapter),
      });
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      const res = await worker.fetch(
        new Request(
          `https://tanach.dev/api/chapter/${midChapterFixture.chapter.book}/${midChapterFixture.chapter.chapter}`,
        ),
        // biome-ignore lint/suspicious/noExplicitAny: minimal test env bindings.
        { ASSETS: assets, CACHE: kv } as any,
        ctx,
      );
      expect(res.status).toBe(200);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(res.headers.get('cache-control')).toContain('max-age=3600');
      expect(await res.json()).toEqual(midChapterFixture.chapter);
    });

    it('recovers from corrupt chapter JSON and writes the fresh chapter to KV', async () => {
      const { kv, puts } = memKv({
        'chapter:v1:Genesis:1': '{not-json',
      });
      const pending: Promise<unknown>[] = [];
      const testCtx = {
        waitUntil: (p: Promise<unknown>) => pending.push(p),
        passThroughOnException() {},
      } as unknown as ExecutionContext;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          Response.json({
            ref: 'Genesis 1',
            heRef: 'בראשית א',
            he: ['בְּרֵאשִׁית בָּרָא אֱלֹהִים'],
            text: ['When God began to create'],
            next: 'Genesis 2',
            prev: null,
          }),
        ),
      );
      const res = await worker.fetch(
        new Request('https://tanach.dev/api/chapter/Genesis/1'),
        // biome-ignore lint/suspicious/noExplicitAny: minimal test env bindings.
        { ASSETS: assets, CACHE: kv } as any,
        testCtx,
      );
      await Promise.all(pending);
      expect(res.status).toBe(200);
      expect(puts).toHaveLength(1);
      expect(puts[0].key).toBe('chapter:v1:Genesis:1');
    });
  });
});
