import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { SECURITY_HEADERS, securityHeaders } from '../src/http/security-headers';

function build() {
  const app = new Hono();
  app.use('*', securityHeaders());
  app.get('/json', (c) => c.json({ ok: true }));
  app.get('/missing', (c) => c.json({ error: 'not found' }, 404));
  app.get('/refused', (c) => c.json({ error: 'studio auth required' }, 403));
  app.get('/redirect', (c) => c.redirect('https://example.org/', 301));
  // The shape a forwarded read or an asset has: a Response the handler did not
  // build, whose headers cannot be changed in place.
  app.get('/forwarded', () => Response.redirect('https://example.org/elsewhere', 302));
  app.get('/own-policy', (c) => {
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'no-referrer');
    return c.text('framed nowhere');
  });
  app.get('/boom', () => {
    throw new Error('boom');
  });
  return app;
}

function expectAll(res: Response) {
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
  expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
}

describe('securityHeaders', () => {
  it('adds the four headers to an ordinary answer and leaves the answer alone', async () => {
    const res = await build().request('/json');
    expect(res.status).toBe(200);
    expectAll(res);
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('adds them to refusals, not-found answers and redirects too', async () => {
    for (const path of ['/missing', '/refused', '/redirect']) {
      expectAll(await build().request(path));
    }
    const redirect = await build().request('/redirect');
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get('location')).toBe('https://example.org/');
  });

  it('adds them to a route nobody registered', async () => {
    const res = await build().request('/no-such-route');
    expect(res.status).toBe(404);
    expectAll(res);
  });

  it('adds them to the answer for a handler that threw', async () => {
    const res = await build().request('/boom');
    expect(res.status).toBe(500);
    expectAll(res);
  });

  it('adds them to a response whose headers are read-only, keeping status and location', async () => {
    const res = await build().request('/forwarded');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://example.org/elsewhere');
    expectAll(res);
  });

  it('does not overwrite a header a handler set itself', async () => {
    const res = await build().request('/own-policy');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.text()).toBe('framed nowhere');
  });

  it('sets no enforcing content security policy', async () => {
    const res = await build().request('/json');
    expect(res.headers.get('content-security-policy')).toBeNull();
  });
});

// Files the asset pipeline serves never reach the worker, so each app repeats
// the same headers in static/_headers. This keeps the two lists from drifting.
describe('static/_headers in each app', () => {
  for (const app of ['talmud', 'tanach']) {
    const text = readFileSync(new URL(`../../${app}/static/_headers`, import.meta.url), 'utf8');
    const rules = text
      .split('\n')
      .filter((line) => line.trim() && !line.trimStart().startsWith('#'));

    it(`${app}: applies to every path`, () => {
      expect(rules[0]).toBe('/*');
    });

    it(`${app}: carries every header the worker sets, with the same value`, () => {
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(rules).toContain(`  ${name}: ${value}`);
      }
    });

    it(`${app}: its content security policy only reports`, () => {
      const csp = rules.filter((line) => /content-security-policy/i.test(line));
      expect(csp).toHaveLength(1);
      expect(csp[0].trimStart().startsWith('Content-Security-Policy-Report-Only:')).toBe(true);
      // The parts that matter once it is enforced: no inline or outside script.
      expect(csp[0]).toContain("script-src 'self'");
      expect(csp[0]).not.toMatch(/script-src[^;]*'unsafe-inline'/);
      expect(csp[0]).not.toMatch(/script-src[^;]*'unsafe-eval'/);
      expect(csp[0]).toContain("object-src 'none'");
      expect(csp[0]).toContain("frame-ancestors 'self'");
    });
  }
});
