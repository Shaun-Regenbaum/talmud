import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adjacentAmud, clampAmud, isValidAmud, iterAmudim } from '../src/lib/sefref/amudim';
import {
  isYerushalmiTractate,
  tractateLabelHe,
  yerushalmiBaseTractate,
} from '../src/lib/sefref/tractates';
import { notesAllowedOn } from '../src/lib/yerushalmi-trial';
import { producerRunsOn, app as workerApp } from '../src/worker/index';
import {
  getHalachaRefsCached,
  getHebrewBooksDafCached,
  getMishnaBundleCached,
  getRishonimCached,
  getSefariaPageCached,
  getSefariaSegmentsCached,
} from '../src/worker/source-cache';
import type { Bindings } from '../src/worker/types';
import { loadYerushalmiDaf, parseVilnaCatalog } from '../src/worker/yerushalmi-daf';
import {
  cleanYerushalmiHtml,
  hebrewQuoteMarks,
  keyForYerushalmiPage,
  quotesPrintedText,
  readSavedYerushalmiPage,
  yerushalmiCommentaryWorks,
  yerushalmiCommentBundle,
  yerushalmiPageData,
  yerushalmiSegments,
} from '../src/worker/yerushalmi-source';

// Unmodified Sefaria API captures (see yerushalmi-daf.test.ts). No invented text.
function capture(name: string) {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/yerushalmi-daf/${name}.json`, import.meta.url), 'utf8'),
  );
}

const Y = 'Jerusalem Talmud Berakhot';

/** Page 1a, loaded from the captures: the Guggenheimer text, Penei Moshe and Sirilio. */
async function page1a() {
  vi.stubGlobal('fetch', async (url: string) => {
    const u = decodeURIComponent(String(url));
    const name = u.includes('Penei Moshe')
      ? 'penei-1a'
      : u.includes('Sirilio')
        ? 'sirilio-1a'
        : 'main-1a';
    return new Response(JSON.stringify(capture(name)), { status: 200 });
  });
  const page = await loadYerushalmiDaf(parseVilnaCatalog(capture('index')), '1a');
  vi.unstubAllGlobals();
  return page;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Yerushalmi tractates sit beside the Bavli without touching it', () => {
  it('names the tractate as Sefaria does, apart from the Bavli tractate', () => {
    expect(isYerushalmiTractate(Y)).toBe(true);
    expect(isYerushalmiTractate('Berakhot')).toBe(false);
    expect(yerushalmiBaseTractate(Y)).toBe('Berakhot');
    expect(yerushalmiBaseTractate('Berakhot')).toBeNull();
    expect(tractateLabelHe(Y)).toBe('ירושלמי ברכות');
    expect(tractateLabelHe('Berakhot')).toBe('ברכות');
  });

  it('counts Vilna pages from 1a to 68a', () => {
    expect([...iterAmudim(Y)]).toHaveLength(135);
    expect(isValidAmud(Y, '1a')).toBe(true);
    expect(isValidAmud(Y, '68a')).toBe(true);
    expect(isValidAmud(Y, '68b')).toBe(false);
    expect(adjacentAmud(Y, '1a', -1)).toBeNull();
    expect(adjacentAmud(Y, '1a', 1)).toBe('1b');
    expect(adjacentAmud(Y, '1b', 1)).toBe('2a');
    expect(adjacentAmud(Y, '68a', 1)).toBeNull();
    expect(clampAmud(Y, '70a')).toBe('68a');
  });

  it('leaves Bavli pages exactly as they were', () => {
    expect(isValidAmud('Berakhot', '1a')).toBe(false);
    expect(isValidAmud('Berakhot', '2a')).toBe(true);
    expect(adjacentAmud('Berakhot', '2a', -1)).toBeNull();
    expect(clampAmud('Megillah', '32b')).toBe('32a');
    expect([...iterAmudim('Berakhot')]).toHaveLength(125);
  });
});

describe('a Yerushalmi page in the shapes the Bavli loaders return', () => {
  it('strips footnotes and page markers but keeps the text', () => {
    expect(
      cleanYerushalmiHtml(
        'a<sup class="footnote-marker">1</sup><i class="footnote">note <i>x</i> y</i> b<i data-overlay="Vilna Pages" data-value="1b"></i> <b>c</b>',
      ),
    ).toBe('a b <b>c</b>');
  });

  it('writes Hebrew abbreviation marks so a quoted note cannot break a JSON answer', async () => {
    expect(hebrewQuoteMarks('אין רבנן כוותי ס"ל')).toBe('אין רבנן כוותי ס״ל');
    expect(hebrewQuoteMarks("מתני' וכו'")).toBe('מתני׳ וכו׳');
    expect(hebrewQuoteMarks("מַתְנִי'")).toBe('מַתְנִי׳');
    expect(hebrewQuoteMarks('<i class="footnote">He said "yes"</i>')).toBe(
      '<i class="footnote">He said "yes"</i>',
    );
    // Text only: a single-quoted attribute that ends in a Hebrew letter stays whole.
    expect(cleanYerushalmiHtml(`<span title='שלום'>ס"ל</span>`)).toBe(
      `<span title='שלום'>ס״ל</span>`,
    );
    const page = await page1a();
    const text = [
      ...yerushalmiSegments(page).he,
      ...yerushalmiCommentBundle(page).map((c) => c.hebrew),
    ].join(' ');
    expect(text).not.toMatch(/[\u05D0-\u05EA][\u0591-\u05C7]*["']/);
  });

  it('gives one segment per passage, with English on a passage printed whole', async () => {
    const page = await page1a();
    const segs = yerushalmiSegments(page);
    expect(segs.he).toHaveLength(page.fragments.length);
    expect(segs.en).toHaveLength(page.fragments.length);
    // 1a opens with the Mishnah, printed whole; the next passage runs onto 1b.
    expect(page.fragments[0].partial).toBeUndefined();
    expect(segs.en[0]).not.toBe('');
    expect(page.fragments[1].partial).toBe(true);
    expect(segs.en[1]).toBe('');
    expect(segs.he.some((h) => /footnote|data-overlay|<sup/.test(h))).toBe(false);
  });

  it('puts Penei Moshe inside and Sirilio outside, keyed by passage and note', async () => {
    const page = await page1a();
    const data = yerushalmiPageData(page);
    expect(data.mainText.hebrew).toContain('מֵאֵימָתַי קוֹרִין');
    expect(data.rashi?.pieces?.length).toBe(data.rashi?.pieceKeys?.length);
    expect(data.rashi?.pieceKeys?.[0]).toBe('1:1');
    expect(data.tosafot?.pieceKeys?.[0]).toBe('1:1');
    for (const key of [...(data.rashi?.pieceKeys ?? []), ...(data.tosafot?.pieceKeys ?? [])]) {
      expect(key).toMatch(/^[12]:\d+$/);
    }
  });

  it('files each note under its own commentator, never as Rashi or Tosafot', async () => {
    const page = await page1a();
    const labels = new Set(yerushalmiCommentBundle(page).map((c) => c.label));
    expect(labels).toEqual(new Set(['Penei Moshe', 'Sirilio']));
    const works = yerushalmiCommentaryWorks(page, Y).works;
    expect(works.map((w) => w.title).sort()).toEqual(['Penei Moshe', 'Sirilio']);
    for (const w of works) {
      for (const c of w.comments) expect(c.anchorSegIdx).toBeLessThan(page.fragments.length);
    }
  });

  it('drops notes on a split passage that explain the neighboring page', async () => {
    const page = await page1a();
    const onSplit = page.commentaries.flatMap((c) =>
      c.fragments.filter((f) => f.sourceRef === page.fragments[1].ref),
    );
    const kept = yerushalmiCommentBundle(page).filter((c) => c.segStart === 1);
    expect(onSplit.length).toBeGreaterThan(kept.length);
    expect(quotesPrintedText('<b>מאימתי קורין</b> שם', ['מאימתי', 'קורין', 'את'])).toBe(true);
    expect(quotesPrintedText('<b>אבל בית שמאי</b> שם', ['מאימתי', 'קורין', 'את'])).toBe(false);
  });
});

describe('the Bavli loaders route a Yerushalmi tractate to its saved page', () => {
  async function kvWithPage() {
    const page = await page1a();
    const store = new Map([[keyForYerushalmiPage(Y, '1a'), JSON.stringify(page)]]);
    return {
      page,
      kv: {
        get: async (k: string) => store.get(k) ?? null,
        put: async () => {},
      } as unknown as KVNamespace,
    };
  }

  it('reads text, segments and commentary from the saved page, with no other fetch', async () => {
    const { kv, page } = await kvWithPage();
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 500 }));
    vi.stubGlobal('fetch', fetchSpy);
    expect(await getHebrewBooksDafCached(kv, Y, '1a')).toBeNull();
    expect((await getSefariaPageCached(kv, Y, '1a'))?.mainText.hebrew).toBe(
      yerushalmiPageData(page).mainText.hebrew,
    );
    expect((await getSefariaSegmentsCached(kv, Y, '1a'))?.he).toHaveLength(page.fragments.length);
    expect(await getRishonimCached(kv, Y, '1a')).toEqual(yerushalmiCommentBundle(page));
    expect(await getMishnaBundleCached(kv, Y, '1a')).toEqual([]);
    expect(await getHalachaRefsCached(kv, Y, '1a')).toEqual({});
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('reads that must not fetch', () => {
  it('reads a saved Yerushalmi page and never fetches one', async () => {
    const page = await page1a();
    const store = new Map([[keyForYerushalmiPage(Y, '1a'), JSON.stringify(page)]]);
    const kv = { get: async (k: string) => store.get(k) ?? null } as unknown as KVNamespace;
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect((await readSavedYerushalmiPage(kv, Y, '1a'))?.page).toBe('1a');
    expect(await readSavedYerushalmiPage(kv, Y, '1b')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('finds the dictionary meaning of an abbreviation written with Hebrew marks', async () => {
    const kv = { get: async () => null, put: async () => {} };
    const ask = (word: string) =>
      workerApp.request(
        'https://staging.talmud.dev/api/translate',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
          body: JSON.stringify({ tractate: Y, page: '1a', word }),
        },
        { CACHE: kv, APP_ENV: 'staging' } as unknown as Bindings,
        { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
      );
    const keyboard = (await (await ask("מתני'")).json()) as { _model?: string };
    const hebrew = (await (await ask('מתני׳')).json()) as { _model?: string };
    expect(keyboard._model).toBe('dict');
    expect(hebrew._model).toBe('dict');
  });
});

describe('which notes a Yerushalmi page gets', () => {
  it('runs every producer except the Bavli-to-Yerushalmi comparison', () => {
    expect(producerRunsOn('yerushalmi', Y)).toBe(false);
    expect(producerRunsOn('yerushalmi', 'Berakhot')).toBe(true);
    for (const id of ['rabbi', 'argument', 'argument-overview.synthesis', 'rabbi.bio', 'tidbit']) {
      expect(producerRunsOn(id, Y)).toBe(true);
    }
  });

  it('writes notes only for the trial pages', () => {
    expect(notesAllowedOn(Y, '1a')).toBe(true);
    expect(notesAllowedOn(Y, '2b')).toBe(true);
    expect(notesAllowedOn(Y, '3a')).toBe(false);
    expect(notesAllowedOn('Berakhot', '30a')).toBe(true);
  });
});

describe('a lowercase lookalike is not a Yerushalmi tractate anywhere', () => {
  it('fails page checks instead of passing them as an unknown Bavli tractate', () => {
    expect(isValidAmud('jerusalem talmud berakhot', '1a')).toBe(false);
    expect(isYerushalmiTractate('jerusalem talmud berakhot')).toBe(false);
  });
});

describe('production serves no Yerushalmi to the public', () => {
  const kv = { get: async () => null, put: async () => {}, list: async () => ({ keys: [] }) };
  const env = (extra: Partial<Bindings> = {}) =>
    ({ CACHE: kv, STUDIO_SECRET: 'admin-secret', ...extra }) as unknown as Bindings;
  const enc = encodeURIComponent(Y);
  const adminRun = (page: string) =>
    workerApp.request(
      'https://talmud.dev/api/run',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'sec-fetch-site': 'same-origin',
          'x-studio-secret': 'admin-secret',
        },
        body: JSON.stringify({ tractate: Y, page, mark_id: 'rabbi' }),
      },
      env(),
      { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
    );

  it('lets an admin request write notes for a trial page, and only a trial page', async () => {
    // Past the Yerushalmi block and the trial check: it fails later, on the
    // test's missing queue, not with a refusal.
    const trial = (await (await adminRun('1a')).json().catch(() => ({}))) as { error?: string };
    expect(trial.error ?? '').not.toMatch(/not available here|no notes are written/);
    const outside = await adminRun('3a');
    expect(outside.status).toBe(404);
    expect(((await outside.json()) as { error: string }).error).toContain('no notes are written');
  });

  it('refuses a wrong admin key like any public request', async () => {
    const res = await workerApp.request(
      `https://talmud.dev/api/daf/${enc}/1a`,
      { headers: { 'x-studio-secret': 'wrong' } },
      env(),
    );
    expect(res.status).toBe(404);
  });

  it('refuses Yerushalmi pages and note generation on production', async () => {
    for (const path of [
      `/api/daf/${enc}/1a`,
      `/api/daf-view/${enc}/1a`,
      `/api/commentaries/${enc}/1a`,
    ]) {
      const res = await workerApp.request(`https://talmud.dev${path}`, {}, env());
      expect(res.status).toBe(404);
    }
    const run = await workerApp.request(
      'https://talmud.dev/api/run',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ tractate: Y, page: '1a', mark_id: 'rabbi' }),
      },
      env(),
    );
    expect(run.status).toBe(404);
  });

  it('refuses any spelling, and a tractate in the query or the body', async () => {
    const post = (path: string, body: unknown) =>
      workerApp.request(
        `https://talmud.dev${path}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
          body: JSON.stringify(body),
        },
        env(),
      );
    for (const t of ['jerusalem talmud berakhot', 'Jerusalem_Talmud_Berakhot', Y]) {
      expect((await post('/api/run', { tractate: t, page: '1a', mark_id: 'rabbi' })).status).toBe(
        404,
      );
      expect(
        (await post('/api/run-sources', { tractate: t, page: '1a', mark_id: 'rabbi' })).status,
      ).toBe(404);
      expect(
        (
          await post('/api/commentary-translate', {
            tractate: t,
            page: '1a',
            sourceRef: 'x',
            textHe: 'א',
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await workerApp.request(
            `https://talmud.dev/api/daf/${encodeURIComponent(t.toLowerCase())}/1a`,
            {},
            env(),
          )
        ).status,
      ).toBe(404);
    }
    const q = await workerApp.request(
      `https://talmud.dev/api/sage-graph/checked?tractate=${enc}&page=1a`,
      {},
      env(),
    );
    expect(q.status).toBe(404);
  });

  it('refuses aliases and a lookalike name at every note entrance on staging', async () => {
    const staging = env({ APP_ENV: 'staging' });
    for (const t of [
      'jerusalem talmud berakhot',
      'Yerushalmi Berakhot',
      'JT Berakhot',
      'ירושלמי ברכות',
    ]) {
      for (const path of ['/api/run', '/api/warm-daf']) {
        const res = await workerApp.request(
          `https://staging.talmud.dev${path}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
            body: JSON.stringify({ tractate: t, page: '1a', mark_id: 'rabbi' }),
          },
          staging,
        );
        expect(res.status).toBe(404);
      }
    }
  });

  it('keeps the Yerushalmi parallels route of Bavli pages open on production', async () => {
    const res = await workerApp.request('https://talmud.dev/api/yerushalmi/Berakhot/2a', {}, env());
    expect(((await res.json().catch(() => ({}))) as { error?: string }).error).not.toBe(
      'not available here',
    );
  });

  it('leaves a large body to the route instead of reading it all', async () => {
    const res = await workerApp.request(
      'https://talmud.dev/api/translate',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ tractate: 'Berakhot', page: '2a', word: 'א'.repeat(100_000) }),
      },
      env(),
    );
    // The translate route's own 32 KB limit answers, not the Yerushalmi block.
    expect(((await res.json()) as { error: string }).error).toBe('Invalid JSON body');
  });

  it('still answers Bavli requests on production', async () => {
    const res = await workerApp.request(
      'https://talmud.dev/api/run',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ tractate: 'Berakhot', page: '1a', mark_id: 'rabbi' }),
      },
      env(),
    );
    // Bavli Berakhot has no 1a: the ordinary page check answers, not the Yerushalmi block.
    expect(((await res.json()) as { error: string }).error).toContain('unknown daf');
  });

  it('refuses note generation on staging outside the trial pages', async () => {
    const run = await workerApp.request(
      'https://staging.talmud.dev/api/run',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ tractate: Y, page: '3a', mark_id: 'rabbi' }),
      },
      env({ APP_ENV: 'staging' }),
    );
    expect(run.status).toBe(404);
    expect(((await run.json()) as { error: string }).error).toContain('no notes are written');
  });
});
