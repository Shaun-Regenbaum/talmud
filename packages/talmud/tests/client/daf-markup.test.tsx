import { render } from '@solidjs/testing-library';
import { describe, expect, it } from 'vitest';
import { type DafShape, dafHtml } from '../../src/lib/daf-render/core/markup';
import { resolveOptions } from '../../src/lib/daf-render/core/options';

// The server sends a daf drawn by dafHtml; the reader then draws its own with
// DafRenderer and swaps it in. They must build the same page, or the swap
// would move the text. These compare the two for the same saved shape.

// Fonts that never finish loading: DafRenderer then draws the saved shape
// rather than measuring (jsdom cannot measure text anyway).
Object.defineProperty(document, 'fonts', {
  configurable: true,
  value: { load: () => new Promise(() => {}), ready: new Promise(() => {}) },
});
const { DafRenderer } = await import('../../src/lib/daf-render/solid/DafRenderer');

const shape = (overrides: Partial<DafShape['spacers']> = {}, images = false): DafShape => ({
  texts: {
    main: '<span class="daf-word" data-word-index="0">אמר</span> <b>רבא</b>',
    inner: `<span class="daf-comm-piece" data-comm="rashi">רש"י</span>${images ? '<img class="daf-img" src="x.png">' : ''}`,
    outer: '<span class="daf-comm-piece" data-comm="tosafot">תוספות &amp; עוד</span>',
  },
  spacers: {
    start: 60,
    inner: 120.5,
    outer: 90,
    end: 30,
    innerEnd: 14,
    outerEnd: 0,
    layoutCase: 'stairs',
    exception: 0,
    ...overrides,
  },
  totalHeight: 812,
});

/** Tag and class of every element, in order: the page's skeleton. */
function skeleton(root: Element): string[] {
  return [root, ...root.querySelectorAll('*')]
    .filter((el) => !el.closest('.daf-text') || el.classList.contains('daf-text'))
    .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`);
}

function compare(s: DafShape, amud: 'a' | 'b') {
  const options = { contentWidth: 520, mainWidth: 0.48 };
  const view = render(() => (
    <DafRenderer
      main="unused"
      inner="unused"
      outer="unused"
      amud={amud}
      options={options}
      savedShape={s}
    />
  ));
  const client = view.container.querySelector('.daf-root') as HTMLElement;
  const holder = document.createElement('div');
  holder.innerHTML = dafHtml(s, resolveOptions(options), amud);
  const server = holder.querySelector('.daf-root') as HTMLElement;

  expect(skeleton(server)).toEqual(skeleton(client));
  const names = [...client.style].sort();
  expect([...server.style].sort()).toEqual(names);
  for (const name of names)
    expect(server.style.getPropertyValue(name), name).toBe(client.style.getPropertyValue(name));
  const texts = (root: Element) =>
    [...root.querySelectorAll('.daf-text > span')].map((span) => span.innerHTML);
  expect(texts(server)).toEqual(texts(client));
  view.unmount();
}

describe('the server-drawn daf and the reader’s daf', () => {
  it('match on an a-side page', () => compare(shape(), 'a'));
  it('match on a b-side page', () => compare(shape(), 'b'));
  it('match when a commentary runs out early', () => {
    compare(shape({ exception: 1 }), 'a');
    compare(shape({ exception: 2 }), 'b');
  });
  it('match when a column holds a diagram beside its end spacer', () =>
    compare(shape({ innerEnd: 40 }, true), 'a'));
});
