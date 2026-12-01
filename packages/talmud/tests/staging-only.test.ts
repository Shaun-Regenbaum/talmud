import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { isStagingOrLocalHost } from '../src/lib/stagingOnly';
import { app as workerApp } from '../src/worker/index';
import {
  registerEnrichmentDefRoutes,
  registerMarkDefRoutes,
} from '../src/worker/routes/definitions';
import {
  isStagingOnlyId,
  stagingOnlyBlockedInRun,
  stagingOnlyHidden,
} from '../src/worker/staging-only';
import type { Bindings } from '../src/worker/types';

describe('isStagingOnlyId', () => {
  it('matches the questions mark and its dotted producers, and nothing else', () => {
    expect(isStagingOnlyId('questions')).toBe(true);
    expect(isStagingOnlyId('questions.starter')).toBe(true);
    expect(isStagingOnlyId('questions.ask')).toBe(true);
    expect(isStagingOnlyId('questionsX')).toBe(false);
    expect(isStagingOnlyId('tidbit')).toBe(false);
    expect(isStagingOnlyId(undefined)).toBe(false);
  });
});

describe('the Q&A box and archived marks are staging-only too', () => {
  it('matches every per-card answer and suggested-question producer', () => {
    expect(isStagingOnlyId('aggadata.qa')).toBe(true);
    expect(isStagingOnlyId('pesukim.qa')).toBe(true);
    expect(isStagingOnlyId('argument-move.qa')).toBe(true);
    expect(isStagingOnlyId('argument-move.suggested-questions')).toBe(true);
    expect(isStagingOnlyId('aggadata.suggested-questions')).toBe(true);
    expect(isStagingOnlyId('aggadata.synthesis')).toBe(false);
    expect(isStagingOnlyId('aggadata.interpretation')).toBe(false);
  });
  it("matches the archived marks: Bi'yun, charts, Yerushalmi parallels", () => {
    expect(isStagingOnlyId('biyun')).toBe(true);
    expect(isStagingOnlyId('chart')).toBe(true);
    expect(isStagingOnlyId('yerushalmi')).toBe(true);
    expect(isStagingOnlyId('yerushalmi.synthesis')).toBe(true);
    expect(isStagingOnlyId('rabbi')).toBe(false);
  });
});

describe('stagingOnlyBlockedInRun', () => {
  it('blocks generation unless APP_ENV says staging or local', () => {
    expect(stagingOnlyBlockedInRun({})).toBe(true);
    expect(stagingOnlyBlockedInRun({ APP_ENV: 'production' })).toBe(true);
    expect(stagingOnlyBlockedInRun({ APP_ENV: 'staging' })).toBe(false);
    expect(stagingOnlyBlockedInRun({ APP_ENV: 'local' })).toBe(false);
  });
});

describe('isStagingOrLocalHost', () => {
  it('is true only for staging and local hosts', () => {
    expect(isStagingOrLocalHost('staging.talmud.dev')).toBe(true);
    expect(isStagingOrLocalHost('localhost')).toBe(true);
    expect(isStagingOrLocalHost('talmud.dev')).toBe(false);
    expect(isStagingOrLocalHost('francais.talmud.dev')).toBe(false);
  });
});

describe('stagingOnlyHidden', () => {
  it('shows staging-only things on staging and on a local machine only', () => {
    expect(stagingOnlyHidden({ APP_ENV: 'staging' }, 'https://staging.talmud.dev/api/marks')).toBe(
      false,
    );
    expect(stagingOnlyHidden({}, 'http://localhost:5173/api/marks')).toBe(false);
    expect(stagingOnlyHidden({}, 'http://127.0.0.1:8787/api/marks')).toBe(false);
  });
  it('hides them on production, which sets no APP_ENV', () => {
    expect(stagingOnlyHidden({}, 'https://talmud.dev/api/marks')).toBe(true);
    expect(stagingOnlyHidden({}, 'https://francais.talmud.dev/api/marks')).toBe(true);
    expect(stagingOnlyHidden({ APP_ENV: 'production' }, 'https://talmud.dev/api/marks')).toBe(true);
    expect(stagingOnlyHidden({}, 'not a url')).toBe(true);
  });
});

const emptyKv = {
  list: async () => ({ keys: [], list_complete: true, cursor: '' }),
  get: async () => null,
};

function defs() {
  const app = new Hono<{ Bindings: Bindings }>();
  registerMarkDefRoutes(app);
  registerEnrichmentDefRoutes(app);
  return app;
}
const env = (extra: Partial<Bindings> = {}) =>
  ({ CACHE: emptyKv, ...extra }) as unknown as Bindings;

describe('the registry lists', () => {
  it('leave the Questions chip out on production', async () => {
    const res = await defs().request('https://talmud.dev/api/marks', {}, env());
    const ids = ((await res.json()) as { marks: Array<{ id: string }> }).marks.map((m) => m.id);
    expect(ids).not.toContain('questions');
    expect(ids).toContain('tidbit');
  });
  it('keep it on staging', async () => {
    const res = await defs().request(
      'https://staging.talmud.dev/api/marks',
      {},
      env({ APP_ENV: 'staging' }),
    );
    const ids = ((await res.json()) as { marks: Array<{ id: string }> }).marks.map((m) => m.id);
    expect(ids).toContain('questions');
  });
  it('hide its producers and refuse a direct lookup on production', async () => {
    const list = await defs().request('https://talmud.dev/api/enrichments', {}, env());
    const ids = ((await list.json()) as { enrichments: Array<{ id: string }> }).enrichments.map(
      (e) => e.id,
    );
    expect(ids.some((id) => id.startsWith('questions'))).toBe(false);
    expect((await defs().request('https://talmud.dev/api/marks/questions', {}, env())).status).toBe(
      404,
    );
    expect(
      (await defs().request('https://talmud.dev/api/enrichments/questions.starter', {}, env()))
        .status,
    ).toBe(404);
  });
});

describe('POST /api/run', () => {
  const post = (body: unknown, host: string, e: Partial<Bindings> = {}) =>
    workerApp.request(
      `https://${host}/api/run`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify(body),
      },
      env(e),
    );
  it('refuses a Questions run on production before any work starts', async () => {
    for (const body of [
      { tractate: 'Berakhot', page: '2a', enrichment_id: 'questions.starter' },
      { tractate: 'Berakhot', page: '2a', enrichment_id: 'questions.ask' },
      { tractate: 'Berakhot', page: '2a', mark_id: 'questions' },
    ]) {
      const res = await post(body, 'talmud.dev');
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe('not available here');
    }
  });
  it('does not refuse it on staging (it gets past the gate)', async () => {
    const res = await post(
      { tractate: 'Berakhot', page: '2a', enrichment_id: 'questions.starter' },
      'staging.talmud.dev',
      { APP_ENV: 'staging' },
    );
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    expect(body.error).not.toBe('not available here');
  });
});
