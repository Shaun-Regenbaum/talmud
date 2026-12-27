/**
 * Structured translation and morphological breakdown for Biblical Hebrew /
 * Biblical Aramaic words, phrases, clauses, and verses in Tanach.
 *
 * A model proposes the shoresh, morphemes, grammar, and word-by-word glosses.
 * This module validates every part before it reaches the reader: a wrong
 * shoresh is worse than none, so any root whose consonant skeleton cannot fit
 * the word is dropped.
 */

export type WordLanguage = 'hebrew' | 'aramaic';

export const WORD_ORIGINS = [
  'egyptian',
  'persian',
  'akkadian',
  'sumerian',
  'greek',
  'latin',
  'arabic',
] as const;
export type WordOrigin = (typeof WORD_ORIGINS)[number];

export type MorphemeRole = 'prefix' | 'root' | 'suffix';

export interface WordMorpheme {
  /** Hebrew piece as written or stripped (e.g. "וַ", "בְּ", "אמר", "ָם"). */
  he: string;
  role: MorphemeRole;
  /** Short plain-language meaning in the reader's language (e.g. "and", "say", "them"). */
  gloss: string;
}

export interface SingleWordBreakdown {
  kind: 'word';
  /** Concise in-context translation in the reader's language. */
  translation: string;
  /** Validated shoresh (bare Hebrew letters), or null when none applies or unsure. */
  root: string | null;
  /** Short core meaning of the shoresh in the reader's language, only when root is set. */
  rootMeaning: string | null;
  /** Dictionary/base form (lemma) in Hebrew when helpful and distinct. */
  lemma: string | null;
  /** Compact plain-language grammar note in the reader's language (binyan, tense, construct, etc.). */
  grammar: string | null;
  /** Set when Biblical Aramaic (e.g. Daniel/Ezra) or explicitly Hebrew. */
  language: WordLanguage | null;
  /** Set only for loanwords from outside Hebrew and Aramaic. Never set together with root. */
  origin: { language: WordOrigin; word: string | null; meaning: string | null } | null;
  /** Morpheme building blocks (prefix + root + suffix) ordered right-to-left. */
  parts: WordMorpheme[];
}

export interface PhraseWordBreakdown {
  /** Word from the phrase or sentence. */
  he: string;
  /** Short in-context gloss in the reader's language. */
  gloss: string;
  /** Validated shoresh (bare Hebrew letters), or null. */
  root: string | null;
}

export interface PhraseBreakdown {
  kind: 'phrase';
  /** Natural in-context translation of the phrase, clause, or verse. */
  translation: string;
  /** Word-by-word gloss and validated shoresh breakdown. */
  words: PhraseWordBreakdown[];
}

export type TanachBreakdown = SingleWordBreakdown | PhraseBreakdown;

// Vowel points and cantillation. Not the maqaf (U+05BE): it joins two words.
const NIKUD = /[\u0591-\u05BD\u05BF-\u05C7]/g;
const EDGE_PUNCTUATION = /^[^\u05D0-\u05EA"'\u05F3\u05F4]+|[^\u05D0-\u05EA"'\u05F3\u05F4]+$/g;
const PLAIN_HEBREW_WORD = /^[\u05D0-\u05EA]{2,}$/;

/** Strip vowel marks, cantillation, and edge punctuation, turning maqaf into space. */
export function plainWord(word: string): string {
  return word
    .normalize('NFC')
    .replace(NIKUD, '')
    .replace(/\u05BE/g, ' ')
    .trim()
    .replace(EDGE_PUNCTUATION, '');
}

/** True when the selection is a single Hebrew/Aramaic word eligible for full shoresh breakdown. */
export function wordBreakdownEligible(query: string): boolean {
  return PLAIN_HEBREW_WORD.test(plainWord(query));
}

/** Stable djb2 short hash for context-aware cache keys. */
export function shortHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const FINAL_TO_PLAIN: Record<string, string> = { ם: 'מ', ן: 'נ', ץ: 'צ', ף: 'פ', ך: 'כ' };
const PLAIN_TO_FINAL: Record<string, string> = { מ: 'ם', נ: 'ן', צ: 'ץ', פ: 'ף', כ: 'ך' };

function plainLetters(s: string): string[] {
  return [...s.replace(/[^\u05D0-\u05EA]/g, '')].map((ch) => FINAL_TO_PLAIN[ch] ?? ch);
}

/** Letters that frequently drop out or alternate in weak Biblical Hebrew roots. */
const WEAK = new Set(['א', 'ה', 'ו', 'י']);
const UNCHECKABLE_ROOTS = new Set(['הוה', 'הוי', 'היה', 'אוה']);
const VOWEL_LETTERS = new Set(['ו', 'י']);

/**
 * Could this shoresh belong to this word? Every sturdy (non-weak) letter of the
 * root must appear in the word in order. Weak letters (א/ה/ו/י), an initial נ
 * (נצל -> להצילם, נכה -> ויך), the initial ל of לקח (קח, ויקח), and the final
 * נ of נתן (תת) may drop out.
 */
export function rootFitsWord(root: string, word: string): boolean {
  return rootLetterPositions(root, plainLetters(plainWord(word))) !== null;
}

function rootLetterPositions(root: string, w: string[]): number[] | null {
  const r = plainLetters(root);
  if (r.length < 3 || r.length > 4) return null;
  const key = r.join('');
  const mayDrop = (i: number) =>
    r.length === 3 &&
    (WEAK.has(r[i]) ||
      (i === 0 && r[i] === 'נ') ||
      (i === 0 && key === 'לקח') ||
      (i === 2 && key === 'נתנ'));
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

function tightestMatch(r: string[], required: number[], w: string[]): Map<number, number> | null {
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
    if (!best || match.size > best.size || (match.size === best.size && span <= bestSpan)) {
      best = match;
      bestSpan = span;
    }
  }
  return best;
}

const RIDES_ON_LETTER = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/;

/**
 * Split a vocalized Hebrew word into root vs non-root runs so the popup can
 * highlight the shoresh letters directly inside the word while preserving
 * nikud and cantillation marks on their letters.
 */
export function markRootLetters(
  word: string,
  root: string | null | undefined,
): Array<{ text: string; root: boolean }> {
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
  ['egyptian', /egypt/],
  ['persian', /persian|avest|iranian|pahlavi/],
  ['akkadian', /akkad|assyr|babylon/],
  ['sumerian', /sumer/],
  ['greek', /greek/],
  ['latin', /latin/],
  ['arabic', /arab/],
];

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

function cleanString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed || /^(null|none|n\/a|-)$/i.test(trimmed)) return null;
  return trimmed.slice(0, maxLen);
}

function validatedRoot(rawRoot: unknown, word: string): string | null {
  if (typeof rawRoot !== 'string') return null;
  const letters = plainLetters(rawRoot);
  if (letters.length < 3 || letters.length > 4) return null;
  if (!rootFitsWord(letters.join(''), word)) return null;
  return withFinalLetter(letters);
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const block = cleaned.match(/\{[\s\S]*\}/);
  if (!block) return null;
  try {
    const parsed: unknown = JSON.parse(block[0]);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

const VALID_ROLES = new Set<MorphemeRole>(['prefix', 'root', 'suffix']);

/** Validate and normalize a model JSON reply into a safe TanachBreakdown, or null. */
export function breakdownFromModel(
  raw: string,
  query: string,
  isSingleWord: boolean,
): TanachBreakdown | null {
  const reply = parseJsonObject(raw);
  if (!reply) return null;

  const translation = cleanString(reply.translation, isSingleWord ? 180 : 600);
  if (!translation) return null;

  if (!isSingleWord) {
    const rawWords = Array.isArray(reply.words) ? reply.words : [];
    const words: PhraseWordBreakdown[] = [];
    for (const item of rawWords.slice(0, 20)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const he = cleanString(rec.he, 60);
      const gloss = cleanString(rec.gloss, 120);
      if (!he || !gloss || !/[\u05D0-\u05EA]/.test(he)) continue;
      const root = validatedRoot(rec.root, he);
      words.push({ he, gloss, root });
    }
    return { kind: 'phrase', translation, words };
  }

  const isName = reply.kind === 'name';
  const saysBorrowed =
    typeof reply.origin === 'string' && !/^(|null|none|n\/a)$/i.test(reply.origin.trim());
  const originLang = saysBorrowed ? originOf(reply.origin) : null;
  const origin =
    !isName && originLang ? { language: originLang, ...sourceWordOf(reply.origin_word) } : null;

  const root = !isName && !origin ? validatedRoot(reply.root, query) : null;
  const rootMeaning = root ? cleanString(reply.root_meaning, 90) : null;
  const rawLemma = cleanString(reply.lemma, 40);
  const lemma = rawLemma && /[\u05D0-\u05EA]/.test(rawLemma) ? rawLemma : null;
  const grammar = cleanString(reply.grammar, 140);
  const language = origin ? null : languageOf(reply.language);

  const rawParts = Array.isArray(reply.parts) ? reply.parts : [];
  const parts: WordMorpheme[] = [];
  for (const item of rawParts.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const he = cleanString(rec.he, 30);
    const role = typeof rec.role === 'string' ? (rec.role.toLowerCase() as MorphemeRole) : null;
    const gloss = cleanString(rec.gloss, 60);
    if (!he || !role || !VALID_ROLES.has(role) || !gloss) continue;
    if (!/[\u0591-\u05EA]/.test(he)) continue;
    if (role === 'root') {
      if (!root) continue;
      // Keep the root chip aligned with the validated root rather than showing a mismatched one.
      parts.push({ he: root, role: 'root', gloss });
    } else {
      parts.push({ he, role, gloss });
    }
  }
  // A lone root part with no prefixes or suffixes adds nothing beyond the header's root badge.
  const usefulParts = parts.some((p) => p.role !== 'root') ? parts : [];

  return {
    kind: 'word',
    translation,
    root,
    rootMeaning,
    lemma,
    grammar,
    language,
    origin,
    parts: usefulParts,
  };
}

/** One Sefaria dictionary entry (BDB, Klein, Jastrow). */
export interface LexiconEntry {
  headword?: string;
  parent_lexicon?: string;
  language_code?: string;
  language_reference?: string;
  notes?: string | string[];
  morphology?: string;
  content?: { senses?: Array<{ definition?: string }>; morphology?: string };
}

function stripTags(html: unknown): string {
  return typeof html === 'string'
    ? html
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';
}

/** Format Sefaria BDB / Klein dictionary entries as compact prompt lines. */
export function lexiconNotes(entries: LexiconEntry[], word: string): string {
  const lines: string[] = [];
  for (const entry of entries.slice(0, 6)) {
    const senses = (entry.content?.senses ?? []).map((s) => stripTags(s.definition));
    const definition = senses.filter(Boolean).slice(0, 2).join(' | ').slice(0, 260);
    const facts: string[] = [];
    const tag = stripTags(entry.language_code);
    if (tag) facts.push(`lang: ${tag}`);
    const form = stripTags(entry.content?.morphology ?? entry.morphology);
    if (form) facts.push(`form: ${form}`);
    const notes = stripTags(Array.isArray(entry.notes) ? entry.notes.join(' ') : entry.notes);
    if (notes) facts.push(`etymology: ${notes.slice(0, 260)}`);
    const see = stripTags(entry.language_reference);
    if (see) facts.push(`see: ${see.slice(0, 80)}`);
    if (!definition && facts.length === 0) continue;
    const head = `[${entry.parent_lexicon ?? 'lexicon'}] ${entry.headword ?? word}`;
    lines.push(
      head + (facts.length ? ` (${facts.join('; ')})` : '') + (definition ? `: ${definition}` : ''),
    );
  }
  return lines.join('\n').slice(0, 1800);
}
