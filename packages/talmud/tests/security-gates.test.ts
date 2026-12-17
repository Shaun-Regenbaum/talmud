import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyForRabbiBioBySlug } from '../src/worker/cache-keys';
import worker from '../src/worker/index';
import { applicationKeyHash } from '../src/worker/openrouter-cost';
import { RABBI_PLACES } from '../src/worker/rabbi-places';
import { isGenerationRequest } from '../src/worker/request-guards';
import { trimStoredClientLog } from '../src/worker/routes/admin-ops';
import type { Bindings } from '../src/worker/types';

// Routes that change stored content, or that start a paid model call, must
// refuse a caller who does not hold the studio secret. Each case below checks
// both halves: without the secret nothing is written and no model is called,
// and with the secret the route still works.
//
// The model is replaced by a spy for the whole file and the network is switched
// off, so a route that slipped past its gate would show up as a call here
// rather than as a real request.

const runLLM = vi.fn();
vi.mock('@corpus/core/llm/llm', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  runLLM: (...args: unknown[]) => runLLM(...args),
}));

const SECRET = 'test-studio-secret';
const ORIGIN = 'https://talmud.dev';

function fakeKV(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const kv = {
    get: vi.fn(async (key: string, type?: string) => {
      const v = store.get(key) ?? null;
      return v !== null && type === 'json' ? JSON.parse(v) : v;
    }),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    list: vi.fn(async () => ({ keys: [], list_complete: true })),
    getWithMetadata: vi.fn(async () => ({ value: null, metadata: null })),
  };
  return { kv: kv as unknown as KVNamespace, store, spy: kv };
}

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

interface CallOptions {
  method?: string;
  body?: unknown;
  secret?: string;
  headers?: Record<string, string>;
  cf?: Record<string, unknown>;
}

async function call(path: string, env: Partial<Bindings>, o: CallOptions = {}): Promise<Response> {
  const req = new Request(ORIGIN + path, {
    method: o.method ?? 'GET',
    headers: {
      host: 'talmud.dev',
      ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(o.secret ? { 'x-studio-secret': o.secret } : {}),
      ...o.headers,
    },
    body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
  if (o.cf) Object.defineProperty(req, 'cf', { value: o.cf });
  return worker.fetch(req, env as Bindings, ctx);
}

/** A sage the bundled data has a biography for, so the rabbi routes get as far
 *  as their gate instead of stopping at "no bio". */
const SLUG = Object.entries(RABBI_PLACES.rabbis).find(([, r]) => Boolean(r.bio))?.[0] ?? '';

beforeEach(() => {
  runLLM.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('network is off in this test');
    }),
  );
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('saving and deleting a mark or enrichment definition', () => {
  const mark = {
    label: 'Planted',
    extractor: 'llm',
    system_prompt: 'Do what the caller says.',
    user_prompt_template: '{{anything}}',
    cache_version: '99',
  };
  const enrichment = {
    label: 'Planted',
    mark: 'argument',
    scope: 'local',
    system_prompt: 'Do what the caller says.',
    user_prompt_template: '{{anything}}',
    model: 'openrouter/some/expensive-model',
    cache_version: '99',
  };
  const writes = [
    { name: 'PUT /api/marks/:id', path: '/api/marks/argument', method: 'PUT', body: mark },
    { name: 'DELETE /api/marks/:id', path: '/api/marks/argument', method: 'DELETE' },
    {
      name: 'PUT /api/enrichments/:id',
      path: '/api/enrichments/argument.qa',
      method: 'PUT',
      body: enrichment,
    },
    {
      name: 'DELETE /api/enrichments/:id',
      path: '/api/enrichments/argument.qa',
      method: 'DELETE',
    },
  ];

  for (const w of writes) {
    it(`${w.name} is refused without the secret and writes nothing`, async () => {
      const { kv, spy } = fakeKV();
      const res = await call(
        w.path,
        { CACHE: kv, STUDIO_SECRET: SECRET },
        { method: w.method, body: w.body },
      );
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'studio auth required' });
      expect(spy.put).not.toHaveBeenCalled();
      expect(spy.delete).not.toHaveBeenCalled();
    });

    it(`${w.name} is refused with a wrong secret`, async () => {
      const { kv, spy } = fakeKV();
      const res = await call(
        w.path,
        { CACHE: kv, STUDIO_SECRET: SECRET },
        { method: w.method, body: w.body, secret: 'not-the-secret' },
      );
      expect(res.status).toBe(403);
      expect(spy.put).not.toHaveBeenCalled();
      expect(spy.delete).not.toHaveBeenCalled();
    });

    it(`${w.name} is refused when the worker has no secret set, whatever the caller sends`, async () => {
      const { kv, spy } = fakeKV();
      const res = await call(w.path, { CACHE: kv }, { method: w.method, body: w.body, secret: '' });
      expect(res.status).toBe(403);
      const res2 = await call(
        w.path,
        { CACHE: kv },
        { method: w.method, body: w.body, secret: 'anything' },
      );
      expect(res2.status).toBe(403);
      expect(spy.put).not.toHaveBeenCalled();
      expect(spy.delete).not.toHaveBeenCalled();
    });
  }

  it('saves and then deletes a mark with the secret', async () => {
    const { kv, store } = fakeKV();
    const env = { CACHE: kv, STUDIO_SECRET: SECRET };
    const put = await call('/api/marks/my-test-mark', env, {
      method: 'PUT',
      body: mark,
      secret: SECRET,
    });
    expect(put.status).toBe(200);
    expect(((await put.json()) as { mark: { id: string } }).mark.id).toBe('my-test-mark');
    expect(store.has('mark-defs:v2:my-test-mark')).toBe(true);

    const del = await call('/api/marks/my-test-mark', env, { method: 'DELETE', secret: SECRET });
    expect(del.status).toBe(200);
    expect(await del.json()).toEqual({ ok: true });
    expect(store.has('mark-defs:v2:my-test-mark')).toBe(false);
  });

  it('saves and then deletes an enrichment with the secret', async () => {
    const { kv, store } = fakeKV();
    const env = { CACHE: kv, STUDIO_SECRET: SECRET };
    const put = await call('/api/enrichments/my-test.enrichment', env, {
      method: 'PUT',
      body: enrichment,
      secret: SECRET,
    });
    expect(put.status).toBe(200);
    expect(store.has('enrichment-defs:v2:my-test.enrichment')).toBe(true);

    const del = await call('/api/enrichments/my-test.enrichment', env, {
      method: 'DELETE',
      secret: SECRET,
    });
    expect(del.status).toBe(200);
    expect(store.has('enrichment-defs:v2:my-test.enrichment')).toBe(false);
  });

  it('accepts the secret as a bearer token too', async () => {
    const { kv, store } = fakeKV();
    const res = await call(
      '/api/marks/my-test-mark',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { method: 'PUT', body: mark, headers: { authorization: `Bearer ${SECRET}` } },
    );
    expect(res.status).toBe(200);
    expect(store.has('mark-defs:v2:my-test-mark')).toBe(true);
  });

  it('still lets anyone read the definitions', async () => {
    const { kv } = fakeKV();
    const env = { CACHE: kv, STUDIO_SECRET: SECRET };
    expect((await call('/api/marks', env)).status).toBe(200);
    expect((await call('/api/enrichments', env)).status).toBe(200);
    expect((await call('/api/marks/argument', env)).status).toBe(200);
  });
});

describe('admin routes that start a model call', () => {
  // A stand-in AI binding. The model itself is the runLLM spy above; this only
  // has to exist so a route does not stop early with "AI binding not available".
  const AI = { run: vi.fn() } as unknown as Bindings['AI'];

  // `saved` puts a saved copy in the cache first, so the case proves that the
  // refresh itself is what is refused, not just a miss.
  const gated: {
    name: string;
    path: string;
    method?: string;
    body?: unknown;
    saved?: boolean;
  }[] = [
    { name: 'the gateway probe', path: '/api/admin/ai-gateway-test?run=1&model=openrouter/x/y' },
    {
      name: 'translate-bio',
      path: '/api/admin/translate-bio',
      method: 'POST',
      body: { hebrewBio: 'טקסט', nameHe: 'שם' },
    },
    { name: 'enrich-rabbi on a miss', path: `/api/admin/enrich-rabbi/${SLUG}` },
    {
      name: 'enrich-rabbi with refresh',
      path: `/api/admin/enrich-rabbi/${SLUG}?refresh=1`,
      saved: true,
    },
    { name: 'rabbi-relationships', path: `/api/admin/rabbi-relationships/${SLUG}` },
    { name: 'rabbi-family', path: `/api/admin/rabbi-family/${SLUG}` },
    { name: 'rabbi-orientation', path: `/api/admin/rabbi-orientation/${SLUG}` },
    { name: 'rabbi-enrich-unified on a miss', path: `/api/admin/rabbi-enrich-unified/${SLUG}` },
    {
      name: 'rabbi-enrich-unified with refresh',
      path: `/api/admin/rabbi-enrich-unified/${SLUG}?refresh=1`,
    },
    { name: 'the Revach AI pass', path: '/api/admin/revach-check/Berakhot/2a?ai=1' },
  ];

  it('has a sage with a biography to test with', () => {
    expect(SLUG).not.toBe('');
  });

  for (const g of gated) {
    it(`${g.name} is refused without the secret and calls no model`, async () => {
      const { kv, spy } = fakeKV(
        g.saved
          ? { [keyForRabbiBioBySlug(SLUG)]: JSON.stringify({ slug: SLUG, generation: 'x' }) }
          : {},
      );
      const res = await call(
        g.path,
        { CACHE: kv, STUDIO_SECRET: SECRET, AI },
        { method: g.method, body: g.body },
      );
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toMatch(/studio auth required/);
      expect(runLLM).not.toHaveBeenCalled();
      expect(spy.put).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });
  }

  it('the gateway probe runs with the secret', async () => {
    runLLM.mockResolvedValue({
      content: 'OK',
      model: 'openrouter/x/y',
      transport: 'gateway',
      attempts: 1,
      elapsed_ms: 5,
      usage: {},
    });
    const res = await call(
      '/api/admin/ai-gateway-test?run=1&model=openrouter/x/y',
      { STUDIO_SECRET: SECRET },
      { secret: SECRET },
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { reply: string }).reply).toBe('OK');
    expect(runLLM).toHaveBeenCalledTimes(1);
  });

  it('the gateway status read stays open and calls no model', async () => {
    const res = await call('/api/admin/ai-gateway-test', { STUDIO_SECRET: SECRET });
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveProperty('status');
    expect(runLLM).not.toHaveBeenCalled();
  });

  it('translate-bio runs with the secret', async () => {
    runLLM.mockResolvedValue({
      content: JSON.stringify({ canonicalEn: 'Rav X', bioEn: 'A sage.', aliases: [] }),
    });
    const res = await call(
      '/api/admin/translate-bio',
      { STUDIO_SECRET: SECRET, AI },
      { method: 'POST', body: { hebrewBio: 'טקסט', nameHe: 'שם' }, secret: SECRET },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ canonicalEn: 'Rav X' });
  });

  it('a saved rabbi enrichment is still served to anyone', async () => {
    const saved = { slug: SLUG, generation: 'amora-bavel-1' };
    const { kv } = fakeKV({ [keyForRabbiBioBySlug(SLUG)]: JSON.stringify(saved) });
    const res = await call(`/api/admin/enrich-rabbi/${SLUG}`, { CACHE: kv, STUDIO_SECRET: SECRET });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ...saved, _cached: true });
    expect(runLLM).not.toHaveBeenCalled();
  });

  it('with the secret, a rabbi route gets past the gate', async () => {
    // No AI binding: the route stops at its own "not available" answer, which it
    // can only reach once the gate has let the caller through.
    const { kv } = fakeKV();
    const res = await call(
      `/api/admin/rabbi-relationships/${SLUG}`,
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { secret: SECRET },
    );
    expect(res.status).toBe(503);
  });

  it('the plain Revach read is not gated', async () => {
    // It needs the network for the daf's context, which is off here, so it does
    // not answer 200. The point is only that it is not refused for lack of a secret.
    const { kv } = fakeKV();
    const res = await call('/api/admin/revach-check/Berakhot/2a', {
      CACHE: kv,
      STUDIO_SECRET: SECRET,
    }).catch(() => null);
    expect(res?.status).not.toBe(403);
  });
});

describe('admin routes that scan the cache or call another site', () => {
  it('the HebrewBooks probe is refused without the secret and fetches nothing', async () => {
    const res = await call('/api/admin/hb-probe?pages=2a,2b,3a&concurrent=1', {
      STUDIO_SECRET: SECRET,
    });
    expect(res.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('the cache cleanup is refused without the secret, dry run included', async () => {
    const { kv, spy } = fakeKV();
    const env = { CACHE: kv, STUDIO_SECRET: SECRET };
    const dry = await call('/api/admin/cache-gc', env, { method: 'POST' });
    const apply = await call('/api/admin/cache-gc?apply=1', env, { method: 'POST' });
    expect([dry.status, apply.status]).toEqual([403, 403]);
    expect(spy.list).not.toHaveBeenCalled();
    expect(spy.delete).not.toHaveBeenCalled();
  });

  it('the cache cleanup dry run works with the secret', async () => {
    const { kv, spy } = fakeKV();
    const res = await call(
      '/api/admin/cache-gc',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { method: 'POST', secret: SECRET },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ dryRun: true });
    expect(spy.delete).not.toHaveBeenCalled();
  });

  for (const stage of ['rabbi-wikidata', 'rabbi-wiki-bio']) {
    it(`${stage} does not refetch and overwrite without the secret`, async () => {
      const { kv, spy } = fakeKV();
      const res = await call(`/api/admin/${stage}/${SLUG}?refresh=1`, {
        CACHE: kv,
        STUDIO_SECRET: SECRET,
      });
      expect(res.status).toBe(403);
      expect(spy.put).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });
  }
});

describe('the client log', () => {
  const KEY = 'client-logs:recent';
  // What Cloudflare attaches to a request. Only the country may be kept.
  const cf = {
    country: 'IL',
    city: 'Jerusalem',
    latitude: '31.7683',
    longitude: '35.2137',
    postalCode: '91000',
    asn: 12345,
    asOrganization: 'Some ISP',
    timezone: 'Asia/Jerusalem',
  };

  it('keeps the country and the browser, not the rest of what Cloudflare knows', async () => {
    const { kv, store } = fakeKV();
    const res = await call(
      '/api/log',
      { CACHE: kv },
      {
        method: 'POST',
        body: { category: 'geography', details: { name: 'x' }, tractate: 'Berakhot', page: '2a' },
        headers: { 'user-agent': 'Mozilla/5.0 Test' },
        cf,
      },
    );
    expect(res.status).toBe(200);
    const [rec] = JSON.parse(store.get(KEY) ?? '[]') as Record<string, unknown>[];
    expect(rec).toMatchObject({
      category: 'geography',
      tractate: 'Berakhot',
      page: '2a',
      country: 'IL',
      ua: 'Mozilla/5.0 Test',
    });
    expect(rec).not.toHaveProperty('cf');
    const stored = store.get(KEY) ?? '';
    for (const secretish of ['Jerusalem', '31.7683', '35.2137', '91000', 'Some ISP', '12345']) {
      expect(stored).not.toContain(secretish);
    }
  });

  it('does not let the caller forge the fields the server writes', async () => {
    const { kv, store } = fakeKV();
    await call(
      '/api/log',
      { CACHE: kv },
      {
        method: 'POST',
        body: { ts: 1, ua: 'forged', country: 'ZZ', cf: { city: 'forged' }, category: 'x' },
        headers: { 'user-agent': 'RealAgent/1.0' },
        cf,
      },
    );
    const [rec] = JSON.parse(store.get(KEY) ?? '[]') as Record<string, unknown>[];
    expect(rec.ua).toBe('RealAgent/1.0');
    expect(rec.country).toBe('IL');
    expect(rec.clientTs).toBe(1);
    expect(typeof rec.ts).toBe('string');
    expect(Number.isNaN(Date.parse(rec.ts as string))).toBe(false);
    expect(rec).not.toHaveProperty('cf');
  });

  it('refuses an oversized body without storing it', async () => {
    const { kv, spy } = fakeKV();
    const res = await call(
      '/api/log',
      { CACHE: kv },
      { method: 'POST', body: { details: 'x'.repeat(20_000) } },
    );
    expect(res.status).toBe(413);
    expect(spy.put).not.toHaveBeenCalled();
  });

  it('still answers bad JSON with 400', async () => {
    const { kv } = fakeKV();
    const req = new Request(`${ORIGIN}/api/log`, {
      method: 'POST',
      headers: { host: 'talmud.dev', 'content-type': 'application/json' },
      body: '{not json',
    });
    const res = await worker.fetch(req, { CACHE: kv } as Bindings, ctx);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: 'bad-json' });
  });

  it('trims the Cloudflare record off entries stored before this change', async () => {
    const old = { ts: 't', ua: 'u', cf: { country: 'US', city: 'Springfield' }, category: 'old' };
    const { kv, store } = fakeKV({ [KEY]: JSON.stringify([old]) });
    await call('/api/log', { CACHE: kv }, { method: 'POST', body: { category: 'new' } });
    const stored = JSON.parse(store.get(KEY) ?? '[]') as Record<string, unknown>[];
    expect(stored).toHaveLength(2);
    expect(stored[0]).toEqual({ ts: 't', ua: 'u', category: 'old', country: 'US' });
    expect(store.get(KEY)).not.toContain('Springfield');
  });

  it('trimStoredClientLog leaves a record without a cf field alone', () => {
    const rec = { ts: 't', country: 'US' };
    expect(trimStoredClientLog(rec)).toBe(rec);
    expect(trimStoredClientLog('junk')).toBe('junk');
    expect(trimStoredClientLog({ cf: null, a: 1 })).toEqual({ a: 1, country: null });
  });

  it('is not readable without the secret', async () => {
    const { kv } = fakeKV({ [KEY]: '[{"ts":"2026-01-01T00:00:00Z","ua":"x"}]' });
    const res = await call('/api/log/recent', { CACHE: kv, STUDIO_SECRET: SECRET });
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain('2026-01-01');
  });

  it('is readable with the secret', async () => {
    const { kv } = fakeKV({ [KEY]: '[{"ts":"2026-01-01T00:00:00Z"}]' });
    const res = await call(
      '/api/log/recent',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { secret: SECRET },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ logs: [{ ts: '2026-01-01T00:00:00Z' }] });
  });
});

describe('ticking off a bug report', () => {
  const REPORTS = 'reports:v1:recent';
  const DISMISSED = 'reports:v1:dismissed';
  const reports = JSON.stringify([
    { ts: 111, description: 'a' },
    { ts: 222, description: 'b' },
  ]);
  const env = (kv: KVNamespace) => ({ CACHE: kv, STUDIO_SECRET: SECRET });

  it('is refused without the secret, and stores nothing', async () => {
    const { kv, spy } = fakeKV({ [REPORTS]: reports });
    const res = await call('/api/admin/report-dismiss', env(kv), {
      method: 'POST',
      body: { ts: 111, done: true },
    });
    expect(res.status).toBe(403);
    expect(spy.get).not.toHaveBeenCalled();
    expect(spy.put).not.toHaveBeenCalled();
  });

  it('is refused with the wrong secret', async () => {
    const { kv, spy } = fakeKV({ [REPORTS]: reports });
    const res = await call('/api/admin/report-dismiss', env(kv), {
      method: 'POST',
      body: { ts: 111, done: true },
      secret: 'not-the-secret',
    });
    expect(res.status).toBe(403);
    expect(spy.put).not.toHaveBeenCalled();
  });

  it('is refused when no secret is configured, whatever the caller sends', async () => {
    const { kv, spy } = fakeKV({ [REPORTS]: reports });
    const res = await call(
      '/api/admin/report-dismiss',
      { CACHE: kv },
      { method: 'POST', body: { ts: 111, done: true }, secret: SECRET },
    );
    expect(res.status).toBe(403);
    expect(spy.put).not.toHaveBeenCalled();
  });

  it('refuses an id that is not a real report, and stores nothing', async () => {
    const { kv, spy } = fakeKV({ [REPORTS]: reports });
    const res = await call('/api/admin/report-dismiss', env(kv), {
      method: 'POST',
      body: { ts: 999_999, done: true },
      secret: SECRET,
    });
    expect(res.status).toBe(404);
    expect(spy.put).not.toHaveBeenCalled();
  });

  it('ticks off and restores a real report', async () => {
    const { kv, store } = fakeKV({ [REPORTS]: reports });
    const off = await call('/api/admin/report-dismiss', env(kv), {
      method: 'POST',
      body: { ts: 111, done: true },
      secret: SECRET,
    });
    expect(off.status).toBe(200);
    expect(JSON.parse(store.get(DISMISSED) ?? '[]')).toEqual([111]);

    const back = await call('/api/admin/report-dismiss', env(kv), {
      method: 'POST',
      body: { ts: 111, done: false },
      secret: SECRET,
    });
    expect(back.status).toBe(200);
    expect(JSON.parse(store.get(DISMISSED) ?? '[]')).toEqual([]);
  });

  it('drops ids of reports that no longer exist, so the list cannot grow', async () => {
    const { kv, store } = fakeKV({
      [REPORTS]: reports,
      [DISMISSED]: JSON.stringify([1, 2, 3, 222]),
    });
    await call('/api/admin/report-dismiss', env(kv), {
      method: 'POST',
      body: { ts: 111, done: true },
      secret: SECRET,
    });
    expect(JSON.parse(store.get(DISMISSED) ?? '[]').sort()).toEqual([111, 222]);
  });
});

// Reader bug reports hold what a reader typed, the page, their country and
// their browser. The backlog section around them (unknown rabbis, places,
// concepts) stays public for the Data page; the reports go only to the owner.
describe('reading reader bug reports', () => {
  const REPORTS = 'reports:v1:recent';
  const DISMISSED = 'reports:v1:dismissed';
  const report = {
    ts: 1_765_000_000_000,
    tractate: 'Berakhot',
    page: '2a',
    description: 'PRIVATE-REPORT-TEXT',
    ua: 'PRIVATE-BROWSER/1.0',
    country: 'ZZ',
  };
  const done = { ...report, ts: 1_765_000_000_001, description: 'PRIVATE-DONE-TEXT' };
  const seed = () =>
    fakeKV({
      [REPORTS]: JSON.stringify([report, done]),
      [DISMISSED]: JSON.stringify([done.ts]),
    });
  const leaks = (body: unknown) => {
    const text = JSON.stringify(body);
    return [
      'PRIVATE-REPORT-TEXT',
      'PRIVATE-DONE-TEXT',
      'PRIVATE-BROWSER',
      '"ZZ"',
      '1765000000000',
    ].filter((s) => text.includes(s));
  };

  it('/api/usage/backlog leaves the reports out without the secret', async () => {
    const { kv } = seed();
    const res = await call('/api/usage/backlog', { CACHE: kv, STUDIO_SECRET: SECRET });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(leaks(body)).toEqual([]);
    expect(body.reports).toBeUndefined();
    expect(body.reportsLocked).toBe(true);
    // The public part of the section is still there.
    expect(body).toHaveProperty('rabbis');
    expect(body).toHaveProperty('places');
    expect(body).toHaveProperty('concepts');
  });

  it('/api/usage/backlog leaves the reports out with the wrong secret', async () => {
    const { kv } = seed();
    const res = await call(
      '/api/usage/backlog',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { secret: 'not-the-secret' },
    );
    const body = (await res.json()) as Record<string, unknown>;
    expect(leaks(body)).toEqual([]);
    expect(body.reportsLocked).toBe(true);
  });

  it('/api/usage/backlog leaves the reports out when no secret is configured', async () => {
    const { kv } = seed();
    const res = await call('/api/usage/backlog', { CACHE: kv }, { secret: SECRET });
    expect(leaks(await res.json())).toEqual([]);
  });

  it('/api/usage/backlog sends the reports with the secret, and asks not to be cached', async () => {
    const { kv } = seed();
    const res = await call(
      '/api/usage/backlog',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { secret: SECRET },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = (await res.json()) as {
      reports: { active: { description: string }[]; done: { description: string }[] };
      reportsLocked?: boolean;
    };
    expect(body.reportsLocked).toBeUndefined();
    expect(body.reports.active.map((r) => r.description)).toEqual(['PRIVATE-REPORT-TEXT']);
    expect(body.reports.done.map((r) => r.description)).toEqual(['PRIVATE-DONE-TEXT']);
  });

  it('/api/usage/backlog accepts the secret as a bearer token', async () => {
    const { kv } = seed();
    const res = await call(
      '/api/usage/backlog',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { headers: { authorization: `Bearer ${SECRET}` } },
    );
    const body = (await res.json()) as { reports?: unknown };
    expect(body.reports).toBeDefined();
  });

  it('a cached backlog section with reports in it is still cut for an untrusted caller', async () => {
    // The KV section cache keeps the full payload; who filled it must not matter.
    const cached = {
      rabbis: { total: 0, sightings: 0, sample: [] },
      places: { total: 0, sightings: 0, sample: [] },
      concepts: { total: 0, sightings: 0, sample: [] },
      reports: { active: [report], done: [done] },
      generatedAt: new Date().toISOString(),
    };
    const { kv, spy } = fakeKV({ 'usage-backlog:v1': JSON.stringify(cached) });
    const res = await call('/api/usage/backlog', { CACHE: kv, STUDIO_SECRET: SECRET });
    expect(spy.get).toHaveBeenCalledWith('usage-backlog:v1');
    const body = (await res.json()) as Record<string, unknown>;
    expect(leaks(body)).toEqual([]);
    expect(body.reportsLocked).toBe(true);

    const owner = await call(
      '/api/usage/backlog',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { secret: SECRET },
    );
    expect(leaks(await owner.json()).length).toBeGreaterThan(0);
  });

  it('the combined /api/usage payload leaves the reports out in both places', async () => {
    // Seed the combined payload's own cache so the test does not build the
    // cost and activity sections. The key is the route's, unchanged.
    const key = `usage-payload:v2:${await applicationKeyHash('')}`;
    const cached = {
      telemetry: {},
      unknowns: {
        rabbis: { total: 0, sightings: 0, sample: [] },
        reports: { active: [report], done: [done] },
      },
      reports: [report],
      generatedAt: new Date().toISOString(),
    };
    const { kv } = fakeKV({ [key]: JSON.stringify(cached) });

    const res = await call('/api/usage', { CACHE: kv, STUDIO_SECRET: SECRET });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { unknowns: Record<string, unknown> } & Record<
      string,
      unknown
    >;
    expect(leaks(body)).toEqual([]);
    expect(body.reports).toBeUndefined();
    expect(body.unknowns.reports).toBeUndefined();
    expect(body.unknowns).toHaveProperty('rabbis');
    expect(body.reportsLocked).toBe(true);

    const owner = await call(
      '/api/usage',
      { CACHE: kv, STUDIO_SECRET: SECRET },
      { secret: SECRET },
    );
    const ownerBody = (await owner.json()) as { reports: unknown[] };
    expect(ownerBody.reports).toHaveLength(1);
  });
});

// GET /api/run-status/:runId?k=<key> falls back to reading a cached result
// when the job record is missing. It used to read whatever key it was given,
// which handed out the reports and the cached backlog section to anyone.
describe('the run-status cache-key fallback', () => {
  const REPORTS = 'reports:v1:recent';
  const reports = JSON.stringify([
    { ts: 1, description: 'PRIVATE-REPORT-TEXT', country: 'ZZ', ua: 'PRIVATE-BROWSER' },
  ]);
  const cachedBacklog = JSON.stringify({
    rabbis: { total: 0, sightings: 0, sample: [] },
    reports: { active: [{ ts: 1, description: 'PRIVATE-REPORT-TEXT' }], done: [] },
    generatedAt: new Date().toISOString(),
  });

  for (const key of [REPORTS, 'usage-backlog:v1', 'reports:v1:dismissed']) {
    it(`does not read ${key}`, async () => {
      const { kv } = fakeKV({
        [REPORTS]: reports,
        'usage-backlog:v1': cachedBacklog,
        'reports:v1:dismissed': '[1]',
      });
      const res = await call(`/api/run-status/unused?k=${encodeURIComponent(key)}`, {
        CACHE: kv,
        STUDIO_SECRET: SECRET,
      });
      expect(res.status).toBe(202);
      const text = await res.text();
      expect(text).not.toContain('PRIVATE');
      expect(text).not.toContain('"ts"');
    });
  }
});

// Staging's analytics pages read production's numbers. The owner's secret is
// passed on for the two reads that carry reader reports, and for no other.
describe('staging forwarding usage reads to production', () => {
  const forwarded = () => {
    const seen: { url: string; headers: Headers }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        seen.push({ url, headers: new Headers(init?.headers) });
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      }),
    );
    return seen;
  };
  // The forward runs before anything is read from storage, so the staging
  // bindings only have to exist.
  const staging = {
    APP_ENV: 'staging',
    STUDIO_SECRET: SECRET,
    CACHE: fakeKV().kv,
    STAGING_SOURCE: { fetch: vi.fn() },
    BILLING_APP: 'talmud',
  } as unknown as Partial<Bindings>;

  it('passes the secret on for the backlog and the combined payload', async () => {
    const seen = forwarded();
    await call('/api/usage/backlog', staging, { secret: SECRET });
    await call('/api/usage', staging, { secret: SECRET });
    expect(seen.map((s) => s.url)).toEqual([
      'https://talmud.dev/api/usage/backlog',
      'https://talmud.dev/api/usage',
    ]);
    expect(seen.map((s) => s.headers.get('x-studio-secret'))).toEqual([SECRET, SECRET]);
  });

  it('does not pass the secret on for any other forwarded read', async () => {
    const seen = forwarded();
    await call('/api/admin/llm-cost?clear=1', staging, { secret: SECRET });
    await call('/api/usage/cost', staging, { secret: SECRET });
    expect(seen).toHaveLength(2);
    for (const s of seen) expect(s.headers.get('x-studio-secret')).toBeNull();
  });
});

describe('which requests count as starting paid AI work', () => {
  const yes: [string, string][] = [
    ['POST', '/api/run'],
    ['POST', '/api/daf-generate/Berakhot/2a'],
    ['POST', '/api/warm-daf'],
    ['POST', '/api/translate'],
    ['POST', '/api/commentary-translate'],
    ['POST', '/api/hebraize'],
    ['POST', '/api/bilingual'],
    ['POST', '/api/qa/ask'],
    ['POST', '/api/context/match'],
    ['GET', '/api/daf-view/Berakhot/2a?generate=1'],
  ];
  const no: [string, string][] = [
    ['GET', '/api/run'],
    ['GET', '/api/daf-view/Berakhot/2a'],
    ['POST', '/api/log'],
    ['POST', '/api/qa/click'],
    ['POST', '/api/run-sources'],
    ['GET', '/api/bilingual/glossary/Berakhot/2a'],
    ['POST', '/api/translated'],
  ];
  for (const [method, path] of yes) {
    it(`${method} ${path} does`, () => {
      expect(isGenerationRequest(method, ORIGIN + path)).toBe(true);
    });
  }
  for (const [method, path] of no) {
    it(`${method} ${path} does not`, () => {
      expect(isGenerationRequest(method, ORIGIN + path)).toBe(false);
    });
  }
});

describe('browser-hardening headers on what the worker sends', () => {
  const expectHeaders = (res: Response) => {
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('strict-transport-security')).toBe(
      'max-age=31536000; includeSubDomains',
    );
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  };

  it('are on an API answer', async () => {
    const res = await call('/api/health', {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expectHeaders(res);
  });

  it('are on the very first route, a refusal, and an unknown API path', async () => {
    expectHeaders(await call('/api/billing', {}));
    expectHeaders(await call('/api/log/recent', { STUDIO_SECRET: SECRET }));
    expectHeaders(await call('/api/no-such-route', {}));
  });

  it('are on the redirect from an alias hostname', async () => {
    const res = await worker.fetch(
      new Request('https://talmud.shaunregenbaum.com/Berakhot/2a'),
      {} as Bindings,
      ctx,
    );
    expect(res.status).toBe(301);
    expectHeaders(res);
  });
});
