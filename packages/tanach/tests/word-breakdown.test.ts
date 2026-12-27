import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractVerseScopes } from '../src/lib/verseScope';
import {
  breakdownFromModel,
  markRootLetters,
  rootFitsWord,
  wordBreakdownEligible,
} from '../src/lib/wordBreakdown';
import { markInteractiveVerseHtml } from '../src/lib/wordLens';

vi.mock('@corpus/core/llm/llm', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@corpus/core/llm/llm')>();
  return {
    ...mod,
    runLLM: vi.fn(async () => {
      throw new Error('runLLM must not be called');
    }),
  };
});

import { runLLM } from '@corpus/core/llm/llm';
import { app } from '../src/worker/index';

const runLLMMock = vi.mocked(runLLM);

function mockKV(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    get: async (k: string) => map.get(k) ?? null,
    put: async (k: string, v: string) => {
      map.set(k, v);
    },
    delete: async (k: string) => {
      map.delete(k);
    },
  };
}

function makeExec() {
  const tasks: Promise<unknown>[] = [];
  return {
    tasks,
    waitUntil: (p: Promise<unknown>) => {
      tasks.push(p);
    },
    passThroughOnException: () => {},
  };
}

async function getJson(path: string, kv: ReturnType<typeof mockKV>) {
  const exec = makeExec();
  const res = await app.request(
    path,
    {},
    { CACHE: kv, ASSETS: { fetch: async () => new Response('') } } as never,
    exec as never,
  );
  const body = await res.json();
  await Promise.all(exec.tasks);
  return { status: res.status, body };
}

describe('Biblical Hebrew root matching and highlighting', () => {
  it('accepts strong, weak, hollow, and initial-nun roots that fit the word', () => {
    expect(rootFitsWord('אמר', 'וַיֹּאמֶר')).toBe(true);
    expect(rootFitsWord('ראש', 'בְּרֵאשִׁית')).toBe(true);
    expect(rootFitsWord('הלך', 'לֶךְ')).toBe(true);
    expect(rootFitsWord('נכה', 'וַיַּךְ')).toBe(true);
    expect(rootFitsWord('נצל', 'לְהַצִּילָם')).toBe(true);
    expect(rootFitsWord('שוב', 'וַיָּשָׁב')).toBe(true);
    expect(rootFitsWord('ברא', 'בָּרָא')).toBe(true);
    expect(rootFitsWord('לקח', 'וַיִּקַּח')).toBe(true);
    expect(rootFitsWord('לקח', 'קַח')).toBe(true);
    expect(rootFitsWord('נתן', 'תֵּת')).toBe(true);
  });

  it('rejects roots whose consonant skeleton cannot fit the word', () => {
    expect(rootFitsWord('כתב', 'בְּרֵאשִׁית')).toBe(false);
    expect(rootFitsWord('שמר', 'וַיֹּאמֶר')).toBe(false);
    expect(rootFitsWord('אב', 'אב')).toBe(false);
  });

  it('highlights root letters inside a vocalized word while preserving nikud', () => {
    const runs = markRootLetters('בְּרֵאשִׁית', 'ראש');
    expect(runs.map((r) => r.text).join('')).toBe('בְּרֵאשִׁית');
    const rootText = runs
      .filter((r) => r.root)
      .map((r) => r.text)
      .join('');
    expect(rootText).toContain('ר');
    expect(rootText).toContain('א');
    expect(rootText).toContain('ש');
    const nonRoot = runs
      .filter((r) => !r.root)
      .map((r) => r.text)
      .join('');
    expect(nonRoot).toContain('ב');
    expect(nonRoot).toContain('ת');
  });

  it('distinguishes single eligible words from phrases', () => {
    expect(wordBreakdownEligible('וַיֹּאמֶר')).toBe(true);
    expect(wordBreakdownEligible('לֶךְ־לְךָ')).toBe(false);
    expect(wordBreakdownEligible('בְּרֵאשִׁית בָּרָא אֱלֹהִים')).toBe(false);
  });
});

describe('breakdownFromModel validation', () => {
  it('validates single-word shoresh, morphemes, lemma, and grammar', () => {
    const out = breakdownFromModel(
      JSON.stringify({
        translation: 'and He said',
        root: 'אמר',
        root_meaning: 'to say, speak',
        lemma: 'אָמַר',
        grammar: 'Verb · Qal · past (vav-conversive) · 3rd masc. sing.',
        language: 'Hebrew',
        origin: null,
        origin_word: null,
        kind: 'word',
        parts: [
          { he: 'וַ', role: 'prefix', gloss: 'and' },
          { he: 'יֹּ', role: 'prefix', gloss: 'he (3ms)' },
          { he: 'אמר', role: 'root', gloss: 'say' },
        ],
      }),
      'וַיֹּאמֶר',
      true,
    );
    expect(out).toEqual({
      kind: 'word',
      translation: 'and He said',
      root: 'אמר',
      rootMeaning: 'to say, speak',
      lemma: 'אָמַר',
      grammar: 'Verb · Qal · past (vav-conversive) · 3rd masc. sing.',
      language: 'hebrew',
      origin: null,
      parts: [
        { he: 'וַ', role: 'prefix', gloss: 'and' },
        { he: 'יֹּ', role: 'prefix', gloss: 'he (3ms)' },
        { he: 'אמר', role: 'root', gloss: 'say' },
      ],
    });
  });

  it('drops a hallucinated root and its root_meaning while keeping the translation', () => {
    const out = breakdownFromModel(
      JSON.stringify({
        translation: 'in the beginning',
        root: 'כתב',
        root_meaning: 'to write',
        lemma: 'רֵאשִׁית',
        grammar: 'Noun · fem. sing.',
        language: 'Hebrew',
        origin: null,
        kind: 'word',
        parts: [
          { he: 'בְּ', role: 'prefix', gloss: 'in' },
          { he: 'כתב', role: 'root', gloss: 'write' },
        ],
      }),
      'בְּרֵאשִׁית',
      true,
    );
    expect(out?.kind).toBe('word');
    if (out?.kind === 'word') {
      expect(out.root).toBeNull();
      expect(out.rootMeaning).toBeNull();
      expect(out.parts).toEqual([{ he: 'בְּ', role: 'prefix', gloss: 'in' }]);
    }
  });

  it('validates each word root independently in a multi-word phrase breakdown', () => {
    const out = breakdownFromModel(
      JSON.stringify({
        translation: 'In the beginning God created',
        words: [
          { he: 'בְּרֵאשִׁית', gloss: 'in the beginning', root: 'ראש' },
          { he: 'בָּרָא', gloss: 'created', root: 'כתב' },
        ],
      }),
      'בְּרֵאשִׁית בָּרָא',
      false,
    );
    expect(out).toEqual({
      kind: 'phrase',
      translation: 'In the beginning God created',
      words: [
        { he: 'בְּרֵאשִׁית', gloss: 'in the beginning', root: 'ראש' },
        { he: 'בָּרָא', gloss: 'created', root: null },
      ],
    });
  });
});

describe('verse scope extraction and interactive word wrapping', () => {
  const GEN_12_1 = 'וַיֹּ֤אמֶר יְהוָה֙ אֶל־אַבְרָ֔ם לֶךְ־לְךָ֛ מֵאַרְצְךָ֥ וּמִמּוֹלַדְתְּךָ֖ וּמִבֵּ֣ית אָבִ֑יךָ אֶל־הָאָ֖רֶץ אֲשֶׁ֥ר אַרְאֶֽךָּ׃';

  it('splits a verse at etnachta into exact half-verse clauses', () => {
    const firstHalf = extractVerseScopes(GEN_12_1, 0);
    expect(firstHalf?.word).toBe('וַיֹּ֤אמֶר');
    expect(firstHalf?.clause).toContain('וַיֹּ֤אמֶר');
    expect(firstHalf?.clause).toContain('אָבִ֑יךָ');
    expect(firstHalf?.clause).not.toContain('אַרְאֶֽךָּ');
    expect(firstHalf?.verse).toContain('אַרְאֶֽךָּ');

    const secondHalf = extractVerseScopes(GEN_12_1, 13);
    expect(secondHalf?.word).toBe('אַרְאֶֽךָּ');
    expect(secondHalf?.clause).toContain('הָאָ֖רֶץ');
    expect(secondHalf?.clause).not.toContain('וַיֹּ֤אמֶר');
  });

  it('wraps ordinary words in .tw[data-wi] while keeping rare words in .rw[data-wi]', () => {
    const out = markInteractiveVerseHtml(GEN_12_1, [['וממולדתך', 1, '4138', 1]]);
    expect(out).toContain('class="tw" data-wi="0"');
    expect(out).toContain('class="rw" data-wi="7" data-lemma="4138"');
  });
});

describe('GET /api/translate-detail', () => {
  beforeEach(() => {
    runLLMMock.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json([
          {
            headword: 'אָמַר',
            parent_lexicon: 'BDB Dictionary',
            content: { senses: [{ definition: 'to say, speak, utter' }] },
          },
        ]),
      ),
    );
  });

  it('returns a validated single-word breakdown grounded in Sefaria chapter and lexicon, cached per verse context', async () => {
    const kv = mockKV({
      'chapter:v1:Genesis:12': JSON.stringify({
        verses: [{ n: 1, he: 'וַיֹּאמֶר יְהוָה אֶל־אַבְרָם', en: 'The LORD said to Abram' }],
      }),
    });
    runLLMMock.mockResolvedValueOnce({
      content: JSON.stringify({
        translation: 'and He said',
        root: 'אמר',
        root_meaning: 'to say',
        lemma: 'אָמַר',
        grammar: 'Verb · Qal · past (vav-conversive) · 3rd masc. sing.',
        language: 'Hebrew',
        origin: null,
        kind: 'word',
        parts: [
          { he: 'וַ', role: 'prefix', gloss: 'and' },
          { he: 'אמר', role: 'root', gloss: 'say' },
        ],
      }),
      reasoning_content: '',
      finish_reason: 'stop',
      usage: { prompt_tokens: 200, completion_tokens: 80 },
      prompt_chars: 900,
      elapsed_ms: 40,
      model: 'openrouter/deepseek/deepseek-v4.1-flash-1214',
      transport: 'openrouter-gateway',
      attempts: 1,
    });

    const first = await getJson(
      `/api/translate-detail?q=${encodeURIComponent('וַיֹּאמֶר')}&book=Genesis&chapter=12&verse=1&lang=en`,
      kv,
    );
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      q: 'וַיֹּאמֶר',
      lang: 'en',
      breakdown: {
        kind: 'word',
        translation: 'and He said',
        root: 'אמר',
        rootMeaning: 'to say',
      },
    });
    const prompt = runLLMMock.mock.calls[0][1].messages[1].content;
    expect(prompt).toContain('The LORD said to Abram');
    expect(prompt).toContain('BDB Dictionary');

    // Second request hits KV without touching the LLM.
    runLLMMock.mockImplementation(async () => {
      throw new Error('should hit cache');
    });
    const second = await getJson(
      `/api/translate-detail?q=${encodeURIComponent('וַיֹּאמֶר')}&book=Genesis&chapter=12&verse=1&lang=en`,
      kv,
    );
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ cached: true, breakdown: { root: 'אמר' } });
  });

  it('supports multi-word verse translation up to 500 chars and rejects oversized input', async () => {
    const kv = mockKV();
    runLLMMock.mockResolvedValueOnce({
      content: JSON.stringify({
        translation: 'Au commencement, Dieu créa le ciel et la terre.',
        words: [
          { he: 'בְּרֵאשִׁית', gloss: 'au commencement', root: 'ראש' },
          { he: 'בָּרָא', gloss: 'créa', root: 'ברא' },
        ],
      }),
      reasoning_content: '',
      finish_reason: 'stop',
      usage: { prompt_tokens: 180, completion_tokens: 90 },
      prompt_chars: 700,
      elapsed_ms: 45,
      model: 'openrouter/deepseek/deepseek-v4.1-flash-1214',
      transport: 'openrouter-gateway',
      attempts: 1,
    });

    const res = await getJson(
      `/api/translate-detail?q=${encodeURIComponent('בְּרֵאשִׁית בָּרָא אֱלֹהִים')}&lang=fr`,
      kv,
    );
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      lang: 'fr',
      breakdown: {
        kind: 'phrase',
        translation: 'Au commencement, Dieu créa le ciel et la terre.',
      },
    });

    const tooLong = await getJson(`/api/translate-detail?q=${'א'.repeat(501)}`, kv);
    expect(tooLong.status).toBe(400);

    const nonHebrew = await getJson('/api/translate-detail?q=hello', kv);
    expect(nonHebrew.status).toBe(400);
  });
});
