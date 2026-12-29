/**
 * Sefaria prints a footnote inside the sentence it belongs to:
 *
 *   named him Moses,<sup class="footnote-marker">a</sup><i class="footnote">From
 *   Egyptian for “born of”; here associated with <i>mashah</i>.</i> explaining
 *
 * A note often has its own italics, so it does not end at the first </i>. An
 * earlier version thought it did, and the rest of the note was left in 455
 * verses as if it were part of the verse.
 */

const OPENS = /<i class="footnote">/g;
const MARKER = /<sup class="footnote-marker">.*?<\/sup>/gs;

/** The text with its notes taken out, and the notes in order. The markers stay
 *  in the text. */
export function splitFootnotes(html: string): { text: string; notes: string[] } {
  const notes: string[] = [];
  let text = '';
  let at = 0;
  for (const open of html.matchAll(OPENS)) {
    if (open.index < at) continue; // Inside the note just taken out.
    const start = open.index + open[0].length;
    let depth = 1;
    let end = html.length;
    let after = html.length;
    for (const tag of html.slice(start).matchAll(/<i\b[^>]*>|<\/i>/g)) {
      depth += tag[0] === '</i>' ? -1 : 1;
      if (depth === 0) {
        end = start + tag.index;
        after = end + tag[0].length;
        break;
      }
    }
    text += html.slice(at, open.index);
    notes.push(html.slice(start, end).trim());
    at = after;
  }
  return { text: text + html.slice(at), notes };
}

/** The text alone, without notes or their markers. Keeps harmless styling such
 *  as the large and small letters of the Masoretic text. */
export function stripFootnotes(html: string): string {
  return splitFootnotes(html).text.replace(MARKER, '').trim();
}
