/**
 * Response headers that tell a browser to be stricter with what the worker
 * sends. Both apps mount this as their first middleware, so it covers every
 * response the Hono app produces (the API, the MCP endpoint, redirects, and the
 * home page it hands to the asset pipeline).
 *
 * Pages and files the asset pipeline serves on its own never reach the worker.
 * They get the same headers from `static/_headers` in each app. Keep the two in
 * step: a header added here should be added there.
 *
 * Only headers that cannot break a working page are set here:
 *   X-Content-Type-Options   the browser must trust the declared content type,
 *                            so a JSON answer is never run as a page or script
 *   Referrer-Policy          other sites learn our origin, never the full URL
 *   Strict-Transport-Security  HTTPS only from now on (ignored over plain HTTP,
 *                            so local dev is unaffected)
 *   X-Frame-Options          only our own pages may show this site in a frame
 *
 * A handler that needs something else sets its own value: a header that is
 * already on the response is left alone.
 *
 * There is deliberately no enforcing Content-Security-Policy here. The reader
 * draws with inline styles and loads fonts and pictures from other hosts, so a
 * policy has to be tuned against real pages first. `static/_headers` carries a
 * report-only policy for that.
 */

import type { MiddlewareHandler } from 'hono';

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Frame-Options': 'SAMEORIGIN',
};

export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    // A WebSocket handshake carries its own headers and must not be rebuilt.
    if (c.res.status === 101) return;
    const missing = Object.entries(SECURITY_HEADERS).filter(([name]) => !c.res.headers.has(name));
    if (missing.length === 0) return;
    try {
      for (const [name, value] of missing) c.res.headers.set(name, value);
    } catch {
      // A response that came back from `fetch` (an asset, a forwarded read) has
      // read-only headers. Copy it, then add ours to the copy.
      const res = new Response(c.res.body, c.res);
      for (const [name, value] of missing) res.headers.set(name, value);
      c.res = res;
    }
  };
}
