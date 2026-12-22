/**
 * Saved notes should read "מצה (unleavened bread)". Some were written the other
 * way round, "unleavened bread (מצה)". Turning one round means knowing where its
 * phrase starts, which the reader's rules (pairs.ts) cannot always tell.
 *
 * This file finds those mentions, lists where each phrase could start, and turns
 * a mention round once somebody has chosen. It runs on the server when a note is
 * saved, never while a reader waits. Whatever nobody is sure about stays as it is.
 */
import type { ContentLang } from '../cache/lang';
import { PROSE_LANGUAGES, type ProseLang } from './languages';
import { MAX_WORDS, phraseFor, withoutArticle } from './pairs';
import {
  applyEdits,
  type Edit,
  HE_LETTER,
  heKey,
  isHebrewOnly,
  phraseKey,
  wordsOf,
} from './phrases';

/** One mention with its Hebrew second, and where its phrase could start. */
export interface Backwards {
  /** Just past the closing parenthesis. */
  end: number;
  he: string;
  /** The text before the parenthesis, enough to judge by. */
  before: string;
  /** Possible phrases, shortest first, without a leading article. */
  options: readonly { start: number; end: number; text: string; key: string }[];
}

/** Mentions in saved text that the reader's own rules leave backwards. */
export function findBackwards(text: string, lang: ContentLang): Backwards[] {
  if (lang === 'he' || !text.includes('(') || !HE_LETTER.test(text)) return [];
  const language = PROSE_LANGUAGES[lang];
  const words = wordsOf(text, language);
  const out: Backwards[] = [];
  for (const m of text.matchAll(/\(([^()]*)\)/g)) {
    if (!isHebrewOnly(m[1])) continue;
    let lastAt = words.length - 1;
    while (lastAt >= 0 && words[lastAt].end > m.index) lastAt--;
    const last = words[lastAt];
    // On its own line the parenthesis belongs to no phrase.
    if (!last || last.he || !/^[^\S\n]*$/.test(text.slice(last.end, m.index))) continue;
    // After "the" or "of" the parentheses are a stray, which the reader drops.
    if (language.smallWords.has(text.slice(last.start, last.end).toLowerCase())) continue;
    let from = lastAt;
    while (from > 0 && words[from].gap && lastAt - from + 1 < MAX_WORDS) from--;
    const run = words.slice(from, lastAt + 1);
    if (phraseFor(text, run, m[1], language)) continue;
    const options = new Map<string, Backwards['options'][number]>();
    // Hebrew says a thing in fewer words. When it is much longer than the phrase
    // it is the source itself: "the normative rule (אינו מזה על הפרוכת אלא כנגד)".
    const fewest = heKey(m[1]).split(' ').length - 2;
    for (let n = 1; n <= run.length; n++) {
      const list = withoutArticle(run.slice(-n), text, language);
      const key = phraseKey(list);
      if (list.length >= fewest && !options.has(key))
        options.set(key, {
          start: list[0].start,
          end: last.end,
          text: text.slice(list[0].start, last.end),
          key,
        });
    }
    if (!options.size) continue;
    out.push({
      end: m.index + m[0].length,
      he: m[1].trim(),
      before: text.slice(Math.max(0, m.index - 160), m.index),
      options: [...options.values()],
    });
  }
  return out;
}

/** Turn the chosen mentions round. A Hebrew phrase already explained earlier in
 *  the paragraph follows the reader's rule for a repeat: a longer phrase becomes
 *  the Hebrew alone, and one ordinary word stays in the reader's language. */
export function turnRound(
  text: string,
  lang: ProseLang,
  found: readonly Backwards[],
  picks: readonly (number | null)[],
): string {
  const language = PROSE_LANGUAGES[lang];
  const edits: Edit[] = [];
  const explained = new Set<string>();
  found.forEach((f, i) => {
    const option = picks[i] === null ? undefined : f.options[picks[i] as number];
    if (!option) return;
    // "l'Ange de la Mort": the glued article goes in with its phrase.
    const glued = text.slice(0, option.start).match(/(?<!\p{L})l['’]$/iu)?.[0] ?? '';
    const at = option.start - (language.elision ? glued.length : 0);
    const phrase = text.slice(at, option.end);
    const id = `${heKey(f.he)}|${option.key}`;
    // An earlier paragraph does not count: each starts its first mentions again.
    const paragraph = `${text.slice(0, at).split(/\n\s*\n/).length}|${id}`;
    let ins = `${f.he} (${phrase})`;
    if (explained.has(paragraph)) ins = /\s/.test(option.text) ? f.he : phrase;
    explained.add(paragraph);
    edits.push({ at, del: f.end - at, ins });
  });
  return edits.length ? applyEdits(text, edits) : text;
}
