/**
 * Partition word-timed transcripts into natural spoken clauses (usually 4-18 words).
 *
 * Used in both async mode (splitting a full Sofer.AI or Gemini transcript) and
 * real-time mode (deciding when a streaming buffer is ready to emit a clause to
 * the fast decision matcher).
 */

import type { SpokenClause, TimedTranscript, TranscriptWord } from '../types.ts';

export interface ClauseSplitOptions {
  /** Minimum words in a clause before splitting on pauses/punctuation (default: 4). */
  minWords?: number;
  /** Target words where soft breaks like commas or conjunctions fire (default: 12). */
  targetWords?: number;
  /** Maximum words per clause before forcing a cut (default: 20). */
  maxWords?: number;
  /** Silence gap (seconds) between adjacent words that triggers a boundary (default: 0.65). */
  pauseThresholdSec?: number;
}

const SENTENCE_END = /[.!?׃]$/;
const CLAUSE_PUNCT = /[,;:—–-]$/;
const CLAUSE_STARTER =
  /^(and|but|so|now|because|meaning|therefore|however|then|wait|okay|alright|אלא|אבל|אז|עכשיו|כלומר)$/i;

export function splitWordsIntoClauses(
  words: TranscriptWord[],
  options?: ClauseSplitOptions,
): SpokenClause[] {
  const minWords = options?.minWords ?? 4;
  const targetWords = options?.targetWords ?? 12;
  const maxWords = options?.maxWords ?? 20;
  const pauseThresholdSec = options?.pauseThresholdSec ?? 0.65;

  if (words.length === 0) return [];

  const clauses: SpokenClause[] = [];
  let startIdx = 0;

  for (let i = 0; i < words.length; i++) {
    const count = i - startIdx + 1;
    const cur = words[i];
    const next = words[i + 1];
    const isLast = i === words.length - 1;

    const pauseAfter = next ? next.start - cur.end : 0;
    const speakerChanged = Boolean(
      next && cur.speaker && next.speaker && cur.speaker !== next.speaker,
    );
    const hasSentenceEnd = SENTENCE_END.test(cur.text);
    const hasClausePunct = CLAUSE_PUNCT.test(cur.text);
    const nextStartsClause = Boolean(next && CLAUSE_STARTER.test(next.text.replace(/[.,!?]/g, '')));

    const shouldCut =
      isLast ||
      speakerChanged ||
      count >= maxWords ||
      (count >= minWords && hasSentenceEnd) ||
      (count >= minWords && pauseAfter >= pauseThresholdSec) ||
      (count >= targetWords && (hasClausePunct || nextStartsClause));

    if (shouldCut) {
      // Avoid a 1-2 word trailing fragment if merging keeps us within maxWords + 2.
      const remaining = words.length - (i + 1);
      if (
        !isLast &&
        !speakerChanged &&
        remaining > 0 &&
        remaining <= 2 &&
        count + remaining <= maxWords + 2
      ) {
        continue;
      }

      const slice = words.slice(startIdx, i + 1);
      clauses.push({
        id: clauses.length,
        text: slice.map((w) => w.text).join(' '),
        start: slice[0].start,
        end: slice[slice.length - 1].end,
        wordStartIndex: startIdx,
        wordEndIndex: i,
        speaker: slice[0].speaker,
      });
      startIdx = i + 1;
    }
  }

  return clauses;
}

/**
 * Split a TimedTranscript into SpokenClauses. Falls back to linear timing over
 * transcript.text if `words` is empty.
 */
export function splitTranscriptIntoClauses(
  transcript: TimedTranscript,
  options?: ClauseSplitOptions,
): SpokenClause[] {
  if (transcript.words.length > 0) {
    return splitWordsIntoClauses(transcript.words, options);
  }

  const rawWords = transcript.text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];

  const duration = transcript.duration ?? rawWords.length * 0.4;
  const step = duration / rawWords.length;
  const synthetic: TranscriptWord[] = rawWords.map((text, idx) => ({
    text,
    start: Number((idx * step).toFixed(3)),
    end: Number(((idx + 1) * step).toFixed(3)),
  }));
  return splitWordsIntoClauses(synthetic, options);
}
