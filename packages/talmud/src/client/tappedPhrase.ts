import { phraseGloss } from '../lib/translation-phrases';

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
