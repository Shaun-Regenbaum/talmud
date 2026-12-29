import { beforeEach, describe, expect, it, vi } from 'vitest';

const { runLLM } = vi.hoisted(() => ({ runLLM: vi.fn() }));
vi.mock('@corpus/core/llm/llm', () => ({ runLLM }));

import type { TanachEnv } from '../src/worker/run-ports';
import { detailKey, verseWords, warmVerseWords } from '../src/worker/translate-detail';

const VERSE = 'וַיֹּ֤אמֶר יְהוָה֙ אֶל־אַבְרָ֔ם לֶךְ־לְךָ֛ מֵאַרְצְךָ֥ וַיֹּ֤אמֶר׃';

let saved: Map<string, string>;
let env: TanachEnv;
let writes: Promise<unknown>[];
const waitUntil = (p: Promise<unknown>) => void writes.push(p);

beforeEach(() => {
  saved = new Map();
  writes = [];
  env = {
    CACHE: {
      get: async (key: string) => saved.get(key) ?? null,
      put: async (key: string, value: string) => void saved.set(key, value),
    },
  } as unknown as TanachEnv;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  runLLM.mockReset().mockResolvedValue({
    content: JSON.stringify({ translation: 'a word', kind: 'word', parts: [] }),
    usage: { prompt_tokens: 1, completion_tokens: 1 },
    model: 'test',
  });
});

const verse = { book: 'Genesis', chapter: 12, verse: 1, he: VERSE, lang: 'en' as const };

describe('preparing a verse’s words before they are tapped', () => {
  it('lists each different word once', () => {
    expect(verseWords(VERSE)).toHaveLength(6);
  });

  it('saves every word where a tap will look for it, on the cheapest host', async () => {
    const result = await warmVerseWords(env, waitUntil, verse);
    await Promise.all(writes);
    expect(result).toEqual({ ready: 6, made: 6, total: 6 });
    const tapped = { q: verseWords(VERSE)[0], lang: 'en' as const, book: 'Genesis' };
    expect(saved.has(await detailKey({ ...tapped, chapter: '12', verse: 1 }))).toBe(true);
    expect(runLLM.mock.calls.every(([, call]) => call.provider === undefined)).toBe(true);
  });

  it('pays for nothing twice, and stops at the limit it was given', async () => {
    expect((await warmVerseWords(env, waitUntil, verse, { maxNew: 4 })).ready).toBe(4);
    await Promise.all(writes);
    expect(await warmVerseWords(env, waitUntil, verse)).toMatchObject({ ready: 6, made: 2 });
    await Promise.all(writes);
    expect((await warmVerseWords(env, waitUntil, verse)).made).toBe(0);
  });

  it('passes on a paused AI, so the weekly job can stop', async () => {
    runLLM.mockRejectedValue(new Error('OpenRouter HTTP 402 insufficient credits'));
    await expect(warmVerseWords(env, waitUntil, verse)).rejects.toThrow('402');
  });
});
