/**
 * Segment-to-phrase chunking, SourceIndex builder, and ASR vocabulary-biasing extraction.
 *
 * Splits each SourceSegment into readable 5-14 word candidate phrases so a fast
 * closed-space decision model (Jev or Gemini Flash-Lite) can select exact words
 * without free-form text generation. Also extracts up to 1,000 high-signal terms
 * for Google gemini-transcribe-1 / gemini-transcribe-live-1 vocabulary biasing.
 */

import type { SourceDocument, SourceIndex, SourcePhrase, SourceSegment } from '../types.ts';
import { stripHebrewMarks, tokenizeWords } from './normalize.ts';

export interface PhraseChunkOptions {
  /** Minimum words before breaking on punctuation or conjunctions (default: 3). */
  minWords?: number;
  /** Target phrase length for tight word-level highlighting (default: 6). */
  targetWords?: number;
  /** Hard upper bound per phrase (default: 10). */
  maxWords?: number;
}

const STRONG_BREAK = /[.!?:;׃]$/;
const SOFT_BREAK = /[,—–-]$/;
const HEBREW_SUBCLAUSE_STARTER = /^(אומר|אומרים|אמר|והוי|ואל|שֶׁהָיָה|וְנִתַּאי|וּקְנֵה|מַאי|תָּא|אֶלָּא|וְאִם|כִּי)$/;

export function splitSegmentIntoPhrases(
  docId: string,
  segment: SourceSegment,
  options?: PhraseChunkOptions,
): SourcePhrase[] {
  const minWords = options?.minWords ?? 3;
  const targetWords = options?.targetWords ?? 6;
  const maxWords = options?.maxWords ?? 10;

  const words = tokenizeWords(segment.text);
  if (words.length === 0) return [];

  const phrases: SourcePhrase[] = [];
  let start = 0;

  while (start < words.length) {
    const remaining = words.length - start;
    if (remaining <= maxWords) {
      // Split a medium tail if there is a clean strong break or soft break near the middle.
      let cut = words.length;
      if (remaining > targetWords) {
        for (let i = start + minWords - 1; i < words.length - minWords; i++) {
          if (STRONG_BREAK.test(words[i].text) || SOFT_BREAK.test(words[i].text)) {
            cut = i + 1;
            break;
          }
        }
      }
      pushPhrase(phrases, docId, segment, words, start, cut);
      start = cut;
      continue;
    }

    // Prefer strong punctuation, then soft punctuation, then Hebrew sub-clause starters.
    let cut = -1;
    for (let i = start + minWords - 1; i < Math.min(start + maxWords, words.length); i++) {
      if (STRONG_BREAK.test(words[i].text)) {
        cut = i + 1;
        if (cut - start >= targetWords - 2) break;
      }
    }
    if (cut < 0) {
      for (let i = start + minWords - 1; i < Math.min(start + maxWords, words.length); i++) {
        if (SOFT_BREAK.test(words[i].text)) {
          cut = i + 1;
          if (cut - start >= targetWords - 2) break;
        }
      }
    }
    if (cut < 0) {
      for (let i = start + minWords; i < Math.min(start + maxWords, words.length); i++) {
        const plain = stripHebrewMarks(words[i].text).replace(/[.,:;!?]/g, '');
        if (HEBREW_SUBCLAUSE_STARTER.test(plain) || HEBREW_SUBCLAUSE_STARTER.test(words[i].text)) {
          cut = i;
          break;
        }
      }
    }
    if (cut < 0) {
      cut = Math.min(start + targetWords, words.length);
    }

    // Avoid stranding a tiny 1-2 word orphan at the end of the segment.
    if (
      words.length - cut > 0 &&
      words.length - cut < 3 &&
      cut - start + (words.length - cut) <= maxWords + 2
    ) {
      cut = words.length;
    }

    pushPhrase(phrases, docId, segment, words, start, cut);
    start = cut;
  }

  return phrases;
}

function pushPhrase(
  out: SourcePhrase[],
  docId: string,
  segment: SourceSegment,
  words: ReturnType<typeof tokenizeWords>,
  startWord: number,
  endWord: number,
): void {
  const phraseIndex = out.length;
  const startChar = words[startWord].startChar;
  const endChar = words[endWord - 1].endChar;
  out.push({
    id: `${segment.id}#p${phraseIndex}`,
    docId,
    segmentId: segment.id,
    phraseIndex,
    text: segment.text.slice(startChar, endChar),
    wordRange: [startWord, endWord],
    charRange: [startChar, endChar],
  });
}

const ENGLISH_STOPWORDS = new Set([
  'the',
  'and',
  'that',
  'this',
  'with',
  'from',
  'they',
  'them',
  'their',
  'there',
  'where',
  'when',
  'what',
  'which',
  'would',
  'could',
  'should',
  'about',
  'after',
  'before',
  'because',
  'into',
  'over',
  'under',
  'only',
  'also',
  'very',
  'more',
  'most',
  'some',
  'such',
  'than',
  'then',
  'were',
  'been',
  'have',
  'does',
  'doing',
  'done',
  'will',
  'shall',
  'says',
  'said',
  'one',
  'two',
  'three',
  'not',
  'but',
  'for',
  'are',
  'was',
  'his',
  'her',
  'its',
  'our',
  'you',
]);

const HEBREW_STOPWORDS = new Set([
  'אלא',
  'אבל',
  'הוא',
  'היא',
  'היו',
  'היה',
  'להם',
  'להן',
  'לנו',
  'לכם',
  'אותו',
  'אותה',
  'אשר',
  'כמו',
  'אחד',
  'אחת',
  'כולם',
  'כל',
  'אין',
  'עוד',
  'גם',
  'רק',
  'אם',
  'או',
  'על',
  'אל',
  'את',
  'של',
  'לא',
  'לו',
  'לה',
  'לי',
  'בו',
  'בה',
  'בי',
  'מן',
  'מה',
  'מי',
  'זה',
  'זו',
  'זאת',
  'אלו',
  'הרי',
  'כאן',
  'שם',
  'אף',
  'עד',
  'בין',
  'אצל',
  'תחת',
  'לפני',
]);

const RABBI_PREFIX = /^(רבי|רב|רבן|ר'|ר״|אמר|תניא|מתני'|גמ'|רש"י|תוס')$/;

/**
 * Extract up to `maxTerms` (default 1,000, matching Gemini Transcribe's limit)
 * distinctive words and short name phrases from source documents for ASR biasing.
 */
export function extractBiasTerms(documents: SourceDocument[], maxTerms = 1000): string[] {
  const scores = new Map<string, number>();

  const bump = (term: string, weight: number) => {
    const clean = term.trim();
    if (clean.length < 2 || clean.length > 60) return;
    scores.set(clean, (scores.get(clean) ?? 0) + weight);
  };

  for (const doc of documents) {
    bump(doc.title, 5);
    for (const seg of doc.segments) {
      const texts = [seg.text, seg.altText].filter((t): t is string => Boolean(t));
      for (const raw of texts) {
        const words = raw
          .split(/\s+/)
          .map((w) =>
            stripHebrewMarks(w)
              .replace(/[״”‟]/g, '"')
              .replace(/[׳’‘]/g, "'")
              .replace(/^[.,:;!?()[\]{}<>«»—–-]+|[.,:;!?()[\]{}<>«»—–-]+$/g, ''),
          )
          .filter(Boolean);

        for (let i = 0; i < words.length; i++) {
          const w = words[i];
          const isHebrew = /[\u05D0-\u05EA]/.test(w);
          if (isHebrew) {
            if (w.length >= 3 && !HEBREW_STOPWORDS.has(w)) {
              bump(w, 2);
            }
            // Capture 2-word sage/formula phrases (e.g. "רבי חנינא", "רב אשי").
            if (
              i + 1 < words.length &&
              RABBI_PREFIX.test(w) &&
              /[\u05D0-\u05EA]/.test(words[i + 1])
            ) {
              bump(`${w} ${words[i + 1]}`, 4);
              if (
                i + 2 < words.length &&
                (words[i + 2] === 'בן' || words[i + 2] === 'בר') &&
                i + 3 < words.length
              ) {
                bump(`${w} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}`, 5);
              }
            }
          } else {
            const lower = w.toLowerCase();
            if (lower.length >= 4 && !ENGLISH_STOPWORDS.has(lower)) {
              // Favor capitalized proper nouns and domain terms in English/translations.
              const weight = /^[A-Z]/.test(w) ? 3 : 1;
              bump(w, weight);
            }
          }
        }
      }
    }
  }

  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxTerms)
    .map(([term]) => term);
}

/** Build the complete indexed representation of one or more SourceDocuments. */
export function buildSourceIndex(
  documents: SourceDocument[],
  options?: PhraseChunkOptions & { maxBiasTerms?: number },
): SourceIndex {
  const segments: SourceIndex['segments'] = [];
  const phrasesBySegment = new Map<string, SourcePhrase[]>();
  const segmentById = new Map<string, SourceIndex['segments'][number]>();
  const phraseById = new Map<string, SourcePhrase>();

  for (const doc of documents) {
    for (const seg of doc.segments) {
      const indexed = { ...seg, docId: doc.id, globalIndex: segments.length };
      segments.push(indexed);
      segmentById.set(seg.id, indexed);

      const phrases = splitSegmentIntoPhrases(doc.id, seg, options);
      phrasesBySegment.set(seg.id, phrases);
      for (const p of phrases) {
        phraseById.set(p.id, p);
      }
    }
  }

  const biasTerms = extractBiasTerms(documents, options?.maxBiasTerms ?? 1000);
  return { documents, segments, phrasesBySegment, segmentById, phraseById, biasTerms };
}
