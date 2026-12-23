import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseYerushalmiAddress,
  YERUSHALMI_VERSIONS,
  yerushalmiInRange,
  yerushalmiNeighbors,
  yerushalmiRef,
} from '../src/lib/yerushalmi';
import {
  parseYerushalmiCatalog,
  parseYerushalmiPage,
  yerushalmiRoutes,
  yerushalmiSourceUrl,
} from '../src/worker/yerushalmi';

// Unmodified Sefaria responses captured 2026-12-15 (CC-BY Guggenheimer editions).
// Shape: https://www.sefaria.org/api/shape/Jerusalem_Talmud_Berakhot
// Text: https://www.sefaria.org/api/texts/Jerusalem_Talmud_Berakhot.1.3
// Query: context=0&commentary=0, vhe/ven = exact YERUSHALMI_VERSIONS titles.
// Transport stubs below replay only these real captures. Invalid inputs are validator tests,
// not invented source texts.
const shapeRaw = readFileSync(new URL('./fixtures/yerushalmi/shape.json', import.meta.url), 'utf8');
const textRaw = readFileSync(
  new URL('./fixtures/yerushalmi/berakhot-1-3.json', import.meta.url),
  'utf8',
);
const shape = JSON.parse(shapeRaw);
const text = JSON.parse(textRaw);
const catalog = parseYerushalmiCatalog(shape);
const address = { chapter: 1, halakhah: 3 };
const app = new Hono<{ Bindings: { APP_ENV?: string } }>().route(
  '/api/yerushalmi',
  yerushalmiRoutes,
);
const request = (path: string, env: { APP_ENV?: string } = { APP_ENV: 'staging' }) =>
  app.request(`https://talmud.dev/api/yerushalmi/${path}`, {}, env);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Yerushalmi references and real source responses', () => {
  it('derives the catalog from the real chapter/halakhah/segment shape', () => {
    expect(catalog.chapters).toEqual(shape[0].chapters.map((chapter: number[]) => chapter.length));
    expect(catalog.chapters).toEqual([6, 9, 6, 6, 5, 8, 5, 8, 5]);
    expect(catalog.heTitle).toBe(shape[0].heTitle);
  });

  it('uses native positive integer references', () => {
    expect(parseYerushalmiAddress('1', '3')).toEqual(address);
    for (const bad of ['0', '-1', '1.5', '01', '1e2', '1a', '9007199254740992']) {
      expect(parseYerushalmiAddress(bad, '1')).toBeNull();
    }
    expect(yerushalmiRef(address, 2)).toBe('Jerusalem Talmud Berakhot 1:3:2');
    expect(() => yerushalmiRef(address, 0)).toThrow(RangeError);
    expect(yerushalmiInRange(catalog, { chapter: 1, halakhah: 7 })).toBe(false);
  });

  it('navigates across chapters and stops at the book boundaries', () => {
    expect(yerushalmiNeighbors(catalog, { chapter: 1, halakhah: 1 }).previous).toBeNull();
    expect(yerushalmiNeighbors(catalog, { chapter: 1, halakhah: 6 }).next).toEqual({
      chapter: 2,
      halakhah: 1,
    });
    expect(yerushalmiNeighbors(catalog, { chapter: 2, halakhah: 1 }).previous).toEqual({
      chapter: 1,
      halakhah: 6,
    });
    expect(yerushalmiNeighbors(catalog, { chapter: 9, halakhah: 5 }).next).toBeNull();
  });

  it('preserves every segment and all source HTML, including footnotes', () => {
    const page = parseYerushalmiPage(text, catalog, address);
    expect(page.segments.map((s) => s.he)).toEqual(text.he);
    expect(page.segments.map((s) => s.en)).toEqual(text.text);
    expect(page.segments.some((s) => s.en.includes('class="footnote"'))).toBe(true);
    expect(page.segments.map((s) => s.ref)).toEqual(
      [1, 2, 3].map((i) => yerushalmiRef(address, i)),
    );
    expect(page.versions.en.title).toBe(YERUSHALMI_VERSIONS.en);
    expect(page.versions.he.license).toBe('CC-BY');
  });

  it('pins both exact version titles in the verified legacy query', () => {
    const url = new URL(yerushalmiSourceUrl(address));
    expect(url.searchParams.get('vhe')).toBe(YERUSHALMI_VERSIONS.he);
    expect(url.searchParams.get('ven')).toBe(YERUSHALMI_VERSIONS.en);
    expect(url.searchParams.get('context')).toBe('0');
    expect(url.searchParams.get('commentary')).toBe('0');
  });

  it('rejects malformed data, missing editions, language mismatches and shifted segments', () => {
    expect(() => parseYerushalmiCatalog(null)).toThrow('invalid_source');
    expect(() => parseYerushalmiCatalog([{ ...shape[0], length: 0 }])).toThrow('invalid_source');
    for (const changes of [
      { versionTitle: '' },
      { versions: [] },
      { he: [text.he] },
      { text: text.text.slice(1) },
      { he: text.he.slice(1), text: text.text.slice(1) },
      { sections: [1, 2] },
      { ref: '' },
      {
        versions: text.versions.map((v: { actualLanguage: string }) => ({
          ...v,
          actualLanguage: '',
        })),
      },
    ])
      expect(() => parseYerushalmiPage({ ...text, ...changes }, catalog, address)).toThrow(
        'invalid_source',
      );
    expect(() => parseYerushalmiPage({ ...text, text: [] }, catalog, address)).toThrow(
      'source_unavailable',
    );
  });
});

describe('Yerushalmi staging routes', () => {
  it('hides production before any network call, including a staging-looking host', async () => {
    const network = vi.fn(() => {
      throw new Error('Network must not run');
    });
    vi.stubGlobal('fetch', network);
    for (const path of ['catalog', 'Berakhot/1/3']) {
      const response = await request(path, {});
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(
      (await app.request('https://staging.talmud.dev/api/yerushalmi/catalog', {}, {})).status,
    ).toBe(404);
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      for (const path of ['catalog', 'Berakhot/1/3']) {
        expect((await app.request(`http://${host}/api/yerushalmi/${path}`, {}, {})).status).toBe(
          404,
        );
      }
    }
    expect(network).not.toHaveBeenCalled();
  });

  it('does not intercept the existing two-part Bavli route', async () => {
    const legacy = vi.fn((c: { body: (body: null, status: 204) => Response }) => c.body(null, 204));
    const mounted = new Hono<{ Bindings: { APP_ENV?: string } }>()
      .route('/api/yerushalmi', yerushalmiRoutes)
      .get('/api/yerushalmi/:tractate/:page', legacy);
    const response = await mounted.request('https://talmud.dev/api/yerushalmi/Berakhot/2a', {}, {});
    expect(response.status).toBe(204);
    expect(legacy).toHaveBeenCalledTimes(1);
    expect(response.headers.get('cache-control')).toBeNull();
  });

  it('serves captured sources on staging and distinguishes invalid and out-of-range requests', async () => {
    const network = vi.fn(
      async (url: string) => new Response(url.includes('/shape/') ? shapeRaw : textRaw),
    );
    vi.stubGlobal('fetch', network);
    expect((await request('catalog')).status).toBe(200);
    const response = await request('Berakhot/1/3');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(parseYerushalmiPage(text, catalog, address));
    expect(response.headers.get('cache-control')).toBe('private, max-age=300');
    network.mockClear();
    expect((await request('Shabbat/1/1')).status).toBe(404);
    expect((await request('Berakhot/0/1')).status).toBe(400);
    expect(network).not.toHaveBeenCalled();
    const outside = await request('Berakhot/10/1');
    expect(outside.status).toBe(404);
    expect(await outside.json()).toEqual({ error: 'out_of_range' });
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('stops oversized upstream responses without caching them', async () => {
    // Repeat actual captured bytes to exercise the transport cap, not fabricated text.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(textRaw.repeat(200))),
    );
    const response = await request('catalog');
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'invalid_source' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('aborts an upstream request after the time limit', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, options: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            options.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
          }),
      ),
    );
    const pending = request('catalog');
    await vi.advanceTimersByTimeAsync(12_001);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({ error: 'source_timeout' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('does not cache network failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('Network failed');
      }),
    );
    const response = await request('catalog');
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'source_unavailable' });
  });
});
