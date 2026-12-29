import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@corpus/core/llm/llm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@corpus/core/llm/llm')>()),
  runLLM: vi.fn(),
}));

import { runLLM } from '@corpus/core/llm/llm';
import { englishFields, readsAsEnglish } from '../src/lib/noteLanguage';
import { app } from '../src/worker/index';

const ENGLISH =
  'Look at the first sign: Moses throws down his staff and it becomes a snake, and he recoils from it.';
const RUSSIAN =
  'Посмотрите на первый знак: Моше бросает посох, и тот становится змеем, и Моше бежит от него прочь.';
const ITALIAN =
  'Guardate il primo segno: Mosè getta a terra il bastone, che diventa un serpente, e lui fugge via.';

describe('telling English from the reader’s language', () => {
  it('knows each language from English', () => {
    expect(readsAsEnglish(ENGLISH, 'ru')).toBe(true);
    expect(readsAsEnglish(RUSSIAN, 'ru')).toBe(false);
    expect(readsAsEnglish(ENGLISH, 'it')).toBe(true);
    expect(readsAsEnglish(ITALIAN, 'it')).toBe(false);
    expect(
      readsAsEnglish('Dios le dice a Moisés que vuelva a Egipto y que hable con el faraón.', 'es'),
    ).toBe(false);
    expect(
      readsAsEnglish(
        'Dieu dit à Moïse de retourner en Égypte et de parler au Pharaon pour le peuple.',
        'fr',
      ),
    ).toBe(false);
  });

  it('does not judge a title, or Hebrew and quotations inside a note', () => {
    expect(readsAsEnglish('The rod that becomes a snake', 'ru')).toBe(false);
    const quoting = `${ITALIAN} (In English: the rod that is in his hand was the sign of the LORD)`;
    expect(readsAsEnglish(quoting, 'it')).toBe(false);
  });

  it('looks at the reader’s fields only, inside lists too', () => {
    expect(englishFields({ en: ENGLISH, he: 'משה', note: ENGLISH }, 'ru')).toEqual(['en']);
    expect(englishFields({ flow: [{ summaryEn: RUSSIAN }, { summaryEn: ENGLISH }] }, 'ru')).toEqual(
      ['flow.1.summaryEn'],
    );
  });
});

describe('a note in the wrong language is never kept', () => {
  const llm = vi.mocked(runLLM);
  let saved: Map<string, string>;
  const KEY = 'tidbit:v2:Exodus:4:ru';
  const answer = (en: string) =>
    ({
      content: JSON.stringify({
        flavor: 'image',
        titleEn: 'x',
        titleHe: 'מטה',
        en,
        he: 'ראו את האות הראשון',
        textConfidence: 'high',
        readingConfidence: 'medium',
      }),
      reasoning_content: '',
      finish_reason: 'stop',
      usage: { prompt_tokens: 1, completion_tokens: 1 },
      prompt_chars: 1,
      elapsed_ms: 1,
      model: 'openrouter/deepseek/deepseek-chat-v3-0324',
      transport: 'openrouter-gateway',
      attempts: 1,
    }) as never;

  const open = async (lang: string) => {
    const tasks: Promise<unknown>[] = [];
    const env = {
      CACHE: {
        get: async (key: string) => saved.get(key) ?? null,
        put: async (key: string, value: string) => void saved.set(key, value),
        delete: async (key: string) => void saved.delete(key),
      },
      ASSETS: { fetch: async () => new Response('') },
    } as never;
    const res = await app.request(`/api/tidbit/Exodus/4?lang=${lang}`, {}, env, {
      waitUntil: (p: Promise<unknown>) => void tasks.push(p),
      passThroughOnException: () => {},
    } as never);
    const body = (await res.json()) as { en?: string };
    await Promise.all(tasks);
    return { status: res.status, body };
  };

  beforeEach(() => {
    saved = new Map();
    llm.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ ref: 'Exodus 4', he: ['ויען משה'], text: ['Moses spoke'] }),
      ),
    );
  });

  it('is written again, past the remembered answer, until it is right', async () => {
    llm.mockResolvedValueOnce(answer(ENGLISH)).mockResolvedValueOnce(answer(RUSSIAN));
    expect((await open('ru')).body.en).toBe(RUSSIAN);
    expect(llm.mock.calls.map(([, call]) => call.bypass_cache)).toEqual([false, true]);
    expect(saved.get(KEY)).toContain('Моше');
  });

  it('is an error after three tries, with nothing saved', async () => {
    llm.mockResolvedValue(answer(ENGLISH));
    expect((await open('ru')).status).toBe(502);
    expect(llm).toHaveBeenCalledTimes(3);
    expect(saved.has(KEY)).toBe(false);
  });

  it('is replaced when an older one was already saved', async () => {
    saved.set(KEY, JSON.stringify({ en: ENGLISH, he: 'ראו' }));
    llm.mockResolvedValueOnce(answer(RUSSIAN));
    expect((await open('ru')).body.en).toBe(RUSSIAN);
    expect((await open('ru')).body.en).toBe(RUSSIAN);
    expect(llm).toHaveBeenCalledTimes(1);
  });

  it('leaves English readers alone, and says the language last to the writer', async () => {
    llm.mockResolvedValue(answer(ENGLISH));
    expect((await open('en')).body.en).toBe(ENGLISH);
    llm.mockResolvedValue(answer(ITALIAN));
    await open('it');
    const asked = (call: number) => llm.mock.calls[call][1].messages.at(-1)?.content ?? '';
    expect(asked(0)).not.toContain('Italian');
    expect(asked(1)).toMatch(/in Italian\. None of them may be in English\.$/);
  });
});
