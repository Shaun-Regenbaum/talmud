import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../src/client/App';

vi.hoisted(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve() },
  });
});

// Two chapters of Jonah, cut to the first words of each verse.
const TEXT: Record<number, string[]> = {
  1: ['וַיְהִי דְּבַר', 'קוּם לֵךְ', 'וַיָּקׇם יוֹנָה', 'וַיהֹוָה הֵטִיל', 'וַיִּירְאוּ הַמַּלָּחִים'],
  2: ['וַיְמַן יְהֹוָה', 'וַיִּתְפַּלֵּל יוֹנָה', 'וַיֹּאמֶר קָרָאתִי'],
};
const POINTS: Record<number, { verse: number; en: string; he: string }[]> = {
  1: [
    { verse: 1, en: 'The call to Jonah', he: 'הקריאה ליונה' },
    { verse: 3, en: 'Jonah flees', he: 'יונה בורח' },
  ],
  2: [
    { verse: 1, en: 'The great fish', he: 'הדג הגדול' },
    { verse: 2, en: 'Jonah prays', he: 'יונה מתפלל' },
  ],
};

let dispose: (() => void) | undefined;
let requests: string[];
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise((done) => setTimeout(done, 0));
    flush();
  }
};
const names = (selector: string) =>
  [...document.querySelectorAll(selector)].map((el) => el.textContent);
const press = async (selector: string, text: string) => {
  const found = [...document.querySelectorAll<HTMLElement>(selector)].find((el) =>
    el.textContent?.includes(text),
  );
  if (!found) throw new Error(`no ${selector} saying "${text}"`);
  found.click();
  await settle();
};

beforeEach(() => {
  requests = [];
  localStorage.clear();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Element.prototype.scrollIntoView = vi.fn<Element['scrollIntoView']>();
  // jsdom has no layout. Verses are given a place, 300 pixels apart.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.matches('.scroll-main')) return new DOMRect(0, 0, 1400, 900);
    if (this.matches('.scroll-band')) return new DOMRect(200, 0, 900, 900);
    if (this.matches('.evt-pt')) return new DOMRect(1000, 10, 10, 20);
    const verse = Number((this as HTMLElement).dataset?.vn ?? 0);
    return new DOMRect(0, verse ? verse * 300 - 290 - window.scrollY : 0, 100, 20);
  });
  vi.stubGlobal('scrollTo', vi.fn<typeof window.scrollTo>());
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      requests.push(url);
      const at = Number(/Jonah\/(\d+)/.exec(url)?.[1]);
      if (url.startsWith('/api/chapter/')) {
        return Response.json({
          book: 'Jonah',
          chapter: at,
          ref: `Jonah ${at}`,
          heRef: '',
          verses: TEXT[at].map((he, i) => ({ n: i + 1, he, en: `Verse ${i + 1}` })),
          prev: null,
          next: at === 1 ? 'Jonah 2' : null,
        });
      }
      if (url.startsWith('/api/events/')) {
        return Response.json({ book: 'Jonah', chapter: at, sections: POINTS[at] });
      }
      if (url.startsWith('/api/chapter-titles/')) {
        return Response.json({
          book: 'Jonah',
          chapters: [
            { chapter: 1, titleEn: 'Jonah Flees', titleHe: 'יונה בורח' },
            { chapter: 2, titleEn: null, titleHe: null },
          ],
        });
      }
      if (url.startsWith('/api/overview/')) {
        const en = `What happens in chapter ${at}.`;
        return Response.json({ book: 'Jonah', chapter: at, titleEn: '', titleHe: '', en, he: '' });
      }
      if (url.startsWith('/api/note/')) {
        const range = /Jonah\/(\d+\/\d+\?end=\d+)/.exec(url)?.[1];
        return Response.json({ en: `A note on ${range}`, he: '' });
      }
      return new Response(null, { status: 404 });
    }),
  );
});
afterEach(() => {
  dispose?.();
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(Range.prototype, 'getClientRects');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.set(window, 'scrollY', 0);
});

const openPanel = async () => {
  dispose = render(() => <App routeBook="Jonah" routeChapter="1" routeSearch="" />, document.body);
  await settle();
  await press('.ui-pill', 'Chapter');
};

it('shows the chapters as stops and the points of the one being read, with no long text', async () => {
  await openPanel();
  // A chapter with no saved title goes by its number.
  expect(names('.ct-chapter .ct-name')).toEqual(['Jonah Flees', 'Chapter 2']);
  expect(names('.ct-point .ct-name')).toEqual(['The call to Jonah', 'Jonah flees']);
  expect(document.querySelector('.ct-now')?.textContent).toContain('The call to Jonah');
  expect(document.querySelector('.ui-drawer')?.textContent).not.toContain('What happens in');
  await press('.panel-action', 'Overview');
  expect(document.querySelector('.ui-drawer')?.textContent).toContain('What happens in chapter 1.');
});

it('opens one note at a time under the chosen point, and closes it again', async () => {
  await openPanel();
  await press('.ct-point .ct-row', 'Jonah flees');
  // The last point runs to the end of the chapter.
  expect(names('.ct-note')).toEqual(['A note on 1/3?end=5']);
  expect(document.querySelector('.ct-now')?.textContent).toContain('Jonah flees');
  await press('.ct-point .ct-row', 'The call to Jonah');
  expect(names('.ct-note')).toEqual(['A note on 1/1?end=2']);
  await press('.ct-point .ct-row', 'The call to Jonah');
  expect(names('.ct-note')).toEqual([]);
});

it('goes to a point in another chapter, with the panel still open', async () => {
  await openPanel();
  await press('.ct-chapter', 'Chapter 2');
  expect(names('.ct-point .ct-name')).toEqual(['The great fish', 'Jonah prays']);
  // Looking is not moving: the text has not changed yet.
  expect(document.querySelectorAll('.vtext')).toHaveLength(5);

  await press('.ct-point .ct-row', 'Jonah prays');
  expect(document.querySelectorAll('.vtext')).toHaveLength(3);
  expect(document.querySelector('.ui-drawer-ref')?.textContent).toBe('Jonah 2');
  expect(document.querySelector('.ct-stop.current')?.textContent).toContain('Chapter 2');
  expect(names('.ct-note')).toEqual(['A note on 2/2?end=3']);
  // One list of titles serves both chapters.
  expect(requests.filter((url) => url.startsWith('/api/chapter-titles/'))).toHaveLength(1);
});

it('marks the point that has been reached as the text scrolls, once the reader moves on', async () => {
  await openPanel();
  await press('.ct-point .ct-row', 'Jonah flees');
  const scrollTo = async (y: number) => {
    Reflect.set(window, 'scrollY', y);
    window.dispatchEvent(new Event('scroll'));
    await new Promise((done) => setTimeout(done, 40));
    await settle();
  };
  // The page moving to the chosen point does not change which one is marked.
  await scrollTo(10);
  expect(document.querySelector('.ct-now')?.textContent).toContain('Jonah flees');
  window.dispatchEvent(new Event('wheel'));
  await scrollTo(0);
  expect(document.querySelector('.ct-now')?.textContent).toContain('The call to Jonah');
  await scrollTo(700);
  expect(document.querySelector('.ct-now')?.textContent).toContain('Jonah flees');
  // Its note was opened by the reader, so it stays.
  expect(names('.ct-note')).toEqual(['A note on 1/3?end=5']);
});

it('shows the note for a margin title even while another chapter is open on the line', async () => {
  await openPanel();
  await press('.ct-chapter', 'Chapter 2');
  expect(names('.ct-point .ct-name')).toEqual(['The great fish', 'Jonah prays']);
  // The titles in the margin are placed two frames after the text.
  await new Promise((done) => setTimeout(done, 60));
  await settle();
  await press('.evt-margin', 'Jonah flees');
  expect(names('.ct-point .ct-name')).toEqual(['The call to Jonah', 'Jonah flees']);
  expect(names('.ct-note')).toEqual(['A note on 1/3?end=5']);
  // The panel holds the note, so no second copy opens beside the text.
  expect(document.querySelector('.note-pop')).toBeNull();
});

it('starts again at the top, with nothing fetched for a chapter nobody opened, on a new chapter', async () => {
  await openPanel();
  await press('.ct-point .ct-row', 'Jonah flees');
  const before = requests.length;
  await press('.ui-page-navigation button', '›');
  expect(document.querySelector('.ui-drawer-ref')?.textContent).toBe('Jonah 2');
  expect(names('.ct-note')).toEqual([]);
  expect(document.querySelector('.ct-now')?.textContent).toContain('The great fish');
  // Only chapter 2 is asked about, and only once.
  const events = requests.slice(before).filter((url) => url.startsWith('/api/events/'));
  expect(events).toEqual(['/api/events/Jonah/2']);
});

it('closes the note when the language changes, and asks for no note on the old verses', async () => {
  await openPanel();
  await press('.ct-point .ct-row', 'Jonah flees');
  const before = requests.length;
  await press('.ui-lang-more', '');
  await press('.ui-lang-menu-item', 'FR');
  expect(names('.ct-note')).toEqual([]);
  expect(requests.slice(before).filter((url) => url.startsWith('/api/note/'))).toEqual([]);
  await press('.ct-point .ct-row', 'Jonah flees');
  const asked = requests.slice(before).filter((url) => url.startsWith('/api/note/'));
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('lang=fr');
});

it('lets go of the chosen point when the scrollbar is dragged', async () => {
  await openPanel();
  await press('.ct-point .ct-row', 'Jonah flees');
  document.documentElement.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  window.dispatchEvent(new Event('scroll'));
  await new Promise((done) => setTimeout(done, 40));
  await settle();
  expect(document.querySelector('.ct-now')?.textContent).toContain('The call to Jonah');
});
