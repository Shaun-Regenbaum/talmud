/** Rare-word marks keep their old spelling address for cached text and notes. */
export interface WordPosition {
  /** Zero-based word position; -1 means no safe match in this edition. */
  p: number;
  /** Fingerprint of the verse's letters and word boundaries. */
  h: string;
  /** Printed letters at p, and at each following word for a split form. */
  w: string[];
}

/** The sixth field preserves the source address when the displayed spelling changes. */
export type WordMark = [
  string,
  number,
  string,
  number,
  ('k' | 'q' | null)?,
  ([string, number] | null)?,
  WordPosition?,
];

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

/** Words too common to tell one sentence from another. */
const FILLER = new Set(
  'the a an of and or to in is it as that this for with by on from not be are was were its his her their which who what one two also only but so at into than then there here when where while how says say said explains explain reads read takes take means mean meaning word verse some others other'.split(
    ' ',
  ),
);

/** Share of the dispute paragraph's own words that must already be in the summary before it is left out. */
const REPEAT_SHARE = 0.8;

function englishWords(s: string): string[] {
  return s.toLowerCase().match(/[a-z]+(?:'[a-z]+)*/g) ?? [];
}

function hebrewWords(s: string): string[] {
  return (s.match(/[א-ת][֑-ׇא-ת]*/g) ?? []).map(consonants);
}

/**
 * The paragraph on who reads a disputed word which way, or undefined when the
 * summary above it has already said it. The summary of a disputed word has to
 * state the disagreement, so on many cards the two paragraphs said the same
 * thing twice.
 *
 * The paragraph stays whenever it could tell the reader something new: it
 * names a person, a verse or a Hebrew word the summary does not, or more than
 * two in ten of its other words are missing from the summary. A capitalised
 * word counts as a name even at the start of a sentence, which errs towards
 * showing the paragraph.
 */
export function disputeToShow(summary: string, dispute: string | undefined): string | undefined {
  if (!dispute) return undefined;
  const inSummary = new Set(englishWords(summary));
  const own = [...new Set(englishWords(dispute))].filter((w) => w.length > 2 && !FILLER.has(w));
  if (own.length === 0) return dispute;
  const names = dispute.match(/\b[A-Z][A-Za-z]+/g) ?? [];
  if (names.some((w) => !FILLER.has(w.toLowerCase()) && !inSummary.has(w.toLowerCase()))) {
    return dispute;
  }
  if ((dispute.match(/\d+:\d+/g) ?? []).some((verse) => !summary.includes(verse))) return dispute;
  const hebrewInSummary = new Set(hebrewWords(summary));
  if (hebrewWords(dispute).some((w) => !hebrewInSummary.has(w))) return dispute;
  const repeated = own.filter((w) => inSummary.has(w)).length;
  return repeated / own.length >= REPEAT_SHARE ? undefined : dispute;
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
  const sections: boolean[] = [];
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      if (/^<\//.test(part)) sections.pop();
      else if (!/^<(?:br|hr|img)\b/i.test(part) && !/\/>$/.test(part)) {
        sections.push(/class=["'][^"']*\bmam-spi[^"']*["']/.test(part));
      }
      pieces.push({ text: part, letters: '', before: '', after: '' });
      continue;
    }
    part.split(WORD_SPLIT).forEach((tok, i) => {
      if (!tok) return;
      pieces.push({
        text: tok,
        letters:
          i % 2 === 1 || sections.includes(true) || /^\{[ספ]\}$/.test(tok) ? '' : consonants(tok),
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

/** FNV-1a, 64 bits. Spaces make a changed word division change the fingerprint. */
export function verseFingerprint(words: readonly { letters: string }[]): string {
  let hash = 0xcbf29ce484222325n;
  for (const ch of words.map((w) => w.letters).join(' ')) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(ch.charCodeAt(0))) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

/** Check the whole address before using any part of it. */
export function validWordPosition(
  position: WordPosition,
  words: readonly { letters: string }[],
): boolean {
  if (position.p === -1) return position.w.length === 0;
  return (
    Number.isInteger(position.p) &&
    position.p >= 0 &&
    position.w.length > 0 &&
    position.w.every(
      (letters, offset) => !!letters && words[position.p + offset]?.letters === letters,
    )
  );
}

/** Wrap each addressed word without changing its text or the addresses used by notes. */
export function markVerseHtml(
  html: string,
  marks: WordMark[] | undefined,
  notes?: WordNote[],
): string {
  if ((!marks || marks.length === 0) && (!notes || notes.length === 0)) return html;
  const { pieces, words } = splitVerseHtml(html);
  const hash = marks?.some((m) => m[6]) ? verseFingerprint(words) : '';
  const want = new Map<number, { lemma: string; form: string }>();
  const conflicts = new Set<number>();
  const add = (at: number, lemma: string, form: string) => {
    if (at < 0 || conflicts.has(at)) return;
    const previous = want.get(at);
    if (previous && previous.lemma !== lemma) {
      want.delete(at);
      conflicts.add(at);
      return;
    }
    // One printed word may stand for both forms of the same dictionary word.
    // Do not call that shared underline just the written or just the read form.
    want.set(at, { lemma, form: previous && previous.form !== form ? '' : form });
  };
  for (const [cons, k, lemma, , form, , position] of marks ?? []) {
    if (position && position.h === hash) {
      if (validWordPosition(position, words)) {
        position.w.forEach((_, offset) => {
          add(position.p + offset, lemma, form ?? '');
        });
      }
    } else {
      add(
        words.findIndex((w) => w.letters === cons && w.k === k),
        lemma,
        form ?? '',
      );
    }
  }
  // Notes always address the displayed letters and copy, including split forms.
  const noted = new Set<number>();
  for (const n of notes ?? []) {
    const at = words.findIndex((w) => w.letters === n.letters && w.k === n.k);
    if (at < 0) continue;
    noted.add(at);
    if (!want.has(at)) want.set(at, { lemma: '', form: '' });
  }
  words.forEach(({ letters: cons, k, first: i, last: end }, at) => {
    const hit = want.get(at);
    const range = hit ? balancedRange(pieces, i, end) : null;
    if (hit && range) {
      const cls = noted.has(at) ? 'rw rw-n' : 'rw';
      const form = hit.form ? ` data-kq="${hit.form}"` : '';
      pieces[range[0]].before =
        `<span class="${cls}" data-lemma="${hit.lemma}" data-w="${cons}" data-k="${k}"${form}>`;
      pieces[range[1]].after = '</span>';
    }
  });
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
