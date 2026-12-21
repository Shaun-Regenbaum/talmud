import type { BillingDay } from '@corpus/core/telemetry/billing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  daysBetween,
  keptSpendSummary,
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

afterEach(() => vi.unstubAllGlobals());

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

  it('never counts a finished day twice, and counts today again after five minutes', async () => {
    const { db, asked } = billingDb();
    const { cache } = kv();
    const now = noon('2026-03-04');
    await spendSummary(db, cache, 'talmud', ...RANGE, now);
    asked.length = 0;
    // A minute later nothing is counted again.
    await spendSummary(db, cache, 'talmud', ...RANGE, now + 60_000);
    expect(asked).toEqual([]);
    // Ten minutes later only the days that can still change are: today, and
    // yesterday, which ended less than six hours before it was first counted.
    await spendSummary(db, cache, 'talmud', ...RANGE, now + 10 * 60_000);
    expect([...asked].sort()).toEqual(['2026-03-04']);
  });

  it('counts yesterday once more after late charges have had time to land', async () => {
    const { db, asked } = billingDb();
    const { cache } = kv();
    // Counted two hours after midnight: 03-03 ended two hours ago.
    const early = Date.parse('2026-03-04T02:00:00.000Z');
    await spendSummary(db, cache, 'talmud', ...RANGE, early);
    asked.length = 0;
    // Seven hours after midnight its count can be final. It is taken again.
    await spendSummary(db, cache, 'talmud', ...RANGE, early + 5 * HOUR);
    expect([...asked].sort()).toEqual(['2026-03-03', '2026-03-04']);
    asked.length = 0;
    // And from then on 03-03 is left alone.
    await spendSummary(db, cache, 'talmud', ...RANGE, early + 9 * HOUR);
    expect(asked).toEqual(['2026-03-04']);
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
      'billing-day:v1:talmud:2026-03-04',
      'billing-day:v1:tanach:2026-03-04',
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
    expect([...kept.keys()].every((key) => key.startsWith('billing-day:v1:talmud:'))).toBe(true);
    expect(kept.size).toBe(3);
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
});
