import type { BillingDay } from '@corpus/core/telemetry/billing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  daysBetween,
  keptSpendSummary,
  pacing,
  spendSummary,
  summaryFromDays,
} from '../src/worker/billing-read';
import { app } from '../src/worker/index';
import type { Bindings } from '../src/worker/types';

// The Analytics page's first number is the 30-day spend. Counting a month of
// Talmud's calls in one query runs for seven seconds, and while it runs every
// other read and write on the shared billing database fails. So the spend is
// counted one day at a time, a finished day is kept and never counted again,
// and the page reads a kept summary.

// The count rests between days. These tests record the rests and do not wait.
const rests: number[] = [];
const realRest = pacing.rest;
beforeEach(() => {
  rests.length = 0;
  pacing.rest = async (ms: number) => {
    rests.push(ms);
  };
});
afterEach(() => {
  pacing.rest = realRest;
  vi.unstubAllGlobals();
});

/** A billing database that answers each one-day query and records the days asked. */
function billingDb(perDay = 10) {
  const asked: string[] = [];
  const db = {
    prepare: () => ({
      bind: (_app: string, start: string) => ({
        all: async () => {
          asked.push(start.slice(0, 10));
          return {
            results: [
              {
                producer: 'synthesis',
                attempts: perDay,
                unresolved: 1,
                gatewayHits: 2,
                failed: 0,
                billedNanos: perDay * 1000,
                firstAt: start,
              },
            ],
          };
        },
      }),
    }),
  };
  return { db: db as unknown as D1Database, asked };
}

function kv() {
  const kept = new Map<string, string>();
  const cache = {
    get: async (key: string, type?: string) => {
      const v = kept.get(key);
      return v === undefined ? null : type === 'json' ? JSON.parse(v) : v;
    },
    put: async (key: string, value: string) => {
      kept.set(key, value);
    },
  };
  return { cache: cache as unknown as KVNamespace, kept };
}

const HOUR = 3_600_000;
const noon = (day: string) => Date.parse(`${day}T12:00:00.000Z`);

describe('adding days up', () => {
  it('lists every day of a range, both ends included', () => {
    expect(daysBetween('2026-02-27', '2026-03-01')).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
    ]);
  });

  it('makes totals, producers and days that agree with each other', () => {
    const day = (d: string, producers: BillingDay['producers']): BillingDay => ({
      day: d,
      firstAt: `${d}T05:00:00.000Z`,
      producers,
    });
    const row = (producer: string, attempts: number, billedNanos: number) => ({
      producer,
      attempts,
      unresolved: 1,
      gatewayHits: 2,
      failed: 0,
      billedNanos,
    });
    const s = summaryFromDays('talmud', '2026-03-01', '2026-03-02', [
      day('2026-03-02', [row('synthesis', 5, 500)]),
      day('2026-03-01', [row('synthesis', 3, 300), row('events', 2, 50)]),
    ]);
    expect(s.totals).toEqual({
      attempts: 10,
      unresolved: 3,
      gatewayHits: 6,
      failed: 0,
      firstRecordedAt: '2026-03-01T05:00:00.000Z',
      billedNanos: 850,
    });
    expect(s.byDay).toEqual([
      { day: '2026-03-01', attempts: 5, billedNanos: 350 },
      { day: '2026-03-02', attempts: 5, billedNanos: 500 },
    ]);
    // The producer rows add up to the headline.
    expect(s.byProducer.reduce((sum, p) => sum + p.billedNanos, 0)).toBe(s.totals.billedNanos);
    expect(s.byProducer.find((p) => p.producer === 'synthesis')).toMatchObject({ attempts: 8 });
  });

  it('carries billedCalls per producer and distinct pages per day when present', () => {
    const s = summaryFromDays('talmud', '2026-03-01', '2026-03-02', [
      {
        day: '2026-03-01',
        firstAt: '2026-03-01T05:00:00.000Z',
        pages: 12,
        producers: [
          {
            producer: 'argument.synthesis',
            attempts: 10,
            billedCalls: 8,
            unresolved: 0,
            gatewayHits: 2,
            failed: 0,
            billedNanos: 800_000_000,
          },
        ],
      },
      {
        day: '2026-03-02',
        firstAt: '2026-03-02T05:00:00.000Z',
        pages: 5,
        producers: [
          {
            producer: 'argument.synthesis',
            attempts: 4,
            billedCalls: 4,
            unresolved: 0,
            gatewayHits: 0,
            failed: 0,
            billedNanos: 400_000_000,
          },
        ],
      },
    ]);
    expect(s.byDay).toEqual([
      { day: '2026-03-01', attempts: 10, billedNanos: 800_000_000, pages: 12 },
      { day: '2026-03-02', attempts: 4, billedNanos: 400_000_000, pages: 5 },
    ]);
    expect(s.byProducer).toEqual([
      {
        producer: 'argument.synthesis',
        attempts: 14,
        billedCalls: 12,
        billedNanos: 1_200_000_000,
      },
    ]);
  });
});

describe('counting the spend one day at a time', () => {
  const RANGE = ['2026-03-01', '2026-03-04'] as const;

  it('asks the database for one day per query, never the whole range', async () => {
    const { db, asked } = billingDb();
    const s = await spendSummary(db, kv().cache, 'talmud', ...RANGE, noon('2026-03-04'));
    expect([...asked].sort()).toEqual(['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04']);
    expect(s.totals.attempts).toBe(40);
    expect(s.uncountedDays).toBeUndefined();
  });

  it('counts today and the last two days again after five minutes, older days not', async () => {
    const { db, asked } = billingDb();
    const { cache } = kv();
    const now = noon('2026-03-04');
    await spendSummary(db, cache, 'talmud', ...RANGE, now);
    asked.length = 0;
    // A minute later nothing is counted again.
    await spendSummary(db, cache, 'talmud', ...RANGE, now + 60_000);
    expect(asked).toEqual([]);
    // Ten minutes later the days a late charge is still likely for are: today
    // and the two that ended under 48 hours ago. 03-01 ended 60 hours ago.
    await spendSummary(db, cache, 'talmud', ...RANGE, now + 10 * 60_000);
    expect([...asked].sort()).toEqual(['2026-03-02', '2026-03-03', '2026-03-04']);
  });

  it('counts an old day once more each day, so a charge recovered late is not lost', async () => {
    const { db, asked } = billingDb();
    const { cache } = kv();
    const now = noon('2026-03-04');
    await spendSummary(db, cache, 'talmud', '2026-03-01', '2026-03-01', now);
    asked.length = 0;
    await spendSummary(db, cache, 'talmud', '2026-03-01', '2026-03-01', now + 23 * HOUR);
    expect(asked).toEqual([]);
    await spendSummary(db, cache, 'talmud', '2026-03-01', '2026-03-01', now + 25 * HOUR);
    expect(asked).toEqual(['2026-03-01']);
  });

  it('recounts at most four old days per request, and shows the kept ones meanwhile', async () => {
    const { db, asked } = billingDb();
    const { cache } = kv();
    const then = noon('2026-03-20');
    const range = ['2026-03-01', '2026-03-10'] as const;
    await spendSummary(db, cache, 'talmud', ...range, then);
    asked.length = 0;
    // A day later all ten are due. One request takes the four newest.
    const next = await spendSummary(db, cache, 'talmud', ...range, then + 25 * HOUR);
    expect([...asked].sort()).toEqual(['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']);
    // Nothing is missing from the answer while the rest wait their turn.
    expect(next.byDay).toHaveLength(10);
    expect(next.uncountedDays).toBeUndefined();
  });

  it('never counts a day that has not started', async () => {
    const { db, asked } = billingDb();
    const now = noon('2026-03-04');
    const s = await spendSummary(db, kv().cache, 'talmud', '2026-03-03', '2026-05-30', now);
    // A range reaching months ahead costs two queries, not its whole allowance.
    expect([...asked].sort()).toEqual(['2026-03-03', '2026-03-04']);
    expect(s.byDay.map((d) => d.day)).toEqual(['2026-03-03', '2026-03-04']);
    expect(s.uncountedDays).toBeUndefined();
  });

  it('counts at most 45 days in one request and says how many are left', async () => {
    const { db, asked } = billingDb();
    const { cache } = kv();
    const first = await spendSummary(
      db,
      cache,
      'talmud',
      '2026-01-01',
      '2026-03-31',
      noon('2026-03-31'),
    );
    expect(asked).toHaveLength(45);
    expect(first.uncountedDays).toBe(45);
    // The newest days come first.
    expect(first.byDay.at(-1)?.day).toBe('2026-03-31');
    asked.length = 0;
    const second = await spendSummary(
      db,
      cache,
      'talmud',
      '2026-01-01',
      '2026-03-31',
      noon('2026-03-31'),
    );
    expect(second.uncountedDays).toBeUndefined();
    expect(second.byDay).toHaveLength(90);
  });

  it('rests between days when it has many to count, so other work gets a turn', async () => {
    const { db, asked } = billingDb();
    // The first fill of a month: thirty days with nothing kept.
    await spendSummary(db, kv().cache, 'talmud', '2026-02-03', '2026-03-04', noon('2026-03-04'));
    expect(asked).toHaveLength(30);
    // No rest before the first three, then one before each of the other 27.
    expect(rests).toHaveLength(27);
    expect(new Set(rests)).toEqual(new Set([150]));
  });

  it('does not rest for the usual refresh of today and the last two days', async () => {
    const { db } = billingDb();
    const { cache } = kv();
    const now = noon('2026-03-04');
    await spendSummary(db, cache, 'talmud', '2026-02-03', '2026-03-04', now);
    rests.length = 0;
    await spendSummary(db, cache, 'talmud', '2026-02-03', '2026-03-04', now + 10 * 60_000);
    expect(rests).toEqual([]);
  });

  it('keeps each site’s days apart', async () => {
    const { cache, kept } = kv();
    await spendSummary(
      billingDb().db,
      cache,
      'talmud',
      '2026-03-04',
      '2026-03-04',
      noon('2026-03-04'),
    );
    await spendSummary(
      billingDb().db,
      cache,
      'tanach',
      '2026-03-04',
      '2026-03-04',
      noon('2026-03-04'),
    );
    expect([...kept.keys()].sort()).toEqual([
      'billing-day:v2:talmud:2026-03-04',
      'billing-day:v2:tanach:2026-03-04',
    ]);
  });
});

describe('the kept 30-day summary', () => {
  const DAYS = ['2026-03-01', '2026-03-04'] as const;

  it('answers a page view from one kept copy', async () => {
    const { db, asked } = billingDb();
    const { cache } = kv();
    const later = vi.fn();
    const first = await keptSpendSummary(db, cache, 'talmud', ...DAYS, later);
    asked.length = 0;
    const second = await keptSpendSummary(db, cache, 'talmud', ...DAYS, later);
    expect(second).toEqual(first);
    expect(asked).toEqual([]);
    expect(later).not.toHaveBeenCalled();
  });

  it('still answers when KV refuses to keep the summary', async () => {
    // Two requests that both found nothing kept both write the same key, and
    // KV refuses the second write within a second.
    const { cache } = kv();
    const refusing = {
      get: cache.get,
      put: async (key: string, value: string) => {
        if (key.startsWith('billing-summary:')) throw new Error('KV PUT failed: 429');
        await cache.put(key, value);
      },
    } as unknown as KVNamespace;
    const s = await keptSpendSummary(billingDb().db, refusing, 'talmud', ...DAYS, vi.fn());
    expect(s.totals.attempts).toBe(40);
  });

  it('answers an old copy at once and counts again behind the response', async () => {
    const { cache } = kv();
    const first = await keptSpendSummary(billingDb(10).db, cache, 'talmud', ...DAYS, vi.fn());
    const behind: Promise<unknown>[] = [];
    const stale = await keptSpendSummary(
      billingDb(25).db,
      cache,
      'talmud',
      ...DAYS,
      (work: Promise<unknown>) => behind.push(work),
      Date.now() + 6 * 60_000,
    );
    // The caller got the kept numbers without waiting for a count.
    expect(stale).toEqual(first);
    expect(behind).toHaveLength(1);
    await Promise.all(behind);
  });
});

describe('GET /api/billing', () => {
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const call = (url: string, env: Partial<Bindings>) =>
    app.fetch(new Request(url), env as Bindings, ctx);

  it('answers a range someone asked for from the same kept days', async () => {
    const { db, asked } = billingDb();
    const { cache, kept } = kv();
    const env = { BILLING_DB: db, BILLING_APP: 'talmud', CACHE: cache };
    const res = await call(
      'https://talmud.dev/api/billing?from=2026-01-01&through=2026-01-03',
      env,
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { totals: { attempts: number } }).totals.attempts).toBe(30);
    expect(asked).toHaveLength(3);
    // One key per day, whatever ranges are asked for: a public caller cannot
    // fill the namespace with a key for every pair of dates.
    expect([...kept.keys()].every((key) => key.startsWith('billing-day:v2:talmud:'))).toBe(true);
    expect(kept.size).toBe(3);
  });

  it('covers exactly thirty days when no dates are asked for', async () => {
    const { db, asked } = billingDb();
    const res = await call('https://talmud.dev/api/billing', {
      BILLING_DB: db,
      BILLING_APP: 'talmud',
      CACHE: kv().cache,
    });
    const body = (await res.json()) as { from: string; through: string };
    expect(asked).toHaveLength(30);
    expect(body.through).toBe(new Date().toISOString().slice(0, 10));
  });

  it('on staging, answers with the live site’s spend, for either site', async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        asked.push(url);
        return Response.json({ app: 'tanach', totals: { billedNanos: 640_000_000 } });
      }),
    );
    const own = billingDb();
    const env = {
      APP_ENV: 'staging',
      BILLING_DB: own.db,
      BILLING_APP: 'talmud',
    } as Partial<Bindings>;
    const res = await call('https://staging.talmud.dev/api/billing?site=tanach', env);
    expect(asked).toEqual(['https://talmud.dev/api/billing?site=tanach']);
    expect(await res.json()).toMatchObject({ app: 'tanach' });
    expect(own.asked).toEqual([]);
    // Staging's own billing database is still there to read on purpose.
    await call(
      'https://staging.talmud.dev/api/billing?own=1&from=2026-03-01&through=2026-03-01',
      env,
    );
    expect(own.asked).toEqual(['2026-03-01']);
  });

  it('on staging, reads its own records fresh, never a kept day', async () => {
    // Staging's storage answers a key it lacks with the live site's value. A
    // kept day found there would be the live site's spend, not staging's.
    const { cache, kept } = kv();
    const liveDay = {
      day: '2026-03-01',
      firstAt: null,
      producers: [
        {
          producer: 'live-site',
          attempts: 99_999,
          unresolved: 0,
          gatewayHits: 0,
          failed: 0,
          billedNanos: 9e12,
        },
      ],
    };
    kept.set('billing-day:v2:talmud:2026-03-01', JSON.stringify({ at: Date.now(), day: liveDay }));
    const own = billingDb(7);
    const res = await call(
      'https://staging.talmud.dev/api/billing?own=1&from=2026-03-01&through=2026-03-01',
      {
        APP_ENV: 'staging',
        BILLING_DB: own.db,
        BILLING_APP: 'talmud',
        CACHE: cache,
      } as Partial<Bindings>,
    );
    expect(((await res.json()) as { totals: { attempts: number } }).totals.attempts).toBe(7);
    expect(kept.size).toBe(1);
  });

  it('aggregates spend and attempts by language across days', () => {
    const summary = summaryFromDays('talmud', '2026-03-01', '2026-03-02', [
      {
        day: '2026-03-01',
        firstAt: '2026-03-01T01:00:00Z',
        producers: [],
        langs: [
          { lang: 'en', attempts: 10, billedCalls: 8, billedNanos: 5_000_000 },
          { lang: 'ru', attempts: 4, billedCalls: 4, billedNanos: 2_000_000 },
        ],
      },
      {
        day: '2026-03-02',
        firstAt: '2026-03-02T01:00:00Z',
        producers: [],
        langs: [
          { lang: 'ru', attempts: 6, billedCalls: 5, billedNanos: 3_000_000 },
          { lang: 'it', attempts: 2, billedCalls: 2, billedNanos: 1_000_000 },
        ],
      },
    ]);
    expect(summary.byLang?.sort((a, b) => a.lang.localeCompare(b.lang))).toEqual([
      { lang: 'en', attempts: 10, billedCalls: 8, billedNanos: 5_000_000 },
      { lang: 'it', attempts: 2, billedCalls: 2, billedNanos: 1_000_000 },
      { lang: 'ru', attempts: 10, billedCalls: 9, billedNanos: 5_000_000 },
    ]);
  });
});
