/**
 * Limits on typed questions (the Questions chip's "ask your own" box).
 *
 * Each new question costs one model call, so asking is limited three ways:
 *   - per session, per day   (default 10 new questions)
 *   - per IP address, per day (default 40; many people share an IP, so it is
 *     the backstop and not the main limit)
 *   - per session, per minute (default 3, to stop a burst)
 * A question someone already asked on this daf is a cache hit and costs nothing,
 * so it never reaches these counters. Asking the same question again in one day
 * is not counted twice.
 *
 * The session is a cookie we set. A bot can drop the cookie, so the IP counter
 * is what stops that. The counters live in KV, which is not exact under heavy
 * parallel use: it can let a few extra through. The dollar cap in budget.ts is
 * the hard stop.
 */

import type { Bindings } from './types';

export const ASK_ENRICHMENT = 'questions.ask';
export const ASK_MIN_CHARS = 3;
export const ASK_MAX_CHARS = 280;

const SESSION_COOKIE = 'tq_sid';
const DEFAULT_SESSION_DAILY = 10;
const DEFAULT_IP_DAILY = 40;
const BURST_PER_MINUTE = 3;
const DAY_TTL_SEC = 60 * 60 * 25;

/** A custom-question run: counted against the custom dollar bucket and kept out
 *  of provider training. */
export function isCustomQuestionEnrichment(id: string | undefined): boolean {
  return !!id && (id.endsWith('.qa') || id === ASK_ENRICHMENT);
}

function limit(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function limitsFor(env: Bindings): { session: number; ip: number; burst: number } {
  return {
    session: limit(env.QUESTIONS_SESSION_DAILY, DEFAULT_SESSION_DAILY),
    ip: limit(env.QUESTIONS_IP_DAILY, DEFAULT_IP_DAILY),
    burst: BURST_PER_MINUTE,
  };
}

export function askDisabled(env: Bindings): boolean {
  return env.QUESTIONS_ASK_DISABLED === '1';
}

export function readSessionId(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE) {
      const v = rest.join('=');
      return /^[a-f0-9-]{20,40}$/.test(v) ? v : null;
    }
  }
  return null;
}

export function newSessionCookie(): { id: string; header: string } {
  const id = crypto.randomUUID();
  return {
    id,
    header: `${SESSION_COOKIE}=${id}; Path=/; Max-Age=31536000; SameSite=Lax; Secure; HttpOnly`,
  };
}

function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10).replaceAll('-', '');
}

async function readCount(env: Bindings, key: string): Promise<number> {
  if (!env.CACHE) return 0;
  const raw = await env.CACHE.get(key);
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(n) ? n : 0;
}

async function bump(env: Bindings, key: string, ttl: number): Promise<void> {
  if (!env.CACHE) return;
  const n = await readCount(env, key);
  await env.CACHE.put(key, String(n + 1), { expirationTtl: ttl });
}

export interface Quota {
  left: number;
  limit: number;
}

/** What this session has left today (the number shown next to the box). */
export async function quotaFor(env: Bindings, sid: string | null, ip: string): Promise<Quota> {
  const lim = limitsFor(env);
  const day = utcDay();
  const used = sid ? await readCount(env, `qlim:s:${sid}:${day}`) : 0;
  const ipUsed = await readCount(env, `qlim:i:${ip}:${day}`);
  return { left: Math.max(0, Math.min(lim.session - used, lim.ip - ipUsed)), limit: lim.session };
}

export type AskGate =
  | { ok: true; quota: Quota }
  | {
      ok: false;
      scope: 'session' | 'ip' | 'burst';
      retryAfter: number;
      quota: Quota;
    };

/**
 * Check the three counters for a NEW question and, when it passes, count it.
 * `qHash` is the normalized-question hash: asking the same thing again today is
 * let through without counting.
 */
export async function gateAsk(
  env: Bindings,
  sid: string | null,
  ip: string,
  qHash: string,
): Promise<AskGate> {
  const lim = limitsFor(env);
  const now = new Date();
  const day = utcDay(now);
  const who = sid ?? `ip:${ip}`;
  const seenKey = `qlim:seen:${who}:${day}:${qHash}`;
  const sKey = `qlim:s:${who}:${day}`;
  const iKey = `qlim:i:${ip}:${day}`;
  const minute = Math.floor(now.getTime() / 60_000);
  const bKey = `qlim:b:${who}:${minute}`;

  if (env.CACHE && (await env.CACHE.get(seenKey))) {
    return { ok: true, quota: await quotaFor(env, who === sid ? sid : null, ip) };
  }
  const [s, i, b] = await Promise.all([
    readCount(env, sKey),
    readCount(env, iKey),
    readCount(env, bKey),
  ]);
  const quota: Quota = {
    left: Math.max(0, Math.min(lim.session - s, lim.ip - i)),
    limit: lim.session,
  };
  const secondsToMidnight = Math.max(
    60,
    Math.ceil(
      (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) /
        1000,
    ),
  );
  if (b >= lim.burst) return { ok: false, scope: 'burst', retryAfter: 60, quota };
  if (s >= lim.session)
    return { ok: false, scope: 'session', retryAfter: secondsToMidnight, quota };
  if (i >= lim.ip) return { ok: false, scope: 'ip', retryAfter: secondsToMidnight, quota };

  await Promise.all([
    bump(env, sKey, DAY_TTL_SEC),
    bump(env, iKey, DAY_TTL_SEC),
    bump(env, bKey, 120),
    env.CACHE?.put(seenKey, '1', { expirationTtl: DAY_TTL_SEC }),
  ]);
  return { ok: true, quota: { left: Math.max(0, quota.left - 1), limit: lim.session } };
}
