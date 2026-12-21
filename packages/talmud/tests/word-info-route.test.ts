import { BudgetPausedError } from '@corpus/core/llm/budget';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerWordInfoRoutes } from '../src/worker/routes/word-info';
import type { Bindings } from '../src/worker/types';

// No model is called here. Each test writes the reply the model would give, as
// translate-route.test.ts does. The dictionary answer is Jastrow's entry for
// סבר as Sefaria served it for מסתברא on 2026-12-21, its definition cut short.
const runLLM = vi.fn();
vi.mock('@corpus/core/llm/llm', () => ({
  runLLM: (...args: unknown[]) => runLLM(...args),
}));

const FLASH = 'openrouter/deepseek/deepseek-v4.1-flash-1017';

function fakeKV() {
  const store = new Map<string, string>();
  const kv = {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
  return { kv, store };
}

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

const app = new Hono<{ Bindings: Bindings }>();
registerWordInfoRoutes(app);

function post(body: unknown, env: Partial<Bindings>) {
  return app.request(
    '/api/word-info',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    },
    env,
    ctx,
  );
}

const ask = (word: string, extra: Record<string, unknown> = {}) => ({
  word,
  tractate: 'Berakhot',
  page: '2a',
  ...extra,
});

describe('POST /api/word-info', () => {
  let lexiconCalls: string[];
  beforeEach(() => {
    runLLM.mockReset();
    lexiconCalls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        lexiconCalls.push(String(url));
        if (String(url).includes('/api/words/')) {
          return Response.json([
            {
              parent_lexicon: 'Jastrow Dictionary',
              headword: 'סְבַר',
              language_code: ' ch. ',
              content: {
                senses: [{ definition: '(with אַפִּין) to show a bright face, be pleasant' }],
              },
            },
          ]);
        }
        return new Response('no', { status: 404 });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks the model once, shows what passes the checks, and saves it', async () => {
    runLLM.mockResolvedValue({
      content:
        '{"translation":"it stands to reason","language":"Aramaic","origin":null,"origin_word":null,"root":"סבר","kind":"word"}',
    });
    const { kv, store } = fakeKV();
    const env = { CACHE: kv };
    const body = ask('מסתברא', { hebrewBefore: 'אמר רבא', hebrewAfter: 'כוותיה' });

    const first = await post(body, env);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      info: { language: 'aramaic', origin: null, root: 'סבר' },
      cached: false,
    });
    const call = runLLM.mock.calls[0][1] as {
      model: string;
      fallback?: string[];
      messages: { content: string }[];
    };
    expect(call.model).toBe(FLASH);
    expect(call.fallback).toBeUndefined();
    expect(call.messages[1].content).toContain('lang tag: ch.');
    expect(call.messages[1].content).toContain('…אמר רבא «מסתברא» כוותיה…');
    expect([...store.keys()].some((k) => k.startsWith('word-info:v1:Berakhot:2a:מסתברא:'))).toBe(
      true,
    );

    const second = await post(body, env);
    expect(await second.json()).toEqual({
      info: { language: 'aramaic', origin: null, root: 'סבר' },
      cached: true,
    });
    expect(runLLM).toHaveBeenCalledTimes(1);
  });

  it('saves "nothing to show" too, so a name is not asked about twice', async () => {
    runLLM.mockResolvedValue({ content: '{"language":"Aramaic","root":null,"kind":"name"}' });
    const env = { CACHE: fakeKV().kv };
    const first = await (await post(ask('רבא'), env)).json();
    expect(first).toEqual({ info: { language: null, origin: null, root: null }, cached: false });
    const second = (await (await post(ask('רבא'), env)).json()) as { cached: boolean };
    expect(second.cached).toBe(true);
    expect(runLLM).toHaveBeenCalledTimes(1);
  });

  it('makes no call for a phrase or an abbreviation', async () => {
    const env = { CACHE: fakeKV().kv };
    for (const word of ['אמר ליה', 'קמ"ל', "וכו'"]) {
      const res = await post(ask(word), env);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ info: null, cached: false });
    }
    expect(runLLM).not.toHaveBeenCalled();
    expect(lexiconCalls).toEqual([]);
  });

  it('answers with no line, and saves nothing, when the model is paused', async () => {
    runLLM.mockRejectedValue(new BudgetPausedError('all', Date.now() + 1000, 'daily'));
    const { kv, store } = fakeKV();
    const res = await post(ask('מסתברא'), { CACHE: kv });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ info: null, cached: false });
    expect([...store.keys()].some((k) => k.startsWith('word-info:'))).toBe(false);
  });

  it('saves nothing when the reply is not the JSON asked for', async () => {
    runLLM.mockResolvedValue({ content: 'Aramaic, from סבר' });
    const { kv, store } = fakeKV();
    const res = await post(ask('מסתברא'), { CACHE: kv });
    expect(await res.json()).toEqual({ info: null, cached: false });
    expect([...store.keys()].some((k) => k.startsWith('word-info:'))).toBe(false);
  });

  it('does not call the model while the key is known to be capped', async () => {
    const { kv } = fakeKV();
    await kv.put('ai-down:v1', JSON.stringify({ reason: 'key-limit', at: Date.now() }));
    const res = await post(ask('מסתברא'), { CACHE: kv });
    expect(await res.json()).toEqual({ info: null, cached: false });
    expect(runLLM).not.toHaveBeenCalled();
  });

  it('refuses a page that does not exist, before any lookup', async () => {
    const env = { CACHE: fakeKV().kv };
    expect((await post({ word: 'מילה', tractate: 'Berakhot', page: '999a' }, env)).status).toBe(
      404,
    );
    expect((await post({ word: 'מילה', tractate: 'Nowhere', page: '2a' }, env)).status).toBe(404);
    expect(runLLM).not.toHaveBeenCalled();
    expect(lexiconCalls).toEqual([]);
  });

  it('keeps two places on a page apart when only the segment is given', async () => {
    runLLM.mockResolvedValue({ content: '{"language":"Aramaic","root":"סבר","kind":"word"}' });
    const { kv, store } = fakeKV();
    await post(ask('מסתברא', { segIdx: 3 }), { CACHE: kv });
    await post(ask('מסתברא', { segIdx: 9 }), { CACHE: kv });
    expect([...store.keys()].filter((k) => k.startsWith('word-info:')).sort()).toEqual([
      'word-info:v1:Berakhot:2a:מסתברא:seg3',
      'word-info:v1:Berakhot:2a:מסתברא:seg9',
    ]);
  });

  it('does not save a dictionary lookup that failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('slow down', { status: 429 })),
    );
    runLLM.mockResolvedValue({ content: '{"language":"Aramaic","root":"סבר","kind":"word"}' });
    const { kv, store } = fakeKV();
    const res = await post(ask('מסתברא'), { CACHE: kv });
    expect((await res.json()) as unknown).toMatchObject({ info: { root: 'סבר' } });
    expect([...store.keys()].some((k) => k.startsWith('lexicon-notes:'))).toBe(false);
  });

  it('refuses a malformed request', async () => {
    const env = { CACHE: fakeKV().kv };
    expect((await post('{not json', env)).status).toBe(400);
    expect((await post({ word: 'מילה' }, env)).status).toBe(400);
    expect((await post(ask('מילה', { hebrewBefore: 5 }), env)).status).toBe(400);
    expect((await post(ask('מילה', { corpus: 'yerushalmi' }), env)).status).toBe(400);
    expect(runLLM).not.toHaveBeenCalled();
  });
});
