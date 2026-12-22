import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@corpus/core/llm/llm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@corpus/core/llm/llm')>()),
  runLLM: vi.fn(),
}));

import { runLLM } from '@corpus/core/llm/llm';
import { keyForGemara, keyForMark } from '../src/worker/cache-keys';
import { CODE_MARKS } from '../src/worker/code-marks';
import worker from '../src/worker/index';
import type { Bindings, JobMessage } from '../src/worker/types';

// Argument moves are written one section at a time and joined. One unreadable
// section used to fail the whole page, and the AI gateway kept handing the same
// broken section back for a week.

const runLLMMock = vi.mocked(runLLM);
const argument = CODE_MARKS.find((m) => m.id === 'argument');
if (!argument) throw new Error('expected the argument mark in CODE_MARKS');

const reply = (content: string) =>
  ({
    content,
    reasoning_content: '',
    finish_reason: 'stop',
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.001 },
    prompt_chars: 1,
    elapsed_ms: 1,
    model: 'openrouter/test/model',
    transport: 'openrouter-gateway',
    attempts: 1,
  }) as Awaited<ReturnType<typeof runLLM>>;

async function writeMoves(): Promise<{ status?: string; error?: string }> {
  const sections = [
    { startSegIdx: 0, endSegIdx: 0, fields: { title: 'First' } },
    { startSegIdx: 1, endSegIdx: 1, fields: { title: 'Second' } },
  ];
  const store = new Map<string, string>([
    [
      keyForMark(argument!, 'Berakhot', '8a', 'en'),
      JSON.stringify({ ...reply(''), parsed: { instances: sections }, parse_error: null }),
    ],
    [
      keyForGemara('Berakhot', '8a'),
      JSON.stringify({
        tractate: 'Berakhot',
        page: '8a',
        hebrew: 'אמר רבא אמר אביי',
        english: '',
        segments_he: ['אמר רבא', 'אמר אביי'],
        segments_en: ['Rava said', 'Abaye said'],
      }),
    ],
  ]);
  const env = {
    CACHE: {
      get: async (k: string) => store.get(k) ?? null,
      put: async (k: string, v: string) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
      list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      getWithMetadata: async () => ({ value: null, metadata: null }),
    },
  } as unknown as Bindings;
  const body: JobMessage = {
    runId: 'moves',
    mark_id: 'argument-move',
    tractate: 'Berakhot',
    page: '8a',
  };
  await worker.queue(
    {
      messages: [{ body, ack: () => {}, retry: () => {} }],
    } as unknown as MessageBatch<JobMessage>,
    env,
    { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext,
  );
  return JSON.parse(store.get('job:moves') ?? '{}');
}

beforeEach(() => {
  runLLMMock.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('no network in this test');
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('argument moves with an unreadable section', () => {
  it('asks for that section again, past the gateway cache, and keeps the page', async () => {
    runLLMMock
      .mockResolvedValueOnce(reply('{"instances": [cut off'))
      .mockResolvedValue(reply('{"instances":[]}'));
    expect((await writeMoves()).status).toBe('ok');
    const skips = runLLMMock.mock.calls.map(([, opts]) => opts.bypass_cache ?? false);
    expect(skips).toEqual([false, false, true]);
  });

  it('still fails the page when the second answer is broken too', async () => {
    runLLMMock.mockResolvedValue(reply('{"instances": [cut off'));
    const out = await writeMoves();
    expect(out.status).toBe('error');
    expect(out.error).toContain('section JSON parse failed');
    expect(runLLMMock).toHaveBeenCalledTimes(4);
  });
});
