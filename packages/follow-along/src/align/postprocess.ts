/**
 * Async post-processing: quote verification guard, single-clause flicker smoothing,
 * commentary-vs-main guard, and chapter detection.
 */

import { verifyQuoteInSegment } from '../text/normalize.ts';
import type {
  AnchorOpportunity,
  HighlightState,
  SourceIndex,
  TrackChapter,
  TrackClause,
} from '../types.ts';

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

/**
 * Collect and deduplicate decision-model AnchorOpportunities across a track.
 *
 * When consecutive clauses fire on the same concept/segment within `cooldownSec`
 * (default 15s), keeps the single highest-scoring anchor so downstream apps
 * receive clean, non-spammy attachment points.
 */
export function collectAnchorOpportunities(
  clauses: TrackClause[],
  options?: { cooldownSec?: number; minScore?: number; maxAnchors?: number },
): AnchorOpportunity[] {
  const cooldownSec = options?.cooldownSec ?? 15;
  const minScore = options?.minScore ?? 0.62;
  const maxAnchors = options?.maxAnchors ?? 40;

  const kept: AnchorOpportunity[] = [];

  for (const c of clauses) {
    const opp = c.anchorOpportunity;
    if (!opp || opp.score < minScore) continue;

    const prev = kept[kept.length - 1];
    const prevSeg = prev?.sourceAnchor?.segmentId ?? null;
    const curSeg = opp.sourceAnchor?.segmentId ?? null;
    const sameSpot = prevSeg === curSeg;
    const withinCooldown = prev && opp.audioStart - prev.audioStart < cooldownSec;

    if (prev && withinCooldown && sameSpot) {
      // Keep whichever clause scored higher inside the same segment / cooldown window.
      if (opp.score > prev.score) {
        kept[kept.length - 1] = opp;
      }
      continue;
    }

    kept.push(opp);
    if (kept.length >= maxAnchors) break;
  }

  return kept;
}

/**
 * Compute smooth two-level highlights (`region` + `focus`) for every clause.
 *
 * - `region` marks the general passage/segment being discussed and holds gently
 *   for up to `holdRegionSec` (default 30s) during commentary or short digressions.
 * - `focus` marks the exact spoken phrase inside `region` and holds gently for up
 *   to `holdFocusSec` (default 15s) when the speaker pauses to elaborate, so the
 *   highlight stays steady on the whole phrase instead of flickering off.
 */
export function applyHighlightLayers(
  clauses: TrackClause[],
  options?: { holdRegionSec?: number; holdFocusSec?: number },
): TrackClause[] {
  const holdRegionSec = options?.holdRegionSec ?? 30;
  const holdFocusSec = options?.holdFocusSec ?? 15;

  let lastRegion: HighlightState['region'] = null;
  let lastRegionTime = -Infinity;
  let lastFocus: HighlightState['focus'] = null;
  let lastFocusTime = -Infinity;

  return clauses.map((c) => {
    let region: HighlightState['region'] = null;
    let focus: HighlightState['focus'] = null;

    if (c.match) {
      region = {
        docId: c.match.docId,
        segmentId: c.match.segmentId,
        ref: c.match.ref,
        state: c.kind === 'commentary' ? 'held' : 'active',
      };
      lastRegion = region;
      lastRegionTime = c.audioEnd;

      const hasPhrase = c.validation !== 'segment_only' && Boolean(c.match.charRange);
      if (hasPhrase) {
        focus = {
          docId: c.match.docId,
          segmentId: c.match.segmentId,
          ref: c.match.ref,
          quote: c.match.quote,
          charRange: c.match.charRange,
          wordRange: c.match.wordRange,
          state: c.kind === 'commentary' ? 'held' : 'active',
        };
        lastFocus = focus;
        lastFocusTime = c.audioEnd;
      } else if (
        lastFocus &&
        lastFocus.segmentId === c.match.segmentId &&
        c.audioStart - lastFocusTime <= holdFocusSec
      ) {
        focus = { ...lastFocus, state: 'held' };
      }
    } else {
      // No direct match on this clause (brief elaboration, navigation, or gap):
      // keep the subtle region wash (and optionally a soft held focus) until timeout.
      if (lastRegion && c.audioStart - lastRegionTime <= holdRegionSec) {
        region = { ...lastRegion, state: 'held' };
      }
      if (lastFocus && c.kind !== 'unrelated' && c.audioStart - lastFocusTime <= holdFocusSec) {
        focus = { ...lastFocus, state: 'held' };
      }
    }

    return {
      ...c,
      highlight: { region, focus },
    };
  });
}
