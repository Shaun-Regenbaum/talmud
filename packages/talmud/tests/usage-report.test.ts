import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import {
  MAX_REPORT_BYTES,
  MAX_REPORT_CALLS,
  registerUsageReportRoutes,
} from '../src/worker/routes/usage-report';
import type { Bindings } from '../src/worker/types';

function setup() {
  const rows: Array<{ indexes: string[]; blobs: string[]; doubles: number[] }> = [];
  const app = new Hono<{ Bindings: Bindings }>();
  registerUsageReportRoutes(app);
  const env = { SURFACE: { writeDataPoint: (e: never) => rows.push(e) } } as unknown as Bindings;
  const post = (body: unknown, e: Bindings = env) =>
    app.request(
      '/api/usage-report',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'safran/1.0' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      },
      e,
    );
  return { rows, post };
}

const good = {
  app: 'Safran',
  period: '2026-11-30',
  calls: [{ route: '/api/daf-view/:tractate/:page', count: 120 }],
};

describe('POST /api/usage-report', () => {
  it('writes one reported row per route, apart from measured hits', async () => {
    const { rows, post } = setup();
    const res = await post(good);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, accepted: 1, app: 'Safran' });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexes).toEqual(['reported']);
    expect(rows[0]?.blobs.slice(0, 4)).toEqual([
      'reported',
      'Safran',
      '/api/daf-view/:tractate/:page',
      '2026-11-30',
    ]);
    expect(rows[0]?.doubles).toEqual([120]);
  });

  it('refuses a body that is not JSON', async () => {
    const { rows, post } = setup();
    expect((await post('not json')).status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('refuses a bad app name, a non-API route, and a bad count, with a hint', async () => {
    const { rows, post } = setup();
    for (const bad of [
      { ...good, app: '<b>' },
      { ...good, calls: [{ route: '/not-api', count: 1 }] },
      { ...good, calls: [{ route: '/api/x', count: 0 }] },
      { ...good, calls: [{ route: '/api/x', count: 1.5 }] },
      { ...good, calls: [] },
    ]) {
      const res = await post(bad);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { hint: string }).hint).toContain('"app"');
    }
    expect(rows).toHaveLength(0);
  });

  it('caps the number of routes and the body size', async () => {
    const { rows, post } = setup();
    const many = Array.from({ length: MAX_REPORT_CALLS + 1 }, (_, i) => ({
      route: `/api/r${i}`,
      count: 1,
    }));
    expect((await post({ ...good, calls: many })).status).toBe(400);
    expect((await post(' '.repeat(MAX_REPORT_BYTES + 1))).status).toBe(413);
    expect(rows).toHaveLength(0);
  });

  it('says so when this worker is not collecting reports', async () => {
    const { post } = setup();
    expect((await post(good, {} as Bindings)).status).toBe(503);
  });
});
