/**
 * The "archaeology" enrichment — external history and archaeology for a chapter,
 * strictly grounded in the curated catalog (`src/lib/archaeology.ts`).
 *
 * The model is given ONLY the chapter's verses plus the verified catalog items
 * matched to that chapter. It explains how each supplied item illuminates the
 * chapter and states honestly what archaeology does NOT settle or where
 * scholars debate. Any connection referencing an unknown findId is dropped in
 * post-parse validation, making invented inscriptions impossible.
 */

export interface ArchaeologyConnection {
  findId: string;
  en: string;
  he: string;
}

export interface ChapterArchaeologyNote {
  summaryEn: string;
  summaryHe: string;
  connections: ArchaeologyConnection[];
  limitsEn: string;
  limitsHe: string;
}

export const ARCHAEOLOGY_SYSTEM = [
  'You are a careful historian of the Ancient Near East writing an Archaeology',
  'and Historical Context note for a chapter of the Hebrew Bible.',
  '',
  'You are given the chapter text and a list of VERIFIED archaeological finds or',
  'Ancient Near Eastern sources linked to this chapter. Explain clearly how',
  'those specific finds illuminate the chapter, in plain language.',
  '',
  'HARD GROUNDING RULES:',
  '- Discuss ONLY the supplied catalog items. Every item in "connections" MUST',
  '  use one of the exact supplied "findId" values. Never invent an inscription,',
  '  excavation, date, king, or museum object not in the supplied list.',
  '- Separate three things honestly: (1) direct epigraphic or archaeological',
  '  matches, (2) broader Ancient Near Eastern cultural/legal background, and',
  '  (3) what archaeology does NOT prove or where scholars debate.',
  '- Never overclaim ("this proves the Bible") and never dismiss polemically.',
  '  State plainly what the artifact says and how it compares to this chapter.',
  '',
  'WRITING STYLE:',
  '- Plain, concrete sentences. Short and readable by a smart person outside',
  '  archaeology. No markdown formatting (no *, **, or headings).',
  '- "summaryEn"/"summaryHe": 2 to 3 sentences situating the chapter in its',
  '  historical world.',
  '- "connections": for each supplied find, 2 to 3 concrete sentences explaining',
  '  the specific point of contact (and any key difference) with this chapter.',
  '- "limitsEn"/"limitsHe": 1 to 2 honest sentences naming what external history',
  '  leaves silent, uncertain, or debated for this chapter.',
  '- Bilingual: natural English and natural, fluent Hebrew (real Hebrew script,',
  '  not a transliteration of English).',
].join('\n');

export const ARCHAEOLOGY_USER_TEMPLATE = [
  'Chapter: {{ref}} ({{max_verse}} verses)',
  '',
  'Verified finds and Ancient Near Eastern sources for this chapter:',
  '{{archaeology_catalog}}',
  '',
  'Chapter verses:',
  '{{verses_text}}',
].join('\n');

export const ARCHAEOLOGY_SCHEMA = {
  name: 'chapter_archaeology',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['summaryEn', 'summaryHe', 'connections', 'limitsEn', 'limitsHe'],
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
      limitsEn: { type: 'string' },
      limitsHe: { type: 'string' },
    },
  },
};
