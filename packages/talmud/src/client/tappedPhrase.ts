import { phraseGloss } from '../lib/translation-phrases';

import { readingBreak } from './readingBoundaries';

export interface TappedPhrase {
  tapped: HTMLElement;
  words: HTMLElement[];
  autoExpand: boolean;
}

/** Only match consecutive printed words in one aligned segment or commentary piece. */
export function findTappedPhrase(tapped: HTMLElement): TappedPhrase | undefined {
  const piece = tapped.closest('.daf-comm-piece');
  const scope = piece ?? tapped.closest('.daf-text');
  const seg = tapped.dataset.seg;
  const index = tapped.dataset.wordIndex;
  if (!scope || (!piece && seg === undefined) || !index || !/^\d+$/.test(index)) return;

  for (const offset of [-1, 1]) {
    const other = scope.querySelector<HTMLElement>(
      `.daf-word[data-word-index="${Number(index) + offset}"]`,
    );
    if (!other || other.closest('.daf-comm-piece') !== piece || other.dataset.seg !== seg) continue;
    const words = offset < 0 ? [other, tapped] : [tapped, other];
    const gloss = phraseGloss(words.map((el) => el.textContent).join(' '));
    if (gloss) return { tapped, words, autoExpand: gloss.autoExpand };
  }
}

/** Use the punctuation of the aligned source or, in commentary, the printed
 * piece itself. Only offer a range when both of its ends can be placed. */
export function readingRanges(tapped: HTMLElement) {
  const piece = tapped.closest('.daf-comm-piece');
  const column = piece ?? tapped.closest('.daf-text');
  if (!column) return {};
  const words = Array.from(column.querySelectorAll<HTMLElement>('.daf-word'));
  const at = words.indexOf(tapped);
  if (at < 0) return {};
  const seg = tapped.dataset.seg;
  const inPart = (word: HTMLElement) =>
    word.closest('.daf-comm-piece') === piece &&
    (word.dataset.seg === seg || (seg !== undefined && word.dataset.seg === undefined));
  const endOf = (word: HTMLElement) => word.dataset.readEnd ?? readingBreak(word.textContent ?? '');
  const range = (unit: 'sentence' | 'phrase') => {
    const boundary = (mark?: string) =>
      mark === 'sentence' || (unit === 'phrase' && mark === 'phrase');
    let first = at;
    let last = at;
    while (!boundary(words[first].dataset.readStart) && first > 0) {
      const prev = words[first - 1];
      if (!inPart(prev)) return;
      if (boundary(endOf(prev))) break;
      first--;
    }
    while (!boundary(endOf(words[last])) && last + 1 < words.length) {
      const next = words[last + 1];
      if (!inPart(next)) return;
      if (boundary(next.dataset.readStart)) break;
      last++;
    }
    // A piece boundary is meaningful. The edge of an unpunctuated daf
    // alone is not evidence that an entire column is one sentence.
    if (
      !piece &&
      ((first === 0 && !boundary(words[first].dataset.readStart)) ||
        (last === words.length - 1 && !boundary(endOf(words[last]))))
    )
      return;
    const length = last - first + 1;
    if (length < 2 || length > (unit === 'phrase' ? 12 : 60)) return;
    return words.slice(first, last + 1);
  };
  const sentence = range('sentence');
  const clause = range('phrase');
  const phrase =
    clause && !(sentence?.[0] === clause[0] && sentence.length === clause.length)
      ? { tapped, words: clause, autoExpand: false }
      : undefined;
  return { sentence, phrase };
}
