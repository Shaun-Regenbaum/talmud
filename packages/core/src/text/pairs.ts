/**
 * Which words does a Hebrew parenthesis belong to? Older saved prose puts the
 * Hebrew second ("a court (בית דין)"), so turning it round means knowing where
 * the phrase starts. Three rules answer, in this order, and when none does the
 * text stays as written:
 *   1. the pair is on the known list (knownPairs.ts);
 *   2. the words sound like the Hebrew (Yavneh / יבנה, tanna / תנא);
 *   3. the words are a sage's name, title first (Rabbi Meir).
 */
import { KNOWN_NAMES, KNOWN_TERMS } from './knownPairs';
import type { ProseLanguage } from './languages';
import type { ProseItem } from './mentions';
import {
  applyEdits,
  type Edit,
  HE_LETTER,
  heKey,
  isHebrewOnly,
  NAME_LINKS,
  NIKUD,
  phraseKey,
  startsUpper,
  type Word,
  wordsOf,
} from './phrases';

/** The longest phrase considered, in words. */
export const MAX_WORDS = 8;

/** `hebrew|phrase|phrase` lines to a lookup by Hebrew. */
function parseKnown(data: string, language: ProseLanguage): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const line of data.trim().split('\n')) {
    const [he, ...phrases] = line.split('|');
    out.set(he, new Set(phrases.map((p) => phraseKey(wordsOf(p, language)))));
  }
  return out;
}

const knownFor = new WeakMap<
  ProseLanguage,
  { terms: Map<string, Set<string>>; names: Map<string, Set<string>> }
>();
function known(language: ProseLanguage) {
  let k = knownFor.get(language);
  if (!k) {
    k = { terms: parseKnown(KNOWN_TERMS, language), names: parseKnown(KNOWN_NAMES, language) };
    knownFor.set(language, k);
  }
  return k;
}

/** How each Hebrew letter may be written in Latin letters. '' means it may be
 *  left out: א, ה, ו, י and ע often are. */
const SOUNDS: Record<string, readonly string[]> = {
  א: ['', 'h'],
  ב: ['b', 'bb', 'v', 'vv'],
  ג: ['g', 'gg'],
  ד: ['d', 'dd'],
  ה: ['', 'h'],
  ו: ['', 'v', 'vv'],
  ז: ['z', 'zz'],
  ח: ['ch', 'kh', 'h', 'j'],
  ט: ['t', 'tt', 'th'],
  י: ['', 'j'],
  כ: ['ch', 'kh', 'k', 'kk', 'c', 'j'],
  ל: ['l', 'll'],
  מ: ['m', 'mm'],
  נ: ['n', 'nn'],
  ס: ['s', 'ss'],
  ע: ['', 'h'],
  פ: ['p', 'pp', 'ph', 'f', 'ff'],
  צ: ['tz', 'ts', 'z', 's', 'c'],
  ק: ['k', 'kk', 'q', 'c'],
  ר: ['r', 'rr'],
  ש: ['sh', 'ch', 's', 'ss'],
  ת: ['t', 'tt', 'th', 's'],
};
const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
/** Short words that their letters alone do not spell out. */
const SHORT: Record<string, readonly string[]> = {
  ר: ['r', 'r.', 'rabbi', 'rabi', 'rav'],
  בר: ['b', 'b.', 'bar', 'ben'],
  בן: ['b', 'b.', 'ben', 'bar', 'ibn'],
};
const SILENT = 'אהויע';

/** Whether Latin letters are the Hebrew read aloud: Yavneh / יבנה. It walks the
 *  Hebrew one letter at a time and keeps every place in the Latin text it could
 *  have reached, so the work never grows with the number of possible readings. */
function soundsLike(he: string, text: string): boolean {
  const key = heKey(he);
  if (key.length > 60 || text.length > 120) return false;
  const letters = [...key].map((c) => FINALS[c] ?? c);
  // Fewer than two firm consonants cannot tell one word from another.
  if (letters.filter((c) => SOUNDS[c] && !SILENT.includes(c)).length < 2) return false;
  const step = (at: ReadonlySet<number>, options: readonly string[]): Set<number> => {
    const next = new Set<number>();
    for (const i of at) for (const o of options) if (text.startsWith(o, i)) next.add(i + o.length);
    return next;
  };
  const skip = (at: ReadonlySet<number>, chars: string): Set<number> => {
    const next = new Set(at);
    for (const i of at)
      for (let j = i; j < text.length && chars.includes(text[j]); j++) next.add(j + 1);
    return next;
  };
  let at: Set<number> = new Set([0]);
  for (const [n, word] of key.split(' ').entries()) {
    if (n > 0) {
      const from = at;
      at = new Set([...skip(from, ' -')].filter((i) => ' -'.includes(text[i - 1] ?? '')));
    }
    const short = SHORT[word];
    if (short) at = step(at, short);
    else {
      at = skip(at, "aeiouyw'-");
      for (const c of word) {
        const options = SOUNDS[FINALS[c] ?? c];
        if (options) at = skip(step(at, options), "aeiouyw'-");
      }
    }
    if (at.size === 0) return false;
  }
  return at.has(text.length);
}

const latin = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[ʼʿʾ‘’]/g, "'")
    .replace(/\s+/g, ' ');

/** Whether `words` are a sage's name with its title: "Rabbi Akiva ben Yosef". */
function titled(text: string, words: readonly Word[], language: ProseLanguage): boolean {
  if (words.length < 2 || !language.titles.has(words[0].key)) return false;
  return words.every(
    (w, i) => startsUpper(text, w) || (i > 0 && i < words.length - 1 && NAME_LINKS.has(w.key)),
  );
}

/** Rejects a name cut short: "Rabbi Yehuda (רבי יוסי ברבי יהודה)". */
const longEnough = (words: readonly Word[], he: string): boolean =>
  words.filter((w) => !NAME_LINKS.has(w.key)).length >=
  heKey(he)
    .split(' ')
    .filter((w) => !/^(?:בן|בר|בריה|ברבי)$/.test(w)).length;

export const withoutArticle = (words: readonly Word[], text: string, language: ProseLanguage) =>
  words.length > 1 && language.article.test(`${text.slice(words[0].start, words[0].end)} `)
    ? words.slice(1)
    : words;

/** The words right before a Hebrew parenthesis that it belongs to. */
export function phraseFor(
  text: string,
  run: readonly Word[],
  he: string,
  language: ProseLanguage,
): { words: readonly Word[]; kind: ProseItem['kind'] } | null {
  const lists = known(language);
  const key = heKey(he);
  const suffixes: (readonly Word[])[] = [];
  for (let n = Math.min(MAX_WORDS, run.length); n >= 1; n--) suffixes.push(run.slice(-n));
  for (const words of suffixes) {
    const bare = withoutArticle(words, text, language);
    if (lists.terms.get(key)?.has(phraseKey(bare))) return { words: bare, kind: 'term' };
    if (lists.names.get(key)?.has(phraseKey(bare))) return { words: bare, kind: 'name' };
  }
  for (const words of suffixes) {
    const bare = withoutArticle(words, text, language);
    if (!soundsLike(he, latin(text.slice(bare[0].start, bare[bare.length - 1].end)))) continue;
    // Only a sage's name is safe to repeat in Hebrew elsewhere: "Mishnah"
    // sounds like משנה too, and must stay an ordinary word.
    return { words: bare, kind: titled(text, bare, language) ? 'name' : 'term' };
  }
  // The title nearest the parenthesis starts the name, and the Hebrew must be
  // a name too: "Rav Ashi (שבת כג:)" gives a source, not another spelling.
  if (!/^(?:רבי|רב|רבן|רבנו|רבינו|מר) [א-ת ]+$/.test(key)) return null;
  for (const words of [...suffixes].reverse()) {
    if (titled(text, words, language))
      return longEnough(words, he) ? { words, kind: 'name' } : null;
  }
  return null;
}

/** The names and terms this paragraph itself pairs with Hebrew, in either
 *  order. From Hebrew-first text only a sage's name is taken: anything else in
 *  the parentheses may be an explanation rather than another name. */
export function pairsIn(text: string, language: ProseLanguage): ProseItem[] {
  if (!text.includes('(')) return [];
  const out: ProseItem[] = [];
  const words = wordsOf(text, language);
  for (const m of text.matchAll(/\(([^()]*)\)/g)) {
    const inner = m[1];
    const hebrewInner = isHebrewOnly(inner);
    if (!hebrewInner && /[\d\u0590-\u05FF]/.test(inner)) continue;
    // The unbroken run of words, all Hebrew or all not, that the parenthesis follows.
    let lastAt = words.length - 1;
    while (lastAt >= 0 && words[lastAt].end > m.index) lastAt--;
    const last = words[lastAt];
    if (!last || last.he === hebrewInner) continue;
    if (!/^(?:['’]s?)?\s*$/.test(text.slice(last.end, m.index))) continue;
    let from = lastAt;
    while (from > 0 && words[from].gap && lastAt - from + 1 < MAX_WORDS) from--;
    const run = words.slice(from, lastAt + 1);

    if (hebrewInner) {
      const found = phraseFor(text, run, inner, language);
      if (!found) continue;
      const local = text.slice(found.words[0].start, last.end);
      out.push({
        local,
        he: inner.replace(NIKUD, '').trim(),
        kind: found.kind,
        // One word may mean something else elsewhere in the paragraph:
        // "it is fine. A fine (קנס) applies."
        ...(found.kind === 'term' && !/\s/.test(local) ? { requireGloss: true } : {}),
      });
      continue;
    }
    const he = text.slice(run[0].start, last.end).replace(NIKUD, '');
    const name = inner.trim().replace(/['’]s?$/, '');
    const list = wordsOf(name, language);
    const whole =
      list.every((w, i) => i === 0 || w.gap) && list[list.length - 1]?.end === name.length;
    if (whole && titled(name, list, language) && longEnough(list, he))
      out.push({ local: name, he, kind: 'name' });
  }
  return out;
}

const CLOSERS: Record<string, string> = { "'": "'", '’': '‘', '"': '"', '”': '“', '»': '«' };

/** A quotation carries its Hebrew inside the quote marks and its meaning after:
 *  "'from that day' (מאותו היום)" becomes "'מאותו היום' (from that day)". */
export function hebrewInsideQuotes(text: string): string {
  const edits: Edit[] = [];
  for (const m of text.matchAll(/\(([^()]*)\)/g)) {
    if (!isHebrewOnly(m[1])) continue;
    const close = text.slice(0, m.index).trimEnd();
    const mark = close.slice(-1);
    const opener = CLOSERS[mark];
    if (!opener) continue;
    let open = -1;
    for (let j = close.length - 2; j >= Math.max(0, close.length - 300); j--) {
      if ((close[j] === opener || close[j] === mark) && (j === 0 || /[\s(—]/.test(close[j - 1]))) {
        open = j;
        break;
      }
    }
    if (open < 0) continue;
    const quoted = close.slice(open + 1, close.length - 1);
    if (!quoted.trim() || HE_LETTER.test(quoted) || /[()]/.test(quoted)) continue;
    const pad = quoted.match(/^\s*/)?.[0] ?? '';
    edits.push({
      at: open,
      del: m.index + m[0].length - open,
      ins: `${close[open]}${pad}${m[1].trim()}${pad}${mark} (${quoted.trim()})`,
    });
  }
  return edits.length ? applyEdits(text, edits) : text;
}

/** A sage as the page's own list gives them. */
export interface NamedSage {
  name: string;
  nameHe: string;
}

/** The page's list copies a name as the daf writes it, sometimes with a letter
 *  that belongs to the sentence: לרב is "to Rav", ושמואל is "and Shmuel". */
function withoutPrefix(he: string, name: string): string {
  const rest = he.slice(1);
  return /^[ולדבכמשה]/.test(he) && soundsLike(rest, latin(name)) ? rest : he;
}

/** A term spreads to the rest of the page only when it is two real words and
 *  this many paragraphs give it the same Hebrew. A name spreads from one. */
const TERM_MIN_PARAGRAPHS = 2;

/** The names and terms every paragraph on a page can use: what the page's own
 *  prose pairs with Hebrew (the most common Hebrew wins, a tie keeps neither),
 *  then the page's sages. */
export function pagePairs(
  texts: Iterable<string>,
  sages: readonly NamedSage[],
  language: ProseLanguage,
): ProseItem[] {
  const byPhrase = new Map<string, Map<string, { item: ProseItem; n: number }>>();
  for (const text of texts) {
    const here = new Set<string>();
    for (const item of pairsIn(text, language)) {
      const words = wordsOf(item.local, language);
      if (item.kind === 'term' && words.length < 2) continue;
      const phrase = `${item.kind}:${phraseKey(words)}`;
      const he = heKey(item.he);
      if (here.has(`${phrase}|${he}`)) continue;
      here.add(`${phrase}|${he}`);
      const forms = byPhrase.get(phrase) ?? new Map();
      const form = forms.get(he) ?? { item, n: 0 };
      form.n++;
      forms.set(he, form);
      byPhrase.set(phrase, forms);
    }
  }
  const out: ProseItem[] = [];
  for (const forms of byPhrase.values()) {
    const [top, second] = [...forms.values()].sort((a, b) => b.n - a.n);
    if (second && second.n === top.n) continue;
    if (top.item.kind === 'term' && top.n < TERM_MIN_PARAGRAPHS) continue;
    out.push(top.item);
  }
  for (const s of sages) {
    if (!s.name?.trim() || !HE_LETTER.test(s.nameHe ?? '')) continue;
    const he = withoutPrefix(s.nameHe.replace(NIKUD, '').trim(), s.name);
    out.push({ local: s.name, he, kind: 'name' });
  }
  return out;
}
