import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { type LimiterBinding, parseMode, rateLimitMiddleware } from '../src/telemetry/rate-limit';

interface Env {
  API_LIMITER?: LimiterBinding;
  GEN?: LimiterBinding;
  MODE?: string;
  SINK?: { writeDataPoint(e?: unknown): void };
}

const allow: LimiterBinding = { limit: async () => ({ success: true }) };
const deny: LimiterBinding = { limit: async () => ({ success: false }) };

function build() {
  const app = new Hono<{ Bindings: Env }>();
  app.use(
    '/api/*',
    rateLimitMiddleware<Env>({
      getLimiter: (e) => e.API_LIMITER,
      getGenerationLimiter: (e) => e.GEN,
      getMode: (e) => e.MODE,
      getSink: (e) => e.SINK as never,
      isGeneration: (c) => new URL(c.req.url).searchParams.has('generate'),
      isExempt: (c) => c.req.header('x-trusted') === '1',
    }),
  );
  app.get('/api/x', (c) => c.json({ ok: true }));
  return app;
}

// No sec-fetch-site and no x-corpus-via: this is a direct API client.
const direct = { 'user-agent': 'curl/8', 'cf-connecting-ip': '1.2.3.4' };

describe('parseMode', () => {
  it('defaults to report', () => {
    expect(parseMode(undefined)).toBe('report');
    expect(parseMode('nonsense')).toBe('report');
    expect(parseMode('enforce')).toBe('enforce');
    expect(parseMode('off')).toBe('off');
  });
});

describe('rateLimitMiddleware', () => {
  it('lets a caller under the limit through', async () => {
    const res = await build().request('/api/x', { headers: direct }, { API_LIMITER: allow });
    expect(res.status).toBe(200);
  });

  it('does nothing without a limiter binding', async () => {
    const res = await build().request('/api/x', { headers: direct }, { MODE: 'enforce' });
    expect(res.status).toBe(200);
  });

  it('in report mode lets an over-limit caller through and writes a limit row', async () => {
    const rows: unknown[] = [];
    const res = await build().request(
      '/api/x',
      { headers: { ...direct, 'x-app': 'Safran' } },
      { API_LIMITER: deny, SINK: { writeDataPoint: (e) => rows.push(e) } },
    );
    expect(res.status).toBe(200);
    expect(rows).toHaveLength(1);
    const row = rows[0] as { indexes: string[]; blobs: string[] };
    expect(row.indexes).toEqual(['limit']);
    expect(row.blobs[0]).toBe('limit');
    expect(row.blobs[3]).toBe('Safran');
    expect(row.blobs[5]).toBe('api');
  });

  it('in enforce mode answers 429 with Retry-After and a plain hint', async () => {
    const res = await build().request(
      '/api/x',
      { headers: direct },
      { API_LIMITER: deny, MODE: 'enforce' },
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('10');
    const body = (await res.json()) as { error: string; retryAfterSeconds: number; hint: string };
    expect(body.error).toBe('rate_limited');
    expect(body.retryAfterSeconds).toBe(10);
    expect(body.hint.length).toBeGreaterThan(10);
  });

  it('uses the tighter generation bucket for generation requests', async () => {
    const env = { API_LIMITER: allow, GEN: deny, MODE: 'enforce' };
    const read = await build().request('/api/x', { headers: direct }, env);
    expect(read.status).toBe(200);
    const gen = await build().request('/api/x?generate=1', { headers: direct }, env);
    expect(gen.status).toBe(429);
    expect(((await gen.json()) as { bucket: string }).bucket).toBe('generation');
  });

  it('never limits the browser app, the MCP bridge, or a trusted caller', async () => {
    const env = { API_LIMITER: deny, MODE: 'enforce' };
    const browser = await build().request(
      '/api/x',
      { headers: { ...direct, 'sec-fetch-site': 'same-origin' } },
      env,
    );
    const mcp = await build().request(
      '/api/x',
      { headers: { ...direct, 'x-corpus-via': 'mcp' } },
      env,
    );
    const trusted = await build().request(
      '/api/x',
      { headers: { ...direct, 'x-trusted': '1' } },
      env,
    );
    expect([browser.status, mcp.status, trusted.status]).toEqual([200, 200, 200]);
  });

  // An in-app browser that does not send sec-fetch-site. A script can send the
  // same User-Agent, so this is also what a caller faking a browser looks like.
  const browserLike = {
    'cf-connecting-ip': '1.2.3.4',
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7) Twitter for iPhone',
  };

  it('never limits the reads of a real browser, even one that does not send sec-fetch-site', async () => {
    const res = await build().request(
      '/api/x',
      { headers: browserLike },
      { API_LIMITER: deny, GEN: deny, MODE: 'enforce' },
    );
    expect(res.status).toBe(200);
  });

  it('does not let a browser User-Agent skip the generation limit', async () => {
    const res = await build().request(
      '/api/x?generate=1',
      { headers: browserLike },
      { API_LIMITER: allow, GEN: deny, MODE: 'enforce' },
    );
    expect(res.status).toBe(429);
    expect(((await res.json()) as { bucket: string }).bucket).toBe('generation');
  });

  it('counts a browser User-Agent against the generation bucket only, not the read bucket', async () => {
    const keys: string[] = [];
    const record = (ok: boolean): LimiterBinding => ({
      limit: async ({ key }) => {
        keys.push(key);
        return { success: ok };
      },
    });
    // The read bucket would refuse, but a browser's reads are never counted, so
    // only the generation bucket is asked, and it allows the request.
    const res = await build().request(
      '/api/x?generate=1',
      { headers: browserLike },
      { API_LIMITER: record(false), GEN: record(true), MODE: 'enforce' },
    );
    expect(res.status).toBe(200);
    expect(keys).toEqual(['gen:1.2.3.4']);
  });

  it('in report mode lets a browser-like generation request through and records it', async () => {
    const rows: unknown[] = [];
    const res = await build().request(
      '/api/x?generate=1',
      { headers: browserLike },
      { API_LIMITER: allow, GEN: deny, SINK: { writeDataPoint: (e) => rows.push(e) } },
    );
    expect(res.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect((rows[0] as { blobs: string[] }).blobs[5]).toBe('generation');
  });

  it('keeps serving if the limiter itself fails', async () => {
    const broken: LimiterBinding = {
      limit: async () => {
        throw new Error('down');
      },
    };
    const res = await build().request(
      '/api/x',
      { headers: direct },
      { API_LIMITER: broken, MODE: 'enforce' },
    );
    expect(res.status).toBe(200);
  });

  it('is switched off by mode=off', async () => {
    const res = await build().request(
      '/api/x',
      { headers: direct },
      { API_LIMITER: deny, MODE: 'off' },
    );
    expect(res.status).toBe(200);
  });
});
