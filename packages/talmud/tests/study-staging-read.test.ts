import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/worker/index';
import type { Bindings } from '../src/worker/types';

// The Study journeys tab counts what readers do. Staging keeps its own counts,
// and most of those are automated test visits: 51 guided tours for 300 daf
// opens, which reads as wrong. So staging shows the live site's counts, like
// every other number on the Analytics page, and keeps its own a query away.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const call = (url: string, env: Partial<Bindings>) =>
  app.fetch(new Request(url), env as Bindings, ctx);

/** A database that answers the study read with one row and says it was asked. */
function studyDb() {
  let asked = 0;
  const db = {
    prepare: () => ({
      all: async () => {
        asked++;
        return { results: [{ app: 'talmud', feature: 'reader', count: 300 }] };
      },
    }),
  } as unknown as D1Database;
  return { db, asked: () => asked };
}

function liveSite() {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(url);
      return Response.json([{ app: 'talmud', feature: 'reader', count: 1897 }]);
    }),
  );
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe('GET /api/usage/study', () => {
  it('on staging, answers with the live site’s counts', async () => {
    const asked = liveSite();
    const own = studyDb();
    const res = await call('https://staging.talmud.dev/api/usage/study', {
      APP_ENV: 'staging',
      BILLING_DB: own.db,
    });
    expect(asked).toEqual(['https://talmud.dev/api/usage/study']);
    expect(await res.json()).toEqual([{ app: 'talmud', feature: 'reader', count: 1897 }]);
    expect(own.asked()).toBe(0);
  });

  it('on staging, still reads its own counts when asked to', async () => {
    const asked = liveSite();
    const own = studyDb();
    const res = await call('https://staging.talmud.dev/api/usage/study?own=1', {
      APP_ENV: 'staging',
      BILLING_DB: own.db,
    });
    expect(asked).toEqual([]);
    expect(await res.json()).toEqual([{ app: 'talmud', feature: 'reader', count: 300 }]);
  });

  it('on the live site, reads its own counts and asks nobody else', async () => {
    const asked = liveSite();
    const own = studyDb();
    const res = await call('https://talmud.dev/api/usage/study', { BILLING_DB: own.db });
    expect(asked).toEqual([]);
    expect(own.asked()).toBe(1);
    expect(await res.json()).toEqual([{ app: 'talmud', feature: 'reader', count: 300 }]);
  });
});
