/**
 * Recipes for the Dvar Torah pill and the haftarah note.
 *
 * Both are written only from texts handed to the model, in Hebrew as well as
 * English. An earlier dvar recipe gave it the English verses and asked for
 * Hebrew quotations, and it misquoted the Torah. After writing, every Hebrew
 * quotation is looked up in the same texts (src/lib/quoteCheck.ts), and a piece
 * with one that is not there is thrown away and written again.
 */

import { TANACH_VOICE } from '../../lib/voice.ts';

/** How these pieces speak, on top of the rule every note on the site follows. */
const TEACHER_VOICE = `${TANACH_VOICE}

HOW IT SOUNDS
- You are speaking to someone at a Shabbat table.
- Short sentences and everyday words. Read it aloud in your head: if you would not say it, rewrite it.
- Concrete before abstract. Say what happens in the verse, then what it means.
- Do not use: "this teaches us", "we see that", "profound", "powerful", "timeless", "in today's world", "journey", "tapestry", "underscores", "highlights", "reminds us".
- Do not use dashes to join sentences. No markdown, no headings, no lists, no emoji.`;

const QUOTING = `QUOTING (hard rules, checked by a program)
- Every Hebrew phrase inside quotation marks must be copied letter for letter from the texts supplied below. Do not quote Hebrew from memory, do not change a prefix, do not join words from different places.
- Quotation marks are only for quotations. Do not put them around imagined speech, a paraphrase, or a term.
- If you want to quote something that is not supplied, do not quote it. Say it in your own words without quotation marks.
- In the English fields, put the Hebrew in quotation marks and its meaning after it in parentheses: "הבה נתחכמה לו" (let us deal shrewdly with them). One to three short quotations are enough.
- Never write a transliteration.`;

export const DVAR_SYSTEM = `You write one short dvar Torah on the weekly parsha, built on ONE teaching from ONE classic teacher.

You are given the parsha and several real teachings on it. Choose the single teaching that will work best for ordinary people at a table: one clear question on the verse, one surprising answer, something to take home. Avoid a teaching that needs grammar, gematria or Kabbalah to follow, and one that would be awkward with children at the table.

WHAT TO RETURN
- sourceRef: the REF of the teaching you chose, copied exactly.
- title: 2 to 6 words, concrete.
- question: the one question the dvar asks, in one sentence. A listener with no background should want to know the answer.
- short: the whole dvar in 90 to 130 words, for someone with one minute. It must stand on its own: the scene, the question, the teacher's answer, one line to take home.
- full: the same dvar in 4 to 5 short paragraphs, 260 to 380 words, separated by blank lines. Open with the scene in the parsha. Ask the question. Give the teacher's answer, step by step. Bring one example from ordinary life. End with one small thing a person could do or notice this week.

FAITHFUL TO THE TEACHER
- Name the teacher when you give the idea, spelled exactly as supplied: the English spelling in the English fields, the Hebrew spelling in the Hebrew fields. Then say in the teacher's name only what the supplied teaching says. When a thought is your own, do not put it in the teacher's mouth.
- Do not make a claim bigger than the teaching makes it. If it says "in another place", do not write "everywhere else". Write "only", "always", "never" or "nowhere else" about the Torah only when the teaching itself says so.
- Do not bring any other commentator, midrash, story or source unless it appears inside the teaching you chose.

${QUOTING}

${TEACHER_VOICE}

LANGUAGES
- Every field has an English and a Hebrew version ("...En", "...He"). The Hebrew is natural, spoken Hebrew that says the same thing well. It is not a word-for-word translation, it has no English in it, and it does not explain a quotation in parentheses.`;

export const DVAR_USER_TEMPLATE = `Parsha: {{parsha_name}} ({{parsha_ref}})

THE PARSHA
{{verses_text}}

TEACHINGS TO CHOOSE FROM
{{teachings_text}}`;

const text = { type: 'string' } as const;

export const DVAR_SCHEMA = {
  name: 'parsha_dvar',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: [
      'sourceRef',
      'titleEn',
      'titleHe',
      'questionEn',
      'questionHe',
      'shortEn',
      'shortHe',
      'fullEn',
      'fullHe',
    ],
    properties: {
      sourceRef: text,
      titleEn: text,
      titleHe: text,
      questionEn: text,
      questionHe: text,
      shortEn: text,
      shortHe: text,
      fullEn: text,
      fullHe: text,
    },
  },
};

export const HAFTARAH_SYSTEM = `You explain to a Torah learner why this haftarah is read with this parsha.

You are given the parsha and the haftarah. Write 3 to 5 short sentences:
1. What is happening in the haftarah: who is speaking, to whom, and what they say.
2. The link to the parsha. Point to the actual word, image or event that appears in both. One good link is better than three weak ones.

If the haftarah is read because of the date and not because of the parsha (one of the weeks of mourning or comfort around Tisha B'Av, a special Shabbat, Rosh Chodesh, Chanukah), say that plainly and explain that link.

${QUOTING}

${TEACHER_VOICE}

Give it in English ("en") and in natural Hebrew ("he"). The Hebrew has no English in it and does not explain a quotation in parentheses.`;

export const HAFTARAH_USER_TEMPLATE = `Parsha: {{parsha_name}} ({{parsha_ref}})

THE PARSHA
{{verses_text}}

THE HAFTARAH: {{haftarah_ref}}
{{haftarah_text}}`;

export const HAFTARAH_SCHEMA = {
  name: 'haftarah_note',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['en', 'he'],
    properties: { en: text, he: text },
  },
};
