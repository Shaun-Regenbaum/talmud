import { render } from 'solid-js/web';
import { afterEach, expect, it } from 'vitest';
import { RelatedWord } from '../src/client/RelatedWord';

let dispose: () => void;
afterEach(() => dispose());

function showRelated(text: string, dir: 'ltr' | 'rtl') {
  const line = document.createElement('div');
  line.dir = dir;
  dispose = render(() => <RelatedWord text={text} />, line);
  expect(line.textContent).toBe(text);
  return line;
}

it.each(['ltr', 'rtl'] as const)(
  'keeps both Genesis 1:11 parentheses with the English in %s',
  (dir) => {
    const line = showRelated('דֶּשֶׁא (grass, fresh green growth)', dir);
    expect(
      Array.from(line.children, (node) => [
        node.tagName,
        node.getAttribute('dir') ?? 'auto',
        node.textContent,
      ]),
    ).toEqual([
      ['BDI', 'auto', 'דֶּשֶׁא'],
      ['BDI', 'ltr', '(grass, fresh green growth)'],
    ]);
  },
);

it('keeps the whole Genesis 20:12 explanation in English reading order', () => {
  const text = 'root אמן, as in אֱמֶת (truth); same sense as אָמְנָם (truly)';
  const line = showRelated(text, 'rtl');
  const english = line.querySelector('bdi[dir=ltr]');
  expect(english?.textContent).toBe(text);
  expect(
    Array.from(line.querySelectorAll('bdi[dir=ltr] > bdi'), (node) => node.textContent),
  ).toEqual(['אמן', 'אֱמֶת', 'אָמְנָם']);
});

it('shows only the Hebrew term for the Genesis 19:8 variant', () => {
  const line = showRelated('אֵלֶּה', 'ltr');
  expect(line.children).toHaveLength(1);
  expect(line.querySelector('bdi')?.textContent).toBe('אֵלֶּה');
});

it('keeps both related roots ahead of their English explanation', () => {
  const line = showRelated('זד / זדון (arrogance or deliberate wrongdoing)', 'rtl');
  expect(Array.from(line.children, (node) => node.textContent)).toEqual([
    'זד',
    'זדון',
    '(arrogance or deliberate wrongdoing)',
  ]);
  expect(line.querySelector('bdi[dir=ltr]')?.textContent).toBe(
    '(arrogance or deliberate wrongdoing)',
  );
});
