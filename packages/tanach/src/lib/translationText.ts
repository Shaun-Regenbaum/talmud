/**
 * A verse translation as plain text. Sefaria's translations arrive with styling
 * tags, footnotes and HTML entities; the reader shows them as ordinary text, so
 * nothing from outside is ever placed on the page as HTML.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  thinsp: ' ',
  ensp: ' ',
  emsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

function decodeEntity(whole: string, body: string): string {
  if (body.startsWith('#')) {
    const code = /^#x/i.test(body) ? Number.parseInt(body.slice(2), 16) : Number(body.slice(1));
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : whole;
  }
  return ENTITIES[body.toLowerCase()] ?? whole;
}

export function translationText(html: string | undefined): string {
  return (html ?? '')
    .replace(/<sup class="footnote-marker">.*?<\/sup>/g, '')
    .replace(/<i class="footnote">.*?<\/i>/g, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, decodeEntity)
    .replace(/\s+/g, ' ')
    .trim();
}

/** What the reader shows beside a verse, and which language it is really in. */
export interface VerseTranslation {
  text: string;
  /** The language of `text`. English stands in where Sefaria has no edition in the reader's. */
  lang: 'en' | 'fr' | 'es' | 'ru' | 'it';
}

export function verseTranslation(
  verse: { en?: string; translation?: string },
  readerLang: 'en' | 'he' | 'fr' | 'es' | 'ru' | 'it',
): VerseTranslation | null {
  if (readerLang === 'he') return null;
  if (readerLang !== 'en') {
    const own = translationText(verse.translation);
    if (own) return { text: own, lang: readerLang };
  }
  const english = translationText(verse.en);
  return english ? { text: english, lang: 'en' } : null;
}
