import { tokenizeHebrewHtml } from './tokenize';
import { yerushalmiHtml } from './yerushalmiHtml';

export interface SourcePiece {
  ref: string;
  he: string;
}

/** Keep native source refs on every word, including words in the surrounding commentaries. */
export function prepareYerushalmiColumn(pieces: SourcePiece[], commentary = false): string {
  const host = document.createElement('div');
  for (const [index, piece] of pieces.entries()) {
    const span = document.createElement('span');
    span.className = commentary ? 'daf-comm-piece' : 'yerushalmi-source-piece';
    span.dataset.sourceRef = piece.ref;
    span.dataset.seg = String(index);
    span.innerHTML = yerushalmiHtml(piece.he);
    host.appendChild(span);
    host.appendChild(document.createTextNode(' '));
  }
  host.innerHTML = tokenizeHebrewHtml(host.innerHTML);
  for (const word of host.querySelectorAll<HTMLElement>('.daf-word')) {
    const piece = word.closest<HTMLElement>('[data-source-ref]');
    if (piece) {
      word.dataset.sourceRef = piece.dataset.sourceRef;
      word.dataset.seg = piece.dataset.seg;
      if (!commentary) word.dataset.mainSeg = piece.dataset.seg;
    }
    word.tabIndex = 0;
  }
  return host.innerHTML;
}
