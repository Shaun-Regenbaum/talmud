import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { McpEvent } from '../src/mcp/code-mode';
import {
  callingSite,
  classifySurface,
  clientHash,
  declaredApp,
  hitDataPoint,
  mcpDataPoint,
  mcpOutcome,
  networkOwner,
  statusClass,
  surfaceMiddleware,
  uaFamily,
} from '../src/telemetry/surface';

const headers = (o: Record<string, string>) => new Headers(o);

describe('classifySurface', () => {
  it('the MCP bridge stamps itself', () => {
    expect(classifySurface(headers({ 'x-corpus-via': 'mcp' }))).toBe('mcp');
  });
  it('a browser on our own site is the app', () => {
    expect(classifySurface(headers({ 'sec-fetch-site': 'same-origin' }))).toBe('app');
    expect(classifySurface(headers({ 'sec-fetch-site': 'none' }))).toBe('app');
  });
  it('curl, servers, and other sites are direct API callers', () => {
    expect(classifySurface(headers({}))).toBe('api');
    expect(classifySurface(headers({ 'sec-fetch-site': 'cross-site' }))).toBe('api');
  });
  it('the via header wins even inside a browser', () => {
    expect(
      classifySurface(headers({ 'x-corpus-via': 'mcp', 'sec-fetch-site': 'same-origin' })),
    ).toBe('mcp');
  });
});

describe('uaFamily / clientHash / statusClass', () => {
  it('collapses user agents to a family', () => {
    expect(uaFamily('Mozilla/5.0 (Macintosh) Safari/605')).toBe('browser');
    expect(uaFamily('claude-code/2.1.0')).toBe('claude-code');
    expect(uaFamily('node')).toBe('node');
    expect(uaFamily('')).toBe('none');
    expect(uaFamily(undefined)).toBe('none');
  });
  it('hashes (ip, ua) to a short stable key', async () => {
    const a = await clientHash('1.2.3.4', 'node');
    expect(a).toMatch(/^[0-9a-f]{12}$/);
    expect(await clientHash('1.2.3.4', 'node')).toBe(a);
    expect(await clientHash('1.2.3.5', 'node')).not.toBe(a);
  });
  it('buckets statuses', () => {
    expect(statusClass(200)).toBe('2xx');
    expect(statusClass(404)).toBe('4xx');
    expect(statusClass(503)).toBe('5xx');
  });
});

describe('data points', () => {
  it('hit rows carry the surface, the route pattern, and the latency', () => {
    const p = hitDataPoint({
      surface: 'mcp',
      route: '/api/daf-view/:tractate/:page',
      method: 'GET',
      status: 200,
      ms: 42,
      ua: 'node',
      client: 'abc',
    });
    expect(p.indexes).toEqual(['hit']);
    expect(p.blobs).toEqual([
      'hit',
      'mcp',
      '/api/daf-view/:tractate/:page',
      'GET',
      '2xx',
      'node',
      'abc',
      '',
      '',
      '',
    ]);
    expect(p.doubles).toEqual([42, 1]);
  });
  it('mcp rows classify the outcome and keep a short error snippet', () => {
    const ev: McpEvent = {
      method: 'tools/call',
      tool: 'execute',
      ms: 90_010,
      status: 200,
      error: 'Execution timed out',
      timedOut: true,
    };
    expect(mcpOutcome(ev)).toBe('timeout');
    const p = mcpDataPoint(ev, 'claude-code', 'abc');
    expect(p.blobs?.slice(0, 4)).toEqual(['mcp', 'tools/call', 'execute', 'timeout']);
    expect(p.doubles).toEqual([90_010, 1, 200]);
    expect(mcpOutcome({ timedOut: false, error: 'boom', status: 200 })).toBe('error');
    expect(mcpOutcome({ timedOut: false, status: 500 })).toBe('http-error');
    expect(mcpOutcome({ timedOut: false, status: 200 })).toBe('ok');
    expect(
      mcpOutcome({
        timedOut: false,
        status: 400,
        error: 'Bad Request: Unsupported protocol version (supported versions: 2025-11-25)',
      }),
    ).toBe('version-probe');
  });
});

describe('surfaceMiddleware', () => {
  type B = { SURFACE?: { writeDataPoint(e?: AnalyticsEngineDataPoint): void } };
  function build() {
    const points: AnalyticsEngineDataPoint[] = [];
    const app = new Hono<{ Bindings: B }>();
    app.use(
      '/api/*',
      surfaceMiddleware<B>((env) => env.SURFACE),
    );
    app.get('/api/daf-view/:tractate/:page', (c) => c.json({ ok: true }));
    app.get('/api/boom', (c) => c.json({ error: 'x' }, 500));
    const env: B = { SURFACE: { writeDataPoint: (e) => e && points.push(e) } };
    return { app, env, points };
  }

  it('records the ROUTE PATTERN, not the raw path, and the surface', async () => {
    const { app, env, points } = build();
    const res = await app.request(
      '/api/daf-view/Sotah/4a',
      { headers: { 'x-corpus-via': 'mcp', 'user-agent': 'node' } },
      env,
    );
    expect(res.status).toBe(200);
    expect(points).toHaveLength(1);
    expect(points[0].blobs?.slice(0, 5)).toEqual([
      'hit',
      'mcp',
      '/api/daf-view/:tractate/:page',
      'GET',
      '2xx',
    ]);
  });

  it('records error statuses and never alters the response', async () => {
    const { app, env, points } = build();
    const res = await app.request('/api/boom', {}, env);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'x' });
    expect(points[0].blobs?.[4]).toBe('5xx');
    expect(points[0].blobs?.[1]).toBe('api');
  });

  it('keeps where a direct API call came from: the website and the network', async () => {
    const { app, env, points } = build();
    const req = new Request('https://talmud.dev/api/daf-view/Sotah/4a', {
      headers: { origin: 'https://Study.Example.org:8443', 'user-agent': 'Mozilla/5.0 Firefox' },
    });
    Object.defineProperty(req, 'cf', { value: { asOrganization: 'Hetzner Online GmbH' } });
    await app.request(req, undefined, env);
    expect(points[0].blobs?.[1]).toBe('api');
    expect(points[0].blobs?.slice(8, 10)).toEqual(['study.example.org', 'Hetzner Online GmbH']);
  });

  it('keeps neither for a reader on our own site, nor for the MCP bridge', async () => {
    const { app, env, points } = build();
    const ownCallers: Record<string, string>[] = [
      { 'sec-fetch-site': 'same-origin' },
      { 'x-corpus-via': 'mcp' },
    ];
    for (const own of ownCallers) {
      const req = new Request('https://talmud.dev/api/daf-view/Sotah/4a', {
        headers: {
          ...own,
          origin: 'https://talmud.dev',
          referer: 'https://talmud.dev/daf/Sotah/4a',
        },
      });
      Object.defineProperty(req, 'cf', { value: { asOrganization: 'Comcast Cable' } });
      await app.request(req, undefined, env);
    }
    expect(points.map((p) => p.blobs?.[1])).toEqual(['app', 'mcp']);
    for (const p of points) expect(p.blobs?.slice(8, 10)).toEqual(['', '']);
  });

  it('is a no-op without a dataset binding', async () => {
    const { app, points } = build();
    const res = await app.request('/api/daf-view/Sotah/4a', {}, {});
    expect(res.status).toBe(200);
    expect(points).toHaveLength(0);
  });
});

describe('declaredApp', () => {
  it('reads the X-App header', () => {
    expect(declaredApp(headers({ 'x-app': 'Safran' }))).toBe('Safran');
    expect(declaredApp(headers({ 'x-app': '  my-app.v2 ' }))).toBe('my-app.v2');
  });
  it('is empty when absent, too long, or carrying odd characters', () => {
    expect(declaredApp(headers({}))).toBe('');
    expect(declaredApp(headers({ 'x-app': 'a'.repeat(41) }))).toBe('');
    expect(declaredApp(headers({ 'x-app': '<script>' }))).toBe('');
  });
  it('is written into the hit row', () => {
    const p = hitDataPoint({
      surface: 'api',
      route: '/api/x',
      method: 'GET',
      status: 200,
      ms: 1,
      ua: 'node',
      client: 'abc',
      app: 'Safran',
    });
    expect(p.blobs?.[7]).toBe('Safran');
  });
});

describe('where a call came from', () => {
  it('takes the calling website from Origin, or from Referer, as a bare hostname', () => {
    expect(callingSite(headers({ origin: 'https://Example.org' }))).toBe('example.org');
    expect(callingSite(headers({ referer: 'https://sub.example.org/some/page?q=1' }))).toBe(
      'sub.example.org',
    );
    expect(callingSite(headers({ origin: 'http://localhost:5173' }))).toBe('localhost');
  });

  it('never keeps an address, and keeps nothing it cannot read as a hostname', () => {
    expect(callingSite(headers({ origin: 'http://192.168.1.20:3000' }))).toBe('ip-address');
    expect(callingSite(headers({ origin: 'http://[2001:db8::1]' }))).toBe('ip-address');
    expect(callingSite(headers({ origin: 'null' }))).toBe('');
    expect(callingSite(headers({ origin: 'not a url' }))).toBe('');
    expect(callingSite(headers({}))).toBe('');
  });

  it('keeps the network owner as plain short text, or nothing', () => {
    expect(networkOwner({ asOrganization: 'Hetzner Online GmbH' })).toBe('Hetzner Online GmbH');
    expect(networkOwner({ asOrganization: `Caf\u00e9 Net ${'x'.repeat(80)}` })).toHaveLength(60);
    expect(networkOwner({ asOrganization: 42 })).toBe('');
    expect(networkOwner(undefined)).toBe('');
  });
});
