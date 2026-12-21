import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout, Router } from '../src/client/router';
import calendar from './fixtures/weekly-parsha.json';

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
