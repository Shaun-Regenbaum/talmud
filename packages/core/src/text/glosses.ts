/**
 * A glossary term is explained in parentheses once per paragraph. Only a
 * parenthesis that restates the term's own meaning is ever removed: a real
 * qualifier, "(according to Rashi)", always stays.
 */
import type { ProseLanguage } from './languages';
import { keyOf, phraseKey, wordsOf } from './phrases';

/** A term as prose may write it, and its meaning. */
export interface GlossedTerm {
  /** The Hebrew, and the label in the reader's language when there is one. */
  surfaces: readonly string[];
  gloss: string;
}

export interface GlossIndex {
  bySurface: ReadonlyMap<string, GlossedTerm>;
  longest: number;
}

export function indexGlosses(terms: readonly GlossedTerm[], language: ProseLanguage): GlossIndex {
  const bySurface = new Map<string, GlossedTerm>();
  let longest = 0;
  for (const term of terms) {
    for (const surface of term.surfaces) {
      const key = keyOf(surface, language);
      if (key.length < 2 || bySurface.has(key)) continue;
      bySurface.set(key, term);
      longest = Math.max(longest, key.split(/[ -]/).length);
    }
  }
  return { bySurface, longest };
}

/** A gloss without case, quotes, closing punctuation or a leading article. */
export function glossKey(s: string, language: ProseLanguage): string {
  return (s || '')
    .toLowerCase()
    .trim()
    .replace(/^[('"“”‘’\s]+/, '')
    .replace(/[)\]'"“”‘’.,;:!?\s]+$/, '')
    .replace(language.article, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The parenthesis must equal the gloss or be a shorter form of it. The
 *  reverse is a qualifier: "(not binding law in this case)". */
function restates(paren: string, gloss: string): boolean {
  if (!paren || !gloss) return false;
  return paren === gloss || (paren.length >= 4 && gloss.includes(paren));
}

/** The balanced parenthesis at the start of `s`, with the space before it. A
 *  hand scan, because a regex for nested parentheses can backtrack forever on
 *  one that never closes. */
function leadingParen(s: string, from: number): { end: number; inner: string } | null {
  let i = from;
  while (i < s.length && /\s/.test(s[i])) i++;
  if (s[i] !== '(') return null;
  const open = i;
  let depth = 0;
  for (; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return { end: i + 1, inner: s.slice(open + 1, i) };
  }
  return null;
}

export function dropRepeatedGlosses(
  text: string,
  index: GlossIndex,
  language: ProseLanguage,
): string {
  if (!text.includes('(') || index.longest === 0) return text;
  const words = wordsOf(text, language);
  const explained = new Set<GlossedTerm>();
  let out = '';
  let copied = 0;
  for (let i = 0; i < words.length; ) {
    let used = 1;
    for (let n = Math.min(index.longest, words.length - i); n >= 1; n--) {
      const phrase = words.slice(i, i + n);
      if (phrase.some((w, j) => j > 0 && !w.gap)) continue;
      const term = index.bySurface.get(phraseKey(phrase));
      if (!term) continue;
      used = n;
      const gloss = glossKey(term.gloss, language);
      let at = phrase[n - 1].end;
      for (let p = leadingParen(text, at); p; p = leadingParen(text, at)) {
        if (!restates(glossKey(p.inner, language), gloss)) break;
        if (explained.has(term)) {
          out += text.slice(copied, at);
          copied = p.end;
        } else explained.add(term);
        at = p.end;
      }
      break;
    }
    i += used;
  }
  return out + text.slice(copied);
}
