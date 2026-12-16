import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { parse } from 'node-html-parser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyForTranslate } from '../src/worker/cache-keys';
import { registerTranslateRoutes } from '../src/worker/routes/translate';
import type { Bindings } from '../src/worker/types';

const { runLLM, lookupGloss, bavliSegments, bavliPage, recordTelemetry } = vi.hoisted(() => ({
  runLLM: vi.fn(),
  lookupGloss: vi.fn(),
  bavliSegments: vi.fn(),
  bavliPage: vi.fn(),
  recordTelemetry: vi.fn(),
}));
vi.mock('@corpus/core/llm/llm', () => ({ runLLM }));
vi.mock('../src/worker/word-glosses', () => ({ lookupGloss }));
vi.mock('../src/worker/source-cache', () => ({
  getSefariaSegmentsCached: bavliSegments,
  getSefariaPageCached: bavliPage,
}));
vi.mock('../src/worker/telemetry', () => ({ recordTelemetry }));

// Source text is taken only from the checked-in Sefaria captures. The transport
// and model are test doubles; no invented study text or translation is used.
const main = JSON.parse(
  readFileSync(new URL('./fixtures/yerushalmi-daf/main-1-11.json', import.meta.url), 'utf8'),
);
const penei = JSON.parse(
  readFileSync(new URL('./fixtures/yerushalmi-daf/penei-1-11.json', import.meta.url), 'utf8'),
);
const mareh = JSON.parse(
  readFileSync(new URL('./fixtures/yerushalmi-daf/mareh-1-11.json', import.meta.url), 'utf8'),
);
const sirilio = JSON.parse(
  readFileSync(new URL('./fixtures/yerushalmi-daf/sirilio-1-11.json', import.meta.url), 'utf8'),
);
const ref = 'Jerusalem Talmud Berakhot 1:1:1';
const source = { ...main, ref, he: main.he[0], text: main.text[0] };
const cleanEnglish = parse(source.text);
for (const note of cleanEnglish.querySelectorAll('sup, .footnote')) note.remove();
const translation = cleanEnglish.textContent.split(' ').slice(0, 8).join(' ');
const word = parse(source.he).textContent.trim().split(/\s+/).slice(0, 4).join(' ');
const request = { corpus: 'yerushalmi', sourceRef: ref, tractate: 'Berakhot', page: '1a', word };
const app = new Hono<{ Bindings: Bindings }>();
registerTranslateRoutes(app);

function cache() {
  const values = new Map<string, string>();
  const get = vi.fn(async (key: string) => values.get(key) ?? null);
  const put = vi.fn(async (key: string, value: string) => {
    values.set(key, value);
  });
  return { values, get, put, binding: { get, put } as unknown as KVNamespace };
}
function post(body: unknown = request, env: Partial<Bindings> = { APP_ENV: 'staging' }) {
  return app.request(
    'http://localhost/api/translate',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
    env,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  runLLM.mockResolvedValue({ content: translation });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(source)),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Yerushalmi word and phrase translation', () => {
  it.each(['production', undefined] as const)(
    'blocks %s even on localhost before all lookups',
    async (APP_ENV) => {
      const kv = cache();
      const response = await post(request, { APP_ENV, CACHE: kv.binding });
      expect(response.status).toBe(404);
      expect(kv.get).not.toHaveBeenCalled();
      expect(kv.put).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect(runLLM).not.toHaveBeenCalled();
      expect(lookupGloss).not.toHaveBeenCalled();
    },
  );

  it.each([
    { sourceRef: 'https://example.com/' },
    { sourceRef: `${ref}?redirect=1` },
    { sourceRef: 'Jerusalem Talmud Berakhot 1:1' },
    { sourceRef: `${ref}-2` },
    { sourceRef: 'Penei Moshe on Jerusalem Talmud Berakhot 1:1:1' },
    { sourceRef: null },
    { word: 3 },
    { word: 'x'.repeat(4001) },
    { tractate: 'Shabbat' },
    { page: '../2a' },
    { corpus: 'other' },
  ])('rejects invalid request %j without I/O', async (change) => {
    const kv = cache();
    expect(
      (await post({ ...request, ...change }, { APP_ENV: 'staging', CACHE: kv.binding })).status,
    ).toBe(400);
    expect(kv.get).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(runLLM).not.toHaveBeenCalled();
  });

  it('bounds the request body', async () => {
    expect((await post({ ...request, hebrewBefore: ' '.repeat(33 * 1024) })).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['en', 'he', 'fr', 'es'] as const)(
    'uses source context and separate keys in %s',
    async (lang) => {
      const kv = cache();
      const response = await post({ ...request, lang }, { APP_ENV: 'local', CACHE: kv.binding });
      expect(response.status).toBe(200);
      expect(fetch).toHaveBeenCalledTimes(1);
      const [url, options] = vi.mocked(fetch).mock.calls[0];
      expect(new URL(String(url)).origin).toBe('https://www.sefaria.org');
      expect(decodeURIComponent(new URL(String(url)).pathname)).toContain(ref);
      expect(options?.redirect).toBe('manual');
      const call = runLLM.mock.calls[0][1];
      expect(call.messages[0].content).toContain('Palestinian Jewish Aramaic');
      expect(call.messages[1].content).toContain(
        cleanEnglish.textContent.replace(/\s+/g, ' ').trim(),
      );
      const footnote = parse(source.text).querySelector('.footnote')?.textContent;
      expect(footnote).toBeTruthy();
      expect(call.messages[1].content).not.toContain(footnote);
      expect(call.attribution).toMatchObject({ tractate: 'Jerusalem Talmud Berakhot', lang });
      expect(recordTelemetry.mock.calls.at(-1)?.[1].tractate).toBe('Jerusalem Talmud Berakhot');
      const digest = new Uint8Array(
        await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(JSON.stringify([ref, '1a', word, ['', ''], lang])),
        ),
      );
      const key = `translate-yerushalmi:v1:${Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')}`;
      expect(kv.values.get(key)).toBe(translation);
      expect(key).not.toBe(keyForTranslate('Berakhot', '1a', word, '', lang));
      expect(lookupGloss).not.toHaveBeenCalled();
      expect(bavliSegments).not.toHaveBeenCalled();
      expect(bavliPage).not.toHaveBeenCalled();
      expect(
        (await post({ ...request, lang }, { APP_ENV: 'staging', CACHE: kv.binding })).status,
      ).toBe(200);
      expect(runLLM).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['Penei Moshe', penei, 'Piotrków, 1898-1900'],
    ['Mareh HaPanim', mareh, 'Piotrków, 1898-1900'],
    ['Sirilio', sirilio, 'Jerusalem, 1934-1967'],
  ])('uses %s Hebrew without substituting main English', async (title, fixture, edition) => {
    const sourceRef = `${title} on Jerusalem Talmud Berakhot 1:1:1:1`;
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ ...fixture, ref: sourceRef, he: fixture.he[0][0], text: [] }),
    );
    expect((await post({ ...request, sourceRef })).status).toBe(200);
    expect(new URL(String(vi.mocked(fetch).mock.calls[0][0])).searchParams.get('vhe')).toBe(
      edition,
    );
    const prompt = runLLM.mock.calls[0][1].messages[1].content;
    expect(prompt).toContain(parse(fixture.he[0][0]).textContent);
    expect(prompt).toContain('No English translation is available');
    expect(prompt).not.toContain(cleanEnglish.textContent);
    expect(bavliPage).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('uses generation rather than reviewed Bavli glosses for a single word', async () => {
    const singleWord = word.split(/\s+/)[1];
    expect((await post({ ...request, word: singleWord })).status).toBe(200);
    expect(runLLM.mock.calls[0][1].max_tokens).toBe(30);
    expect(lookupGloss).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the existing Bavli cache key and skips the new source fetch', async () => {
    const kv = cache();
    const key = keyForTranslate('Berakhot', '1a', word, '', 'en');
    kv.values.set(key, translation);
    const response = await post({ word, tractate: 'Berakhot', page: '1a' }, { CACHE: kv.binding });
    expect(await response.json()).toEqual({ translation, cached: true });
    expect(kv.get).toHaveBeenCalledWith(key);
    expect(lookupGloss).toHaveBeenCalledWith(word, 'en');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('separates the same word at different source refs', async () => {
    const kv = cache();
    await post(request, { APP_ENV: 'staging', CACHE: kv.binding });
    const nextRef = 'Jerusalem Talmud Berakhot 1:1:2';
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ ...main, ref: nextRef, he: main.he[1], text: main.text[1] }),
    );
    await post({ ...request, sourceRef: nextRef }, { APP_ENV: 'staging', CACHE: kv.binding });
    expect(runLLM).toHaveBeenCalledTimes(2);
    expect(
      [...kv.values.keys()].filter((key) => key.startsWith('translate-yerushalmi:')),
    ).toHaveLength(2);
  });

  it.each(['he-title', 'en-title', 'he-language', 'en-language', 'missing-versions'])(
    'rejects main source metadata mismatch: %s',
    async (failure) => {
      const altered = structuredClone(source);
      if (failure === 'he-title') altered.heVersionTitle = 'Mechon-Mamre';
      if (failure === 'en-title') altered.versionTitle = 'Sefaria Community Translation';
      if (failure === 'missing-versions') altered.versions = [];
      if (failure.endsWith('-language')) {
        const title = failure === 'he-language' ? main.heVersionTitle : main.versionTitle;
        for (const version of altered.versions) {
          if (version.versionTitle === title) version.actualLanguage = 'fr';
        }
      }
      vi.mocked(fetch).mockResolvedValue(Response.json(altered));
      expect((await post()).status).toBe(503);
      expect(runLLM).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['Penei Moshe', penei],
    ['Mareh HaPanim', mareh],
    ['Sirilio', sirilio],
  ])('rejects an alternate %s edition', async (title, fixture) => {
    const sourceRef = `${title} on Jerusalem Talmud Berakhot 1:1:1:1`;
    vi.mocked(fetch).mockResolvedValue(
      Response.json({
        ...fixture,
        ref: sourceRef,
        he: fixture.he[0][0],
        text: [],
        heVersionTitle: main.heVersionTitle,
      }),
    );
    expect((await post({ ...request, sourceRef })).status).toBe(503);
    expect(runLLM).not.toHaveBeenCalled();
  });

  it('cannot read Yerushalmi cache entries through forged Bavli fields', async () => {
    const kv = cache();
    await post(request, { APP_ENV: 'staging', CACHE: kv.binding });
    kv.get.mockClear();
    bavliSegments.mockResolvedValue(null);
    bavliPage.mockResolvedValue(null);
    await post(
      { tractate: 'Jerusalem Talmud Berakhot', page: '1a', word: `${word}:source:${ref}` },
      { CACHE: kv.binding },
    );
    expect(kv.get.mock.calls.every(([key]) => !key.startsWith('translate-yerushalmi:'))).toBe(true);
    expect(runLLM).toHaveBeenCalledTimes(2);
  });

  it.each(['redirect', 'oversized', 'wrong-ref', 'missing-he'])(
    'refuses %s sources before generation',
    async (failure) => {
      const response =
        failure === 'redirect'
          ? new Response(null, { status: 302, headers: { location: 'https://example.com' } })
          : failure === 'oversized'
            ? new Response(' '.repeat(512 * 1024 + 1))
            : Response.json({
                ...source,
                ...(failure === 'wrong-ref' ? { ref: 'Berakhot 2a' } : { he: '' }),
              });
      vi.mocked(fetch).mockResolvedValue(response);
      expect((await post()).status).toBe(503);
      expect(runLLM).not.toHaveBeenCalled();
      expect(bavliPage).not.toHaveBeenCalled();
    },
  );

  it('aborts a stalled source request', async () => {
    vi.useFakeTimers();
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    vi.mocked(fetch).mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          markStarted();
        }),
    );
    const response = post();
    // Web Crypto runs outside fake timers. Wait until hashing has finished.
    await started;
    await vi.advanceTimersByTimeAsync(12_001);
    expect((await response).status).toBe(503);
    expect(runLLM).not.toHaveBeenCalled();
  });
});
