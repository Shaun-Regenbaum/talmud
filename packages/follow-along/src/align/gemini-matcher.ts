/**
 * Fast closed-space matcher powered by Google Gemini Flash-Lite (`gemini-3.1-flash-lite`
 * or configurable Gemini model via the Google AI API).
 *
 * Supports two entry points:
 * - `matchClauseWithGemini`: single-clause live matching over the closed segment/phrase
 *   window (same contract as `matchClauseWithJev` for real-time comparison).
 * - `matchBatchWithGemini`: async batch matching (10-30 clauses per call) that sends
 *   the source segments once per batch for much lower cost and higher cross-clause coherence.
 */

import { verifyQuoteInSegment } from '../text/normalize.ts';
import { GEMINI_API_BASE } from '../transcribe/gemini.ts';
import type {
  ClauseKind,
  PipelineUsage,
  SourceIndex,
  SpokenClause,
  TrackClause,
} from '../types.ts';
import type { ClauseMatchResult } from './jev-matcher.ts';
import {
  advanceTrackerState,
  compactPreview,
  computeTrackAction,
  selectCandidatePhrases,
  selectCandidateSegments,
  type TrackerState,
} from './state.ts';

export const DEFAULT_GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';

export interface GeminiMatcherOptions {
  apiKey: string;
  model?: string;
  maxSegments?: number;
  fetchImpl?: typeof fetch;
}

// Conservative published list-rate estimate for Flash-Lite tier ($0.10 in / $0.40 out per 1M).
const FLASH_LITE_IN_PER_1M = 0.1;
const FLASH_LITE_OUT_PER_1M = 0.4;

interface GeminiJsonResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

async function callGeminiJson<T>(
  apiKey: string,
  model: string,
  system: string,
  userPayload: unknown,
  fetchImpl: typeof fetch,
): Promise<{ data: T; usage: PipelineUsage }> {
  const t0 = Date.now();
  const res = await fetchImpl(
    `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(userPayload) }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
    },
  );
  const elapsed = Date.now() - t0;
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Gemini (${model}) HTTP ${res.status}: ${err.slice(0, 400)}`);
  }
  const body = (await res.json()) as GeminiJsonResponse;
  const raw = (body.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  const inputTokens = body.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = body.usageMetadata?.candidatesTokenCount ?? 0;
  const estimatedCostUsd =
    (inputTokens / 1_000_000) * FLASH_LITE_IN_PER_1M +
    (outputTokens / 1_000_000) * FLASH_LITE_OUT_PER_1M;

  return {
    data: JSON.parse(raw) as T,
    usage: {
      calls: 1,
      inputTokens,
      outputTokens,
      estimatedCostUsd,
      totalLatencyMs: elapsed,
    },
  };
}

interface SingleDecision {
  kind: ClauseKind;
  segmentId: string | null;
  phraseId: string | null;
  quote?: string | null;
  confidence: number;
  reason: string;
}

/** Match a single spoken clause using Gemini Flash-Lite (for real-time or per-clause eval). */
export async function matchClauseWithGemini(
  index: SourceIndex,
  state: TrackerState,
  spoken: SpokenClause,
  options: GeminiMatcherOptions,
): Promise<ClauseMatchResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const model = options.model ?? DEFAULT_GEMINI_FAST_MODEL;
  const clauseText = spoken.cleanedText ?? spoken.text;
  const candidates = selectCandidateSegments(index, state, clauseText, options.maxSegments ?? 80);

  const payload = {
    current_segment_id: state.currentSegmentId,
    recent_clauses: state.recent.slice(-4),
    spoken_clause: clauseText,
    segments: candidates.map((s) => ({
      id: s.id,
      ref: s.ref,
      role: s.role ?? 'main',
      text: compactPreview(s.text, 350),
      ...(s.altText ? { translation: compactPreview(s.altText, 260) } : {}),
      phrases: selectCandidatePhrases(index, s.id, 24).map((p) => ({
        id: p.id,
        text: p.text,
      })),
    })),
  };

  const system = [
    'You are a fast audio-to-text aligner. Given one spoken_clause and a closed list of source segments (each with pre-split phrases), pick which segment and phrase the speaker is reading, translating, paraphrasing, or commenting on.',
    'Match by MEANING using both original text and translation.',
    'Distinguish commentary (e.g. Rashi) from main text using role.',
    'Return ONLY valid JSON: {"kind":"reading|translation|paraphrase|commentary|navigation|unrelated|uncertain","segmentId":string|null,"phraseId":string|null,"quote":string|null,"confidence":number,"reason":string}.',
    'Set segmentId and phraseId to null for unrelated or uncertain speech. Never invent ids or quotes.',
  ].join(' ');

  const { data, usage } = await callGeminiJson<SingleDecision>(
    options.apiKey,
    model,
    system,
    payload,
    fetchImpl,
  );

  const clause = materializeDecision(spoken, data, index, state, usage.totalLatencyMs);
  advanceTrackerState(state, clause, index);
  return { clause, usage };
}

interface BatchDecisionResponse {
  results: Array<SingleDecision & { clauseId: number }>;
}

/**
 * Match a batch of spoken clauses (e.g. 20-35 at a time) in one Gemini call.
 * Shares segment context across the whole batch for fast, low-cost async runs.
 */
export async function matchBatchWithGemini(
  index: SourceIndex,
  state: TrackerState,
  clauses: SpokenClause[],
  options: GeminiMatcherOptions,
): Promise<{ clauses: TrackClause[]; usage: PipelineUsage }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const model = options.model ?? DEFAULT_GEMINI_FAST_MODEL;
  const combinedText = clauses.map((c) => c.cleanedText ?? c.text).join(' ');
  const candidates = selectCandidateSegments(index, state, combinedText, options.maxSegments ?? 90);

  const payload = {
    previous_clauses: state.recent.slice(-5),
    clauses: clauses.map((c) => ({
      clauseId: c.id,
      text: c.cleanedText ?? c.text,
      start: c.start,
      end: c.end,
    })),
    segments: candidates.map((s) => ({
      id: s.id,
      ref: s.ref,
      role: s.role ?? 'main',
      text: s.text,
      ...(s.altText ? { translation: s.altText } : {}),
    })),
  };

  const system = [
    'Align every clause in `clauses` against the supplied `segments`.',
    'Match by MEANING using both original text and translation; English paraphrases and translations advance through the same source phrases as direct reading.',
    'Respect commentary vs main text roles.',
    'For each clause return an exact minimal verbatim `quote` copied straight from the chosen segment.text (never invent wording), or null if unrelated/uncertain/navigation without specific words.',
    'Return ONLY JSON: {"results":[{"clauseId":number,"kind":"reading|translation|paraphrase|commentary|navigation|unrelated|uncertain","segmentId":string|null,"phraseId":null,"quote":string|null,"confidence":number,"reason":string}]}.',
    'Include one result per input clauseId in order.',
  ].join(' ');

  const { data, usage } = await callGeminiJson<BatchDecisionResponse>(
    options.apiKey,
    model,
    system,
    payload,
    fetchImpl,
  );

  const byId = new Map<number, SingleDecision>();
  for (const r of data.results ?? []) {
    byId.set(r.clauseId, r);
  }

  const perClauseMs = clauses.length > 0 ? Math.round(usage.totalLatencyMs / clauses.length) : 0;
  const out: TrackClause[] = [];

  for (const spoken of clauses) {
    const decision = byId.get(spoken.id) ?? {
      kind: 'uncertain' as ClauseKind,
      segmentId: null,
      phraseId: null,
      quote: null,
      confidence: 0,
      reason: 'missing from batch response',
    };
    const clause = materializeDecision(spoken, decision, index, state, perClauseMs);
    advanceTrackerState(state, clause, index);
    out.push(clause);
  }

  return { clauses: out, usage };
}

function materializeDecision(
  spoken: SpokenClause,
  decision: SingleDecision,
  index: SourceIndex,
  state: TrackerState,
  latencyMs: number,
): TrackClause {
  const kind: ClauseKind = decision.kind ?? 'uncertain';
  const seg = decision.segmentId ? index.segmentById.get(decision.segmentId) : undefined;

  if (!seg || kind === 'unrelated' || kind === 'uncertain') {
    return {
      id: spoken.id,
      raw: spoken.text,
      cleaned: spoken.cleanedText,
      kind,
      action: 'clear',
      audioStart: spoken.start,
      audioEnd: spoken.end,
      match: null,
      validation: 'no_source',
      matcherLatencyMs: latencyMs,
    };
  }

  const phrase = decision.phraseId ? index.phraseById.get(decision.phraseId) : undefined;
  if (phrase && phrase.segmentId === seg.id) {
    const action = computeTrackAction(
      state.currentSegmentId,
      state.currentGlobalIndex,
      state.currentWordIndex,
      seg.id,
      seg.globalIndex,
      phrase.wordRange[0],
      state.visitedSegmentIds,
    );
    return {
      id: spoken.id,
      raw: spoken.text,
      cleaned: spoken.cleanedText,
      kind,
      action,
      audioStart: spoken.start,
      audioEnd: spoken.end,
      match: {
        docId: seg.docId,
        segmentId: seg.id,
        ref: seg.ref,
        role: seg.role,
        quote: phrase.text,
        wordRange: phrase.wordRange,
        charRange: phrase.charRange,
        confidence: clampUnit(decision.confidence),
        reason: decision.reason || 'gemini phrase match',
      },
      validation: 'verified_exact',
      matcherLatencyMs: latencyMs,
    };
  }

  if (decision.quote) {
    const verified = verifyQuoteInSegment(seg.text, decision.quote, {
      preferWordIndex: seg.id === state.currentSegmentId ? state.currentWordIndex : undefined,
    });
    if (verified) {
      const action = computeTrackAction(
        state.currentSegmentId,
        state.currentGlobalIndex,
        state.currentWordIndex,
        seg.id,
        seg.globalIndex,
        verified.wordRange?.[0],
        state.visitedSegmentIds,
      );
      return {
        id: spoken.id,
        raw: spoken.text,
        cleaned: spoken.cleanedText,
        kind,
        action,
        audioStart: spoken.start,
        audioEnd: spoken.end,
        match: {
          docId: seg.docId,
          segmentId: seg.id,
          ref: seg.ref,
          role: seg.role,
          quote: verified.quote,
          wordRange: verified.wordRange,
          charRange: verified.charRange,
          confidence: clampUnit(decision.confidence),
          reason: decision.reason || 'gemini verified quote',
        },
        validation: verified.status,
        matcherLatencyMs: latencyMs,
      };
    }

    // Precision over recall: if a quote was supplied but did NOT match the segment,
    // reject it rather than painting the wrong words.
    return {
      id: spoken.id,
      raw: spoken.text,
      cleaned: spoken.cleanedText,
      kind,
      action: 'clear',
      audioStart: spoken.start,
      audioEnd: spoken.end,
      match: null,
      validation: 'rejected_quote',
      matcherLatencyMs: latencyMs,
    };
  }

  // Segment-level match without a sub-quote.
  const action = computeTrackAction(
    state.currentSegmentId,
    state.currentGlobalIndex,
    state.currentWordIndex,
    seg.id,
    seg.globalIndex,
    undefined,
    state.visitedSegmentIds,
  );
  return {
    id: spoken.id,
    raw: spoken.text,
    cleaned: spoken.cleanedText,
    kind,
    action,
    audioStart: spoken.start,
    audioEnd: spoken.end,
    match: {
      docId: seg.docId,
      segmentId: seg.id,
      ref: seg.ref,
      role: seg.role,
      quote: seg.text,
      wordRange: null,
      charRange: [0, seg.text.length],
      confidence: clampUnit(decision.confidence),
      reason: decision.reason || 'gemini segment match',
    },
    validation: 'segment_only',
    matcherLatencyMs: latencyMs,
  };
}

function clampUnit(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0.5;
  return Math.max(0, Math.min(1, Number(v.toFixed(3))));
}
