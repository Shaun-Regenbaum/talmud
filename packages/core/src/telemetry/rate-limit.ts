/**
 * A per-caller speed limit for direct API clients (curl, scripts, agents).
 *
 * The browser app and the MCP bridge are not limited, nor is anything with a
 * browser User-Agent: only requests that classify as the `api` surface from a
 * non-browser client are counted. Two buckets: ordinary reads, and a
 * tighter one for anything that can start paid AI work.
 *
 * It runs in one of three modes, set by an environment variable:
 *   off      do nothing
 *   report   let the request through, but write a `limit` row saying it went over
 *   enforce  answer 429 with Retry-After
 * `report` is the default, so the limit can be watched before it refuses anyone.
 *
 * The caller is keyed by IP address. The limit is a Cloudflare Rate Limiting
 * binding; without one this middleware does nothing.
 */

import type { Context, MiddlewareHandler } from 'hono';
import {
  classifySurface,
  clientHash,
  declaredApp,
  routeLabel,
  type SurfaceSink,
  uaFamily,
} from './surface';

/** The Workers Rate Limiting binding. */
export interface LimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type RateLimitMode = 'off' | 'report' | 'enforce';

/** Seconds a refused caller is told to wait. Cloudflare's windows are 10 or 60 s. */
export const RETRY_AFTER_SECONDS = 10;

export function parseMode(v: string | undefined): RateLimitMode {
  return v === 'off' || v === 'enforce' ? v : 'report';
}

export interface RateLimitOptions<B extends object> {
  getLimiter: (env: B) => LimiterBinding | undefined;
  /** The tighter bucket for requests that can start paid work. */
  getGenerationLimiter: (env: B) => LimiterBinding | undefined;
  getMode: (env: B) => string | undefined;
  getSink: (env: B) => SurfaceSink | undefined;
  /** True when the request can start paid generation. */
  isGeneration: (c: Context<{ Bindings: B }>) => boolean;
  /** True for a request that should never be limited (a trusted operator). */
  isExempt?: (c: Context<{ Bindings: B }>) => boolean;
}

export function rateLimitMiddleware<B extends object>(
  o: RateLimitOptions<B>,
): MiddlewareHandler<{ Bindings: B }> {
  return async (c, next) => {
    const mode = parseMode(o.getMode(c.env));
    const limiter = o.getLimiter(c.env);
    if (mode === 'off' || !limiter) return next();
    const h = c.req.raw.headers;
    if (classifySurface(h) !== 'api' || o.isExempt?.(c)) return next();
    // A real browser is a reader, not a script. Some phone in-app browsers (a link
    // opened inside Twitter, say) do not send the header that marks our own site, so
    // they land on the api surface. Never limit them. A script can fake the family,
    // but then it is only getting the same limit-free reads a browser gets.
    if (uaFamily(h.get('user-agent')) === 'browser') return next();

    const key = h.get('cf-connecting-ip') ?? 'unknown';
    let over: 'api' | 'generation' | null = null;
    try {
      if (!(await limiter.limit({ key })).success) over = 'api';
      else if (o.isGeneration(c)) {
        const gen = o.getGenerationLimiter(c.env);
        if (gen && !(await gen.limit({ key: `gen:${key}` })).success) over = 'generation';
      }
    } catch {
      return next(); // a limiter outage must never take the API down
    }
    if (!over) return next();

    if (mode === 'report') {
      try {
        const ua = h.get('user-agent');
        o.getSink(c.env)?.writeDataPoint({
          indexes: ['limit'],
          blobs: ['limit', routeLabel(c), await clientHash(key, ua), declaredApp(h), mode, over],
          doubles: [1],
        });
      } catch {
        /* telemetry never affects the response */
      }
      return next();
    }

    return c.json(
      {
        error: 'rate_limited',
        bucket: over,
        retryAfterSeconds: RETRY_AFTER_SECONDS,
        hint:
          over === 'generation'
            ? 'Too many requests that start AI generation. Read what exists with a plain GET, and wait before asking for more.'
            : 'Too many requests from one address. Slow down and try again after retryAfterSeconds.',
      },
      429,
      { 'Retry-After': String(RETRY_AFTER_SECONDS) },
    );
  };
}
