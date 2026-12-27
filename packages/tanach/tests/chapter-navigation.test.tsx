import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout, Router } from '../src/client/router';
import midChapter from './fixtures/weekly-parsha-midchapter.json';

vi.hoisted(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve() },
  });
});

describe('chapter navigation and verse deep links', () => {
  let dispose: (() => void) | undefined;
  let requests: string[];
  let scrolledTo: (string | undefined)[];

  beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    scrolledTo = [];
    window.history.replaceState(null, '', '/');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Element.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolledTo.push(this.dataset.vn);
    };
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.clearAllTimers();
    vi.useRealTimers();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mount(address: string) {
    window.history.replaceState(null, '', address);
    dispose = render(() => <Router>{(props) => <Layout {...props} />}</Router>, document.body);
  }

  it('jumps directly to a typed chapter number on Enter', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        const url = String(input);
        requests.push(url);
        if (url === '/api/chapter/Psalms/1') {
          return Promise.resolve(
            Response.json({
              ...midChapter.chapter,
              book: 'Psalms',
              chapter: 1,
              ref: 'Psalms 1',
              next: 'Psalms 2',
              prev: null,
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );

    mount('/chapter/Psalms/1');
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toContain('/api/chapter/Psalms/1');

    const input = document.querySelector<HTMLInputElement>('input[aria-label="Chapter"]');
    expect(input).not.toBeNull();
    if (!input) return;
    input.value = '119';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    flush();

    expect(window.location.pathname).toBe('/chapter/Psalms/119');
    expect(requests).toContain('/api/chapter/Psalms/119');
  });

  it('crosses from the last chapter of a book (next: null) into chapter 1 of the next book', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        const url = String(input);
        requests.push(url);
        if (url === '/api/chapter/Genesis/50') {
          return Promise.resolve(
            Response.json({
              ...midChapter.chapter,
              book: 'Genesis',
              chapter: 50,
              ref: 'Genesis 50',
              // Sefaria returns next: null at the end of a book.
              next: null,
              prev: 'Genesis 49',
            }),
          );
        }
        if (url === '/api/chapter/Exodus/1') {
          return Promise.resolve(
            Response.json({
              ...midChapter.chapter,
              book: 'Exodus',
              chapter: 1,
              ref: 'Exodus 1',
              next: 'Exodus 2',
              prev: null,
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );

    mount('/chapter/Genesis/50');
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector('.vtext')).not.toBeNull();

    const nextBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Next chapter"]');
    expect(nextBtn?.disabled).toBe(false);
    nextBtn?.click();
    flush();

    expect(window.location.pathname).toBe('/chapter/Exodus/1');
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toContain('/api/chapter/Exodus/1');
  });

  it('disables Next on the final chapter of Tanach (II Chronicles 36)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        const url = String(input);
        requests.push(url);
        if (url === '/api/chapter/II%20Chronicles/36') {
          return Promise.resolve(
            Response.json({
              ...midChapter.chapter,
              book: 'II Chronicles',
              chapter: 36,
              ref: 'II Chronicles 36',
              next: null,
              prev: 'II Chronicles 35',
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );

    mount('/chapter/II_Chronicles/36');
    await vi.advanceTimersByTimeAsync(0);

    const nextBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Next chapter"]');
    expect(nextBtn?.disabled).toBe(true);
  });

  it('scrolls to and highlights a ?v= verse from a mid-chapter parsha redirect', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        const url = String(input);
        requests.push(url);
        if (url === `/api/chapter/${midChapter.chapter.book}/${midChapter.chapter.chapter}`) {
          return Promise.resolve(Response.json(midChapter.chapter));
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );

    const start = midChapter.parsha.startVerse;
    mount(`/chapter/${midChapter.chapter.book}/${midChapter.chapter.chapter}?v=${start}`);
    await vi.advanceTimersByTimeAsync(200);
    const highlighted = [...document.querySelectorAll<HTMLElement>('.vtext.hl')].map(
      (e) => e.dataset.vn,
    );
    expect(highlighted).toContain(String(start));
    expect(scrolledTo).toContain(String(start));
  });

  it('does not fetch Genesis word files while waiting for the weekly parsha on "/"', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        requests.push(String(input));
        return new Promise<Response>(() => {});
      }),
    );

    mount('/');
    flush();

    expect(requests.some((u) => u.startsWith('/words/'))).toBe(false);
    expect(requests.some((u) => u.startsWith('/api/chapter/'))).toBe(false);
  });
});
