/**
 * Puts the Hebrew first in a note before it is saved: "unleavened bread (מצה)"
 * becomes "מצה (unleavened bread)". The reader's own rules turn most mentions
 * round when a note is drawn. This handles the ones that need a judgment about
 * where the phrase starts, once, on the server, so no reader ever waits for it.
 *
 * Jev decides. It picks one of the possible phrases, or "none", and never writes
 * anything. When it is not sure, the mention stays as the model wrote it. Any
 * failure leaves the note exactly as it was: word order is never a reason to lose
 * one.
 *
 * scripts/word-order runs the same function over notes saved before this existed.
 */
import type { ContentLang } from '@corpus/core/cache/lang';
import { type ChoiceQuestion, runJev } from '@corpus/core/llm/jev';
import type { ProseLang } from '@corpus/core/text/languages';
import { type Backwards, findBackwards, turnRound } from '@corpus/core/text/wordOrder';
import { applyProse, collectProse } from './translate-fill';
import type { Bindings } from './types';

/** Fields something else is looked up by. A card's id is made from its mark's
 *  title or theme, an answer is found by the exact words of its question, and a
 *  connection names its two speakers, so a change here would break a link. */
const LOOKUP_KEYS = new Set([
  'id',
  'name',
  'title',
  'topic',
  'theme',
  'verseRef',
  'q',
  'from',
  'to',
  'label',
]);

/** Only sentences are touched. A few words on their own are a label, and a label
 *  may be matched somewhere this list does not know about. */
const isSentence = (text: string): boolean =>
  (text.match(/[\p{Script=Latin}\p{Script=Cyrillic}]+/gu) ?? []).length >= 8;

/** Below this the answer is a guess, and the mention stays as written. In 120
 *  answers checked by hand, those from 0.5 up were about 95 in 100 right. */
const SURE = 0.5;

const LANGUAGE_NAME: Record<ProseLang, string> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  ru: 'Russian',
  it: 'Italian',
};

/** One question per mention: which words does this Hebrew belong to? */
export function orderQuestions(
  found: readonly Backwards[],
  lang: ProseLang,
): Record<string, ChoiceQuestion> {
  const questions: Record<string, ChoiceQuestion> = {};
  found.forEach((f, i) => {
    const criteria: Record<string, string> = {};
    f.options.forEach((o, j) => {
      criteria[`w${j}`] = `"${o.text}"`;
    });
    criteria.none =
      'None of these. The Hebrew does not translate or name the words before it: it is a source or an example, it adds something new, or it translates words that are not offered here.';
    questions[`m${i}`] = {
      type: 'choice',
      instructions: {
        target: { text_before: f.before, parenthesis: `(${f.he})` },
        question: `This is ${LANGUAGE_NAME[lang]} prose about the Talmud. The Hebrew or Aramaic in \`target.parenthesis\` directly follows \`target.text_before\` in \`paragraph\`. Which words just before it does it translate or name? Pick exactly those words: none missing, and no extra words from the rest of the sentence.`,
      },
      criteria,
    };
  });
  return questions;
}

type Answers = Record<
  string,
  { choice: string; probabilities: Record<string, number> } | undefined
>;

export function readPicks(found: readonly Backwards[], answers: Answers): (number | null)[] {
  return found.map((f, i) => {
    const a = answers[`m${i}`];
    if (!a || (a.probabilities[a.choice] ?? 0) < SURE) return null;
    const j = /^w(\d+)$/.exec(a.choice)?.[1];
    return j !== undefined && f.options[Number(j)] ? Number(j) : null;
  });
}

/** Puts the questions about one paragraph to Jev. Null when it could not. */
export type AskOrder = (
  paragraph: string,
  questions: Record<string, ChoiceQuestion>,
) => Promise<Answers | null>;

/** One paragraph, with every mention Jev is sure about turned round. */
export async function fixText(text: string, lang: ProseLang, ask: AskOrder): Promise<string> {
  const found = findBackwards(text, lang);
  if (!found.length) return text;
  const answers = await ask(text, orderQuestions(found, lang));
  return answers ? turnRound(text, lang, found, readPicks(found, answers)) : text;
}

/** Every piece of prose in a note, fixed. Returns the same object when nothing
 *  changed. */
export async function fixNote<T>(value: T, lang: ContentLang, ask: AskOrder): Promise<T> {
  if (lang === 'he' || !value) return value;
  const slots = collectProse(value, 'enrichment').filter((slot) => {
    const field = [...slot.path].reverse().find((p) => typeof p === 'string');
    return isSentence(slot.text) && !LOOKUP_KEYS.has(String(field));
  });
  const texts = await Promise.all(slots.map((s) => fixText(s.text, lang, ask)));
  if (texts.every((t, i) => t === slots[i].text)) return value;
  return applyProse(value, slots, texts) as T;
}

const askJev =
  (env: Bindings): AskOrder =>
  async (paragraph, questions) => {
    const res = await runJev(env, {
      state: { paragraph },
      questions,
      tag: 'word-order',
      attribution: { kind: 'hebraize' },
    });
    return res.answers as Answers;
  };

/** For the save path: never throws, never holds a note back. */
export async function withHebrewFirst<T>(env: Bindings, value: T, lang: ContentLang): Promise<T> {
  try {
    return await fixNote(value, lang, askJev(env));
  } catch (err) {
    console.warn(
      `[word-order] left as written: ${String((err as Error)?.message ?? err).slice(0, 160)}`,
    );
    return value;
  }
}
