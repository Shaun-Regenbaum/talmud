/**
 * Async post-processing: quote verification guard, single-clause flicker smoothing,
 * commentary-vs-main guard, and chapter detection.
 */

import { verifyQuoteInSegment } from '../text/normalize.ts';
import type { SourceIndex, TrackChapter, TrackClause } from '../types.ts';

export interface PostprocessOptions {
  /** Smooth isolated 1-clause distant jumps when confidence is below this threshold (default: 0.7). */
  flickerConfidenceCap?: number;
  /** Minimum global segment distance to treat an isolated 1-clause jump as flicker (default: 3). */
  flickerDistance?: number;
  /** Minimum spacing in seconds between generated chapters (default: 90). */
  minChapterGapSec?: number;
}

const EXPLICIT_COMMENTARY_CUE = /\b(rashi|tosafot|tosfos|רש"י|רש״י|תוספות|תוס')\b/i;

/**
 * Polish a completed clause track in async mode:
 * 1. Re-verify every match against `index` (no unverified or stale quotes).
 * 2. Catch explicit commentary cues ("Rashi says...") misattributed to main text
 *    when the index actually contains a commentary document.
 * 3. Smooth isolated 1-clause distant jumps sandwiched between identical neighbors.
 */
export function postprocessTrack(
  clauses: TrackClause[],
  index: SourceIndex,
  options?: PostprocessOptions,
): TrackClause[] {
  const flickerConfidenceCap = options?.flickerConfidenceCap ?? 0.7;
  const flickerDistance = options?.flickerDistance ?? 3;
  const hasCommentaryDoc = index.documents.some((d) => d.sourceKind === 'commentary');

  // Pass 1: verify quotes and guard commentary cues.
  const verified: TrackClause[] = clauses.map((c) => {
    if (!c.match) return c;
    const seg = index.segmentById.get(c.match.segmentId);
    if (!seg) {
      return { ...c, match: null, action: 'clear', validation: 'rejected_quote' };
    }

    // Commentary cue guard (prevents demo.talmud.dev's 8:58 Rashi-on-Gemara bug).
    const text = c.cleaned ?? c.raw;
    if (
      hasCommentaryDoc &&
      seg.role === 'main' &&
      c.kind === 'reading' &&
      EXPLICIT_COMMENTARY_CUE.test(text) &&
      c.match.confidence < 0.75
    ) {
      return { ...c, match: null, action: 'clear', validation: 'no_source' };
    }

    if (c.validation === 'segment_only') return c;

    const check = verifyQuoteInSegment(seg.text, c.match.quote, {
      preferWordIndex: c.match.wordRange?.[0],
    });
    if (!check) {
      return { ...c, match: null, action: 'clear', validation: 'rejected_quote' };
    }
    return {
      ...c,
      match: {
        ...c.match,
        quote: check.quote,
        wordRange: check.wordRange,
        charRange: check.charRange,
      },
      validation: check.status,
    };
  });

  // Pass 2: smooth isolated single-clause distant flickers.
  const smoothed = verified.map((cur, i) => {
    if (i === 0 || i === verified.length - 1 || !cur.match) return cur;
    const prev = verified[i - 1];
    const next = verified[i + 1];
    if (!prev.match || !next.match) return cur;
    if (prev.match.segmentId !== next.match.segmentId) return cur;
    if (cur.match.segmentId === prev.match.segmentId) return cur;

    const curSeg = index.segmentById.get(cur.match.segmentId);
    const neighborSeg = index.segmentById.get(prev.match.segmentId);
    if (!curSeg || !neighborSeg) return cur;

    const distance = Math.abs(curSeg.globalIndex - neighborSeg.globalIndex);
    if (distance >= flickerDistance && cur.match.confidence < flickerConfidenceCap) {
      return {
        ...cur,
        action: 'stay' as const,
        match: {
          ...prev.match,
          confidence: Number((cur.match.confidence * 0.8).toFixed(3)),
          reason: `smoothed flicker (was ${cur.match.ref})`,
        },
        validation: prev.validation,
      };
    }
    return cur;
  });

  return smoothed;
}

/**
 * Derive navigable topic chapters from sustained shifts across source segments.
 */
export function extractChapters(
  clauses: TrackClause[],
  index: SourceIndex,
  options?: { minGapSec?: number; maxChapters?: number },
): TrackChapter[] {
  const minGapSec = options?.minGapSec ?? 90;
  const maxChapters = options?.maxChapters ?? 12;

  const chapters: TrackChapter[] = [];
  let lastDocId: string | null = null;
  let lastGlobalIdx = -999;
  let lastStart = -minGapSec;

  for (const c of clauses) {
    if (!c.match) continue;
    const seg = index.segmentById.get(c.match.segmentId);
    if (!seg) continue;

    const isFirst = chapters.length === 0;
    const docChanged = lastDocId !== null && seg.docId !== lastDocId;
    const bigStep = Math.abs(seg.globalIndex - lastGlobalIdx) >= 3;
    const spacedOut = c.audioStart - lastStart >= minGapSec;

    if (isFirst || (spacedOut && (docChanged || bigStep))) {
      chapters.push({
        start: Number(c.audioStart.toFixed(1)),
        title: seg.ref,
        altTitle: seg.text.slice(0, 48).trim(),
        segmentId: seg.id,
      });
      lastDocId = seg.docId;
      lastGlobalIdx = seg.globalIndex;
      lastStart = c.audioStart;
      if (chapters.length >= maxChapters) break;
    }
  }

  return chapters;
}
