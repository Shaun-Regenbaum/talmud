export function letters(text: string): string {
  return text.normalize('NFD').replace(/[^א-ת0-9]/g, '');
}
const ABBREVIATIONS: Record<string, string[]> = {
  'א"ל': ['אמר', 'לו'],
  'ק"ו': ['קל', 'וחומר'],
  'הקב"ה': ['הקדוש', 'ברוך', 'הוא'],
};
function expanded(word: string): string[] {
  const plain = word
    .normalize('NFD')
    .replace(/[֑-ֽֿ-ׇ]/g, '')
    .replace(/[״]/g, '"')
    .replace(/[׳]/g, "'")
    .replace(/[.,:;!?]/g, '');
  return ABBREVIATIONS[plain] || [letters(word)];
}
/** Match complete words, allowing only listed standard printed abbreviations. */
export function printedWordRange(words: string[], quote: string): [number, number] | null {
  const tokens: { text: string; word: number }[] = [];
  words.forEach((text, word) => {
    for (const token of expanded(text)) if (token) tokens.push({ text: token, word });
  });
  const wanted = quote.split(/\s+/).flatMap(expanded).filter(Boolean),
    hits: number[] = [];
  for (let i = 0; i <= tokens.length - wanted.length; i++)
    if (
      wanted.length &&
      wanted.every((text, j) => text === tokens[i + j].text) &&
      (i === 0 || tokens[i - 1].word !== tokens[i].word) &&
      (i + wanted.length === tokens.length ||
        tokens[i + wanted.length - 1].word !== tokens[i + wanted.length].word)
    )
      hits.push(i);
  if (hits.length !== 1) return null;
  const i = hits[0];
  return [tokens[i].word, tokens[i + wanted.length - 1].word + 1];
}
