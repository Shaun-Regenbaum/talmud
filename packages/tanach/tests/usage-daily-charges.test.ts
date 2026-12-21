import { describe, expect, it, vi } from 'vitest';
import worker from '../src/worker/index';

// GET /api/usage is tanach.dev's cost ledger. It also carries the known
// charges for each recent day, read from the billing database, for the
// Analytics page's spend chart. The ledger must never depend on that read.

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

const emptyCache = { get: async () => null, put: async () => {} };

/** A billing database that answers the daily read with `rows`, or throws. */
function billingDb(rows: unknown[] | Error) {
  const asked: { sql: string; args: unknown[] }[] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: (...args: unknown[]) => ({
        all: vi.fn(async () => {
          asked.push({ sql, args });
          if (rows instanceof Error) throw rows;
          return { results: rows };
        }),
      }),
    }),
  };
  return { db, asked };
}

async function usage(env: Record<string, unknown>) {
  const res = await worker.fetch(
    new Request('https://tanach.dev/api/usage'),
    // biome-ignore lint/suspicious/noExplicitAny: only CACHE and the billing bindings are read on this path.
    { CACHE: emptyCache, ...env } as any,
    ctx,
  );
  expect(res.status).toBe(200);
  return (await res.json()) as { summary: unknown; recent: unknown[]; byDay?: unknown[] };
}

describe('GET /api/usage', () => {
  it('adds a year of Tanach’s own daily charges', async () => {
    const day = { day: '2026-12-20', charges: 3, billedNanos: 42 };
    const { db, asked } = billingDb([day]);
    const body = await usage({ BILLING_DB: db, BILLING_APP: 'tanach' });
    expect(body.byDay).toEqual([day]);
    const [app, from, until] = asked[0].args as string[];
    expect(app).toBe('tanach');
    const days = (Date.parse(until) - Date.parse(from)) / 86_400_000;
    expect(days).toBe(365);
  });

  it('keeps the daily read for 10 minutes, so a refresh every 30 seconds reads it once', async () => {
    const day = { day: '2026-12-20', charges: 3, billedNanos: 42 };
    const kept = new Map<string, { value: string; ttl?: number }>();
    const cache = {
      get: async (key: string) => kept.get(key)?.value ?? null,
      put: async (key: string, value: string, opts?: { expirationTtl?: number }) => {
        kept.set(key, { value, ttl: opts?.expirationTtl });
      },
    };
    const { db, asked } = billingDb([day]);
    const env = { CACHE: cache, BILLING_DB: db, BILLING_APP: 'tanach' };
    expect((await usage(env)).byDay).toEqual([day]);
    expect((await usage(env)).byDay).toEqual([day]);
    expect(asked).toHaveLength(1);
    expect([...kept.values()].map((entry) => entry.ttl)).toEqual([600]);
  });

  it('still returns the ledger when the billing database is missing or fails', async () => {
    const without = await usage({});
    expect(without.summary).toBeDefined();
    expect(without.byDay).toBeUndefined();

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db } = billingDb(new Error('D1 is down'));
    const failed = await usage({ BILLING_DB: db, BILLING_APP: 'tanach' });
    expect(failed.summary).toBeDefined();
    expect(failed.byDay).toBeUndefined();
    warn.mockRestore();
  });
});
