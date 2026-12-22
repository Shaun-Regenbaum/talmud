import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyForMark } from '../src/worker/cache-keys';
import { CODE_MARKS } from '../src/worker/code-marks';
import worker from '../src/worker/index';
import type { Bindings, JobMessage } from '../src/worker/types';

// Warming a page queues one job per note. Production refuses to write the
// suggested questions, so queueing them there only fills the error log: it was
// 183 of the last 200 recorded failures on 2026-12-22.

const moves = CODE_MARKS.find((m) => m.id === 'argument-move');
if (!moves) throw new Error('expected the argument-move mark in CODE_MARKS');

const savedMoves = JSON.stringify({
  content: '',
  parsed: { instances: [{ startSegIdx: 0, endSegIdx: 1, fields: { title: 'Opening question' } }] },
  parse_error: null,
  model: 'openrouter/test/model',
  transport: 'openrouter-gateway',
  attempts: 1,
  usage: null,
  elapsed_ms: 1,
  prompt_chars: 1,
  resolved: { system_prompt: '', user_prompt: '' },
  cache_hit: false,
});

async function warmedNotes(appEnv?: string): Promise<string[]> {
  const store = new Map([[keyForMark(moves!, 'Berakhot', '8a', 'en'), savedMoves]]);
  const sent: JobMessage[] = [];
  const env = {
    APP_ENV: appEnv,
    CACHE: {
      get: async (k: string) => store.get(k) ?? null,
      put: async (k: string, v: string) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
      list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      getWithMetadata: async () => ({ value: null, metadata: null }),
    },
    ENRICHMENT_QUEUE: { send: async (m: JobMessage) => void sent.push(m) },
  } as unknown as Bindings;
  const job: JobMessage = {
    runId: 'warm-deep:test',
    warm_deep: true,
    // Only the notes on argument moves, so no other mark has to be generated.
    rewarm_only: ['argument-move.synthesis', 'argument-move.suggested-questions'],
    tractate: 'Berakhot',
    page: '8a',
  };
  const batch = { messages: [{ body: job, ack: () => {}, retry: () => {} }] };
  await worker.queue(batch as unknown as MessageBatch<JobMessage>, env, {
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as unknown as ExecutionContext);
  return sent.map((m) => m.enrichment_id ?? '');
}

describe('warming a page', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('no network in this test');
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('does not queue suggested questions on production', async () => {
    expect(await warmedNotes()).toEqual(['argument-move.synthesis']);
  });

  it('queues them where they are allowed', async () => {
    expect(await warmedNotes('local')).toEqual([
      'argument-move.synthesis',
      'argument-move.suggested-questions',
    ]);
  });
});
