/**
 * POST /api/usage-report: an app that keeps its own copy of our data tells us
 * how much it used. The counts go into the surface dataset as `reported` rows,
 * apart from the `hit` rows we measure ourselves, so the Analytics page can show
 * the two side by side and never mix them up. Open, no key: these are the
 * caller's own word, and the page labels them that way.
 *
 * Body: { app, period?, calls: [{ route, count }] }
 *   app     the same name sent in the X-App header
 *   period  free text, up to 32 characters, such as "2026-11-30" or "2026-11"
 *   route   an /api/... pattern, such as "/api/daf-view/:tractate/:page"
 *   count   how many times the app used it from its own copy
 */

import { clientHash } from '@corpus/core/telemetry/surface';
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Bindings } from '../types';

export const MAX_REPORT_BYTES = 20_000;
export const MAX_REPORT_CALLS = 100;

const APP = /^[A-Za-z0-9._ -]{1,40}$/;

export const usageReportSchema = z.object({
  app: z.string().regex(APP),
  period: z.string().max(32).optional(),
  calls: z
    .array(
      z.object({
        route: z
          .string()
          .max(120)
          .regex(/^\/api\/[A-Za-z0-9/_:.-]*$/),
        count: z.number().int().min(1).max(10_000_000),
      }),
    )
    .min(1)
    .max(MAX_REPORT_CALLS),
});

export function registerUsageReportRoutes(app: Hono<{ Bindings: Bindings }>): void {
  app.post('/api/usage-report', async (c) => {
    const raw = await c.req.text();
    if (raw.length > MAX_REPORT_BYTES) {
      return c.json({ error: `report too large (limit ${MAX_REPORT_BYTES} bytes)` }, 413);
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return c.json({ error: 'body must be JSON' }, 400);
    }
    const parsed = usageReportSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: 'invalid report',
          hint: 'Send { "app": "my-app", "period": "2026-11-30", "calls": [{ "route": "/api/daf-view/:tractate/:page", "count": 120 }] }',
          issues: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`),
        },
        400,
      );
    }
    const sink = c.env.SURFACE;
    if (!sink) return c.json({ error: 'reports are not being collected here' }, 503);

    const { app: name, period, calls } = parsed.data;
    const h = c.req.raw.headers;
    const client = await clientHash(h.get('cf-connecting-ip'), h.get('user-agent'));
    for (const call of calls) {
      sink.writeDataPoint({
        indexes: ['reported'],
        blobs: ['reported', name, call.route, period ?? '', client],
        doubles: [call.count],
      });
    }
    return c.json({ ok: true, accepted: calls.length, app: name });
  });
}
