// Speech introductions and commas divide a sentence into smaller expressions.
export function readingBreak(text: string): 'sentence' | 'phrase' | undefined {
  const bare = text.trim().replace(/["״”’')\]]+$/u, '');
  if (/[.!?׃]$/u.test(bare)) return 'sentence';
  if (/[,;:—–]$/u.test(bare)) return 'phrase';
}

/** Keep the alignment's tokens intact. A standalone dash belongs to the
 * preceding word for the purpose of choosing a phrase. */
export function sourceBreaks(tokens: string[], isWord: (word: string) => boolean) {
  const words: string[] = [];
  const ends: ReturnType<typeof readingBreak>[] = [];
  for (const token of tokens) {
    const stop = readingBreak(token);
    if (isWord(token)) {
      words.push(token);
      ends.push(stop);
    } else if (stop && words.length && ends[words.length - 1] !== 'sentence') {
      ends[words.length - 1] = stop;
    }
  }
  if (words.length) ends[words.length - 1] = 'sentence';
  return { words, ends };
}
