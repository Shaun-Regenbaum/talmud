import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageForYerushalmiRef } from '../src/lib/yerushalmi-daf';
import {
  cutVilnaPage,
  dafSourceUrl,
  fetchDafSource,
  parseDafRange,
  parseVilnaCatalog,
  yerushalmiDafRoutes,
} from '../src/worker/yerushalmi-daf';

// Unmodified Sefaria API captures, retrieved 2026-12-15. No invented text.
function capture(name: string) {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/yerushalmi-daf/${name}.json`, import.meta.url), 'utf8'),
  );
}
const rangeRef = 'Jerusalem Talmud Berakhot 1:1:1-11';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('real Vilna page sources', () => {
  it('resolves native links inside ranges, including a halakhah not named at either end', () => {
    const catalog = parseVilnaCatalog(capture('index'));
    expect(pageForYerushalmiRef(catalog, { chapter: 1, halakhah: 3 })).toBe('8b');
    expect(pageForYerushalmiRef(catalog, { chapter: 1, halakhah: 1 })).toBe('1a');
    expect(pageForYerushalmiRef(catalog, { chapter: 1, halakhah: 1, segment: 7 })).toBe('1b');
    expect(pageForYerushalmiRef(catalog, { chapter: 1, halakhah: 1, segment: 8 })).toBe('2a');
    expect(pageForYerushalmiRef(catalog, { chapter: 5, halakhah: 1 })).toBe('36b');
    expect(pageForYerushalmiRef(catalog, { chapter: 10, halakhah: 1 })).toBeNull();
    expect(pageForYerushalmiRef(catalog, { chapter: 1, halakhah: 1, segment: 0 })).toBeNull();
  });
  it('orders printed pages and retains both chapter ranges on shared pages', () => {
    const catalog = parseVilnaCatalog(capture('index'));
    expect(catalog.pages.slice(0, 3)).toEqual(['1a', '1b', '2a']);
    expect(catalog.refs['1a']).toEqual(['Jerusalem Talmud Berakhot 1:1:1-2']);
    expect(catalog.refs['36b']).toHaveLength(2);
    expect(catalog.pages.at(-1)).toBe('68a');
  });
  it('cuts the shared segment exactly at the 1b overlay, without duplicating words', () => {
    const { fragments } = parseDafRange(capture('main-1-11'), rangeRef);
    const a = cutVilnaPage(fragments, '1a', '1b');
    const b = cutVilnaPage(fragments, '1b', '2a');
    const marker = '<i data-overlay="Vilna Pages" data-value="1b"></i>';
    const [before, after] = fragments[1].he.split(marker);
    expect(a.at(-1)?.he).toBe(before);
    expect(b[0].he).toBe(after);
    expect(a.at(-1)?.ref).toBe(b[0].ref);
    expect(a.at(-1)?.en).toBeUndefined();
    expect(b[0].en).toBeUndefined();
    expect(a[0].he).toContain('משנה:');
    expect(b.at(-1)?.ref).toBe('Jerusalem Talmud Berakhot 1:1:7');
  });
  it('rejects missing page boundaries instead of displaying the whole boundary segment', () => {
    const { fragments } = parseDafRange(capture('main-1a'), 'Jerusalem Talmud Berakhot 1:1:1-2');
    expect(() => cutVilnaPage(fragments.slice(0, 1), '1a', '1b')).toThrow('invalid_source');
  });
  it.each([
    ['penei', 'Penei Moshe'],
    ['mareh', 'Mareh HaPanim'],
  ])('keeps real %s comment refs and source metadata', (file, name) => {
    const parsed = parseDafRange(capture(`${file}-1-11`), `${name} on ${rangeRef}`, true);
    expect(parsed.fragments[0].ref).toBe(`${name} on Jerusalem Talmud Berakhot 1:1:1:1`);
    expect(parsed.fragments[0].he).toContain('מאימתי קורין');
    expect(parsed.source.title).toBe('Piotrków, 1898-1900');
    expect(parsed.source.license).toBe('Public Domain');
    expect(parsed.fragments.some((f) => f.he.includes('data-overlay="Vilna Pages"'))).toBe(false);
  });
  it('preserves canonical refs across a halakhah boundary', () => {
    const { fragments } = parseDafRange(capture('main-7a'), 'Jerusalem Talmud Berakhot 1:1:36-2:2');
    expect(fragments.map((f) => f.ref)).toEqual([
      'Jerusalem Talmud Berakhot 1:1:36',
      'Jerusalem Talmud Berakhot 1:1:37',
      'Jerusalem Talmud Berakhot 1:1:38',
      'Jerusalem Talmud Berakhot 1:2:1',
      'Jerusalem Talmud Berakhot 1:2:2',
    ]);
    expect(cutVilnaPage(fragments, '7a', '7b')).toHaveLength(5);
  });
  it('pins the exact source edition', () => {
    expect(new URL(dafSourceUrl(rangeRef)).searchParams.get('vhe')).toContain(
      'edition by Heinrich',
    );
    expect(() => parseDafRange(capture('main-1a'), rangeRef)).toThrow('invalid_source');
  });
});

describe('staging-only, read-only routes', () => {
  it('rejects a truncated real page response instead of skipping the end boundary', async () => {
    const truncated = capture('main-1a');
    truncated.he = truncated.he.slice(0, 1);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) =>
        Response.json(input.includes('/raw/index/') ? capture('index') : truncated),
      ),
    );
    const response = await yerushalmiDafRoutes.request('/Berakhot/1a', {}, { APP_ENV: 'local' });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'invalid_source' });
  });
  it.each(['production', undefined, 'preview'])(
    'denies %s before fetching, even on localhost',
    async (APP_ENV) => {
      const fetcher = vi.fn();
      vi.stubGlobal('fetch', fetcher);
      for (const path of ['/catalog', '/Berakhot/1a']) {
        const response = await yerushalmiDafRoutes.request(`http://localhost${path}`, {}, {
          APP_ENV,
        } as never);
        expect(response.status).toBe(404);
      }
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
  it.each(['staging', 'local'])('serves the real catalog on %s', async (APP_ENV) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(capture('index'))),
    );
    const response = await yerushalmiDafRoutes.request('/catalog', {}, { APP_ENV } as never);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ pages: expect.arrayContaining(['1a']) });
  });
  it('serves main text and both real commentary columns with canonical refs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = decodeURIComponent(input);
        const file = url.includes('/raw/index/')
          ? 'index'
          : url.includes('Penei Moshe')
            ? 'penei-1a'
            : url.includes('Mareh HaPanim')
              ? 'mareh-1a'
              : 'main-1a';
        return Response.json(capture(file));
      }),
    );
    const response = await yerushalmiDafRoutes.request('/Berakhot/1a', {}, { APP_ENV: 'local' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      page: '1a',
      previous: null,
      next: '1b',
      fragments: expect.arrayContaining([
        expect.objectContaining({ ref: 'Jerusalem Talmud Berakhot 1:1:2' }),
      ]),
      commentaries: [
        expect.objectContaining({ availability: 'available', placement: 'source-segment' }),
        expect.objectContaining({ availability: 'available' }),
      ],
      columns: {
        main: expect.stringContaining('data-ref='),
        inner: expect.stringContaining('מאימתי קורין'),
        outer: expect.stringContaining('מאימתי קורין'),
      },
    });
  });
  it('rejects invalid addresses and writes without source requests', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(
      (await yerushalmiDafRoutes.request('/Berakhot/01a', {}, { APP_ENV: 'local' })).status,
    ).toBe(400);
    expect(
      (await yerushalmiDafRoutes.request('/catalog', { method: 'POST' }, { APP_ENV: 'local' }))
        .status,
    ).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('rejects redirects without following them', async () => {
    const fetcher = vi.fn(
      async () => new Response(null, { status: 302, headers: { Location: 'https://example.org' } }),
    );
    vi.stubGlobal('fetch', fetcher);
    await expect(fetchDafSource(dafSourceUrl(rangeRef))).rejects.toThrow('source_unavailable');
    expect(fetcher.mock.calls[0]).toEqual([
      dafSourceUrl(rangeRef),
      expect.objectContaining({ redirect: 'manual' }),
    ]);
  });
  it('rejects oversized bodies', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array(2 * 1024 * 1024 + 1))),
    );
    await expect(fetchDafSource(dafSourceUrl(rangeRef))).rejects.toThrow('invalid_source');
  });
});
