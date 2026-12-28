import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { type McpEvent, OTHER_ROUTE } from '../src/mcp/code-mode';
import {
  callingSite,
  classifySurface,
  clientHash,
  declaredApp,
  hitDataPoint,
  MCP_ROUTES_KEPT,
  mcpDataPoint,
  mcpOutcome,
  NO_CALLS,
  networkOwner,
  OTHER_TOOL,
  OTHER_TOOL_ERROR,
  packMcpCalls,
  publicSiteName,
  recordedFamily,
  shownToolError,
  shownToolName,
  statusClass,
  surfaceMiddleware,
  uaFamily,
  unpackMcpCalls,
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
      '',
    ]);
    expect(p.doubles).toEqual([42, 1]);
  });

  it('hit rows keep a valid content language in blob11', () => {
    const p = hitDataPoint({
      surface: 'app',
      route: '/api/daf-view/:tractate/:page',
      method: 'GET',
      status: 200,
      ms: 12,
      ua: 'browser',
      client: 'xyz',
      lang: 'ru',
    });
    expect(p.blobs?.[10]).toBe('ru');
  });
  it('an execute row keeps which routes its code asked for', () => {
    const p = mcpDataPoint(
      {
        method: 'tools/call',
        tool: 'execute',
        ms: 800,
        status: 200,
        timedOut: false,
        calls: [
          { route: '/api/daf/:tractate/:page', requests: 40, failed: 0 },
          { route: '/api/rabbi/:slug', requests: 2, failed: 1 },
        ],
      },
      'claude-code',
      'abc',
    );
    expect(p.blobs?.[8]).toBe('/api/daf/:tractate/:page~40~0|/api/rabbi/:slug~2~1');
    expect(p.doubles).toEqual([800, 1, 200, 42, 1]);
    expect(unpackMcpCalls(String(p.blobs?.[8]))).toEqual([
      { route: '/api/daf/:tractate/:page', requests: 40, failed: 0 },
      { route: '/api/rabbi/:slug', requests: 2, failed: 1 },
    ]);
  });

  it('keeps a tool name only when it is shaped like one', () => {
    const tool = (name?: string) =>
      mcpDataPoint(
        {
          method: 'tools/call',
          ms: 1,
          status: 200,
          timedOut: false,
          ...(name ? { tool: name } : {}),
        },
        'curl',
        'abc',
      ).blobs?.[2];
    expect(tool('execute')).toBe('execute');
    // A tool the server does not have: worth seeing, and only a name.
    expect(tool('get_daf')).toBe('get_daf');
    expect(tool('what does rashi say about tzedakah')).toBe(OTHER_TOOL);
    expect(tool('x'.repeat(41))).toBe(OTHER_TOOL);
    expect(tool()).toBe('');
  });

  it('drops the error that quotes a tool name it did not keep', () => {
    const row = (name: string, error: string) =>
      mcpDataPoint(
        { method: 'tools/call', tool: name, ms: 1, status: 200, timedOut: false, error },
        'curl',
        'abc',
      ).blobs;
    // The MCP library names the tool it was asked for in its error.
    const odd = row('what does rashi say', 'MCP error -32602: Tool what does rashi say not found');
    expect(odd?.[2]).toBe(OTHER_TOOL);
    expect(odd?.[7]).toBe(OTHER_TOOL_ERROR);
    expect(JSON.stringify(odd)).not.toContain('rashi');
    // A name shaped like a name keeps its error: it says what went wrong.
    expect(row('get_daf', 'MCP error -32602: Tool get_daf not found')?.[7]).toBe(
      'MCP error -32602: Tool get_daf not found',
    );
    expect(row('execute', 's.filter is not a function')?.[7]).toBe('s.filter is not a function');
    // The same rule reads back rows written before it existed.
    expect(shownToolName('tell me about tzedakah')).toBe(OTHER_TOOL);
    expect(shownToolError('tell me about tzedakah', 'Tool tell me about tzedakah not found')).toBe(
      OTHER_TOOL_ERROR,
    );
    expect(shownToolError('tell me about tzedakah', '')).toBe('');
    expect(shownToolError('execute', 'boom')).toBe('boom');
    expect(shownToolError(undefined, 'Method not allowed.')).toBe('Method not allowed.');
  });

  it('tells a run that asked for nothing from a run that was not recorded', () => {
    expect(packMcpCalls([])).toBe(NO_CALLS);
    expect(unpackMcpCalls(NO_CALLS)).toEqual([]);
    expect(unpackMcpCalls('')).toBeNull();
    const ran = mcpDataPoint(
      { method: 'tools/call', tool: 'execute', ms: 5, status: 200, timedOut: false, calls: [] },
      'curl',
      'abc',
    );
    expect(ran.blobs?.[8]).toBe(NO_CALLS);
  });

  it('keeps the busiest routes and adds the rest together, so totals still match', () => {
    const calls = Array.from({ length: MCP_ROUTES_KEPT + 3 }, (_, i) => ({
      route: `/api/r${i}`,
      requests: 100 - i,
      failed: i % 2,
    }));
    const before = JSON.stringify(calls);
    const back = unpackMcpCalls(packMcpCalls(calls)) ?? [];
    expect(JSON.stringify(calls)).toBe(before);
    expect(back).toHaveLength(MCP_ROUTES_KEPT + 1);
    expect(back.at(-1)?.route).toBe(OTHER_ROUTE);
    const sum = (list: { requests: number; failed: number }[], k: 'requests' | 'failed') =>
      list.reduce((n, c) => n + c[k], 0);
    expect(sum(back, 'requests')).toBe(sum(calls, 'requests'));
    expect(sum(back, 'failed')).toBe(sum(calls, 'failed'));
    // A route already counted as "other" is added to, not listed twice.
    const withOther = [{ route: OTHER_ROUTE, requests: 500, failed: 0 }, ...calls];
    const again = unpackMcpCalls(packMcpCalls(withOther)) ?? [];
    expect(again.filter((c) => c.route === OTHER_ROUTE)).toHaveLength(1);
    expect(sum(again, 'requests')).toBe(sum(withOther, 'requests'));
  });

  it('skips a damaged entry when reading a stored list back', () => {
    expect(unpackMcpCalls('/api/a~3~1|broken|/api/b~x~0|/api/c~2~')).toEqual([
      { route: '/api/a', requests: 3, failed: 1 },
      { route: '/api/c', requests: 2, failed: 0 },
    ]);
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
    // No call log: the list is left empty, which reads back as "not recorded".
    expect(p.blobs?.[8]).toBe('');
    expect(p.doubles).toEqual([90_010, 1, 200, 0, 0]);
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

  it('keeps a wrong route’s first part only when it looks like a route name', async () => {
    const { app, env, points } = build();
    for (const path of [
      '/api/commentary/Genesis/1',
      '/api/what%20does%20rashi%20say%20about%20tzedakah',
      `/api/${'x'.repeat(60)}/1`,
      '/api/',
    ]) {
      await app.request(path, {}, env);
    }
    expect(points.map((p) => p.blobs?.[2])).toEqual([
      // Which route the caller was guessing at.
      '/api/commentary/*',
      // A caller's own words: not kept.
      '/api/*',
      '/api/*',
      '/api/*',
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

  /** One request with a network owner, as Cloudflare would attach it. */
  const from = (headers: Record<string, string>, owner = 'Comcast Cable') => {
    const req = new Request('https://talmud.dev/api/daf-view/Sotah/4a', { headers });
    Object.defineProperty(req, 'cf', { value: { asOrganization: owner } });
    return req;
  };
  const BROWSER = 'Mozilla/5.0 (iPhone) AppleWebKit/605 Safari/604';

  it('keeps the website for a browser on another site, and nothing about its network', async () => {
    const { app, env, points } = build();
    await app.request(
      from({ origin: 'https://Study.Example.org:8443', 'user-agent': BROWSER }),
      undefined,
      env,
    );
    expect(points[0].blobs?.[1]).toBe('api');
    // A browser is a person: the network would be their internet provider.
    expect(points[0].blobs?.slice(8, 10)).toEqual(['example.org', '']);
  });

  it('keeps the network owner for a script or server, and no website', async () => {
    const { app, env, points } = build();
    await app.request(
      from({ origin: 'https://example.org', 'user-agent': 'curl/8.5.0' }, 'Hetzner Online GmbH'),
      undefined,
      env,
    );
    expect(points[0].blobs?.slice(8, 10)).toEqual(['', 'Hetzner Online GmbH']);
  });

  it('keeps nothing about a reader, however their browser announces itself', async () => {
    const { app, env, points } = build();
    const readers: Record<string, string>[] = [
      // An ordinary reader on our own site.
      { 'sec-fetch-site': 'same-origin', origin: 'https://talmud.dev', 'user-agent': BROWSER },
      // The MCP bridge.
      { 'x-corpus-via': 'mcp', 'user-agent': 'node' },
      // A phone in-app browser that does not send the header marking our own
      // site, so it lands on the api surface. It is still a reader.
      { referer: 'https://talmud.dev/daf/Sotah/4a', 'user-agent': BROWSER },
      { origin: 'https://francais.talmud.dev', 'user-agent': BROWSER },
      // The same, sending no address of any page at all.
      { 'user-agent': BROWSER },
    ];
    for (const headers of readers) await app.request(from(headers), undefined, env);
    expect(points.map((p) => p.blobs?.[1])).toEqual(['app', 'mcp', 'api', 'api', 'api']);
    for (const p of points) expect(p.blobs?.slice(8, 10)).toEqual(['', '']);
  });

  it('records a well-known crawler by its own name, though its User-Agent starts like a browser', async () => {
    const { app, env, points } = build();
    const googlebot = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    await app.request(from({ 'user-agent': googlebot }, 'Google LLC'), undefined, env);
    expect(points[0].blobs?.[5]).toBe('googlebot');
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
  it('takes the calling website from Origin, or from Referer, as its public name', () => {
    expect(callingSite(headers({ origin: 'https://Example.org' }))).toBe('example.org');
    expect(callingSite(headers({ referer: 'https://sub.example.org/some/page?q=1' }))).toBe(
      'example.org',
    );
    expect(callingSite(headers({ origin: 'null' }))).toBe('');
    expect(callingSite(headers({ origin: 'not a url' }))).toBe('');
    expect(callingSite(headers({}))).toBe('');
  });

  it('is empty for our own site, under any of its names', () => {
    expect(callingSite(headers({ origin: 'https://talmud.dev' }), 'talmud.dev')).toBe('');
    expect(callingSite(headers({ origin: 'https://francais.talmud.dev' }), 'talmud.dev')).toBe('');
    expect(callingSite(headers({ origin: 'https://tanach.dev' }), 'talmud.dev')).toBe('tanach.dev');
  });

  it('never keeps an address or a private hostname', () => {
    for (const origin of [
      'http://192.168.1.20:3000',
      'http://[2001:db8::1]',
      'http://localhost:5173',
      'https://intranet',
      'https://payroll.corp.internal',
      'https://nas.local',
      'https://build.test',
    ])
      expect(callingSite(headers({ origin }))).toBe('private');
  });

  it('keeps a private subdomain off the record by keeping only the public name', () => {
    expect(publicSiteName('payroll.internal.company.com')).toBe('company.com');
    // An address spelled into a hostname goes with the rest of the subdomain.
    expect(publicSiteName('192-168-1-5.nip.io')).toBe('nip.io');
    expect(publicSiteName('news.bbc.co.uk')).toBe('bbc.co.uk');
    expect(publicSiteName('www.huji.ac.il')).toBe('huji.ac.il');
    // On a shared host the customer's own name is the site.
    expect(publicSiteName('deep.someone.github.io')).toBe('someone.github.io');
    expect(publicSiteName('example.org')).toBe('example.org');
  });

  it('keeps the network owner as plain short text, or nothing', () => {
    expect(networkOwner({ asOrganization: 'Hetzner Online GmbH' })).toBe('Hetzner Online GmbH');
    expect(networkOwner({ asOrganization: `Caf\u00e9 Net ${'x'.repeat(80)}` })).toHaveLength(60);
    expect(networkOwner({ asOrganization: 42 })).toBe('');
    expect(networkOwner(undefined)).toBe('');
  });

  it('names a crawler for the record without changing what counts as a browser', () => {
    const googlebot = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    expect(recordedFamily(googlebot)).toBe('googlebot');
    // The speed limit reads uaFamily, so a crawler is treated as it always was.
    expect(uaFamily(googlebot)).toBe('browser');
    expect(recordedFamily('Mozilla/5.0 (Macintosh) Firefox/130')).toBe('browser');
    expect(recordedFamily('curl/8.5.0')).toBe('curl');
    expect(recordedFamily(null)).toBe('none');
  });
});
