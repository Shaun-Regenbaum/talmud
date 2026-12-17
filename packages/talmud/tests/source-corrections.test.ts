import { readFileSync } from 'node:fs';
import { instanceIdOf } from '@corpus/core/cache/keys';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  keyForCommentaryWorks,
  keyForEnrichment,
  keyForMark,
  keyForSefariaBundle,
  previousVersionKey,
} from '../src/worker/cache-keys';
import { findCodeEnrichment, findCodeMark } from '../src/worker/code-marks';
import { app as workerApp } from '../src/worker/index';
import {
  correctCommentaryWorks,
  correctDafPage,
  correctServedParsed,
  correctServedResult,
  correctSourceText,
} from '../src/worker/source-corrections';
import type { Bindings } from '../src/worker/types';

// Sefaria's English for the first Tosafot on Rosh Hashanah 2a misspells
// "nicks" as "knicks". The fix is applied when a response is sent, so it also
// reaches copies already in the cache, and it must never move a cached note to
// a different key.

const T = 'Rosh Hashanah';
const P = '2a';
const REF = 'Tosafot on Rosh Hashanah 2a:1:1';
const WRONG = 'They are three types of knicks';
const RIGHT = 'They are three types of nicks';

/** Segment 0 of the Rishonim mark on Rosh Hashanah 2a, as talmud.dev served it
 *  (13 real comments; Tosafot's is the one with the typo). */
type Comment = { sourceRef: string; textEn: string; textHe: string; work: string };
type Instance = { segIdx: number; id?: string; fields: { comments: Comment[] } };
const SEG0: Instance = JSON.parse(
  readFileSync(new URL('./fixtures/rosh-hashanah-2a-rishonim-seg0.json', import.meta.url), 'utf8'),
);
/** The id talmud.dev already files this segment's synthesis note under
 *  (`rishonim.synthesis::e28ca5e99b36` in the live daf-view). */
const SEG0_IID = 'e28ca5e99b36';

const tosafotOf = (inst: Instance) => inst.fields.comments.find((c) => c.sourceRef === REF);

describe('correctSourceText', () => {
  it('fixes the phrase in the named comment', () => {
    expect(correctSourceText(REF, `and (Chullin 17b) "${WRONG}"`)).toBe(
      `and (Chullin 17b) "${RIGHT}"`,
    );
  });

  it('leaves the same phrase alone in any other comment', () => {
    expect(correctSourceText('Tosafot on Rosh Hashanah 2a:1:2', WRONG)).toBe(WRONG);
    expect(correctSourceText('Rashi on Rosh Hashanah 2a:1:1', WRONG)).toBe(WRONG);
  });

  it('leaves the named comment alone when the exact phrase is not there', () => {
    expect(correctSourceText(REF, 'three types of knicks')).toBe('three types of knicks');
    expect(correctSourceText(REF, RIGHT)).toBe(RIGHT);
  });
});

describe('the Rishonim mark as served', () => {
  it('the fixture is the live text, typo included', async () => {
    expect(tosafotOf(SEG0)?.textEn).toContain(WRONG);
    expect(await instanceIdOf(SEG0)).toBe(SEG0_IID);
  });

  it('fixes the Tosafot English and nothing else', async () => {
    const parsed = { instances: [SEG0, { segIdx: 3, fields: { comments: [] } }] };
    const out = (await correctServedParsed(parsed)) as { instances: Instance[] };
    const fixed = out.instances[0];
    expect(tosafotOf(fixed)?.textEn).toContain(RIGHT);
    expect(tosafotOf(fixed)?.textEn).not.toContain('knicks');
    expect(tosafotOf(fixed)?.textEn.replace(RIGHT, WRONG)).toBe(tosafotOf(SEG0)?.textEn);
    // Every other comment, and every other instance, is the very same object.
    fixed.fields.comments.forEach((c, i) => {
      if (c.sourceRef !== REF) expect(c).toBe(SEG0.fields.comments[i]);
    });
    expect(out.instances[1]).toBe(parsed.instances[1]);
    // The cached copy itself is not touched.
    expect(tosafotOf(SEG0)?.textEn).toContain(WRONG);
  });

  it('keeps the instance id, so the cached synthesis note is still found', async () => {
    const out = (await correctServedParsed({ instances: [SEG0] })) as { instances: Instance[] };
    expect(await instanceIdOf(out.instances[0])).toBe(SEG0_IID);
    // Why the id is carried: the same text change without it moves the key.
    const { id: _id, ...unpinned } = out.instances[0];
    expect(await instanceIdOf(unpinned)).not.toBe(SEG0_IID);
  });

  it('returns the input itself when there is nothing to fix', async () => {
    const clean = { instances: [{ segIdx: 0, fields: { comments: [] } }] };
    expect(await correctServedParsed(clean)).toBe(clean);
    expect(await correctServedParsed({ instances: [SEG0] }, [])).toEqual({ instances: [SEG0] });
    expect(await correctServedParsed(null)).toBe(null);
  });

  it('rewrites a computed mark’s JSON content to match, and leaves other content alone', async () => {
    const parsed = { instances: [SEG0] };
    const asJson = await correctServedResult({ parsed, content: JSON.stringify(parsed) });
    expect(asJson.content).not.toContain('knicks');
    expect(JSON.parse(asJson.content)).toEqual(asJson.parsed);
    const prose = await correctServedResult({ parsed, content: 'model prose' });
    expect(prose.content).toBe('model prose');
  });

  it('fixes the copy of the mark a synthesis note carries in anchors_resolved', async () => {
    const note = {
      parsed: { synthesis: 'A note.' },
      content: '{"synthesis":"A note."}',
      anchors_resolved: { rishonim: [SEG0], gemara: 'text' },
    };
    const out = await correctServedResult(note);
    expect(JSON.stringify(out)).not.toContain('knicks');
    expect(out.parsed).toBe(note.parsed);
    expect(out.content).toBe(note.content);
    expect(out.anchors_resolved.gemara).toBe('text');
    expect(JSON.stringify(note)).toContain('knicks');
  });
});

describe('the commentary list as served', () => {
  it('fixes the Tosafot English and keeps everything else', () => {
    const rashi = { sourceRef: 'Rashi on Rosh Hashanah 2a:1:1', textEn: 'x', textHe: 'y' };
    const tosafot = { sourceRef: REF, textEn: `"${WRONG}"`, textHe: 'z' };
    const works = [
      { title: 'Rashi', comments: [rashi] },
      { title: 'Tosafot', comments: [tosafot] },
    ];
    const out = correctCommentaryWorks(works);
    expect(out[0]).toBe(works[0]);
    expect(out[1].comments[0]).toEqual({ ...tosafot, textEn: `"${RIGHT}"` });
    expect(works[1].comments[0].textEn).toContain(WRONG);
  });
});

// /api/daf sends each commentary's English for the whole daf as one joined
// string, with no per-comment ref in it.
describe('the daf page as served', () => {
  const tosafotEn = tosafotOf(SEG0)?.textEn ?? '';
  const pageWith = (english: string) => ({
    mainText: { hebrew: 'x', english: '' },
    rashi: { hebrew: 'r', english: `Rashi says "${WRONG}".` },
    tosafot: { hebrew: 't', english },
  });

  it('fixes the Tosafot English of that daf', () => {
    const data = pageWith(`${tosafotEn} More Tosafot.`);
    const out = correctDafPage(data, T, P);
    expect(out.tosafot.english).toBe(`${tosafotEn.replace(WRONG, RIGHT)} More Tosafot.`);
    expect(correctDafPage(data, 'Rosh_Hashanah', P).tosafot.english).toBe(out.tosafot.english);
    expect(data.tosafot.english).toContain(WRONG);
  });

  it('leaves Rashi, other dafs and clean pages alone', () => {
    const data = pageWith(tosafotEn);
    expect(correctDafPage(data, T, P).rashi).toBe(data.rashi);
    expect(correctDafPage(data, T, '12a')).toBe(data);
    expect(correctDafPage(data, 'Berakhot', P)).toBe(data);
    const clean = pageWith('Nothing to fix.');
    expect(correctDafPage(clean, T, P)).toBe(clean);
  });
});

// The routes that send this text, run against the real worker with an
// in-memory cache and no network.
describe('every route that serves the text', () => {
  const markDef = findCodeMark('rishonim');
  if (!markDef) throw new Error('rishonim mark missing');
  const markKey = keyForMark(markDef, T, P, 'en');
  const worksKey = keyForCommentaryWorks(T, P);
  const synthDef = findCodeEnrichment('rishonim.synthesis');
  if (!synthDef) throw new Error('rishonim.synthesis missing');
  // Where segment 0's synthesis note is cached on the live site.
  const synthKey = keyForEnrichment(synthDef, SEG0_IID, { tractate: T, page: P }, undefined, 'en');
  // The same note one cache_version back, served while a new version is missing.
  const olderSynthKey = previousVersionKey(synthKey, synthDef.id, synthDef.cache_version);
  if (!olderSynthKey) throw new Error('rishonim.synthesis has no older version key');
  const pageKey = keyForSefariaBundle(T, P);
  const markParsed = { instances: [SEG0] };
  const seeded: Record<string, string> = {
    [olderSynthKey]: JSON.stringify({
      content: '{"synthesis":"The older note."}',
      parsed: { synthesis: 'The older note.' },
      parse_error: null,
      model: 'm',
      elapsed_ms: 1,
      cache_hit: false,
      anchors_resolved: { rishonim: [SEG0] },
    }),
    [pageKey]: JSON.stringify({
      mainText: { hebrew: 'מתני׳', english: '' },
      tosafot: { hebrew: tosafotOf(SEG0)?.textHe, english: tosafotOf(SEG0)?.textEn },
    }),
    [synthKey]: JSON.stringify({
      content: '{"synthesis":"The cached note."}',
      parsed: { synthesis: 'The cached note.' },
      parse_error: null,
      model: 'm',
      elapsed_ms: 1,
      cache_hit: false,
      anchors_resolved: { rishonim: [SEG0] },
    }),
    [markKey]: JSON.stringify({
      content: JSON.stringify(markParsed),
      parsed: markParsed,
      parse_error: null,
      model: 'computed',
      elapsed_ms: 1,
      cache_hit: false,
    }),
    [worksKey]: JSON.stringify({
      works: [
        {
          title: 'Tosafot',
          titleHe: 'תוספות',
          count: 1,
          comments: [
            {
              anchorRef: 'Rosh Hashanah 2a:1',
              anchorSegIdx: 0,
              ...tosafotOf(SEG0),
            },
          ],
        },
      ],
      tractate: T,
      page: P,
      fetchedAt: '2026-12-01T00:00:00Z',
    }),
  };

  let store: Map<string, string>;
  let env: Bindings;
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

  beforeEach(() => {
    store = new Map(Object.entries(seeded));
    const kv = {
      get: async (k: string, type?: string) => {
        const v = store.get(k) ?? null;
        return v !== null && type === 'json' ? JSON.parse(v) : v;
      },
      put: async (k: string, v: string) => {
        store.set(k, v);
      },
      delete: async (k: string) => {
        store.delete(k);
      },
      list: async () => ({ keys: [], list_complete: true }),
    };
    env = { CACHE: kv } as unknown as Bindings;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network is off in this test');
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // The cached copies are exactly as seeded: the fix never writes.
    for (const [key, value] of Object.entries(seeded)) expect(store.get(key)).toBe(value);
  });

  const get = (path: string) => workerApp.request(`https://talmud.dev${path}`, {}, env, ctx);
  const enc = encodeURIComponent(T);

  async function expectFixedSeg0(inst: Instance) {
    expect(tosafotOf(inst)?.textEn).toContain(RIGHT);
    expect(await instanceIdOf(inst)).toBe(SEG0_IID);
  }

  it('/api/run (cache hit)', async () => {
    const res = await workerApp.request(
      'https://talmud.dev/api/run',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ tractate: T, page: P, mark_id: 'rishonim' }),
      },
      env,
      ctx,
    );
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain('knicks');
    const body = JSON.parse(text) as { result: { parsed: { instances: Instance[] } } };
    await expectFixedSeg0(body.result.parsed.instances[0]);
  });

  it('/api/run for the synthesis, sent the fixed instance as the reader does, hits the cached note', async () => {
    const served = (await correctServedParsed({ instances: [SEG0] })) as { instances: Instance[] };
    const res = await workerApp.request(
      'https://talmud.dev/api/run',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({
          tractate: T,
          page: P,
          enrichment_id: 'rishonim.synthesis',
          mark_input: served.instances[0],
        }),
      },
      env,
      ctx,
    );
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain('knicks');
    const body = JSON.parse(text) as { result: { parsed: { synthesis: string } } };
    expect(body.result.parsed.synthesis).toBe('The cached note.');
  });

  it('/api/run for the synthesis, served from the older cache version', async () => {
    const served = (await correctServedParsed({ instances: [SEG0] })) as { instances: Instance[] };
    store.delete(synthKey);
    try {
      const res = await workerApp.request(
        'https://talmud.dev/api/run',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
          body: JSON.stringify({
            tractate: T,
            page: P,
            enrichment_id: 'rishonim.synthesis',
            mark_input: served.instances[0],
          }),
        },
        env,
        ctx,
      );
      const text = await res.text();
      expect(res.status).toBe(200);
      expect(text).not.toContain('knicks');
      const body = JSON.parse(text) as {
        result: { parsed: { synthesis: string }; stale: boolean };
      };
      expect(body.result.stale).toBe(true);
      expect(body.result.parsed.synthesis).toBe('The older note.');
    } finally {
      store.set(synthKey, seeded[synthKey]);
    }
  });

  it('/api/daf (Sefaria text, asked for or as the fallback)', async () => {
    for (const query of ['?source=sefaria', '']) {
      const res = await get(`/api/daf/${enc}/${P}${query}`);
      const text = await res.text();
      expect(res.status).toBe(200);
      expect(text).not.toContain('knicks');
      const body = JSON.parse(text) as { _source: string; tosafot: { english: string } };
      expect(body._source).toBe('sefaria');
      expect(body.tosafot.english).toContain(RIGHT);
    }
  });

  it('/api/run-status (cache-key fallback)', async () => {
    const res = await get(`/api/run-status/none?k=${encodeURIComponent(markKey)}`);
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain('knicks');
    const body = JSON.parse(text) as { result: { parsed: { instances: Instance[] } } };
    await expectFixedSeg0(body.result.parsed.instances[0]);
  });

  it('/api/run-status (finished job)', async () => {
    store.set('job:r1', JSON.stringify({ status: 'ok', result: JSON.parse(seeded[markKey]) }));
    const text = await (await get('/api/run-status/r1')).text();
    expect(text).not.toContain('knicks');
    expect(text).toContain(RIGHT);
  });

  for (const lang of ['en', 'he', 'fr', 'es']) {
    it(`/api/daf-view (${lang})`, async () => {
      const res = await get(`/api/daf-view/${enc}/${P}?lang=${lang}`);
      const text = await res.text();
      expect(res.status).toBe(200);
      expect(text).not.toContain('knicks');
      const body = JSON.parse(text) as {
        pieces: { rishonim: { parsed: { instances: Instance[] } } };
      };
      await expectFixedSeg0(body.pieces.rishonim.parsed.instances[0]);
    });
  }

  it('/api/commentaries', async () => {
    const res = await get(`/api/commentaries/${enc}/${P}`);
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain('knicks');
    expect(text).toContain(RIGHT);
  });
});
