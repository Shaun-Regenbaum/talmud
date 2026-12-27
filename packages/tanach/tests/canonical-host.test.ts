import { describe, expect, it } from 'vitest';
import worker from '../src/worker/index';

// tanach.dev is the public name; tanach.shaunregenbaum.com is the legacy alias
// and redirects to it. /api/* is exempt so existing callers (the Talmud app
// links into this reader) keep working untouched.
const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

// biome-ignore lint/suspicious/noExplicitAny: the redirect runs before any
// binding is touched, so an empty env is enough to exercise it.
function fetchAs(url: string, init?: RequestInit) {
  return worker.fetch(new Request(url, init), {} as any, ctx);
}

describe('canonical host (tanach.dev)', () => {
  it('redirects the legacy host, keeping path and query', async () => {
    const res = await fetchAs('https://tanach.shaunregenbaum.com/?book=Genesis&chapter=19');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://tanach.dev/?book=Genesis&chapter=19');
  });

  // The bare domain and /?book=… are the SPA's real entry points, and they map
  // to the index.html asset — the case run_worker_first = ["/"] exists to route
  // through the Worker so this redirect can fire at all.
  it('redirects the legacy root', async () => {
    const res = await fetchAs('https://tanach.shaunregenbaum.com/');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://tanach.dev/');
  });

  it('does not redirect POST /mcp on the legacy host (MCP clients may not follow a 301)', async () => {
    const res = await fetchAs('https://tanach.shaunregenbaum.com/mcp', { method: 'POST' });
    expect(res.status).not.toBe(301);
  });

  it('does not redirect /api/* on the legacy host', async () => {
    // An invalid chapter exercises the API route without a live Sefaria request.
    const res = await fetchAs(
      'https://tanach.shaunregenbaum.com/api/chapter/Genesis/not-a-chapter',
    );
    expect(res.status).toBe(400);
  });

  it('redirects francais.tanach.dev to tanach.dev with lang=fr', async () => {
    const res = await fetchAs('https://francais.tanach.dev/chapter/Genesis/12');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://tanach.dev/chapter/Genesis/12?lang=fr');
  });

  it('redirects espanol.tanach.dev to tanach.dev with lang=es', async () => {
    const res = await fetchAs('https://espanol.tanach.dev/');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://tanach.dev/?lang=es');
  });

  it('keeps an explicit lang query on language host redirects', async () => {
    const res = await fetchAs('https://espanol.tanach.dev/chapter/Exodus/1?lang=he');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://tanach.dev/chapter/Exodus/1?lang=he');
  });

  it('does not redirect POST or /api/* on language hosts', async () => {
    const mcp = await fetchAs('https://francais.tanach.dev/mcp', { method: 'POST' });
    expect(mcp.status).not.toBe(301);
    const api = await fetchAs('https://espanol.tanach.dev/api/chapter/Genesis/not-a-chapter');
    expect(api.status).toBe(400);
  });
});
