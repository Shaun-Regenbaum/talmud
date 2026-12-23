/**
 * What a reader is told about one tapped word besides its translation: the
 * language it is in, the language it was borrowed from, and its shoresh.
 *
 * A model proposes these. This file decides what is safe to show. A wrong
 * shoresh is worse than none, so anything that fails a check here is dropped
 * and the reader sees nothing for that part.
 */

export type WordLanguage = 'hebrew' | 'aramaic';

export const WORD_ORIGINS = [
  'greek',
  'latin',
  'persian',
  'akkadian',
  'sumerian',
  'arabic',
  'egyptian',
] as const;
export type WordOrigin = (typeof WORD_ORIGINS)[number];

export interface WordInfo {
  /** null when the spelling is the same in Hebrew and Aramaic, for a name,
   *  and for a borrowed word (the borrowing is the interesting fact there). */
  language: WordLanguage | null;
  /** Set only for a word borrowed from outside Hebrew and Aramaic. `word` is
   *  the source word in Latin or Greek letters, `meaning` a short English gloss. */
  origin: { language: WordOrigin; word: string | null; meaning: string | null } | null;
  /** The shoresh in Hebrew letters. Never set together with `origin`. */
  root: string | null;
}

export const NO_WORD_INFO: WordInfo = { language: null, origin: null, root: null };

export function hasWordInfo(info: WordInfo | null | undefined): info is WordInfo {
  return !!info && (info.language !== null || info.origin !== null || info.root !== null);
}

// Vowel points and cantillation. Not the maqaf (U+05BE): it joins two words.
const NIKUD = /[\u0591-\u05BD\u05BF-\u05C7]/g;
const EDGE_PUNCTUATION = /^[^\u05D0-\u05EA"'\u05F3\u05F4]+|[^\u05D0-\u05EA"'\u05F3\u05F4]+$/g;
const PLAIN_HEBREW_WORD = /^[\u05D0-\u05EA]{2,}$/;

/** The word as the checks read it: no vowel points, no punctuation at its edges. */
export function plainWord(word: string): string {
  return word
    .normalize('NFC')
    .replace(NIKUD, '')
    .replace(/\u05BE/g, ' ')
    .trim()
    .replace(EDGE_PUNCTUATION, '');
}

/**
 * Only one plain word is worth asking about. A phrase has no single shoresh.
 * An abbreviation (קמ"ל, וכו') has to be expanded first, and without that the
 * model named the wrong words in a third of the cases tried.
 */
export function wordInfoEligible(word: string): boolean {
  return PLAIN_HEBREW_WORD.test(plainWord(word));
}

const FINAL_TO_PLAIN: Record<string, string> = { ם: 'מ', ן: 'נ', ץ: 'צ', ף: 'פ', ך: 'כ' };
const PLAIN_TO_FINAL: Record<string, string> = { מ: 'ם', נ: 'ן', צ: 'ץ', פ: 'ף', כ: 'ך' };

function plainLetters(s: string): string[] {
  return [...s.replace(/[^\u05D0-\u05EA]/g, '')].map((ch) => FINAL_TO_PLAIN[ch] ?? ch);
}

/** Letters that often drop out of a word or swap for one another. */
const WEAK = new Set(['א', 'ה', 'ו', 'י']);
/** A root with no letter that can be looked for (only weak letters, or a
 *  first נ and two weak ones) cannot be checked the usual way. Only these
 *  known ones pass, and only for a word that has the root's first letter with
 *  another weak letter after it (הוי for ליהוי, not for כתב). */
const UNCHECKABLE_ROOTS = new Set(['הוה', 'הוי', 'היה', 'אוה']);

/**
 * Could this shoresh be behind this word? Every letter of the root that does
 * not normally drop out has to appear in the word, in order.
 *
 * This caught half of the wrong roots in testing: the model sometimes answers
 * with a sister root from the other language (ישב for יתיב) or a synonym
 * (סעד for מסתייעא). It cannot catch a wrong guess at a dropped letter
 * (אפק for אפיק, where the root is נפק).
 */
export function rootFitsWord(root: string, word: string): boolean {
  return rootLetterPositions(root, plainLetters(plainWord(word))) !== null;
}

/** Letters that often stand for a vowel between two root letters. */
const VOWEL_LETTERS = new Set(['ו', 'י']);

/**
 * Where the letters of a shoresh sit among the Hebrew letters of a word, or
 * null when the shoresh does not fit the word. A root letter that has dropped
 * out of the word has no position, so קום in ואוקמיה gives the ק and the מ.
 *
 * Whether a root fits is decided by its sturdy letters alone, as it always
 * was. Which letters to colour is a guess on top of that, and it leans towards
 * colouring too few: a weak letter is only claimed for the root when it sits
 * right where the root letter would be.
 */
function rootLetterPositions(root: string, w: string[]): number[] | null {
  const r = plainLetters(root);
  if (r.length < 3 || r.length > 4) return null;
  // A weak letter, or a first נ (נפק gives אפיק), may be missing, so it is not
  // required. A four-letter root (תרגם, פרנס) shows all its letters.
  const mayDrop = (i: number) => r.length === 3 && (WEAK.has(r[i]) || (i === 0 && r[i] === 'נ'));
  const required = r.map((_, i) => i).filter((i) => !mayDrop(i));
  const at: Array<number | null> = r.map(() => null);
  if (required.length === 0) {
    if (!UNCHECKABLE_ROOTS.has(r.join(''))) return null;
    const first = w.indexOf(r[0]);
    if (first < 0 || !w.slice(first + 1).some((ch) => WEAK.has(ch))) return null;
    at[0] = first;
  } else {
    const sturdy = tightestMatch(r, required, w);
    if (!sturdy) return null;
    for (const [i, position] of sturdy) at[i] = position;
  }

  // A weak letter before a placed one. Between two placed letters any spot
  // will do. With nothing placed before it, it must touch the letter after it:
  // the י that opens יוציא is the future tense, not the י of יצא. Only a
  // second root letter may stand one vowel letter away (the ה of יהב in יהיב).
  for (let i = r.length - 1; i >= 0; i--) {
    if (at[i] !== null || !mayDrop(i)) continue;
    const next = at.slice(i + 1).find((position) => position !== null);
    if (next == null) continue;
    const before = at
      .slice(0, i)
      .reverse()
      .find((position) => position !== null);
    if (before != null) {
      const found = w.lastIndexOf(r[i], next - 1);
      if (next > 0 && found > before) at[i] = found;
    } else if (w[next - 1] === r[i]) {
      at[i] = next - 1;
    } else if (i > 0 && VOWEL_LETTERS.has(w[next - 1]) && w[next - 2] === r[i]) {
      at[i] = next - 2;
    }
  }
  // A weak letter after the last placed one: right after it, or one vowel
  // letter on (the א of יצא in מוציא).
  let last = -1;
  for (let i = 0; i < r.length; i++) {
    const placed = at[i];
    if (placed !== null) {
      last = placed;
      continue;
    }
    if (last < 0 || !mayDrop(i) || at.slice(i + 1).some((position) => position !== null)) {
      continue;
    }
    if (w[last + 1] === r[i]) last = last + 1;
    else if (VOWEL_LETTERS.has(w[last + 1]) && w[last + 2] === r[i]) last = last + 2;
    else continue;
    at[i] = last;
  }
  return at.filter((position): position is number => position !== null);
}

/**
 * Place the letters that must be in the word, in order, as close together as
 * the word allows. A prefix that shares a letter with the root is then left
 * out: ישב in שישב is the second ש, and תרגם in תתרגם the second ת.
 */
function tightestMatch(r: string[], required: number[], w: string[]): Map<number, number> | null {
  // A doubled root (קלל, עלל) often shows its last letter once: להקל, עייל.
  const lastMayBeMissing = r.length === 3 && r[1] === r[2];
  let best: Map<number, number> | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;
  for (let start = 0; start < w.length; start++) {
    if (w[start] !== r[required[0]]) continue;
    const match = new Map<number, number>([[required[0], start]]);
    let from = start + 1;
    let complete = true;
    for (const i of required.slice(1)) {
      const found = w.indexOf(r[i], from);
      if (found >= 0) {
        match.set(i, found);
        from = found + 1;
      } else if (!(i === 2 && lastMayBeMissing)) {
        complete = false;
        break;
      }
    }
    if (!complete) continue;
    const span = from - start;
    // More letters found wins, then the tighter fit, then the later start.
    if (!best || match.size > best.size || (match.size === best.size && span <= bestSpan)) {
      best = match;
      bestSpan = span;
    }
  }
  return best;
}

/** Vowel points and cantillation marks that ride on a letter. Not the maqaf,
 *  the paseq, the sof pasuq or the inverted nun, which stand on their own. */
const RIDES_ON_LETTER = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/;

/**
 * The word as printed, cut into runs of letters that belong to the shoresh
 * and runs that were added around it, so the reader can colour the root
 * inside the word. Vowel points stay with their letter. When the shoresh does
 * not fit the word, the whole word comes back as one plain run.
 */
export function markRootLetters(
  word: string,
  root: string | null | undefined,
): Array<{ text: string; root: boolean }> {
  // The same spelling the check reads: שׁ as one sign becomes ש and its dot.
  const printed = word.normalize('NFC');
  const positions = root ? rootLetterPositions(root, plainLetters(printed)) : null;
  if (!positions || positions.length === 0) return [{ text: word, root: false }];
  const marked = new Set(positions);
  const runs: Array<{ text: string; root: boolean }> = [];
  let letter = -1;
  let inRoot = false;
  for (const ch of printed) {
    if (/[\u05D0-\u05EA]/.test(ch)) {
      letter++;
      inRoot = marked.has(letter);
    } else if (!RIDES_ON_LETTER.test(ch)) {
      inRoot = false;
    }
    const last = runs[runs.length - 1];
    if (last && last.root === inRoot) last.text += ch;
    else runs.push({ text: ch, root: inRoot });
  }
  return runs;
}

function withFinalLetter(letters: string[]): string {
  const last = letters[letters.length - 1];
  return [...letters.slice(0, -1), PLAIN_TO_FINAL[last] ?? last].join('');
}

const ORIGIN_PATTERNS: Array<[WordOrigin, RegExp]> = [
  ['greek', /greek/],
  ['latin', /latin/],
  ['persian', /persian|avest|iranian|pahlavi/],
  ['akkadian', /akkad|assyr|babylon/],
  ['sumerian', /sumer/],
  ['arabic', /arab/],
  ['egyptian', /egypt/],
];

/** "Old Persian", "Latin (via Greek)" → the language named first, if we have a label for it. */
function originOf(value: unknown): WordOrigin | null {
  if (typeof value !== 'string') return null;
  const s = value.toLowerCase();
  let best: { origin: WordOrigin; at: number } | null = null;
  for (const [origin, pattern] of ORIGIN_PATTERNS) {
    const at = s.search(pattern);
    if (at >= 0 && (!best || at < best.at)) best = { origin, at };
  }
  return best?.origin ?? null;
}

const SOURCE_WORD = /^[\p{Script=Latin}\p{Script=Greek}\p{M}'’ -]{2,40}$/u;

/** "synedrion (council)" → the word and its meaning. Anything odd is dropped. */
function sourceWordOf(value: unknown): { word: string | null; meaning: string | null } {
  if (typeof value !== 'string') return { word: null, meaning: null };
  const m = value.trim().match(/^([^()]+?)\s*(?:\(([^()]{1,60})\))?$/);
  const word = m?.[1]?.trim() ?? '';
  if (!SOURCE_WORD.test(word)) return { word: null, meaning: null };
  return { word, meaning: m?.[2]?.trim() || null };
}

function languageOf(value: unknown): WordLanguage | null {
  if (typeof value !== 'string') return null;
  const s = value.toLowerCase();
  const hebrew = s.includes('hebrew');
  const aramaic = s.includes('aram');
  if (hebrew === aramaic) return null;
  return hebrew ? 'hebrew' : 'aramaic';
}

/**
 * Turn the model's reply into what the reader may be shown.
 *
 * Returns null when the reply is not the JSON object asked for, so the caller
 * can treat it as a failed call and not save it. A reply that parses but has
 * nothing safe to show comes back as NO_WORD_INFO, which is worth saving: the
 * same word in the same sentence will give the same nothing.
 */
export function wordInfoFromModel(raw: string, word: string): WordInfo | null {
  const block = raw.match(/\{[\s\S]*\}/);
  if (!block) return null;
  let reply: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(block[0]);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    reply = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  if (reply.kind === 'name' || reply.kind === 'abbreviation') return NO_WORD_INFO;

  const saysBorrowed =
    typeof reply.origin === 'string' && !/^(|null|none|n\/a)$/i.test(reply.origin.trim());
  if (saysBorrowed) {
    const language = originOf(reply.origin);
    if (!language) return NO_WORD_INFO;
    return { language: null, origin: { language, ...sourceWordOf(reply.origin_word) }, root: null };
  }

  const letters = typeof reply.root === 'string' ? plainLetters(reply.root) : [];
  const root =
    letters.length > 0 && rootFitsWord(letters.join(''), word) ? withFinalLetter(letters) : null;
  return { language: languageOf(reply.language), origin: null, root };
}

/** One Sefaria dictionary entry, as much of it as the notes below read. */
export interface LexiconEntry {
  headword?: string;
  parent_lexicon?: string;
  language_code?: string;
  language_reference?: string;
  notes?: string | string[];
  morphology?: string;
  content?: { senses?: Array<{ definition?: string }>; morphology?: string };
}

function plainText(html: unknown): string {
  return typeof html === 'string'
    ? html
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';
}

/**
 * The dictionary entries for a word as plain lines for the model, keeping what
 * says where a word comes from: Jastrow's language tag ("ch." for Aramaic),
 * Klein's etymology note ("Gk. synedrion"), the form. With only the
 * definitions the model named the source of 55 of 71 borrowed words; with
 * these lines, 66.
 */
export function lexiconNotes(entries: LexiconEntry[], word: string): string {
  const lines: string[] = [];
  for (const entry of entries.slice(0, 6)) {
    const senses = (entry.content?.senses ?? []).map((s) => plainText(s.definition));
    const definition = senses.filter(Boolean).slice(0, 2).join(' | ').slice(0, 260);
    const facts: string[] = [];
    const tag = plainText(entry.language_code);
    if (tag) facts.push(`lang tag: ${tag}`);
    const form = plainText(entry.content?.morphology ?? entry.morphology);
    if (form) facts.push(`form: ${form}`);
    const notes = plainText(Array.isArray(entry.notes) ? entry.notes.join(' ') : entry.notes);
    if (notes) facts.push(`etymology: ${notes.slice(0, 300)}`);
    const see = plainText(entry.language_reference);
    if (see) facts.push(`see: ${see.slice(0, 80)}`);
    if (!definition && facts.length === 0) continue;
    const head = `[${entry.parent_lexicon ?? 'lexicon'}] ${entry.headword ?? word}`;
    lines.push(
      head + (facts.length ? ` (${facts.join('; ')})` : '') + (definition ? `: ${definition}` : ''),
    );
  }
  return lines.join('\n').slice(0, 1800);
}
