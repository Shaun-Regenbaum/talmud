/**
 * Bold the opening words the printed daf sets in heavy type:
 *
 *   - main column: the section label (מתני׳ / גמ׳) and the word after it;
 *   - Rashi / Tosafot: each piece's dibbur hamatchil (the quoted lemma).
 *
 * Both run on the raw HTML BEFORE tokenizeHebrewHtml. They only add wrapper
 * spans at whitespace boundaries, so word tokens and their data-word-index
 * values are unchanged.
 */

// Hebrew points and cantillation that may sit between letters (Sefaria text is
// pointed; HebrewBooks text is not). Geresh U+05F3 is outside this range.
const N = '[\\u0591-\\u05C7]*';
const GERESH = "[׳']";
const MATNI = `מ${N}ת${N}נ${N}י${N}${GERESH}`;
const GEM = `ג${N}מ${N}${GERESH}`;
const LABEL = `(?:${MATNI}|${GEM})`;

// HebrewBooks: <span class="shastitle4">מתני'</span> מאימתי ...
const HB_LABEL_THEN_WORD = new RegExp(
  `(<span class="shastitle4">\\s*${LABEL}\\s*</span>)(\\s+)([^\\s<]+)`,
  'g',
);
// Sefaria: <strong><big>גְּמָ׳</big></strong> לְמָה ...  (either nesting order)
const SEF_LABEL_THEN_WORD = new RegExp(
  `(<(strong|big)><(strong|big)>\\s*${LABEL}\\s*</\\3></\\2>)(\\s+)([^\\s<]+)`,
  'g',
);
// Sefaria leaves מַתְנִי׳ plain and bolds the word after it. Only a label right
// before Sefaria's bold opener is a section start; a bare מתני׳ elsewhere is
// the Gemara quoting the Mishnah.
const SEF_BARE_MATNI = new RegExp(`(^|[\\s>])(${MATNI})(?=\\s*<(?:strong|big)>)`, 'g');

export function boldSectionOpeners(html: string): string {
  if (!html) return html;
  return html
    .replace(HB_LABEL_THEN_WORD, '$1$2<span class="daf-opener">$3</span>')
    .replace(SEF_LABEL_THEN_WORD, '$1$4<span class="daf-opener">$5</span>')
    .replace(SEF_BARE_MATNI, '$1<span class="daf-opener">$2</span>');
}

// A lemma longer than this is almost certainly not one; leave the piece alone.
const MAX_DH_WORDS = 15;
// "lemma - comment" (Sefaria's usual form). The dash must follow whitespace so
// the cut falls between words.
const DASH_RE = /\s[-–—]/;
// "lemma. comment" (common in Tosafot). The period must be followed by space.
const PERIOD_RE = /\.(?=\s)/;

/**
 * Wrap the dibbur hamatchil of one Rashi / Tosafot piece in
 * <span class="daf-dh">. Returns the piece unchanged when no lemma is found.
 */
export function boldDibburHamatchil(piece: string): string {
  if (!piece) return piece;
  // Only look at the plain text before any markup.
  const lt = piece.indexOf('<');
  const head = lt === -1 ? piece : piece.slice(0, lt);
  const lead = head.length - head.trimStart().length;

  let end = -1;
  const dash = DASH_RE.exec(head);
  if (dash) {
    end = dash.index; // stop before the whitespace that precedes the dash
  } else {
    const dot = PERIOD_RE.exec(head);
    if (dot) end = dot.index + 1; // keep the period with the lemma
  }
  if (end <= lead) return piece;

  const dh = piece.slice(lead, end);
  // A lemma never carries a citation or a closing colon.
  if (/[():]/.test(dh)) return piece;
  const words = dh.trim().split(/\s+/).length;
  if (words === 0 || words > MAX_DH_WORDS) return piece;

  return `${piece.slice(0, lead)}<span class="daf-dh">${dh}</span>${piece.slice(end)}`;
}
