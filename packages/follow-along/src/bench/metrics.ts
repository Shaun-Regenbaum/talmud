/**
 * Deterministic benchmark metrics for comparing matchers (Jev vs Gemini Flash-Lite
 * vs Frontier) and async vs real-time modes on the same shiur recordings.
 */

import type { SourceIndex, TrackClause, TrackOutput } from '../types.ts';

export interface TrackMetrics {
  clauseCount: number;
  matchedCount: number;
  matchedRate: number;
  verifiedPhraseCount: number;
  segmentOnlyCount: number;
  rejectedQuoteCount: number;
  /** Number of isolated 1-clause distant segment jumps (lower = steadier highlights). */
  flickerCount: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
  meanLatencyMs: number;
  totalCalls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface AgreementMetrics {
  comparableClauses: number;
  /** Fraction of clauses where both tracks agree on matched vs cleared. */
  activeAgreement: number;
  /** Fraction of mutually matched clauses pointing to the exact same segmentId. */
  segmentExactAgreement: number;
  /** Fraction of mutually matched clauses within +/- 1 segment (handles boundary ambiguity). */
  segmentNearAgreement: number;
  /** Average word-range Jaccard overlap when both match the same segment with wordRanges. */
  wordOverlapMean: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

export function scoreTrack(output: TrackOutput, index: SourceIndex): TrackMetrics {
  const clauses = output.clauses;
  const matched = clauses.filter((c) => c.match !== null);
  const verifiedPhrase = clauses.filter(
    (c) => c.validation === 'verified_exact' || c.validation === 'verified_normalized',
  );
  const segmentOnly = clauses.filter((c) => c.validation === 'segment_only');
  const rejected = clauses.filter((c) => c.validation === 'rejected_quote');

  let flickerCount = 0;
  for (let i = 1; i < clauses.length - 1; i++) {
    const prev = clauses[i - 1].match;
    const cur = clauses[i].match;
    const next = clauses[i + 1].match;
    if (!prev || !cur || !next) continue;
    if (prev.segmentId === next.segmentId && cur.segmentId !== prev.segmentId) {
      const a = index.segmentById.get(prev.segmentId);
      const b = index.segmentById.get(cur.segmentId);
      if (a && b && Math.abs(a.globalIndex - b.globalIndex) >= 2) {
        flickerCount += 1;
      }
    }
  }

  const latencies = clauses
    .map((c) => c.matcherLatencyMs)
    .filter((v): v is number => typeof v === 'number')
    .sort((a, b) => a - b);

  const meanLatencyMs =
    latencies.length > 0 ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length) : 0;

  return {
    clauseCount: clauses.length,
    matchedCount: matched.length,
    matchedRate: clauses.length > 0 ? Number((matched.length / clauses.length).toFixed(3)) : 0,
    verifiedPhraseCount: verifiedPhrase.length,
    segmentOnlyCount: segmentOnly.length,
    rejectedQuoteCount: rejected.length,
    flickerCount,
    latencyP50Ms: percentile(latencies, 0.5),
    latencyP95Ms: percentile(latencies, 0.95),
    meanLatencyMs,
    totalCalls: output.usage.calls,
    inputTokens: output.usage.inputTokens,
    outputTokens: output.usage.outputTokens,
    estimatedCostUsd: output.usage.estimatedCostUsd,
  };
}

function wordRangeJaccard(a: [number, number], b: [number, number]): number {
  const interStart = Math.max(a[0], b[0]);
  const interEnd = Math.min(a[1], b[1]);
  const inter = Math.max(0, interEnd - interStart);
  const union = a[1] - a[0] + (b[1] - b[0]) - inter;
  return union > 0 ? inter / union : 0;
}

/** Compare a candidate TrackClause[] against a reference TrackClause[] (by clause id). */
export function compareTracks(
  candidate: TrackClause[],
  reference: TrackClause[],
  index: SourceIndex,
): AgreementMetrics {
  const refById = new Map<number, TrackClause>(reference.map((c) => [c.id, c]));
  let comparable = 0;
  let activeSame = 0;
  let bothMatched = 0;
  let exactSeg = 0;
  let nearSeg = 0;
  let overlapSum = 0;
  let overlapCount = 0;

  for (const c of candidate) {
    const r = refById.get(c.id);
    if (!r) continue;
    comparable += 1;
    const cHas = c.match !== null;
    const rHas = r.match !== null;
    if (cHas === rHas) activeSame += 1;
    if (c.match && r.match) {
      bothMatched += 1;
      if (c.match.segmentId === r.match.segmentId) {
        exactSeg += 1;
        nearSeg += 1;
        if (c.match.wordRange && r.match.wordRange) {
          overlapSum += wordRangeJaccard(c.match.wordRange, r.match.wordRange);
          overlapCount += 1;
        }
      } else {
        const cs = index.segmentById.get(c.match.segmentId);
        const rs = index.segmentById.get(r.match.segmentId);
        if (cs && rs && Math.abs(cs.globalIndex - rs.globalIndex) <= 1) {
          nearSeg += 1;
        }
      }
    }
  }

  return {
    comparableClauses: comparable,
    activeAgreement: comparable > 0 ? Number((activeSame / comparable).toFixed(3)) : 0,
    segmentExactAgreement: bothMatched > 0 ? Number((exactSeg / bothMatched).toFixed(3)) : 0,
    segmentNearAgreement: bothMatched > 0 ? Number((nearSeg / bothMatched).toFixed(3)) : 0,
    wordOverlapMean: overlapCount > 0 ? Number((overlapSum / overlapCount).toFixed(3)) : 0,
  };
}
