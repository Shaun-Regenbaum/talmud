import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App';
import { verseIconPosition } from '../src/client/verseIconAnchor';
import midChapter from './fixtures/weekly-parsha-midchapter.json';

vi.hoisted(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve() },
  });
});

describe('verseIconPosition', () => {
  const main = { left: 0, right: 1440, top: 100, width: 1440, height: 600 };
  const band = { left: 270, right: 1170, top: 140, width: 900, height: 420 };

  it('keeps a column-wrapping verse in the column where it starts', () => {
    // Verse starts at the bottom of the right column (x ~ 820, y = 500) and
    // wraps to the top of the left column (x ~ 300, y = 140). Its full bounding
    // box spans both columns with midpoint < 720, which used to place the icon
    // on the left margin at y = 500 (floating in empty space).
    const pos = verseIconPosition({
      main,
      band,
      vnum: { left: 820, right: 832, top: 502, width: 12, height: 14 },
      clientRects: [
        { left: 760, right: 832, top: 500, width: 72, height: 24 },
        { left: 270, right: 690, top: 140, width: 420, height: 24 },
      ],
      fallback: { left: 270, right: 832, top: 140, width: 562, height: 384 },
      iconSize: 14,
      iconGap: 4,
    });
    expect(pos).toEqual({
      side: 'right',
      x: 1170 + 4 + 7,
      y: 500 - 100 + 12,
    });
  });

  it('places a left-column verse on the left margin', () => {
    const pos = verseIconPosition({
      main,
      band,
      vnum: { left: 660, right: 672, top: 202, width: 12, height: 14 },
      clientRects: [{ left: 270, right: 672, top: 200, width: 402, height: 24 }],
      fallback: { left: 270, right: 672, top: 200, width: 402, height: 24 },
      iconSize: 14,
      iconGap: 4,
    });
    expect(pos).toEqual({
      side: 'left',
      x: 270 - 14 - 4 + 7,
      y: 200 - 100 + 12,
    });
  });

  it('omits icons when the margin cannot fit them', () => {
    const narrowMain = { left: 0, right: 390, top: 0, width: 390, height: 600 };
    const narrowBand = { left: 10, right: 380, top: 20, width: 370, height: 400 };
    const pos = verseIconPosition({
      main: narrowMain,
      band: narrowBand,
      vnum: { left: 300, right: 312, top: 40, width: 12, height: 14 },
      clientRects: [{ left: 20, right: 312, top: 38, width: 292, height: 24 }],
      fallback: { left: 20, right: 312, top: 38, width: 292, height: 24 },
      iconSize: 14,
      iconGap: 4,
    });
    expect(pos).toBeNull();
  });
});

describe('reader drawer layout and verse source tabs', () => {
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
        if (url === `/api/chapter/${midChapter.chapter.book}/${midChapter.chapter.chapter}`) {
          return Promise.resolve(Response.json(midChapter.chapter));
        }
        if (url.startsWith('/api/events/')) {
          return Promise.resolve(Response.json({ sections: [] }));
        }
        if (url.startsWith('/api/sources-index/')) {
          return Promise.resolve(Response.json({ verses: [] }));
        }
        if (url.startsWith('/api/parsha?')) {
          return Promise.resolve(Response.json(midChapter.parsha));
        }
        if (url.startsWith('/api/commentary/')) {
          return Promise.resolve(
            Response.json({
              book: midChapter.chapter.book,
              chapter: midChapter.chapter.chapter,
              verse: 1,
              commentaries: [],
            }),
          );
        }
        if (url.startsWith('/api/gemara/') || url.startsWith('/api/midrash/')) {
          return Promise.resolve(Response.json({ count: 0, passages: [] }));
        }
        if (url.startsWith('/api/source-question/')) {
          return Promise.resolve(new Response(null, { status: 404 }));
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );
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

  it('toggles has-drawer and lets readers switch between Commentary, Talmud, and Midrash inside the verse drawer', async () => {
    dispose = render(
      () => (
        <App
          routeBook={midChapter.chapter.book}
          routeChapter={String(midChapter.chapter.chapter)}
          routeSearch=""
        />
      ),
      document.body,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector('.vnum')).not.toBeNull();

    const appEl = document.querySelector('.app');
    expect(appEl?.classList.contains('has-drawer')).toBe(false);

    // Inspect lives inside the More menu rather than as a top-level header button.
    const utilities = document.querySelector('.ui-reader-utilities');
    const directUtilityButtons = Array.from(utilities?.children ?? []).filter(
      (el) => el.tagName === 'BUTTON',
    );
    expect(directUtilityButtons.map((b) => b.textContent?.trim())).not.toContain('Inspect');
    const menuButtons = Array.from(document.querySelectorAll('.ui-toolbar-menu-items button')).map(
      (b) => b.textContent?.trim(),
    );
    expect(menuButtons).toContain('Inspect');

    // Open verse 1 commentary drawer.
    (document.querySelector('.vnum') as HTMLElement).click();
    flush();
    expect(appEl?.classList.contains('has-drawer')).toBe(true);

    const tabs = document.querySelector('.verse-source-tabs .ui-segmented');
    expect(tabs).not.toBeNull();
    const tabButtons = Array.from(tabs?.querySelectorAll('button') ?? []);
    expect(tabButtons.map((b) => b.textContent?.trim())).toEqual([
      'Commentary',
      'In the Talmud',
      'Midrash',
    ]);
    expect(tabButtons[0].getAttribute('aria-pressed')).toBe('true');

    // Switch to In the Talmud, then Midrash, keeping the drawer open.
    tabButtons[1].click();
    flush();
    expect(tabButtons[1].getAttribute('aria-pressed')).toBe('true');
    expect(
      requests.some((u) =>
        u.startsWith(`/api/gemara/${midChapter.chapter.book}/${midChapter.chapter.chapter}/1`),
      ),
    ).toBe(true);

    tabButtons[2].click();
    flush();
    expect(tabButtons[2].getAttribute('aria-pressed')).toBe('true');
    expect(
      requests.some((u) =>
        u.startsWith(`/api/midrash/${midChapter.chapter.book}/${midChapter.chapter.chapter}/1`),
      ),
    ).toBe(true);

    // Closing the drawer clears has-drawer.
    (document.querySelector('.ui-drawer-close') as HTMLButtonElement).click();
    flush();
    expect(appEl?.classList.contains('has-drawer')).toBe(false);
  });
});
