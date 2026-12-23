// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dafHtml, dafRootVars } from '../src/lib/daf-render/core/markup';
import { resolveOptions } from '../src/lib/daf-render/core/options';
import {
  align,
  applyPrintedLines,
  applyPrintedPlan,
  blockWords,
  matchColumn,
  matchColumns,
  norm,
  type PrintedPage,
  printedSpacing,
  scaleSpacers,
} from '../src/lib/daf-render/core/printed';
import fixture from './fixtures/torahlm-berakhot-2a.json';

// TorahLM's printed layout of Berakhot 2a, cut down (tests/fixtures): block 0
// is the Gemara (an opening word, then the body), block 1 Rashi (4 lines in
// the top band, 45 narrow, a catchword), block 2 Tosafot (4 top, 49 narrow,
// 9 full width below the Gemara, a catchword).
const page = fixture as unknown as PrintedPage;
const [gemara, rashi, tosafot] = page.blocks;
const W = 520;

const lineWords = (block: PrintedPage['blocks'][number]) =>
  block.sections.flatMap((s) => s.lines.map((l) => norm(l.text ?? ''))).filter((ws) => ws.length);

describe('comparing words with the print', () => {
  it('drops vowels, punctuation and brackets, and makes geresh plain', () => {
    expect(norm('גְּמָ׳ (דף ב.) רש״י - אמר:')).toEqual(["גמ'", 'דף', 'ב', 'רש"י', 'אמר']);
  });

  it('matches words in order and skips the ones only one side has', () => {
    expect(align(['א', 'ב', 'ג', 'ד'], ['א', 'ג', 'ד', 'ה'])).toEqual([0, -1, 1, 2]);
  });
});

describe('matching our columns to the printed blocks', () => {
  const rashiWords = blockWords(rashi).words;
  const tosafotWords = blockWords(tosafot).words;

  it('finds each commentary in its own block', () => {
    expect(
      matchColumns(
        { main: [], inner: rashiWords, outer: tosafotWords },
        page.blocks.map((b) => blockWords(b, page.placements)),
      ),
    ).toEqual({ inner: 1, outer: 2 });
  });

  it('follows the text, not the side, when the commentaries are swapped', () => {
    expect(
      matchColumns(
        { main: [], inner: tosafotWords, outer: rashiWords },
        page.blocks.map((b) => blockWords(b, page.placements)),
      ),
    ).toEqual({ inner: 2, outer: 1 });
  });
});

describe('the printed line breaks in our text', () => {
  const lines = lineWords(rashi);
  const ours = lines.flat();
  // After the last word of every printed line but the final one.
  const expected = lines
    .slice(0, -1)
    .map((_, i) => lines.slice(0, i + 1).reduce((n, l) => n + l.length, 0) - 1);

  it('ends each line after the word the print ends it on', () => {
    const m = matchColumn(ours, blockWords(rashi));
    expect(m.breaks).toEqual(expected);
    expect(m.oursFound).toBe(1);
    expect(m.printFound).toBe(1);
  });

  it('keeps a word the print does not have with the words around it', () => {
    // A page reference inside the third printed line.
    const at = lines[0].length + lines[1].length + 1;
    const withRef = [...ours.slice(0, at), 'דף', ...ours.slice(at)];
    const m = matchColumn(withRef, blockWords(rashi));
    expect(m.breaks).toEqual(expected.map((b, i) => (i < 2 ? b : b + 1)));
    expect(m.oursFound).toBeLessThan(1);
    expect(m.printFound).toBe(1);
  });
});

describe('spacer heights from the print', () => {
  const { lineHeight, spacers, totalHeight } = printedSpacing(
    page,
    { main: gemara, inner: rashi, outer: tosafot },
    W,
  );
  const line = lineHeight.side;

  it("uses the print's line spacing, in whole 64ths of a pixel", () => {
    expect(line).toBeCloseTo(0.0242 * W, 1);
    expect(Number.isInteger(line * 64)).toBe(true);
    expect(Number.isInteger(lineHeight.main * 64)).toBe(true);
    expect(totalHeight).toBeCloseTo(page.heightOfWidth * W);
  });

  it('makes each stretch its printed line count tall', () => {
    expect(spacers.start).toBe(4 * line);
    // The catchword under Rashi's narrow column does not count.
    expect(spacers.inner).toBe(45 * line);
    expect(spacers.outer).toBe(49 * line);
    // Tosafot's lines below the Gemara are full width: no end stretch.
    expect(spacers.innerEnd).toBe(0);
    expect(spacers.outerEnd).toBe(0);
    expect(spacers.exception).toBe(0);
    expect(spacers.innerGap).toBeUndefined();
  });

  it('starts the Gemara where the print does, with room for the opening word', () => {
    expect(spacers.mainStart).toBeCloseTo(gemara.sections[0].top * totalHeight);
    expect(spacers.incipit).toBeGreaterThan(0);
    // The body starts on a commentary line.
    const bodyTop = (spacers.mainStart ?? 0) + (spacers.incipit ?? 0);
    expect(Number.isInteger(Math.round((bodyTop / line) * 1000) / 1000)).toBe(true);
    // The Gemara stays narrow down to where each commentary's narrow column ends.
    expect((spacers.mainStart ?? 0) + (spacers.mainInner ?? 0)).toBeCloseTo(
      spacers.start + spacers.inner,
    );
    expect((spacers.mainStart ?? 0) + (spacers.mainOuter ?? 0)).toBeCloseTo(
      spacers.start + spacers.outer,
    );
  });

  it('keeps whole-line stretches whole lines at another width', () => {
    const half = scaleSpacers(spacers, 0.5, line);
    const newLine = Math.round(line * 0.5 * 64) / 64;
    expect(half.start).toBe(4 * newLine);
    expect(half.inner).toBe(45 * newLine);
    expect(half.mainStart).toBeCloseTo((spacers.mainStart ?? 0) * 0.5);
    expect(half.exception).toBe(0);
  });
});

describe('lines the print sets short', () => {
  const placements: PrintedPage['placements'] = { C40: [0.3, 0.7], L70: [0, 0.7] };
  const line = (letters: number) => ({
    text: Array(letters / 5)
      .fill('אבגד')
      .join(' '),
  });
  const block = {
    sections: [
      { placement: 'C40', top: 0, bottom: 0.1, lines: [line(30), line(30), line(30)] },
      { placement: 'L70', top: 0.1, bottom: 0.2, lines: [line(50), line(50), line(10)] },
    ],
  };

  it('finds a line well short of its stretch, allowing for wider stretches', () => {
    expect([...blockWords(block, placements).short]).toEqual([5]);
  });

  it('judges a block of a few lines by its fullest line', () => {
    const few = {
      sections: [{ placement: 'C40', top: 0, bottom: 0.1, lines: [line(30), line(10)] }],
    };
    expect([...blockWords(few, placements).short]).toEqual([1]);
  });

  it('tells the catchword, alone on the last line, from other short lines', () => {
    const withCatchword = {
      sections: [...block.sections, { placement: 'C40', top: 0.2, bottom: 0.21, lines: [line(5)] }],
    };
    const b = blockWords(withCatchword, placements);
    expect([...b.short]).toEqual([5, 6]);
    expect(b.catchword).toBe(6);
    const m = matchColumn(b.words, b);
    expect(m.short).toEqual([5]);
    expect(m.catchword).toBe(6);
  });

  it('carries the short line over to our line that starts on it', () => {
    const words = blockWords(block, placements).words;
    const m = matchColumn(words, blockWords(block, placements));
    expect(m.short).toEqual([5]);
  });
});

describe('applying the printed lines to our HTML', () => {
  const html =
    '<span class="daf-word">אמר</span> <span class="daf-word">רבא</span> <b><span class="daf-word">הכי</span></b>';

  it('breaks after the right words, numbers the lines and squeezes the tight ones', () => {
    const out = applyPrintedLines(html, { words: 3, breaks: [0], squeeze: { 1: 0.9 } }) ?? '';
    const doc = new DOMParser().parseFromString(`<body>${out}</body>`, 'text/html');
    const words = [...doc.querySelectorAll<HTMLElement>('.daf-word')];
    expect(words.map((w) => w.dataset.line)).toEqual(['0', '1', '1']);
    expect(words[0].nextElementSibling?.className).toBe('daf-pl');
    expect(words.map((w) => w.style.fontSize)).toEqual(['', '0.9em', '0.9em']);
  });

  it('puts a short line in a block of its own, so it is centered and not stretched', () => {
    const out = applyPrintedLines(html, { words: 3, breaks: [0, 1], short: [1] }) ?? '';
    const doc = new DOMParser().parseFromString(`<body>${out}</body>`, 'text/html');
    const block = doc.querySelector('.daf-pl-short');
    expect(block?.tagName).toBe('DIV');
    expect([...(block?.querySelectorAll('.daf-word') ?? [])].map((w) => w.textContent)).toEqual([
      'רבא',
    ]);
    expect(block?.querySelector('br')).toBeNull();
    expect(doc.querySelectorAll('br.daf-pl')).toHaveLength(1);
    const words = [...doc.querySelectorAll<HTMLElement>('.daf-word')];
    expect(words.map((w) => w.textContent)).toEqual(['אמר', 'רבא', 'הכי']);
    expect(words.map((w) => w.dataset.line)).toEqual(['0', '1', '2']);
  });

  it('sets the catchword line apart to sit at the line end', () => {
    const out = applyPrintedLines(html, { words: 3, breaks: [1], catchword: 1 }) ?? '';
    const doc = new DOMParser().parseFromString(`<body>${out}</body>`, 'text/html');
    expect(doc.querySelector('.daf-pl-catchword')?.textContent?.trim()).toBe('הכי');
  });

  it('keeps the markup around a short last line', () => {
    const out = applyPrintedLines(html, { words: 3, breaks: [1], short: [1] }) ?? '';
    const doc = new DOMParser().parseFromString(`<body>${out}</body>`, 'text/html');
    expect(doc.querySelector('.daf-pl-short > b > .daf-word')?.textContent).toBe('הכי');
    expect(doc.body.lastElementChild?.className).toBe('daf-pl-short');
  });

  it('refuses a plan fitted to a different number of words', () => {
    expect(applyPrintedLines(html, { words: 4, breaks: [0] })).toBeNull();
    expect(
      applyPrintedPlan({ main: { words: 4, breaks: [0] } }, { main: html, inner: '', outer: '' }),
    ).toBeNull();
  });
});

describe('drawing a page from the print', () => {
  const { spacers, totalHeight } = printedSpacing(
    page,
    { main: gemara, inner: rashi, outer: tosafot },
    W,
  );
  const options = resolveOptions({ contentWidth: W, mainWidth: 0.475 });
  const texts = { main: 'א', inner: 'ב', outer: 'ג' };

  it('marks the page as printed and sets the Gemara its own spacers', () => {
    const html = dafHtml({ texts, spacers, totalHeight }, options, 'a');
    expect(html).toContain('class="daf-root daf-printed"');
    const vars = dafRootVars(options, 'a', { spacers, totalHeight });
    expect(vars['--daf-main-start']).toBe(`${spacers.mainStart}px`);
    expect(vars['--daf-main-inner']).toBe(`${spacers.mainInner}px`);
    expect(vars['--daf-incipit-height']).toBe(`${spacers.incipit}px`);
  });

  it('draws the pause and the 70% end stretch only when the print has them', () => {
    const plain = dafHtml({ texts, spacers, totalHeight }, options, 'a');
    expect(plain).toContain('daf-gap daf-empty');
    const withGap = { ...spacers, innerGap: 120, innerEnd: 60, innerEndWide: true };
    const html = dafHtml({ texts, spacers: withGap, totalHeight }, options, 'a');
    expect(html).toContain('<div class="daf-spacer daf-gap"></div>');
    const vars = dafRootVars(options, 'a', { spacers: withGap, totalHeight });
    expect(vars['--daf-inner-gap']).toBe('120px');
    expect(vars['--daf-inner-end-width']).toBe(`${((1 - 0.475) / 2) * 100}%`);
    expect(vars['--daf-outer-end-width']).toBeUndefined();
  });

  it('leaves a measured page as it was', () => {
    const measured = {
      start: 60,
      inner: 300,
      outer: 280,
      innerEnd: 0,
      outerEnd: 0,
      end: 0,
      layoutCase: 'stairs' as const,
      exception: 0 as const,
    };
    const html = dafHtml({ texts, spacers: measured, totalHeight: 900 }, options, 'a');
    expect(html).toContain('class="daf-root"');
    expect(html).not.toContain('daf-printed');
    const vars = dafRootVars(options, 'a', { spacers: measured, totalHeight: 900 });
    expect(vars['--daf-main-start']).toBeUndefined();
  });
});
