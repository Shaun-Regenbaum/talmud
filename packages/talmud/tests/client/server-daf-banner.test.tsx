// @vitest-environment jsdom
import { TourBanner } from '@corpus/ui/TourBanner';
import { cleanup, render } from '@solidjs/testing-library';
import { afterEach, describe, expect, it } from 'vitest';
import { DAF_SHAPE_VERSION, DAF_SHAPE_WIDTH, type SavedDafShape } from '../../src/lib/daf-shape';
import { SERVER_DAF_SCRIPTS, withServerDaf } from '../../src/worker/daf-shell';

// The server draws the "New here?" bar above the daf. A reader who has taken
// or dismissed the tour never sees it in the app, so the inline script must
// remove it before the swap, or the daf would jump up when the app takes over.
function run() {
  document.body.innerHTML = '<div id="ssr-daf-banner">New here?</div>';
  new Function(SERVER_DAF_SCRIPTS.banner)();
  return document.getElementById('ssr-daf-banner');
}

describe('the server-drawn tour bar', () => {
  afterEach(() => localStorage.clear());

  it('stays for a first-time reader', () => expect(run()).not.toBeNull());

  it('goes for a reader who finished the tour', () => {
    localStorage.setItem('tutorial:completed', '1');
    expect(run()).toBeNull();
  });

  it('goes for a reader who dismissed the bar', () => {
    localStorage.setItem('tutorial:banner-dismissed', '1');
    expect(run()).toBeNull();
  });
});

// The server draws the offer as a string and the reader draws it as a
// component. If the two ever differ in shape, the line changes height at the
// swap and the daf jumps.
describe("the server-drawn tour offer and the reader's", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  /** Tag and class of an element and of each child, in order. */
  const outline = (el: Element): string[] => [
    `${el.tagName.toLowerCase()}.${el.className}`,
    ...Array.from(el.children, (c) => `${c.tagName.toLowerCase()}.${c.className}`),
  ];

  it('are the same elements with the same classes, link and words', () => {
    const saved: SavedDafShape = {
      version: DAF_SHAPE_VERSION,
      width: DAF_SHAPE_WIDTH,
      tractate: 'Berakhot',
      page: '2a',
      shape: {
        totalHeight: 900,
        spacers: { start: 0, inner: 0, outer: 0, end: 0, exception: 0 },
        texts: { main: '<span class="daf-word">אמר</span>', inner: '', outer: '' },
      },
    } as unknown as SavedDafShape;
    const page = document.createElement('div');
    page.innerHTML = withServerDaf('<div id="root"></div>', saved).replace(
      /<script>[\s\S]*?<\/script>/g,
      '',
    );
    const drawn = page.querySelector('#ssr-daf-banner') as HTMLElement;

    const live = render(() => (
      <TourBanner
        text="New here?"
        action="Take the one-minute tour"
        dismissLabel="Dismiss"
        href="/tutorial"
      />
    )).container.querySelector('.tour-banner') as HTMLElement;

    expect(outline(drawn)).toEqual(outline(live));
    expect(drawn.textContent).toBe(live.textContent);
    expect(drawn.querySelector('a')?.getAttribute('href')).toBe(
      live.querySelector('a')?.getAttribute('href'),
    );
  });
});
