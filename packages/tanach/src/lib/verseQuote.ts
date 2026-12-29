/**
 * Does a source actually quote this verse?
 *
 * Sefaria links a passage of Gemara or Midrash to a verse, and the note that
 * explains "why is this verse brought here" is written from those passages.
 * Some links point at a long passage that brings the verse far from its
 * start, or at a passage that does not bring this verse at all. Given such a
 * passage and told to answer anyway, a model invents a connection: for Exodus
 * 3:18 it took a passage about vows, said the verse was its source, and
 * misquoted the verse to fit. So before a passage reaches the model it has to
 * show the verse's own words, and a long passage is cut around them.
 *
 * Precision over recall: a passage that only alludes to the verse is left out,
 * and a verse with no passage left gets no note.
 */

/** Hebrew with vowels, cantillation and punctuation removed, one space between
 *  words, and the ways of writing the Name made alike. */
export function bareHebrew(text: string): string {
  return (
    text
      // The maqaf joins two words and sits among the vowel signs, so it goes
      // first: "וְלֹא־יָכְלָה" is two words.
      .replace(/[\u05BE\-–—]/g, ' ')
      .replace(/[\u0591-\u05C7]/g, '')
      .replace(/יהוה|יקוק|ה['׳]|י["״]י|(?<![א-ת])יי(?![א-ת])/g, 'ה')
      .replace(/[^א-ת\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * A word without the letters that only mark a vowel. The Torah writes
 * "זְבֻלוּן" as זבלון and a midrash quoting it writes זבולון; both are "זבלן"
 * here. Used only to compare, never shown.
 */
function skeleton(word: string): string {
  const bare = word.replace(/[וי]/g, '');
  return bare.length >= 2 ? bare : word;
}

const skeletons = (text: string): string =>
  bareHebrew(text).split(' ').filter(Boolean).map(skeleton).join(' ');

/** Words so common that sharing them says nothing about which verse is meant. */
const COMMON = new Set(
  'את אל על כי אשר כל לא בני ישראל ויאמר וידבר משה ה אלהים אליו אליהם לאמר הוא היא זה זאת גם עד מן עם לו לי לך לה להם בן איש ארץ הארץ מלך אם או כן הנה ואת ולא וכל בו בה בם כה מה מי שם יום אחד אלה ויהי והיה אמר'.split(
    ' ',
  ),
);

/** Pairs of neighbouring words in the verse that are worth looking for. */
function tellingPairs(verse: string): string[] {
  const words = bareHebrew(verse).split(' ').filter(Boolean);
  const pairs: string[] = [];
  for (let i = 0; i + 1 < words.length; i++) {
    const [a, b] = [words[i], words[i + 1]];
    const telling = (w: string) => w.length >= 3 && !COMMON.has(w);
    if (telling(a) || telling(b)) pairs.push(`${skeleton(a)} ${skeleton(b)}`);
  }
  return pairs;
}

/**
 * Where a source quotes the verse, as a fraction of the way through the source
 * (0 to 1), or null if it does not. Three ways to count as quoting it:
 *  - two neighbouring words of the verse appear together in the source;
 *  - one word of the verse of four letters or more appears inside quotation
 *    marks, which is how a single word is brought to be expounded ("בפרך");
 *  - the English translation gives the verse's reference, as Sefaria's
 *    translations do after a quotation.
 */
export function whereVerseIsQuoted(
  source: { he: string; en: string },
  verseHe: string,
  ref: string,
): number | null {
  const plain = skeletons(source.he);
  if (plain) {
    const padded = ` ${plain} `;
    for (const pair of tellingPairs(verseHe)) {
      const at = padded.indexOf(` ${pair} `);
      if (at >= 0) return at / padded.length;
    }
    const quoted = [...source.he.matchAll(/[״"“]([^״"”]{2,40})[״"”]/g)];
    const verseWords = new Set(
      bareHebrew(verseHe)
        .split(' ')
        .filter((w) => w.length >= 4 && !COMMON.has(w))
        .map(skeleton),
    );
    for (const hit of quoted) {
      const words = bareHebrew(hit[1]).split(' ').filter(Boolean).map(skeleton);
      if (words.length <= 2 && words.some((w) => verseWords.has(w))) {
        return (hit.index ?? 0) / Math.max(1, source.he.length);
      }
    }
  }
  const inEnglish = source.en.indexOf(ref);
  // "Exodus 2:3" must not match inside "Exodus 2:30".
  if (inEnglish >= 0 && !/\d/.test(source.en[inEnglish + ref.length] ?? '')) {
    return inEnglish / Math.max(1, source.en.length);
  }
  return null;
}

/** At most `max` characters of a text around a point given as a fraction of
 *  the way through it, opening and closing on a word. */
export function windowAround(text: string, at: number, max: number): string {
  if (text.length <= max) return text;
  const centre = Math.round(Math.min(1, Math.max(0, at)) * text.length);
  let start = Math.max(0, Math.min(text.length - max, centre - Math.round(max / 3)));
  let end = start + max;
  if (start > 0) {
    const space = text.indexOf(' ', start);
    if (space >= 0 && space < start + 40) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space > end - 40) end = space;
  }
  return `${start > 0 ? '… ' : ''}${text.slice(start, end)}${end < text.length ? ' …' : ''}`;
}
