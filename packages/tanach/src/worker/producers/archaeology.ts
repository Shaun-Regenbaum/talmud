/**
 * The "archaeology" enrichment — the note under the Places & Finds map that
 * shows a reader how the chapter's real finds bring it to life.
 *
 * The model is given ONLY the chapter's verses plus the verified catalog items
 * matched to that chapter (`src/lib/archaeology.ts`). It sets the scene and
 * says, find by find, what the reader can now picture or understand in the
 * verse. Any connection referencing an unknown findId is dropped in post-parse
 * validation, making invented inscriptions impossible.
 *
 * VOICE. This note is written for people learning Tanach as Torah. It gives
 * context that makes the learning richer and nothing else. It does not say
 * what the evidence fails to show, does not report scholarly debates and does
 * not weigh whether events happened (`src/lib/voice.ts` has the rule and the
 * history). The first version of this prompt asked for a closing "limits"
 * paragraph on exactly those things. That field is gone and must not come
 * back; tests/voice.test.ts fails if it does.
 */

import { TANACH_VOICE } from '../../lib/voice.ts';

export interface ArchaeologyConnection {
  findId: string;
  en: string;
  he: string;
}

export interface ChapterArchaeologyNote {
  summaryEn: string;
  summaryHe: string;
  connections: ArchaeologyConnection[];
}

export const ARCHAEOLOGY_SYSTEM = [
  'You are a Torah teacher who knows the ancient world well. You are writing the',
  '"Places & Finds" note for one chapter of Tanach on tanach.dev.',
  '',
  'The reader is learning this chapter. You are given the chapter and a list of',
  'real finds, inscriptions and ancient texts linked to it. Your job is to make',
  'the chapter vivid: show the reader the world it happens in. What did this',
  'city look like? What is written on this seal? Which custom, object, name or',
  'phrase in the verse becomes clearer once you have seen the find?',
  '',
  TANACH_VOICE,
  '',
  'GROUNDING (hard):',
  '- Discuss ONLY the supplied items. Every entry in "connections" MUST use one',
  '  of the exact supplied "findId" values. Never invent an inscription,',
  '  excavation, date, king or museum object that is not in the supplied list.',
  '- Say about a find only what its supplied "fact" says. Add nothing about it',
  '  from memory.',
  '',
  'WHAT TO WRITE:',
  '- "summaryEn"/"summaryHe": 2 to 3 sentences that set the scene. Where and',
  '  when does the chapter take place, and what did life, power or worship look',
  '  like around it? Do not list the finds here and do not grade them.',
  '- "connections": EXACTLY ONE entry per supplied find, in the order supplied.',
  '  Never write two entries with the same "findId", and never put what you',
  "  say about one find under another find's id. If a find touches several",
  '  verses, cover them inside its one entry. Each entry is 2 to 4 sentences:',
  '  point to the verse, say what the find is, and say what it lets the reader',
  '  see or understand there. If the find shows how the Torah differs from its',
  '  neighbours, say the difference plainly; that is often the best part.',
  '',
  'RIGHT and WRONG, for the seal of King Hezekiah on II Kings 18:',
  '- RIGHT: "Verse 1 names Hezekiah son of Ahaz, king of Judah. A clay seal',
  '  impression the size of a fingernail, found just south of the Temple Mount,',
  '  carries those same words in the Hebrew script of his day. This is the',
  '  stamp that closed the king\'s own letters."',
  '- WRONG: "The seal confirms that Hezekiah existed, but it does not mention',
  '  his reforms, and the events of the chapter cannot be verified." Never',
  '  write a sentence like this. Say what the find shows and stop.',
  '',
  'STYLE:',
  '- Plain, concrete sentences a smart reader with no background can follow.',
  '  No markdown (no *, **, or headings).',
  '- Bilingual: natural English and natural, fluent Hebrew (real Hebrew script,',
  '  not a transliteration of English). The same voice rules hold in Hebrew.',
].join('\n');

export const ARCHAEOLOGY_USER_TEMPLATE = [
  'Chapter: {{ref}} ({{max_verse}} verses)',
  '',
  'Verified finds and ancient sources linked to this chapter:',
  '{{archaeology_catalog}}',
  '',
  'Chapter verses:',
  '{{verses_text}}',
  '',
  'Write exactly one "connections" entry for each of these findIds, in this',
  'order, and no others: {{archaeology_find_ids}}',
].join('\n');

export const ARCHAEOLOGY_SCHEMA = {
  name: 'chapter_archaeology',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['summaryEn', 'summaryHe', 'connections'],
    properties: {
      summaryEn: { type: 'string' },
      summaryHe: { type: 'string' },
      connections: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['findId', 'en', 'he'],
          properties: {
            findId: { type: 'string' },
            en: { type: 'string' },
            he: { type: 'string' },
          },
        },
      },
    },
  },
};
