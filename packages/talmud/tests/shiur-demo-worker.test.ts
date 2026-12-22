import { describe, expect, it } from 'vitest';
import worker, { allowedDemoRead } from '../src/worker/shiur-demo';

function bindings(calls: Request[]) {
  return {
    ASSETS: { fetch: async () => new Response('asset') },
    READER: {
      fetch: async (request: Request) => {
        calls.push(request);
        return Response.json({ pieces: {}, marks: [], enrichments: [] });
      },
    },
  } as unknown as Parameters<typeof worker.fetch>[1];
}
describe('read-only full reader demo', () => {
  it('only exposes bounded public reader reads', () => {
    expect(allowedDemoRead('/api/daf/Berakhot/33a')).toBe(true);
    expect(allowedDemoRead('/api/daf/Kiddushin/11a')).toBe(true);
    expect(allowedDemoRead('/api/daf/Bava%20Batra/173b')).toBe(true);
    expect(allowedDemoRead('/api/daf/Bava%20Batra/174a')).toBe(true);
    expect(allowedDemoRead('/api/daf/Chagigah/15b')).toBe(true);
    expect(allowedDemoRead('/api/admin/keys')).toBe(false);
    expect(allowedDemoRead('/api/daf/Nazir/2a')).toBe(false);
  });
  it('never forwards generation, writes, or a supplied cache key', async () => {
    const calls: Request[] = [];
    const env = bindings(calls);
    for (const path of [
      '/api/daf-generate/Berakhot/33a',
      '/api/warm-daf',
      '/api/admin/rewarm/x/Berakhot/33a',
      '/api/run-status/x?k=secret',
    ]) {
      const r = await worker.fetch(
        new Request('https://demo.talmud.dev' + path, { method: 'POST' }),
        env,
      );
      expect(r.status).toBe(403);
    }
    expect(calls).toHaveLength(0);
  });
  it('drops telemetry without writing upstream', async () => {
    const calls: Request[] = [];
    const r = await worker.fetch(
      new Request('https://demo.talmud.dev/api/study-event', { method: 'POST', body: '{}' }),
      bindings(calls),
    );
    expect(r.status).toBe(204);
    expect(calls).toHaveLength(0);
  });
  it('strips cookies, auth and unsafe query parameters on read proxy', async () => {
    const calls: Request[] = [];
    await worker.fetch(
      new Request('https://demo.talmud.dev/api/daf/Berakhot/33a?bypass_cache=true&lang=en', {
        headers: { Authorization: 'Bearer test', Cookie: 'test=value' },
      }),
      bindings(calls),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].headers.has('authorization')).toBe(false);
    expect(calls[0].headers.has('cookie')).toBe(false);
    expect(calls[0].url).not.toContain('bypass_cache');
  });
});
