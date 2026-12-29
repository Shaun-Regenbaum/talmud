/**
 * Does generated prose quote Hebrew that is really in its sources?
 *
 * A dvar Torah once told readers the Israelites' lives were made bitter "בחומר
 * ובבנים" (with mortar and with sons). The verse says ובלבנים (and with bricks).
 * The model had been given only the English verses and asked to quote the
 * Hebrew, so it quoted from memory. It is now given the Hebrew, and every
 * Hebrew quotation of two words or more is looked up here. One that is not in
 * the sources fails the piece, and it is written again.
 *
 * Spelling is compared loosely where Hebrew itself is loose: vowels,
 * cantillation, maqaf, full or short spelling (אותו / אתו), and an opening "and"
 * (ו) do not count.
 * Changed, missing or added letters do.
 */

const DIVINE_NAME = /יהוה|(?<![א-ת])ה['׳](?![א-ת])|(?<![א-ת])השם(?![א-ת])/g;

/** Hebrew letters and single spaces only, with the optional ו and י removed. */
export function quoteForm(text: string): string {
  return text
    .normalize('NFC')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C7]/g, '')
    .replace(/[\u05BE\u05C0]/g, ' ')
    .replace(DIVINE_NAME, ' ה ')
    .replace(/אלקי/g, 'אלהי')
    .replace(/[^א-ת\s]/g, (c) => (/["'׳״]/.test(c) ? '' : ' '))
    .replace(/[וי]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

/** Words that stand for "and so on" inside a quotation. */
const GAP = /…|\.{2,}|(?<![א-ת])(?:וגו|וכו|כו|וגומר)['׳]?(?![א-ת])/;

/** Opening mark after a space, bracket or a prefix letter (ש"הבה נתחכמה"), closing
 *  mark before a space or punctuation. Leaves abbreviations like רמב"ן alone. */
const QUOTED =
  /(?<=^|[\s([{—–\-:]|(?<![א-ת])[ובכלמשה]{1,2})["“”„«״]([^"“”„«»״\n]{3,400}?)["”“»״](?=$|[\s.,;:!?)\]}—–\-'’])/gm;

/** The Hebrew quotations of two words or more in a piece of prose. */
export function hebrewQuotes(prose: string): string[] {
  const quotes: string[] = [];
  for (const match of prose.matchAll(QUOTED)) {
    for (const piece of match[1].split(GAP)) {
      // An English quotation may hold a Hebrew phrase; look at each run of Hebrew.
      for (const run of piece.match(/[א-ת\u0591-\u05C7][א-ת\u0591-\u05C7\s'׳,־-]*/g) ?? []) {
        const words = run
          .replace(/[\s,'׳־-]+$/, '')
          .trim()
          .split(/[\s־]+/)
          .filter((w) => /[א-ת]/.test(w));
        if (words.length >= 2) quotes.push(words.join(' '));
      }
    }
  }
  return quotes;
}

/** The quotations in `prose` that cannot be found in any of the sources. */
export function misquotes(prose: string, sources: readonly string[]): string[] {
  const texts = sources.map((source) => ` ${quoteForm(source)} `);
  return [...new Set(hebrewQuotes(prose))].filter((quote) => {
    const form = quoteForm(quote);
    if (form === '') return false;
    // A quotation may leave off the first word's prefix: "מאד מאד" from "במאד
    // מאד". One letter only. Two would find "sons" (בנים) in "bricks" (בלבנים).
    const found = new RegExp(` [בכלמשה]?${form} `);
    return !texts.some((text) => found.test(text));
  });
}
