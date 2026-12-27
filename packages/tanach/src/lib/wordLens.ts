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

/**
 * The readers judge whether a word's root is rare; the dictionary counts the
 * uses of every word in its root family. The card gives the root's letters and
 * that count only when the two agree: a rare root with a family this small, or
 * a common root with a larger one, and in both cases a root whose letters can
 * be seen in the word. Where they part (the dictionary files a word under
 * another root, or keeps two roots with the same letters apart) the card says
 * only "rare" or "common".
 */
export const RARE_ROOT_MAX_USES = 20;

const FINAL_LETTERS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

function plainLetters(s: string): string {
  return consonants(s).replace(/[ךםןףץ]/g, (c) => FINAL_LETTERS[c]);
}

/** Length of the longest run of letters, not necessarily adjacent, that both words share in order. */
function sharedInOrder(a: string, b: string): number {
  let prev = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++) {
      cur.push(x === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Whether a root can be seen in a word: two of its letters, in order. The
 * dictionary sometimes files a word under a root it does not come from
 * (קַדְמָה under קבל), and then the card must not print that root beside it.
 */
export function rootShowsInWord(root: string, word: string): boolean {
  const letters = plainLetters(root);
  return sharedInOrder(letters, plainLetters(word)) >= Math.min(2, letters.length);
}

/** What the card says about a checked word's root. */
export type RootFact =
  | { kind: 'rare'; root?: string; uses?: number }
  | { kind: 'common'; root?: string; uses?: number; related?: string }
  | { kind: 'form'; related?: string }
  | { kind: 'unclear' }
  | { kind: 'name' };

/** Null for a word with no checked entry: nothing was judged about its root. */
export function rootFact(lemma: Lemma): RootFact | null {
  const counted =
    lemma.r && lemma.rc !== undefined && rootShowsInWord(lemma.r, lemma.h)
      ? { root: lemma.r, uses: lemma.rc }
      : null;
  switch (lemma.k) {
    case 'rare-root':
      return counted && counted.uses <= RARE_ROOT_MAX_USES
        ? { kind: 'rare', ...counted }
        : { kind: 'rare' };
    case 'common-root':
      return counted && counted.uses > RARE_ROOT_MAX_USES
        ? { kind: 'common', ...counted, related: lemma.rel }
        : { kind: 'common', related: lemma.rel };
    case 'variant':
      return { kind: 'form', related: lemma.rel };
    case 'unclear':
      return { kind: 'unclear' };
    case 'name':
      return { kind: 'name' };
    default:
      return null;
  }
}

/** Places the card lists before "and N more". */
export const PLACES_SHOWN = 5;

const BOOK_SHORT: Record<string, string> = {
  Genesis: 'Gen.',
  Exodus: 'Ex.',
  Leviticus: 'Lev.',
  Numbers: 'Num.',
  Deuteronomy: 'Deut.',
  Joshua: 'Josh.',
  Judges: 'Judg.',
  'I Samuel': 'I Sam.',
  'II Samuel': 'II Sam.',
  Isaiah: 'Isa.',
  Jeremiah: 'Jer.',
  Ezekiel: 'Ezek.',
  Hosea: 'Hos.',
  Obadiah: 'Obad.',
  Micah: 'Mic.',
  Nahum: 'Nah.',
  Habakkuk: 'Hab.',
  Zephaniah: 'Zeph.',
  Haggai: 'Hag.',
  Zechariah: 'Zech.',
  Malachi: 'Mal.',
  Psalms: 'Ps.',
  Proverbs: 'Prov.',
  'Song of Songs': 'Song',
  Lamentations: 'Lam.',
  Ecclesiastes: 'Eccl.',
  Esther: 'Esth.',
  Daniel: 'Dan.',
  Nehemiah: 'Neh.',
  'I Chronicles': 'I Chron.',
  'II Chronicles': 'II Chron.',
};

/** "Deuteronomy 25:3" as "Deut. 25:3". A book with a short name keeps it. */
export function shortPlace(place: string): string {
  const cut = place.lastIndexOf(' ');
  if (cut < 0) return place;
  const book = place.slice(0, cut);
  return `${BOOK_SHORT[book] ?? book}${place.slice(cut)}`;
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
 * Wrap rare/noted words (`.rw`) AND every ordinary word (`.tw`) with its
 * zero-based verse word index (`data-wi`) so readers can tap any word to
 * translate and break it down without altering `markVerseHtml`'s contract.
 */
export function markInteractiveVerseHtml(
  html: string,
  marks: WordMark[] | undefined,
  notes?: WordNote[],
): string {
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
  const noted = new Set<number>();
  for (const n of notes ?? []) {
    const at = words.findIndex((w) => w.letters === n.letters && w.k === n.k);
    if (at < 0) continue;
    noted.add(at);
    if (!want.has(at)) want.set(at, { lemma: '', form: '' });
  }
  words.forEach(({ letters: cons, k, first: i, last: end }, at) => {
    const range = balancedRange(pieces, i, end);
    if (!range) return;
    const hit = want.get(at);
    if (hit) {
      const cls = noted.has(at) ? 'rw rw-n' : 'rw';
      const form = hit.form ? ` data-kq="${hit.form}"` : '';
      pieces[range[0]].before =
        `<span class="${cls}" data-wi="${at}" data-lemma="${hit.lemma}" data-w="${cons}" data-k="${k}"${form}>`;
      pieces[range[1]].after = '</span>';
    } else {
      pieces[range[0]].before = `<span class="tw" data-wi="${at}">`;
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
