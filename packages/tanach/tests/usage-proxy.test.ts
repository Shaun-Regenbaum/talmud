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
