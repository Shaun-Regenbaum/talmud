/**
 * GET /api/questions/quota: how many new questions this reader can still ask
 * today. It also hands out the session cookie the limits count against.
 */

import type { Hono } from 'hono';
import { newSessionCookie, quotaFor, readSessionId } from '../question-limits';
import type { Bindings } from '../types';

export function clientIp(c: { req: { header: (k: string) => string | undefined } }): string {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

export function registerQuestionsRoutes(app: Hono<{ Bindings: Bindings }>): void {
  app.get('/api/questions/quota', async (c) => {
    let sid = readSessionId(c.req.header('cookie'));
    if (!sid) {
      const fresh = newSessionCookie();
      sid = fresh.id;
      c.header('Set-Cookie', fresh.header);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await quotaFor(c.env, sid, clientIp(c)));
  });
}
