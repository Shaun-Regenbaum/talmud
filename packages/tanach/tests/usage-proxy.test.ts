import { describe, expect, it, vi } from 'vitest';
import worker from '../src/worker/index';

// tanach.dev/usage reads the shared dashboard from the Talmud Worker through
// /usage/data/*. Reader bug reports are not on that dashboard (the owner reads
// them through talmud.dev's MCP), so the proxy is read-only and never passes
// the studio secret on.

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

function talmudBinding() {
  const seen: { url: string; method: string; headers: Headers }[] = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    seen.push({ url, method: init?.method ?? 'GET', headers: new Headers(init?.headers) });
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  });
  return { binding: { fetch }, seen };
}

function call(path: string, env: unknown, init: RequestInit = {}) {
  // biome-ignore lint/suspicious/noExplicitAny: only the TALMUD binding is read on this path.
  return worker.fetch(new Request(`https://tanach.dev${path}`, init), env as any, ctx);
}

describe('the /usage/data proxy to the Talmud Worker', () => {
  it('never passes the studio secret on', async () => {
    const { binding, seen } = talmudBinding();
    for (const path of ['/api/usage/backlog', '/api/usage/cost', '/api/admin/llm-cost']) {
      await call(
        `/usage/data${path}`,
        { TALMUD: binding },
        {
          headers: { 'x-studio-secret': 'owner-secret' },
        },
      );
    }
    expect(seen).toHaveLength(3);
    for (const s of seen) expect(s.headers.get('x-studio-secret')).toBeNull();
  });

  it('passes on the site switch and nothing else from the query', async () => {
    const { binding, seen } = talmudBinding();
    await call('/usage/data/api/usage/activity?site=tanach&bypass_cache=1', { TALMUD: binding });
    await call('/usage/data/api/billing?site=elsewhere&from=2020-01-01', { TALMUD: binding });
    expect(seen.map((s) => new URL(s.url).pathname + new URL(s.url).search)).toEqual([
      '/api/usage/activity?site=tanach',
      '/api/billing',
    ]);
  });

  it('does not forward a report check-off', async () => {
    const { binding, seen } = talmudBinding();
    const res = await call(
      '/usage/data/api/admin/report-dismiss',
      { TALMUD: binding },
      {
        method: 'POST',
        headers: {
          origin: 'https://tanach.dev',
          'content-type': 'application/json',
          'x-studio-secret': 'owner-secret',
        },
        body: JSON.stringify({ ts: 1, done: true }),
      },
    );
    expect(seen).toHaveLength(0);
    expect(res.status).not.toBe(200);
  });
});

// The Study journeys tab on tanach.dev reads Tanach's own route. Staging's
// counts are mostly automated test visits, so staging shows the live site's.
describe('GET /api/usage/study on tanach', () => {
  const studyDb = () => {
    let asked = 0;
    const db = {
      prepare: () => ({
        all: async () => {
          asked++;
          return { results: [{ app: 'tanach', feature: 'reader', count: 12 }] };
        },
      }),
    };
    return { db, asked: () => asked };
  };
  const liveSite = () => {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        asked.push(url);
        return Response.json([{ app: 'tanach', feature: 'reader', count: 640 }]);
      }),
    );
    return asked;
  };

  it('on staging, answers with the live site’s counts unless asked for its own', async () => {
    const asked = liveSite();
    const own = studyDb();
    // Staging will not start without its storage. This read never touches it.
    const env = {
      APP_ENV: 'staging',
      BILLING_DB: own.db,
      BILLING_APP: 'tanach',
      CACHE: {},
      STAGING_SOURCE: {},
    };
    const live = await call('/api/usage/study', env);
    expect(asked).toEqual(['https://tanach.dev/api/usage/study']);
    expect(await live.json()).toEqual([{ app: 'tanach', feature: 'reader', count: 640 }]);
    expect(own.asked()).toBe(0);
    const mine = await call('/api/usage/study?own=1', env);
    expect(asked).toHaveLength(1);
    expect(await mine.json()).toEqual([{ app: 'tanach', feature: 'reader', count: 12 }]);
    vi.unstubAllGlobals();
  });

  it('on the live site, reads its own counts and asks nobody else', async () => {
    const asked = liveSite();
    const own = studyDb();
    const res = await call('/api/usage/study', { BILLING_DB: own.db });
    expect(asked).toEqual([]);
    expect(await res.json()).toEqual([{ app: 'tanach', feature: 'reader', count: 12 }]);
    vi.unstubAllGlobals();
  });
});
