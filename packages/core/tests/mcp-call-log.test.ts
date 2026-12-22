import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { apiRequestBridge, mcpCallLog, OTHER_ROUTE, specRoute } from '../src/mcp/code-mode';

const spec = {
  paths: {
    '/api/daf/{tractate}/{page}': {},
    '/api/marks': {},
    '/api/marks/{id}': {},
    '/api/marks/{tractate}/{page}': {},
    '/api/context/{tractate}/{page}': {},
    '/api/context/match': {},
    '/api/usage/daf/{tractate}/{page}': {},
    '/api/v1.0/thing': {},
  },
};

describe('specRoute', () => {
  it('names a path by its route, never by the address asked for', () => {
    expect(specRoute(spec, '/api/daf/Berakhot/2a')).toBe('/api/daf/:tractate/:page');
    expect(specRoute(spec, '/api/daf/Berakhot/2a/')).toBe('/api/daf/:tractate/:page');
    expect(specRoute(spec, '/api/usage/daf/Shabbat/55b')).toBe('/api/usage/daf/:tractate/:page');
  });

  it('tells routes apart by how many parts they have', () => {
    expect(specRoute(spec, '/api/marks')).toBe('/api/marks');
    expect(specRoute(spec, '/api/marks/argument')).toBe('/api/marks/:id');
    expect(specRoute(spec, '/api/marks/Berakhot/2a')).toBe('/api/marks/:tractate/:page');
  });

  it('prefers a fixed path over one with a variable in the same place', () => {
    const twoWays = { paths: { '/api/context/{tractate}': {}, '/api/context/match': {} } };
    expect(specRoute(twoWays, '/api/context/match')).toBe('/api/context/match');
    expect(specRoute(twoWays, '/api/context/Berakhot')).toBe('/api/context/:tractate');
  });

  it('reads a dot in a route as a dot', () => {
    expect(specRoute(spec, '/api/v1.0/thing')).toBe('/api/v1.0/thing');
    expect(specRoute(spec, '/api/v1x0/thing')).toBe(OTHER_ROUTE);
  });

  it('gives one name to every path the spec does not list', () => {
    for (const path of ['/api/secret/Berakhot/2a', '/api/daf/Berakhot', '/api/daf/a/b/c', '/api']) {
      expect(specRoute(spec, path)).toBe(OTHER_ROUTE);
    }
    expect(specRoute({}, '/api/daf/Berakhot/2a')).toBe(OTHER_ROUTE);
  });
});

describe('mcpCallLog', () => {
  it('counts requests by route, busiest first, and which of them failed', () => {
    const log = mcpCallLog(spec);
    for (const page of ['2a', '2b', '3a']) log.start(`/api/daf/Berakhot/${page}`)(200);
    log.start('/api/marks/argument')(404);
    log.start('/api/marks/halacha')(0);
    log.start('/api/nowhere')(500);
    expect(log.calls()).toEqual([
      { route: '/api/daf/:tractate/:page', requests: 3, failed: 0 },
      { route: '/api/marks/:id', requests: 2, failed: 2 },
      { route: OTHER_ROUTE, requests: 1, failed: 1 },
    ]);
  });

  it('counts a request that has not ended, and does not call it failed', () => {
    const log = mcpCallLog(spec);
    log.start('/api/daf/Berakhot/2a');
    expect(log.calls()).toEqual([{ route: '/api/daf/:tractate/:page', requests: 1, failed: 0 }]);
  });

  it('counts an ending once, and hands out copies', () => {
    const log = mcpCallLog(spec);
    const ended = log.start('/api/marks');
    ended(500);
    ended(500);
    const first = log.calls();
    first[0].requests = 99;
    expect(log.calls()).toEqual([{ route: '/api/marks', requests: 1, failed: 1 }]);
  });
});

describe('apiRequestBridge with a call log', () => {
  const app = new Hono<{ Bindings: object }>();
  app.get('/api/daf/:tractate/:page', (c) => c.json({ ok: true }));
  app.get('/api/marks/:id', (c) => c.json({ error: 'no such mark' }, 404));
  app.get('/api/context/match', () => {
    throw new Error('boom');
  });

  it('logs each request the code makes through the bridge', async () => {
    const calls = mcpCallLog(spec);
    const request = apiRequestBridge({ app, env: {}, calls });
    await request({ method: 'GET', path: '/api/daf/Berakhot/2a', query: { lang: 'he' } });
    await request({ method: 'GET', path: '/api/daf/Berakhot/2b' });
    await request({ method: 'GET', path: '/api/marks/nope' });
    await request({ method: 'GET', path: '/api/context/match' });
    expect(calls.calls()).toEqual([
      { route: '/api/daf/:tractate/:page', requests: 2, failed: 0 },
      { route: '/api/context/match', requests: 1, failed: 1 },
      { route: '/api/marks/:id', requests: 1, failed: 1 },
    ]);
  });

  it('counts an answer that breaks off part-way as failed', async () => {
    const broken = new Hono<{ Bindings: object }>();
    broken.get(
      '/api/marks',
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error('cut off'));
            },
          }),
        ),
    );
    const calls = mcpCallLog(spec);
    const request = apiRequestBridge({ app: broken, env: {}, calls });
    expect(await request({ method: 'GET', path: '/api/marks' })).toEqual({ error: 'cut off' });
    expect(calls.calls()).toEqual([{ route: '/api/marks', requests: 1, failed: 1 }]);
  });

  it('logs nothing for a path the bridge refuses', async () => {
    const calls = mcpCallLog(spec);
    const request = apiRequestBridge({ app, env: {}, calls });
    expect(await request({ method: 'GET', path: '/admin/secret' })).toEqual({
      error: 'request bridge only proxies /api/* paths',
    });
    expect(calls.calls()).toEqual([]);
  });

  it('keeps the asked-for address and its query out of the log', async () => {
    const calls = mcpCallLog(spec);
    const request = apiRequestBridge({ app, env: {}, calls });
    await request({ method: 'GET', path: '/api/daf/Sanhedrin/37a', query: { q: 'private words' } });
    const kept = JSON.stringify(calls.calls());
    expect(kept).not.toContain('Sanhedrin');
    expect(kept).not.toContain('37a');
    expect(kept).not.toContain('private');
  });
});
