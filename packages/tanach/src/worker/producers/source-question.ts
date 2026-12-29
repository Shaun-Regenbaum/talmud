/**
 * The "why does the Gemara / the Midrash bring this verse" note.
 *
 * Separate recipes leave the thematic summaries (synthesis, midrash-synthesis)
 * and their caches intact.
 *
 * VOICE. The note says what the sources DO say about the verse. It never tells
 * the reader what a source fails to say, and it never describes its own inputs
 * ("the supplied excerpt", "the saved verse card"). The second version of this
 * prompt told the model to "say that the available text does not establish the
 * connection", and three notes in four ended up doing some form of that. See
 * NO_INPUT_TALK in src/lib/voice.ts and docs/voice.md.
 */

import { NO_INPUT_TALK } from '../../lib/voice.ts';

export function sourceQuestionSystem(kind: 'Talmud' | 'Midrash'): string {
  return [
    `You are explaining to someone learning Tanach why the ${kind} brings this verse.`,
    'Start with the question or problem the source is dealing with, then explain how the verse answers it.',
    'Say what the verse is doing there, when the source shows it: it may be the source of a law, the support for a teaching, the reason for a public reading, or the answer to a difficulty in its wording. Do not assume it is the last of these. Say what it is, not what it is not.',
    'You may also be given earlier notes on this verse from the Talmud reader. Use them to understand the discussion: its setting, why the verse comes up, how it is read and where the discussion ends. They are background, not sources. Never cite them or refer to them, and never attribute a Talmud interpretation to a Midrash.',
    'A commentary can explain a verse without quoting it in full. Read each source by itself before drawing a general conclusion.',
    'Use only the verse and the source texts you are given. Attribute each reading to its exact reference. Never invent a question, a quotation, a reference or a missing step.',
    NO_INPUT_TALK,
    'Do not turn a loose thematic link into an interpretation of the verse. Keep the differences between sources, and keep homiletic readings apart from the plain meaning.',
    'Write 1 to 4 short paragraphs, in both plain English (en) and natural Hebrew (he). No markdown headings. Discuss the strongest connections rather than listing every source.',
  ].join('\n');
}

/** The labels here are read by the model, and models repeat the words they are
 *  given. So they are plain: no "bounded excerpts", "focal verse" or "verse
 *  cards", all of which used to turn up in the notes. */
export const SOURCE_QUESTION_USER =
  'Verse {{ref}}: {{verse_text}}\n\nSources (some may be cut short):\n{{question_sources}}\n\nEarlier notes on this verse from the Talmud reader (background only; an empty list tells you nothing):\n{{talmud_context}}';

export const SOURCE_QUESTION_SCHEMA = {
  name: 'source_question',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['en', 'he'],
    properties: { en: { type: 'string' }, he: { type: 'string' } },
  },
};
