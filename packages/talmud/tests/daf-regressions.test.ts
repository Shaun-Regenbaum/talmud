// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { regressions } from '../scripts/daf-shape/regressions';
import { prepareDafTexts } from '../src/client/prepareDaf';
import { applyPrintedPlan, COLUMNS } from '../src/lib/daf-render/core/printed';
import plan from './fixtures/berakhot-2a-plan.json';
import reader from './fixtures/berakhot-2a-reader.json';

it('draws the saved Berakhot 2a plan with one opening and all three columns intact', () => {
  const texts = prepareDafTexts(reader, true);
  const drawn = applyPrintedPlan(plan.columns, texts);
  expect(drawn).not.toBeNull();
  const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
  const main = parse(drawn!.main);
  expect(main.querySelectorAll('.gdropcap')).toHaveLength(1);
  expect(main.querySelector('.gdropcap')?.textContent?.trim()).toBe('מאימתי');
  for (const col of COLUMNS) {
    const words = (doc: Document) => [...doc.querySelectorAll('.daf-word')];
    const actual = words(parse(drawn![col]));
    expect(actual.map((w) => w.textContent)).toEqual(
      words(parse(texts[col])).map((w) => w.textContent),
    );
    expect(new Set(actual.map((w) => w.getAttribute('data-line'))).size).toBe(
      plan.columns[col].breaks.length + 1,
    );
  }
});

// Firefox at 520px, replaying Berakhot 2a before and after #1044.
// The old reader had no squeezing pass. Berakhot 11a still needs the measured layout.
const fixed = { tractate: 'Berakhot', page: '2a', before: 0, overlaps: 0, openings: 1 };
const broken = { tractate: 'Berakhot', page: '2a', before: 13, overlaps: 13, openings: 2 };
const fallback = { tractate: 'Berakhot', page: '11a', before: 2, overlaps: 2, openings: 0 };

it('fails on the old double opening and overlapping columns', () => {
  expect(regressions([fixed], [broken])).toEqual([
    'Berakhot 2a: 2 opening boxes',
    'Berakhot 2a: first drawing overlaps 0 → 13',
    'Berakhot 2a: after squeezing overlaps 0 → 13',
  ]);
  expect(regressions([broken, fallback], [fallback, fixed])).toEqual([]);
});

it('cannot pass by dropping a page, repeating one or checking nothing', () => {
  expect(regressions([fixed, fallback], [fixed])).toEqual(['Berakhot 11a: missing printed page']);
  expect(() => regressions([fixed], [fixed, fixed])).toThrow('Duplicate page');
  expect(() => regressions([fixed], [])).toThrow('No printed pages');
});
