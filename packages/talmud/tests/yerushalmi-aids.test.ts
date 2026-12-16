import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findPhrase, normalizeHebrewWords } from '../src/lib/yerushalmi-aids';
import type { YerushalmiDafPage } from '../src/lib/yerushalmi-daf';
import { isGenerationRequest } from '../src/worker/request-guards';
import type { Bindings } from '../src/worker/types';
import {
  checkArgument,
  checkSages,
  InvalidAidOutput,
  mainWords,
  plain,
  promptPassages,
  quotesPrintedText,
  registryMatch,
  standaloneHits,
  yerushalmiAidRoutes,
} from '../src/worker/yerushalmi-aids';
import { loadYerushalmiDaf, parseVilnaCatalog } from '../src/worker/yerushalmi-daf';

const { runLLM } = vi.hoisted(() => ({ runLLM: vi.fn() }));
vi.mock('@corpus/core/llm/llm', async (original) => ({
  ...(await original<typeof import('@corpus/core/llm/llm')>()),
  runLLM,
}));

// Page text comes only from the checked-in, unmodified Sefaria captures. The
// model is a test double: its replies below copy names from that real text.
function capture(name: string) {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/yerushalmi-daf/${name}.json`, import.meta.url), 'utf8'),
  );
}
function stubSefaria() {
  const fetcher = vi.fn(async (input: string) => {
    const url = decodeURIComponent(input);
    const file = url.includes('/raw/index/')
      ? 'index'
      : url.includes('Penei Moshe')
        ? 'penei-1a'
        : url.includes('Sirilio')
          ? 'sirilio-1a'
          : 'main-1a';
    return Response.json(capture(file));
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
async function page1a(): Promise<YerushalmiDafPage> {
  stubSefaria();
  return loadYerushalmiDaf(parseVilnaCatalog(capture('index')), '1a');
}
function cache() {
  const values = new Map<string, string>();
  const get = vi.fn(async (key: string) => values.get(key) ?? null);
  const put = vi.fn(async (key: string, value: string) => {
    values.set(key, value);
  });
  const del = vi.fn(async (key: string) => {
    values.delete(key);
  });
  return { values, get, put, binding: { get, put, delete: del } as unknown as KVNamespace };
}
function request(path: string, env: Partial<Bindings>) {
  return yerushalmiAidRoutes.request(`http://localhost${path}`, {}, env as Bindings);
}
const llmResult = (content: unknown) => ({
  content: JSON.stringify(content),
  reasoning_content: '',
  finish_reason: 'stop',
  usage: { prompt_tokens: 1000, completion_tokens: 100 },
  prompt_chars: 4000,
  elapsed_ms: 10,
  model: 'openrouter/deepseek/deepseek-v4.1-flash-1017',
  transport: 'openrouter-gateway',
  attempts: 1,
});

beforeEach(() => runLLM.mockReset());
afterEach(() => vi.unstubAllGlobals());

describe('Hebrew word matching', () => {
  it('ignores vowels, punctuation and quote styles', () => {
    expect(normalizeHebrewWords('דִּבְרֵי רִבִּי אֱלִיעֶזֶר.')).toEqual(['דברי', 'רבי', 'אליעזר']);
    expect(normalizeHebrewWords('ר׳ יוחנן')).toEqual(["ר'", 'יוחנן']);
    expect(normalizeHebrewWords('<b>על־פי</b>')).toEqual(['על', 'פי']);
  });
  it('allows an attached prefix on the first word only when asked', () => {
    const words = normalizeHebrewWords('וְלָא כְרִבִּי יוֹחָנָן דְּאָמַר');
    expect(findPhrase(words, 'רבי יוחנן')).toEqual([]);
    expect(findPhrase(words, 'רבי יוחנן', { prefix: true })).toEqual([1]);
    expect(findPhrase(words, 'רבי יוחנן דאמר רבי', { prefix: true })).toEqual([]);
  });
});

describe('checks on the model output', () => {
  it('keeps only names printed on the page and groups spellings', async () => {
    const words = mainWords(await page1a());
    const note = checkSages(
      {
        instances: [
          {
            excerpt: 'רבי אליעזר',
            fields: { name: 'Rabbi Eliezer', nameHe: 'רבי אליעזר', generation: 'tanna-2' },
          },
          {
            excerpt: 'רבן גמליאל',
            fields: { name: 'Rabban Gamliel', nameHe: 'רבן גמליאל', generation: 'tanna-2' },
          },
          // Named on page 1b, not on 1a.
          {
            excerpt: 'רבי יוסי',
            fields: { name: 'Rabbi Yose', nameHe: 'רבי יוסי', generation: 'amora-ey-4' },
          },
          {
            excerpt: 'רבי חייא',
            fields: { name: 'Rabbi Chiya', nameHe: 'רבי חייא', generation: 'not-a-generation' },
          },
        ],
      },
      words,
    );
    expect(note.dropped).toBe(1);
    expect(note.sages.map((s) => [s.name, s.generation, s.basis])).toEqual([
      ['Rabbi Eliezer', 'tanna-2', 'model'],
      ['Rabban Gamliel', 'tanna-2', 'model'],
      ['Rabbi Chiya', 'unknown', 'model'],
    ]);
  });
  it("shows the Hebrew as printed, not the model's spelling", async () => {
    const note = checkSages(
      {
        instances: [
          {
            excerpt: 'רבי אליעזר',
            fields: { name: 'Rabbi Eliezer', nameHe: 'רבי יוסי', generation: 'tanna-2' },
          },
        ],
      },
      mainWords(await page1a()),
    );
    expect(note.sages[0].nameHe).toBe('רבי אליעזר');
  });
  it('stores nothing when every name fails the check', async () => {
    const words = mainWords(await page1a());
    const only = (excerpt: string) => ({
      instances: [{ excerpt, fields: { name: 'X', nameHe: excerpt, generation: 'unknown' } }],
    });
    expect(() => checkSages(only('רבי יוסי'), words)).toThrow(InvalidAidOutput);
    // An empty list from the model is an answer, not a failure.
    expect(checkSages({ instances: [] }, words).sages).toEqual([]);
  });
  it("does not read part of a father's name as a sage of its own", () => {
    // Words as printed on Yerushalmi Berakhot 2a.
    const words = normalizeHebrewWords('אָמַר רִבִּי יוֹסֵי בֵּרִבִּי בּוּן וּבִלְחוֹד');
    expect(findPhrase(words, 'רבי בון', { prefix: true })).toEqual([3]);
    expect(standaloneHits(words, 'רבי בון')).toEqual([]);
    expect(standaloneHits(words, 'רבי יוסי ברבי בון')).toEqual([1]);
    expect(standaloneHits(normalizeHebrewWords('בר רבי חייא'), 'רבי חייא')).toEqual([]);
    // The start of a longer name with a father's name is not a second sage.
    expect(standaloneHits(words, 'רבי יוסי')).toEqual([]);
  });
  it('takes the registry generation only for a full name that matches one sage', () => {
    expect(registryMatch('רִבִּי יוֹסֵי בֵּרִבִּי בּוּן')?.generation).toBe('amora-ey-5');
    // A bare name is left to the model: the registry follows Bavli usage.
    expect(registryMatch('רבי יוסי')).toBeNull();
  });
  const section = (start: number, end: number) => ({
    startPassage: start,
    endPassage: end,
    title: 't',
    titleHe: 'כ',
    summary: 's',
    summaryHe: 'ס',
    voices: ['Mishnah'],
  });
  const argument = (sections: ReturnType<typeof section>[]) => ({
    summary: 's',
    summaryHe: 'ס',
    sections,
  });
  it('accepts sections that cover every passage once, in order', () => {
    const note = checkArgument(argument([section(0, 1), section(2, 2)]), 3);
    expect(note.sections.map((s) => [s.start, s.end])).toEqual([
      [0, 1],
      [2, 2],
    ]);
  });
  it.each([
    ['a gap', [section(0, 0), section(2, 2)]],
    ['an overlap', [section(0, 1), section(1, 2)]],
    ['a missing end', [section(0, 1)]],
    ['a reversed range', [section(0, 2), section(3, 1)]],
    ['no sections', []],
  ])('rejects %s', (_, sections) => {
    expect(() => checkArgument(argument(sections), 3)).toThrow(InvalidAidOutput);
  });
  it('rejects empty text', () => {
    const empty = { ...section(0, 2), summaryHe: ' ' };
    expect(() => checkArgument(argument([empty]), 3)).toThrow(InvalidAidOutput);
  });
});

describe('what the model sees', () => {
  it('marks a passage split across pages and drops notes on its unprinted part', async () => {
    const page = await page1a();
    expect(page.fragments.map((f) => Boolean(f.partial))).toEqual([false, true]);
    const { passages, commentaries } = promptPassages(page);
    expect(passages).toMatch(/^\[1\] \(part of this passage is on a neighboring page/m);
    const printed = normalizeHebrewWords(page.fragments[1].he);
    const splitNotes = page.commentaries.flatMap((c) =>
      c.fragments.filter((f) => f.sourceRef === page.fragments[1].ref),
    );
    const kept = splitNotes.filter((f) => quotesPrintedText(f.he, printed));
    // The real 1a notes include some on lines printed on 1b; those are left out.
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(splitNotes.length);
    expect(commentaries.split('\n').filter((line) => line.startsWith('[1]'))).toHaveLength(
      kept.length,
    );
  });
  it("leaves the translator's footnotes out of the text the model reads", () => {
    // Shape of the Guggenheimer English: an italic phrase inside a footnote.
    const html =
      'Rebbi Yose said<sup class="footnote-marker">5</sup><i class="footnote">A note on <i>Samuel</i> and the three stars.</i> it refers to villages.';
    expect(plain(html)).toBe('Rebbi Yose said it refers to villages.');
  });
  it('reads the quoted words at the start of a note', () => {
    const words = normalizeHebrewWords('תַּנִּי רִבִּי חִיָּיא מִשָּׁעָה');
    expect(quotesPrintedText("<b>תני רבי חייא וכו'.</b> פירוש", words)).toBe(true);
    expect(quotesPrintedText('<b>איתא חמי.</b> פירוש', words)).toBe(false);
    expect(quotesPrintedText('פירוש בלי ציטוט', words)).toBe(false);
  });
});

describe('staging-only trial route', () => {
  it.each(['production', undefined])('is hidden on %s before any read', async (APP_ENV) => {
    const kv = cache();
    const response = await request('/Berakhot/1a/sages', { APP_ENV, CACHE: kv.binding });
    expect(response.status).toBe(404);
    expect(kv.get).not.toHaveBeenCalled();
    expect(runLLM).not.toHaveBeenCalled();
  });
  it('never writes notes for a page outside the trial', async () => {
    const fetcher = stubSefaria();
    const kv = cache();
    const response = await request('/Berakhot/3a/sages', { APP_ENV: 'staging', CACHE: kv.binding });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_in_trial' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(runLLM).not.toHaveBeenCalled();
  });
  it('writes, checks and stores a note with its sources, then serves it without another call', async () => {
    stubSefaria();
    runLLM.mockResolvedValue(
      llmResult({
        instances: [
          {
            excerpt: 'רבי אליעזר',
            fields: { name: 'Rabbi Eliezer', nameHe: 'רבי אליעזר', generation: 'tanna-2' },
          },
        ],
      }),
    );
    const kv = cache();
    const env = { APP_ENV: 'staging', CACHE: kv.binding };
    const first = await request('/Berakhot/1a/sages', env);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      page: '1a',
      aid: 'sages',
      note: { sages: [{ name: 'Rabbi Eliezer', forms: ['רבי אליעזר'] }], dropped: 0 },
    });
    const [key, raw] = [...kv.values.entries()][0];
    expect(key).toBe('yer-aid:v1:sages:Berakhot:1a');
    const stored = JSON.parse(raw);
    expect(stored.provenance).toMatchObject({
      authority: 'ai',
      producerId: 'yerushalmi.sages',
      recipeHash: expect.any(String),
    });
    expect(stored.provenance.inputs.map((i: { sourceKey: string }) => i.sourceKey)).toEqual([
      expect.stringContaining('Jerusalem Talmud Berakhot 1:1:1-2'),
      'Penei Moshe · Piotrków, 1898-1900',
      'Sirilio · Jerusalem, 1934-1967',
    ]);
    expect(runLLM.mock.calls[0][1]).toMatchObject({
      tag: 'yerushalmi:sages',
      attribution: { producerId: 'yerushalmi.sages', page: '1a' },
    });
    const second = await request('/Berakhot/1a/sages', env);
    expect(second.status).toBe(200);
    expect(runLLM).toHaveBeenCalledTimes(1);
  });
  it('stores nothing when the sections do not cover the page', async () => {
    stubSefaria();
    runLLM.mockResolvedValue(
      llmResult({
        summary: 's',
        summaryHe: 'ס',
        sections: [
          {
            startPassage: 0,
            endPassage: 0,
            title: 't',
            titleHe: 'כ',
            summary: 's',
            summaryHe: 'ס',
            voices: [],
          },
        ],
      }),
    );
    const kv = cache();
    const response = await request('/Berakhot/1a/argument', {
      APP_ENV: 'staging',
      CACHE: kv.binding,
    });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'invalid_output' });
    expect([...kv.values.keys()]).toEqual([]);
  });
  it('waits instead of paying twice while another request writes the note', async () => {
    const fetcher = stubSefaria();
    const kv = cache();
    kv.values.set('yer-aid:v1:sages:Berakhot:1a:writing', '1');
    const response = await request('/Berakhot/1a/sages', { APP_ENV: 'staging', CACHE: kv.binding });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: 'writing' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(runLLM).not.toHaveBeenCalled();
  });
  it('shows a human correction saved while the note was being written', async () => {
    stubSefaria();
    const kv = cache();
    const human = {
      parsed: { sages: [], dropped: 0 },
      model: 'human',
      provenance: {
        authority: 'human',
        producerId: 'yerushalmi.sages',
        inputs: [],
        createdAt: 'x',
      },
    };
    runLLM.mockImplementation(async () => {
      kv.values.set('yer-aid:v1:sages:Berakhot:1a', JSON.stringify(human));
      return llmResult({
        instances: [
          {
            excerpt: 'רבי אליעזר',
            fields: { name: 'Rabbi Eliezer', nameHe: 'רבי אליעזר', generation: 'tanna-2' },
          },
        ],
      });
    });
    const response = await request('/Berakhot/1a/sages', { APP_ENV: 'staging', CACHE: kv.binding });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ model: 'human', note: { sages: [] } });
    expect(JSON.parse(kv.values.get('yer-aid:v1:sages:Berakhot:1a') ?? '')).toMatchObject({
      model: 'human',
    });
  });
  it('counts a note read against the generation rate limit', () => {
    expect(isGenerationRequest('GET', 'https://x.dev/api/yerushalmi-aids/Berakhot/1a/sages')).toBe(
      true,
    );
    expect(isGenerationRequest('HEAD', 'https://x.dev/api/yerushalmi-aids/Berakhot/1a/sages')).toBe(
      true,
    );
    expect(isGenerationRequest('GET', 'https://x.dev/api/yerushalmi-daf/Berakhot/1a')).toBe(false);
  });
  it('rejects unknown notes and tractates without reading storage', async () => {
    const kv = cache();
    for (const path of ['/Berakhot/1a/rishonim', '/Shabbat/1a/sages', '/Berakhot/01a/sages']) {
      expect((await request(path, { APP_ENV: 'staging', CACHE: kv.binding })).status).toBe(404);
    }
    expect(kv.get).not.toHaveBeenCalled();
  });
});
