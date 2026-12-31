import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout, Router } from '../src/client/router';
import { BOOKS } from '../src/lib/books';
import { NACH_YOMI_CYCLE, nachYomi } from '../src/lib/nachYomi';
import calendar from './fixtures/weekly-parsha.json';
import midChapter from './fixtures/weekly-parsha-midchapter.json';

vi.hoisted(() => {
  // jsdom has no font loading API; these tests only use the navigation controls.
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve() },
  });
  // Nor can it measure text or scroll to it, which showing a highlighted verse asks for.
  Element.prototype.scrollIntoView = () => {};
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
});

/** The chapter for a calendar day, asked at noon in the machine's own time zone. */
const on = (year: number, month: number, day: number) => {
  const { book, chapter } = nachYomi(new Date(year, month - 1, day, 12));
  return `${book} ${chapter}`;
};

describe('nachYomi', () => {
  it('covers every book of the Prophets and Writings, in order, in 742 days', () => {
    const books = [...new Set(NACH_YOMI_CYCLE.map((d) => d.book))];
    expect(books).toEqual(BOOKS.filter((b) => b.section !== 'Torah').map((b) => b.name));
    expect(NACH_YOMI_CYCLE).toHaveLength(742);
  });

  // Dates from the Orthodox Union's calendar for the 2026-2028 cycle.
  it('follows the published schedule', () => {
    expect(on(2026, 2, 12)).toBe('Joshua 1');
    expect(on(2026, 12, 31)).toBe('Hosea 10');
    expect(on(2027, 2, 26)).toBe('Malachi 3');
    expect(on(2027, 2, 27)).toBe('Psalms 1');
    expect(on(2028, 2, 23)).toBe('II Chronicles 36');
  });

  it('starts again at Joshua 1 the day after the cycle ends', () => {
    expect(on(2028, 2, 24)).toBe('Joshua 1');
    // The first cycle, nine before this one, and the day before this one began.
    expect(on(2007, 11, 1)).toBe('Joshua 1');
    expect(on(2026, 2, 11)).toBe('II Chronicles 36');
  });

  it('changes at midnight on the reader’s own clock', () => {
    const at = (h: number, m: number) => nachYomi(new Date(2026, 11, 31, h, m));
    expect(at(0, 0)).toEqual({ book: 'Hosea', chapter: 10 });
    expect(at(23, 59)).toEqual({ book: 'Hosea', chapter: 10 });
    expect(at(24, 0)).toEqual({ book: 'Hosea', chapter: 11 });
  });
});

describe('the Nach Yomi button', () => {
  let dispose: (() => void) | undefined;
  let requests: string[];
  let replyTo: Map<string, (response: Response) => void>;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 31, 12) });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    requests = [];
    replyTo = new Map();
    // A request waits until a test answers it with reply().
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        requests.push(String(input));
        return new Promise<Response>((resolve) => {
          replyTo.set(String(input).split('?')[0], resolve);
        });
      }),
    );
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mount(address: string) {
    window.history.replaceState(null, '', address);
    dispose = render(() => <Router>{(props) => <Layout {...props} />}</Router>, document.body);
  }

  async function reply(path: string, body: unknown) {
    const resolve = replyTo.get(path);
    if (!resolve) throw new Error(`No request to ${path}`);
    resolve(Response.json(body));
    await vi.advanceTimersByTimeAsync(100);
  }

  function click(title: string) {
    const button = document.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
    if (!button) throw new Error(`No button titled ${title}`);
    button.click();
    flush();
  }

  it('opens today’s chapter', () => {
    mount('/chapter/Genesis/1');
    click("Jump to today's Nach Yomi");
    expect(window.location.pathname).toBe('/chapter/Hosea/10');
    expect(requests).toContain('/api/chapter/Hosea/10');
  });

  it('opens the new day’s chapter on a page left open overnight', () => {
    mount('/chapter/Genesis/1');
    vi.setSystemTime(new Date(2027, 0, 1, 7));
    click("Jump to today's Nach Yomi");
    expect(window.location.pathname).toBe('/chapter/Hosea/11');
  });

  it('keeps today’s chapter when the weekly portion arrives after the click', async () => {
    mount('/?lang=he');
    click('מעבר לנ״ך היומי של היום');
    await reply('/api/parsha', calendar.response);
    expect(window.location.pathname).toBe('/chapter/Hosea/10');
    expect(window.location.search).toContain('lang=he');
    expect(requests.filter((url) => url.startsWith('/api/chapter/'))).toEqual([
      '/api/chapter/Hosea/10',
    ]);
  });

  it('clears a highlighted verse when today’s chapter is already open', async () => {
    mount('/chapter/Hosea/10?v=2');
    // Real verses from the saved chapter, under today's address.
    await reply('/api/chapter/Hosea/10', { ...midChapter.chapter, book: 'Hosea', chapter: 10 });
    expect(document.querySelectorAll('.vtext.hl').length).toBeGreaterThan(0);
    click("Jump to today's Nach Yomi");
    await vi.advanceTimersByTimeAsync(100);
    expect(document.querySelectorAll('.vtext').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.vtext.hl')).toHaveLength(0);
    expect(window.location.pathname).toBe('/chapter/Hosea/10');
  });

  it('leaves the tour’s address alone', () => {
    mount('/tutorial');
    click("Jump to today's Nach Yomi");
    expect(requests).toContain('/api/chapter/Hosea/10');
    expect(window.location.pathname).toBe('/tutorial');
  });
});
