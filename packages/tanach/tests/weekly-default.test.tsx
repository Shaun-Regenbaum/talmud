import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout, Router } from '../src/client/router';
import calendar from './fixtures/weekly-parsha.json';
import midChapter from './fixtures/weekly-parsha-midchapter.json';

vi.hoisted(() => {
  // jsdom has no font loading API; these tests only use the navigation controls.
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve() },
  });
});

let dispose: (() => void) | undefined;
let requests: string[];
let calendarSignal: AbortSignal | null | undefined;
let resolveCalendar: (response: Response) => void;
let rejectCalendar: (error: Error) => void;

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  requests = [];
  calendarSignal = undefined;
  // Control when requests finish. The only response data is the captured calendar fixture.
  const pendingCalendar = new Promise<Response>((resolve, reject) => {
    resolveCalendar = resolve;
    rejectCalendar = reject;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input, init) => {
      const url = String(input);
      requests.push(url);
      if (url.startsWith('/api/parsha?')) {
        calendarSignal = init?.signal;
        calendarSignal?.addEventListener('abort', () =>
          rejectCalendar(new DOMException('Calendar request aborted', 'AbortError')),
        );
        return pendingCalendar;
      }
      return new Promise<Response>(() => {});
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

function mount(address = '/') {
  window.history.replaceState(null, '', address);
  dispose = render(() => <Router>{(props) => <Layout {...props} />}</Router>, document.body);
}

async function finishCalendar() {
  resolveCalendar(Response.json(calendar.response));
  await vi.advanceTimersByTimeAsync(0);
}

function selectBook(book: string) {
  const select = document.querySelector('select[aria-label="Book"]') as HTMLSelectElement | null;
  if (!select) throw new Error('Book selector missing');
  select.value = book;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function nextChapter() {
  const next = document.querySelector<HTMLButtonElement>('button[aria-label="Next chapter"]');
  if (!next) throw new Error('Next chapter button missing');
  next.click();
}

const choices = [
  { name: 'book', choose: () => selectBook('Exodus'), book: 'Exodus', chapter: 1 },
  { name: 'chapter', choose: nextChapter, book: 'Genesis', chapter: 2 },
  { name: 'current book', choose: () => selectBook('Genesis'), book: 'Genesis', chapter: 1 },
  {
    name: 'browser history',
    choose: () => {
      window.history.replaceState(null, '', '/chapter/Exodus/3');
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    book: 'Exodus',
    chapter: 3,
  },
];

describe('weekly reading default', () => {
  it('opens the weekly portion when the reader has not chosen a passage', async () => {
    mount();
    expect(requests.some((url) => url.startsWith('/api/chapter/'))).toBe(false);
    const length = window.history.length;
    await finishCalendar();
    expect(requests).toContain(
      `/api/chapter/${calendar.response.book}/${calendar.response.chapter}`,
    );
    // The address names the portion, in place of the bare visit.
    expect(window.location.pathname).toBe(
      `/chapter/${calendar.response.book}/${calendar.response.chapter}`,
    );
    expect(window.history.length).toBe(length);
  });

  it.each(choices)(
    'loads a $name choice while the calendar is pending',
    ({ choose, book, chapter }) => {
      mount();
      choose();
      // Solid 2 applies the choice when its batch flushes, not inside the click.
      flush();
      expect(requests.filter((url) => url.startsWith('/api/chapter/'))).toEqual([
        `/api/chapter/${book}/${chapter}`,
      ]);
    },
  );

  it.each(choices)(
    'keeps a $name choice after the calendar replies',
    async ({ choose, book, chapter }) => {
      mount();
      choose();
      await finishCalendar();
      expect(window.location.pathname).toBe(`/chapter/${book}/${chapter}`);
      expect(requests.filter((url) => url.startsWith('/api/chapter/'))).toEqual([
        `/api/chapter/${book}/${chapter}`,
      ]);
    },
  );

  it('preserves an explicit book and chapter', async () => {
    mount('/chapter/Exodus/3');
    expect(requests).toContain('/api/chapter/Exodus/3');
    await finishCalendar();
    expect(window.location.pathname).toBe('/chapter/Exodus/3');
  });

  it('reads a book name with spaces from the address', () => {
    mount('/chapter/I_Samuel/3?lang=he');
    expect(requests).toContain('/api/chapter/I%20Samuel/3');
  });

  it('corrects an address that names no real chapter', async () => {
    mount('/chapter/Exodus/zero');
    await vi.advanceTimersByTimeAsync(0);
    expect(window.location.pathname).toBe('/chapter/Exodus/1');
    expect(requests).toContain('/api/chapter/Exodus/1');
  });

  it('adds a history entry for each chapter, so Back returns to the last one', async () => {
    mount('/chapter/Exodus/3');
    await finishCalendar();
    const length = window.history.length;
    nextChapter();
    await vi.advanceTimersByTimeAsync(0);
    expect(window.location.pathname).toBe('/chapter/Exodus/4');
    expect(window.history.length).toBe(length + 1);
    window.history.back();
    await vi.waitFor(() => expect(window.location.pathname).toBe('/chapter/Exodus/3'));
    await vi.advanceTimersByTimeAsync(0);
    expect(requests.filter((url) => url.startsWith('/api/chapter/'))).toEqual([
      '/api/chapter/Exodus/3',
      '/api/chapter/Exodus/4',
      '/api/chapter/Exodus/3',
    ]);
  });

  it('falls back to Genesis 1 when the calendar fails', async () => {
    mount();
    rejectCalendar(new TypeError('Network request failed'));
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toContain('/api/chapter/Genesis/1');
  });

  it('aborts a stalled calendar after five seconds and loads Genesis 1', async () => {
    mount();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(requests.some((url) => url.startsWith('/api/chapter/'))).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(calendarSignal?.aborted).toBe(true);
    expect(requests).toContain('/api/chapter/Genesis/1');
  });

  it('keeps the deadline until the calendar response body finishes', async () => {
    mount();
    const body = new ReadableStream({
      start(controller) {
        calendarSignal?.addEventListener('abort', () =>
          controller.error(new DOMException('Calendar request aborted', 'AbortError')),
        );
      },
    });
    resolveCalendar(new Response(body));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(calendarSignal?.aborted).toBe(true);
    expect(requests).toContain('/api/chapter/Genesis/1');
  });
});

describe('a portion that starts partway through a chapter', () => {
  const start = midChapter.parsha.startVerse;
  let scrolledTo: (string | undefined)[];

  beforeEach(() => {
    scrolledTo = [];
    // jsdom has no layout, so the highlight has no boxes to draw.
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    // Nor scrolling; note which verse the reader asks for.
    Element.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolledTo.push(this.dataset.vn);
    };
    const calendarFetch = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input, init) => {
        const chapter = [midChapter.chapter, midChapter.nextChapter].find(
          (c) => String(input) === `/api/chapter/${c.book}/${c.chapter}`,
        );
        return chapter ? Promise.resolve(Response.json(chapter)) : calendarFetch(input, init);
      }),
    );
  });
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
  });

  const highlighted = () =>
    [...document.querySelectorAll<HTMLElement>('.vtext.hl')].map((e) => e.dataset.vn);

  it('opens at the verse where the portion starts and highlights it for a while', async () => {
    mount();
    resolveCalendar(Response.json(midChapter.parsha));
    await vi.advanceTimersByTimeAsync(200);
    expect(scrolledTo.at(-1)).toBe(String(start));
    expect(new Set(highlighted())).toEqual(new Set([String(start)]));
    await vi.advanceTimersByTimeAsync(7_000);
    expect(highlighted()).toEqual([]);
  });

  it('keeps a second jump whose chapter loads after the first one has ended', async () => {
    mount();
    resolveCalendar(Response.json(midChapter.parsha));
    await vi.advanceTimersByTimeAsync(5_000);
    nextChapter();
    await vi.advanceTimersByTimeAsync(100);
    expect(highlighted()).toEqual([]);
    // Back to the portion on a slow connection: the first jump's six seconds
    // run out before the chapter arrives.
    const quickFetch = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        if (String(input).startsWith('/api/chapter/'))
          await new Promise((done) => setTimeout(done, 3_000));
        return quickFetch(input, init);
      }),
    );
    scrolledTo = [];
    const weekly = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === midChapter.parsha.name,
    );
    if (!weekly) throw new Error('Weekly portion button missing');
    weekly.click();
    await vi.advanceTimersByTimeAsync(3_500);
    expect(scrolledTo.at(-1)).toBe(String(start));
    expect(new Set(highlighted())).toEqual(new Set([String(start)]));
  });

  it('leaves a chapter the reader chose at its top', async () => {
    mount(`/chapter/${midChapter.parsha.book}/${midChapter.parsha.chapter}`);
    resolveCalendar(Response.json(midChapter.parsha));
    await vi.advanceTimersByTimeAsync(200);
    expect(document.querySelector('.vtext')).not.toBeNull();
    expect(scrolledTo).toEqual([]);
    expect(highlighted()).toEqual([]);
  });
});
