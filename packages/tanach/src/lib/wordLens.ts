/**
 * Word lens: underline rare words in a verse and say how rare they are.
 *
 * The concordance is built offline by scripts/build-words.mjs from the Open
 * Scriptures Hebrew Bible. Each book file lists, per verse, the words whose
 * dictionary form is rare: [letters, which occurrence in the verse, lemma key,
 * uses in this exact spelling]. We find those words in the verse text by their
 * letters, not by position. The build can align the source with the displayed
 * edition and save that spelling and copy number when the match is certain.
 * Unknown differences still drop an underline. scripts/check-words.mjs checks
 * each mark against its original source word.
 */

/**
 * [letters, nth occurrence of those letters in the verse, lemma key, uses of
 * this spelling], plus a fifth element where the text has a written form
 * (ketiv) and a read form (qere): 'k' for the written one, 'q' for the read one.
 * A remapped mark keeps its OSHB letters and copy number in the sixth element.
 * The first two fields always address the displayed text, just as notes do.
 */
export type WordMark = [string, number, string, number, ('k' | 'q' | null)?, [string, number]?];

export interface BookWords {
  book: string;
  words: Record<string, WordMark[]>;
}

export interface WordSource {
  ref: string;
  quote: string;
  says: string;
}

/** A checked note about one word in one verse, with the passages it rests on. */
export interface WordNote {
  letters: string;
  k: number;
  kind: string;
  headline: string;
  body: string;
  sources: WordSource[];
}

export interface BookNotes {
  book: string;
  notes: Record<string, WordNote[]>;
}

export interface Lemma {
  /**
   * Hebrew dictionary form. From the same dictionary entry as `m` when there
   * is one (the entry for the exact key), otherwise Strong's for the number.
   */
  h: string;
  /** Short dictionary meaning: `m` when there is one, otherwise `s`. */
  g: string;
  /** Checked short meaning. Its presence tells the reader to fetch the entry on tap. */
  e?: string;
  /** How rare the word and its root are, according to the checked entry. */
  k?: 'rare-root' | 'common-root' | 'variant' | 'name' | 'unclear';
  /** Related word supplied by the entry, including its gloss when given. */
  rel?: string;
  /** 1 when the checked meaning is uncertain, so the first tap can say so immediately. */
  u?: 1;
  /** Uses in the whole Tanach. Names are not counted, and a written form and its read form count once. */
  c: number;
  /** The place of every use, as "Genesis 27:36". Always `c` entries. */
  o: string[];
  /** Short meaning from Strong's dictionary (1890), for the number. */
  s?: string;
  /** Short meaning from the Open Scriptures lexical index, for the exact key. */
  m?: string;
  /** Root letters, without vowels. */
  r?: string;
  /** Uses of every word of that root together, counted like `c`. */
  rc?: number;
  /** 1 when the word is Aramaic. */
  a?: 1;
}

/** Details loaded from the bucket on a tap. */
export interface WordEntryDetail {
  checks: { readers: number; strength: number };
  summary: string;
  sources: WordSource[];
  dispute?: string;
}

/** Keys with the same dictionary number, including its lettered forms, share a file. */
export function entryBucket(key: string): string {
  return String(Math.floor(Number.parseInt(key, 10) / 200));
}

export type LemmaIndex = Record<string, Lemma>;

export function wordMeaning(lemma: Lemma): string {
  return lemma.e ?? lemma.g;
}

/** Letters only: drops vowels, cantillation marks and maqaf. */
export function consonants(s: string): string {
  return s.replace(/[֑-ׇ־]/g, '').replace(/[^א-ת]/g, '');
}

/** How rare a word is, in words a reader would use. */
export function rarityLabel(count: number): string {
  if (count <= 1) return 'once';
  if (count === 2) return 'twice';
  return `${count} times`;
}

/**
 * Splits verse text into words and the gaps between them: spaces, maqaf, and
 * HTML entities. Sefaria spaces the half-lines of the songs with runs of
 * &nbsp; and sets a paseq off with &thinsp;, with no plain space beside them.
 */
const WORD_SPLIT = /((?:\s|־|&[a-z]+;|&#\d+;)+)/i;

/** Tags that style one letter inside a word (large, small, raised). A word runs on through them. */
const LETTER_TAG = /^<(\/?)(big|small|sup)\b[^>]*>$/i;

interface Piece {
  text: string;
  /** Letters of a piece of a word, or '' for a tag, a gap, or text with no letters. */
  letters: string;
  /** What to put before and after the piece. */
  before: string;
  after: string;
}

export interface VerseWord {
  letters: string;
  k: number;
  first: number;
  last: number;
}

/** The same word boundaries for the reader, notes and offline concordance build. */
export function splitVerseHtml(html: string): { pieces: Piece[]; words: VerseWord[] } {
  const pieces: Piece[] = [];
  const words: VerseWord[] = [];
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      pieces.push({ text: part, letters: '', before: '', after: '' });
      continue;
    }
    part.split(WORD_SPLIT).forEach((tok, i) => {
      if (!tok) return;
      pieces.push({
        text: tok,
        letters: i % 2 === 1 ? '' : consonants(tok),
        before: '',
        after: '',
      });
    });
  }
  const seen = new Map<string, number>();
  let i = 0;
  while (i < pieces.length) {
    if (!pieces[i].letters) {
      i++;
      continue;
    }
    // A word is one piece of text, or several joined only by letter tags.
    let end = i;
    let cons = pieces[i].letters;
    for (let j = i + 1; j < pieces.length; j++) {
      if (pieces[j].letters) {
        cons += pieces[j].letters;
        end = j;
      } else if (!LETTER_TAG.test(pieces[j].text)) {
        break;
      }
    }
    const k = (seen.get(cons) ?? 0) + 1;
    seen.set(cons, k);
    words.push({ letters: cons, k, first: i, last: end });
    i = end + 1;
  }
  return { pieces, words };
}

/**
 * Wrap each marked word in a verse's HTML in a span the reader can tap.
 * Only text outside tags is touched. Returns the HTML unchanged when there
 * are no marks.
 */
export function markVerseHtml(
  html: string,
  marks: WordMark[] | undefined,
  notes?: WordNote[],
): string {
  if ((!marks || marks.length === 0) && (!notes || notes.length === 0)) return html;
  const want = new Map<string, { lemma: string; form: string }>();
  for (const [cons, k, lemma, , form] of marks ?? []) {
    want.set(`${cons}#${k}`, { lemma, form: form ?? '' });
  }
  // A word with a note is underlined even when it is not rare.
  const noted = new Set<string>();
  for (const n of notes ?? []) {
    const key = `${n.letters}#${n.k}`;
    noted.add(key);
    if (!want.has(key)) want.set(key, { lemma: '', form: '' });
  }
  const { pieces, words } = splitVerseHtml(html);
  for (const { letters: cons, k, first: i, last: end } of words) {
    const key = `${cons}#${k}`;
    const hit = want.get(key);
    const range = hit ? balancedRange(pieces, i, end) : null;
    if (hit && range) {
      const cls = noted.has(key) ? 'rw rw-n' : 'rw';
      const form = hit.form ? ` data-kq="${hit.form}"` : '';
      pieces[range[0]].before =
        `<span class="${cls}" data-lemma="${hit.lemma}" data-w="${cons}" data-k="${k}"${form}>`;
      pieces[range[1]].after = '</span>';
    }
  }
  return pieces.map((p) => p.before + p.text + p.after).join('');
}

/**
 * The run of pieces to wrap so the span does not cut a letter tag in half.
 * A word that starts inside <small> and ends after it takes the opening tag
 * in; one that ends inside takes the closing tag in. Returns null when the
 * tags cannot be balanced, and the word is then left unmarked.
 */
function balancedRange(pieces: Piece[], first: number, last: number): [number, number] | null {
  if (first === last) return [first, last];
  let start = first;
  let end = last;
  const open: string[] = [];
  for (let j = first; j <= last; j++) {
    const tag = pieces[j].text.match(LETTER_TAG);
    if (!tag) continue;
    const name = tag[2].toLowerCase();
    if (!tag[1]) {
      open.push(name);
    } else if (open.length) {
      if (open.pop() !== name) return null;
    } else {
      // Closes a tag opened before the word: that opening tag must sit right before it.
      const prev = pieces[start - 1]?.text.match(LETTER_TAG);
      if (!prev || prev[1] || prev[2].toLowerCase() !== name) return null;
      start--;
    }
  }
  while (open.length) {
    const next = pieces[end + 1]?.text.match(LETTER_TAG);
    if (!next?.[1] || next[2].toLowerCase() !== open.pop()) return null;
    end++;
  }
  return [start, end];
}

/**
 * Which form of a written/read pair a tapped word is, or null for neither.
 *
 * The page decides first: Sefaria prints a written form in round brackets and
 * a read form in square ones, so `shown` is 'k' or 'q' there whatever the mark
 * says. Where the page prints the pair as one pointed word (`shown` is
 * 'joined'), the mark's label decides. A label on a word the page prints as an
 * ordinary word is ignored, so the popup never contradicts what is on screen.
 */
export function pairForm(
  shown: 'k' | 'q' | 'joined' | null,
  label: string | undefined,
): 'k' | 'q' | null {
  if (shown === 'k' || shown === 'q') return shown;
  if (shown === 'joined' && (label === 'k' || label === 'q')) return label;
  return null;
}

/** Marks for one verse out of a book file. */
export function marksForVerse(
  words: BookWords | null | undefined,
  chapter: number,
  verse: number,
): WordMark[] | undefined {
  return words?.words[`${chapter}:${verse}`];
}

/** The note for one word occurrence in a verse, if there is one. */
export function noteFor(
  notes: BookNotes | null | undefined,
  chapter: number,
  verse: number,
  letters: string,
  k: number,
): WordNote | undefined {
  return notes?.notes[`${chapter}:${verse}`]?.find((n) => n.letters === letters && n.k === k);
}

/** The places a word appears, one entry per verse, in book order as stored. */
export function uniquePlaces(places: string[]): string[] {
  return [...new Set(places)];
}
