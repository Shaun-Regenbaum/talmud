import { render } from '@solidjs/testing-library';
import { describe, expect, it } from 'vitest';
import { type DafShape, dafHtml } from '../../src/lib/daf-render/core/markup';
import { resolveOptions } from '../../src/lib/daf-render/core/options';
import {
  applyPrintedPlan,
  type PrintedPlan,
  printedOptions,
} from '../../src/lib/daf-render/core/printed';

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

// A page laid out from the print: the reader draws it from the plan alone and
// the server from the saved shape the plan made. Both must agree too.
describe('a daf drawn from its print plan', () => {
  const texts = {
    main: '<span class="daf-word">אמר</span> <span class="daf-word">רבא</span> <span class="daf-word">הכי</span>',
    inner: '<span class="daf-word">רש"י</span> <span class="daf-word">פירש</span>',
    outer: '<span class="daf-word">תוספות</span>',
  };
  const plan: PrintedPlan = {
    width: 520,
    options: {
      mainWidth: 0.475,
      halfway: 0.48,
      padding: { vertical: 0, horizontal: 18.304 },
      fontSize: { main: 13.5, side: 8.75 },
      lineHeight: { main: 14.203125, side: 12.578125 },
    },
    spacers: {
      ...shape().spacers,
      start: 4 * 12.578125,
      inner: 45 * 12.578125,
      innerEnd: 0,
      end: 0,
      mainStart: 74.5,
      mainInner: 542,
      mainOuter: 600,
      outerGap: 40,
    },
    totalHeight: 775,
    columns: {
      main: { words: 3, breaks: [1], squeeze: { 0: 0.92 } },
      inner: { words: 2, breaks: [0] },
    },
    credit: { name: 'TorahApp', link: 'https://torahapp.org/' },
  };

  function drawBoth(p: PrintedPlan, columnTexts = texts) {
    const view = render(() => (
      <DafRenderer
        main={columnTexts.main}
        inner={columnTexts.inner}
        outer={columnTexts.outer}
        amud="a"
        options={{ contentWidth: 520, mainWidth: 0.48 }}
        printed={p}
      />
    ));
    const client = view.container.querySelector('.daf-root') as HTMLElement;
    return { view, client };
  }

  it('matches the server drawing of the same plan', () => {
    const { view, client } = drawBoth(plan);
    const drawn = applyPrintedPlan(plan.columns, texts);
    if (!drawn) throw new Error('plan does not fit');
    const holder = document.createElement('div');
    holder.innerHTML = dafHtml(
      { texts: drawn, spacers: plan.spacers, totalHeight: plan.totalHeight },
      resolveOptions(printedOptions(plan, 520)),
      'a',
    );
    const server = holder.querySelector('.daf-root') as HTMLElement;
    expect(client.className).toBe('daf-root daf-printed');
    expect(skeleton(server)).toEqual(skeleton(client));
    for (const name of [...client.style])
      expect(server.style.getPropertyValue(name), name).toBe(client.style.getPropertyValue(name));
    const spans = (root: Element) =>
      [...root.querySelectorAll('.daf-text > span')].map((span) => span.innerHTML);
    expect(spans(server)).toEqual(spans(client));
    expect(client.querySelectorAll('br.daf-pl')).toHaveLength(2);
    view.unmount();
  });

  it('ignores a plan made for different words', () => {
    const { view, client } = drawBoth(plan, {
      ...texts,
      main: '<span class="daf-word">אמר</span>',
    });
    expect(client.className).toBe('daf-root');
    expect(client.querySelector('br.daf-pl')).toBeNull();
    view.unmount();
  });
});
