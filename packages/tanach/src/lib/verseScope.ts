/**
 * Extract the exact word, Masoretic half-verse (clause), and full verse text
 * around a tapped word in Tanach.
 *
 * Biblical Hebrew cantillation marks the primary syntactic break of nearly
 * every verse with an etnachta (U+0591). Using the raw vocalized verse HTML
 * from the loaded chapter means half-verse and verse scopes work even when the
 * reader has toggled vowel marks off on screen.
 */

import { splitVerseHtml } from './wordLens';

export interface VerseScopes {
  /** The tapped word as printed (with nikud/cantillation from the verse). */
  word: string;
  /** The Masoretic half-verse (etnachta clause) containing the word, when the verse splits cleanly. */
  clause: string | null;
  /** The full plain Hebrew verse, when it has at least two words. */
  verse: string | null;
}

const ETNACHTA = '\u0591';
const EDGE_MARKS = /^[^\u05D0-\u05EA]+|[\u05C0\u05C3.,;:!?()[\]{}]+$/g;

function cleanPieceText(pieces: readonly { text: string }[], first: number, last: number): string {
  return pieces
    .slice(first, last + 1)
    .map((p) => (p.text.startsWith('<') ? '' : p.text))
    .join('')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&thinsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function joinRangeText(
  pieces: readonly { text: string }[],
  firstPiece: number,
  lastPiece: number,
): string {
  return pieces
    .slice(firstPiece, lastPiece + 1)
    .map((p) => (p.text.startsWith('<') ? '' : p.text))
    .join('')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&thinsp;/gi, ' ')
    .replace(/\{[פסש]\}/g, '')
    .replace(/׃\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractVerseScopes(verseHtml: string, wordIndex: number): VerseScopes | null {
  const { pieces, words } = splitVerseHtml(verseHtml);
  const target = words[wordIndex];
  if (!target) return null;

  const word = cleanPieceText(pieces, target.first, target.last).replace(EDGE_MARKS, '').trim();
  if (!word) return null;

  const total = words.length;
  const verse = total >= 2 ? joinRangeText(pieces, words[0].first, words[total - 1].last) : null;

  // Find the etnachta (primary half-verse divider).
  let splitAt = -1;
  for (let i = 0; i < total; i++) {
    const raw = cleanPieceText(pieces, words[i].first, words[i].last);
    if (raw.includes(ETNACHTA)) {
      splitAt = i;
      break;
    }
  }

  let clause: string | null = null;
  if (splitAt >= 0 && splitAt < total - 1) {
    const startWord = wordIndex <= splitAt ? 0 : splitAt + 1;
    const endWord = wordIndex <= splitAt ? splitAt : total - 1;
    const count = endWord - startWord + 1;
    if (count >= 2 && count < total) {
      clause = joinRangeText(pieces, words[startWord].first, words[endWord].last);
    }
  }

  return { word, clause, verse };
}
