/**
 * Sliding-window tracker state shared by both async and real-time matchers.
 *
 * Keeps the candidate search space small and bounded (well under Jev's 255-option
 * limit) even when a corpus spans multiple documents, while still allowing
 * non-monotonic revisits and jumps to distant cited passages.
 */

import { normalizeWordTokens } from '../text/normalize.ts';
import type { ClauseKind, SourceIndex, SourcePhrase, TrackAction, TrackClause } from '../types.ts';

export interface RecentClauseSummary {
  id: number;
  text: string;
  kind: ClauseKind;
  segmentId: string | null;
  quote: string | null;
}

export interface TrackerState {
  currentSegmentId: string | null;
  currentGlobalIndex: number;
  currentWordIndex: number | undefined;
  recent: RecentClauseSummary[];
  visitedSegmentIds: Set<string>;
}

export function createTrackerState(): TrackerState {
  return {
    currentSegmentId: null,
    currentGlobalIndex: -1,
    currentWordIndex: undefined,
    recent: [],
    visitedSegmentIds: new Set(),
  };
}

export function advanceTrackerState(
  state: TrackerState,
  clause: TrackClause,
  index: SourceIndex,
): void {
  const segId = clause.match?.segmentId ?? null;
  if (segId) {
    const seg = index.segmentById.get(segId);
    if (seg) {
      state.currentSegmentId = segId;
      state.currentGlobalIndex = seg.globalIndex;
      state.currentWordIndex = clause.match?.wordRange?.[0];
      state.visitedSegmentIds.add(segId);
    }
  }
  state.recent.push({
    id: clause.id,
    text: clause.cleaned ?? clause.raw,
    kind: clause.kind,
    segmentId: segId,
    quote: clause.match?.quote ?? null,
  });
  if (state.recent.length > 6) {
    state.recent.shift();
  }
}

export function computeTrackAction(
  prevSegmentId: string | null,
  prevGlobalIndex: number,
  prevWordStart: number | undefined,
  nextSegmentId: string | null,
  nextGlobalIndex: number,
  nextWordStart: number | undefined,
  visited: Set<string>,
): TrackAction {
  if (!nextSegmentId) return 'clear';
  if (prevSegmentId === null) return 'advance';
  if (nextSegmentId === prevSegmentId) {
    if (
      prevWordStart !== undefined &&
      nextWordStart !== undefined &&
      nextWordStart > prevWordStart
    ) {
      return 'advance';
    }
    return 'stay';
  }
  if (nextGlobalIndex > prevGlobalIndex) return 'advance';
  if (visited.has(nextSegmentId) || nextGlobalIndex < prevGlobalIndex) return 'revisit';
  return 'advance';
}

/**
 * Select candidate segments for a clause.
 *
 * When the entire SourceIndex fits within `maxCandidates` (default 80 — covers
 * a full daf + Rashi or a long source sheet), every segment is offered so the
 * decision model can follow any jump immediately. For larger multi-document
 * collections, combines a local reading window around the current position with
 * top lexical-overlap segments across the rest of the index.
 */
export function selectCandidateSegments(
  index: SourceIndex,
  state: TrackerState,
  clauseText: string,
  maxCandidates = 80,
): SourceIndex['segments'] {
  if (index.segments.length <= maxCandidates) {
    return index.segments;
  }

  const picked = new Set<number>();
  const center = state.currentGlobalIndex >= 0 ? state.currentGlobalIndex : 0;

  // Local window: a few segments back (for recaps) and a generous window forward.
  const winStart = Math.max(0, center - 6);
  const winEnd = Math.min(index.segments.length, center + 36);
  for (let i = winStart; i < winEnd; i++) picked.add(i);

  // Also include the opening segments of every document so switching docs is easy.
  const seenDocs = new Set<string>();
  for (const seg of index.segments) {
    if (!seenDocs.has(seg.docId) && picked.size < maxCandidates) {
      seenDocs.add(seg.docId);
      picked.add(seg.globalIndex);
    }
  }

  // Fill remaining slots with highest token-overlap segments (for distant quotes).
  const queryTokens = new Set(
    clauseText
      .split(/\s+/)
      .flatMap(normalizeWordTokens)
      .filter((t) => t.length >= 2),
  );
  if (queryTokens.size > 0 && picked.size < maxCandidates) {
    const scored: Array<{ idx: number; score: number }> = [];
    for (const seg of index.segments) {
      if (picked.has(seg.globalIndex)) continue;
      const segTokens = `${seg.text} ${seg.altText ?? ''}`
        .split(/\s+/)
        .flatMap(normalizeWordTokens);
      let hits = 0;
      for (const t of segTokens) {
        if (queryTokens.has(t)) hits += 1;
      }
      if (hits > 0) scored.push({ idx: seg.globalIndex, score: hits });
    }
    scored.sort((a, b) => b.score - a.score);
    for (const s of scored) {
      if (picked.size >= maxCandidates) break;
      picked.add(s.idx);
    }
  }

  return [...picked].sort((a, b) => a - b).map((idx) => index.segments[idx]);
}

/**
 * Gather candidate phrases for fine-grained highlighting inside a winning segment.
 * Caps cleanly under Jev's 255 option limit (typically 3-20 phrases).
 */
export function selectCandidatePhrases(
  index: SourceIndex,
  segmentId: string,
  maxPhrases = 48,
): SourcePhrase[] {
  const phrases = index.phrasesBySegment.get(segmentId) ?? [];
  return phrases.slice(0, maxPhrases);
}

/** Short preview string for closed-choice option labels. */
export function compactPreview(text: string, maxChars = 140): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= maxChars) return oneLine;
  return `${oneLine.slice(0, maxChars - 1)}…`;
}
