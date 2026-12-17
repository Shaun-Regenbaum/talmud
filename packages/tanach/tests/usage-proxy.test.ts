import { describe, expect, it, vi } from 'vitest';
import worker from '../src/worker/index';

// tanach.dev/usage reads the shared dashboard from the Talmud Worker through
// /usage/data/*. Reader bug reports there need the owner's studio secret, so
// the proxy passes x-studio-secret on for the backlog read and the check-off
// POST, and for nothing else.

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
  it('passes the studio secret on for the backlog read', async () => {
    const { binding, seen } = talmudBinding();
    await call(
      '/usage/data/api/usage/backlog',
      { TALMUD: binding },
      {
        headers: { 'x-studio-secret': 'owner-secret' },
      },
    );
    expect(seen).toHaveLength(1);
    expect(new URL(seen[0].url).pathname).toBe('/api/usage/backlog');
    expect(seen[0].headers.get('x-studio-secret')).toBe('owner-secret');
  });

  it('passes the studio secret on for checking a report off', async () => {
    const { binding, seen } = talmudBinding();
    await call(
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
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe('POST');
    expect(seen[0].headers.get('x-studio-secret')).toBe('owner-secret');
  });

  it('does not pass the studio secret on for other dashboard reads', async () => {
    const { binding, seen } = talmudBinding();
    for (const path of ['/api/usage/cost', '/api/admin/llm-cost', '/api/admin/cache-stats']) {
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

  it('sends no secret header when the browser has none', async () => {
    const { binding, seen } = talmudBinding();
    await call('/usage/data/api/usage/backlog', { TALMUD: binding });
    expect(seen[0].headers.get('x-studio-secret')).toBeNull();
  });
});
