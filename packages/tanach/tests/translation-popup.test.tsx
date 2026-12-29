import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App';

vi.hoisted(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve() },
  });
});

describe('Tanach tap-to-translate and word/clause/verse breakdown popup', () => {
  let dispose: (() => void) | undefined;
  let requests: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        const url = String(input);
        requests.push(url);
        if (url === '/api/chapter/Genesis/12') {
          return Promise.resolve(
            Response.json({
              book: 'Genesis',
              chapter: 12,
              ref: 'Genesis 12',
              heRef: 'בראשית י״ב',
              verses: [
                {
                  n: 1,
                  he: 'וַיֹּ֤אמֶר יְהוָה֙ אֶל־אַבְרָ֔ם לֶךְ־לְךָ֛ מֵאַרְצְךָ֥ וּמִמּוֹלַדְתְּךָ֖ וּמִבֵּ֣ית אָבִ֑יךָ אֶל־הָאָ֖רֶץ אֲשֶׁ֥ר אַרְאֶֽךָּ׃',
                  en: 'The LORD said to Abram, Go forth from your native land.',
                },
              ],
              next: 'Genesis 13',
              prev: 'Genesis 11',
            }),
          );
        }
        if (url.startsWith('/api/events/')) return Promise.resolve(Response.json({ sections: [] }));
        if (url.startsWith('/api/sources-index/')) {
          return Promise.resolve(Response.json({ verses: [] }));
        }
        if (url.startsWith('/api/parsha?')) {
          return Promise.resolve(new Response(null, { status: 404 }));
        }
        if (url.startsWith('/api/translate-detail?')) {
          const params = new URL(url, 'https://tanach.dev').searchParams;
          const q = params.get('q') ?? '';
          if (q.includes(' ')) {
            return Promise.resolve(
              Response.json({
                q,
                lang: 'en',
                breakdown: {
                  kind: 'phrase',
                  translation: 'The LORD said to Abram: go forth from your land.',
                  words: [
                    { he: 'וַיֹּאמֶר', gloss: 'and He said', root: 'אמר' },
                    { he: 'מֵאַרְצְךָ', gloss: 'from your land', root: 'ארץ' },
                  ],
                },
              }),
            );
          }
          return Promise.resolve(
            Response.json({
              q,
              lang: 'en',
              breakdown: {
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
                  { he: 'יֹּ', role: 'prefix', gloss: 'he' },
                  { he: 'אמר', role: 'root', gloss: 'say' },
                ],
              },
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    localStorage.clear();
    document.body.replaceChildren();
    vi.clearAllTimers();
    vi.useRealTimers();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const open = async (search = '') => {
    dispose = render(
      () => <App routeBook="Genesis" routeChapter="12" routeSearch={search} />,
      document.body,
    );
    await vi.advanceTimersByTimeAsync(0);
  };
  const click = async (selector: string) => {
    document.querySelector<HTMLElement>(selector)?.click();
    flush();
    await vi.advanceTimersByTimeAsync(0);
  };

  it('shows the translation beside each verse, and hides it for good in one tap', async () => {
    await open();
    expect(document.querySelector('.passage-tr')?.textContent).toContain('Go forth');
    await click('.translation-toggle');
    expect(document.querySelector('.passage')).toBeNull();
    expect(document.querySelector('.scroll-para .vtext')).not.toBeNull();
    expect(localStorage.getItem('tanach:translation')).toBe('off');

    dispose?.();
    document.body.replaceChildren();
    await open();
    expect(document.querySelector('.passage')).toBeNull();
    await click('.translation-toggle');
    expect(document.querySelector('.passage')).not.toBeNull();
  });

  it('gives a Hebrew reader the text alone, with no switch', async () => {
    await open('?lang=he');
    expect(document.querySelector('.scroll-para .vtext')).not.toBeNull();
    expect(document.querySelector('.translation-toggle')).toBeNull();
  });

  it('shows the whole verse without asking the AI, and offers its commentary', async () => {
    await open();
    await click('.translation-toggle');
    await click('.tw[data-wi="0"]');
    // The verse is there under the word, whatever the word's own answer does.
    expect(document.querySelector('.xlate-verse-line')?.textContent).toContain('Go forth');
    const asked = requests.filter((u) => u.startsWith('/api/translate-detail?')).length;
    await click('.xlate-scopes button:last-child');
    expect(document.querySelector('.xlate-pop')?.textContent).toContain('Go forth');
    expect(requests.filter((u) => u.startsWith('/api/translate-detail?'))).toHaveLength(asked);

    await click('.verse-sources button[data-kind="rishonim"]');
    expect(document.querySelector('.xlate-pop')).toBeNull();
    expect(requests).toContain('/api/commentary/Genesis/12/1');
  });

  it('opens the same box from the translation itself', async () => {
    await open();
    await click('.tr-verse');
    expect(document.querySelector('.xlate-pop .verse-sources')).not.toBeNull();
    expect(requests.some((u) => u.startsWith('/api/translate-detail?'))).toBe(false);
  });

  it('tapping a word opens the shoresh breakdown and switches cleanly to Half-verse and back', async () => {
    dispose = render(
      () => <App routeBook="Genesis" routeChapter="12" routeSearch="" />,
      document.body,
    );
    await vi.advanceTimersByTimeAsync(0);

    const firstWord = document.querySelector<HTMLElement>('.tw[data-wi="0"]');
    expect(firstWord).not.toBeNull();
    firstWord?.click();
    flush();
    await vi.advanceTimersByTimeAsync(0);

    const pop = document.querySelector('.xlate-pop');
    expect(pop).not.toBeNull();
    expect(pop?.textContent).toContain('and He said');
    expect(pop?.textContent).toContain('אמר');
    expect(pop?.textContent).toContain('Verb · Qal');
    expect(pop?.querySelectorAll('.xlate-part')).toHaveLength(3);
    expect(pop?.querySelectorAll('.xlate-root-ch').length).toBeGreaterThan(0);

    // Scope switcher offers Word, Half-verse, and Verse.
    const scopeButtons = Array.from(
      pop?.querySelectorAll<HTMLButtonElement>('.xlate-scopes button') ?? [],
    );
    expect(scopeButtons.map((b) => b.textContent?.trim())).toEqual(['Word', 'Half-verse', 'Verse']);

    // Switch to Half-verse -> renders phrase translation + word-by-word list.
    scopeButtons[1].click();
    flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(pop?.textContent).toContain('The LORD said to Abram: go forth from your land.');
    const wordRows = pop?.querySelectorAll<HTMLButtonElement>('.xlate-word-row');
    expect(wordRows?.length).toBe(2);

    // Click a word in the word-by-word list -> drills into single-word breakdown, with Back button.
    wordRows?.[1].click();
    flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(pop?.querySelector('.xlate-back')).not.toBeNull();
    expect(requests.some((u) => u.includes(encodeURIComponent('מֵאַרְצְךָ')))).toBe(true);
  });
});
