import { describe, expect, it } from 'vitest';
import worker from '../src/worker/index';

// The worker's first middleware adds the browser-hardening headers to every
// response it builds (the shared one from @corpus/core/http/security-headers,
// whose own tests cover the detail). This checks it is actually mounted here,
// ahead of every route.
const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

function fetchAs(url: string, init?: RequestInit) {
  // biome-ignore lint/suspicious/noExplicitAny: none of these paths touch a binding.
  return worker.fetch(new Request(url, init), {} as any, ctx);
}

function expectHeaders(res: Response) {
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
  expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
}

describe('browser-hardening headers on what the tanach worker sends', () => {
  it('are on the first registered route', async () => {
    // No billing database bound: the route answers 503, and still carries them.
    const res = await fetchAs('https://tanach.dev/api/billing');
    expect(res.status).toBe(503);
    expectHeaders(res);
  });

  it('are on the answer for a route that failed', async () => {
    // An unknown path is handed to the asset binding, which this empty test
    // environment does not have, so the worker answers 500.
    const res = await fetchAs('https://tanach.dev/api/no-such-route');
    expect(res.status).toBe(500);
    expectHeaders(res);
  });

  it('are on the redirect from the old hostname', async () => {
    const res = await fetchAs('https://tanach.shaunregenbaum.com/?book=Genesis&chapter=19');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://tanach.dev/?book=Genesis&chapter=19');
    expectHeaders(res);
  });
});
