import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageForYerushalmiRef, yerushalmiCommentaryColumns } from '../src/lib/yerushalmi-daf';
import {
  confirmNoComments,
  cutVilnaPage,
  dafSourceUrl,
  fetchDafSource,
  parseDafRange,
  parseVilnaCatalog,
  yerushalmiDafRoutes,
} from '../src/worker/yerushalmi-daf';

// Unmodified Sefaria API captures, retrieved 2026-12-15 (Sirilio and Korban HaEdah on
// 2026-12-16), reformatted only. No invented text.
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
    ['penei', 'Penei Moshe', 'Piotrków, 1898-1900', 'Public Domain'],
    ['mareh', 'Mareh HaPanim', 'Piotrków, 1898-1900', 'Public Domain'],
    ['sirilio', 'Sirilio', 'Jerusalem, 1934-1967', 'unknown'],
  ])('keeps real %s comment refs and source metadata', (file, name, edition, license) => {
    const parsed = parseDafRange(capture(`${file}-1-11`), `${name} on ${rangeRef}`, true);
    expect(parsed.fragments[0].ref).toBe(`${name} on Jerusalem Talmud Berakhot 1:1:1:1`);
    expect(parsed.fragments[0].he).toContain('מאימתי קורין');
    expect(parsed.source.title).toBe(edition);
    expect(parsed.source.license).toBe(license);
    expect(new URL(parsed.source.url).searchParams.get('vhe')).toBe(edition);
    expect(parsed.fragments.some((f) => f.he.includes('data-overlay="Vilna Pages"'))).toBe(false);
  });
  it('reads real Korban HaEdah on a Moed tractate from its pinned edition', () => {
    const ref = 'Korban HaEdah on Jerusalem Talmud Shabbat 1:1:1-2';
    const parsed = parseDafRange(capture('korban-shabbat-1-2'), ref, true);
    expect(parsed.fragments[0].ref).toBe('Korban HaEdah on Jerusalem Talmud Shabbat 1:1:1:1');
    expect(parsed.fragments[0].he).toContain('יציאות השבת');
    expect(parsed.source).toMatchObject({ title: 'Piotrków, 1898-1900', license: 'Public Domain' });
  });
  it('reads a commentary range whose last passages have no comments, once confirmed', async () => {
    // Sefaria leaves off the empty comment group of the trailing passage (3:6:4).
    const ref = 'Sirilio on Jerusalem Talmud Berakhot 3:6:3-4';
    const { fragments, omitted } = parseDafRange(capture('sirilio-3-6-3-4'), ref, true);
    expect(omitted).toEqual({ chapter: 3, halakhah: 6, from: 4, to: 4 });
    // Asked about 3:6:4 alone, Sefaria answers with an empty list: accepted.
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(capture('sirilio-3-6-4'))));
    await expect(confirmNoComments('Sirilio', omitted!)).resolves.toBeUndefined();
    // Any comment text there means the first answer was cut short: refused.
    const cut = { ...capture('sirilio-3-6-4'), he: ['<b>מלה.</b> פירוש:'] };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(cut)));
    await expect(confirmNoComments('Sirilio', omitted!)).rejects.toThrow();
    expect(fragments.length).toBeGreaterThan(0);
    expect(
      fragments.every((f) => f.ref.startsWith('Sirilio on Jerusalem Talmud Berakhot 3:6:3:')),
    ).toBe(true);
  });

  it('rejects a commentary served from another edition or an unknown commentary', () => {
    const swapped = { ...capture('sirilio-1-11'), heVersionTitle: 'Piotrków, 1898-1900' };
    expect(() => parseDafRange(swapped, `Sirilio on ${rangeRef}`, true)).toThrow('invalid_source');
    expect(() =>
      parseDafRange(capture('sirilio-1-11'), `Mareh HaPanim on ${rangeRef}`, true),
    ).toThrow('invalid_source');
    expect(() => dafSourceUrl(`Ridbaz on ${rangeRef}`, true)).toThrow('invalid_source');
  });
  it('puts Penei Moshe inside and picks the outer commentary by tractate', () => {
    const outer = (tractate: string) => yerushalmiCommentaryColumns(tractate)?.map((c) => c.id);
    expect(outer('Berakhot')).toEqual(['penei-moshe', 'sirilio']);
    expect(outer('Bikkurim')).toEqual(['penei-moshe', 'sirilio']);
    expect(outer('Shabbat')).toEqual(['penei-moshe', 'korban-haedah']);
    expect(outer('Shekalim')).toEqual(['penei-moshe', 'korban-haedah']);
    expect(outer('Kiddushin')).toEqual(['penei-moshe', 'korban-haedah']);
    expect(outer('Sanhedrin')).toEqual(['penei-moshe', 'korban-haedah']);
    expect(outer('Bava Metzia')).toEqual(['penei-moshe', 'mareh-hapanim']);
    expect(outer('Niddah')).toEqual(['penei-moshe', 'mareh-hapanim']);
    expect(outer('Avot')).toBeUndefined();
    expect(outer('toString')).toBeUndefined();
  });
  it('covers every Yerushalmi tractate, with Korban HaEdah on exactly 22', () => {
    // The 39 tractates in Sefaria's Yerushalmi index, 2026-12-16.
    const tractates = [
      ...['Berakhot', 'Peah', 'Demai', 'Kilayim', 'Sheviit', 'Terumot', 'Maasrot'],
      ...['Maaser Sheni', 'Challah', 'Orlah', 'Bikkurim', 'Shabbat', 'Eruvin', 'Pesachim'],
      ...['Yoma', 'Shekalim', 'Sukkah', 'Rosh Hashanah', 'Beitzah', 'Taanit', 'Megillah'],
      ...['Chagigah', 'Moed Katan', 'Yevamot', 'Sotah', 'Ketubot', 'Nedarim', 'Nazir'],
      ...['Gittin', 'Kiddushin', 'Bava Kamma', 'Bava Metzia', 'Bava Batra', 'Sanhedrin'],
      ...['Shevuot', 'Avodah Zarah', 'Makkot', 'Horayot', 'Niddah'],
    ];
    expect(tractates).toHaveLength(39);
    const ids = tractates.map((t) => yerushalmiCommentaryColumns(t)?.[1].id);
    expect(ids.every(Boolean)).toBe(true);
    expect(ids.filter((id) => id === 'korban-haedah')).toHaveLength(22);
    expect(ids.filter((id) => id === 'sirilio')).toHaveLength(11);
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
            : url.includes('Sirilio')
              ? 'sirilio-1a'
              : url.includes(' on ')
                ? null
                : 'main-1a';
        return file ? Response.json(capture(file)) : new Response(null, { status: 404 });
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
        expect.objectContaining({
          id: 'penei-moshe',
          column: 'inner',
          availability: 'available',
          placement: 'source-segment',
        }),
        expect.objectContaining({
          id: 'sirilio',
          column: 'outer',
          availability: 'available',
          source: expect.objectContaining({ title: 'Jerusalem, 1934-1967', license: 'unknown' }),
        }),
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
