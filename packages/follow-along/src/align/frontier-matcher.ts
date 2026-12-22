/**
 * Async post-processing & frontier-model alignment.
 *
 * Uses @corpus/core/llm (`runLLM`, OpenRouter / Workers AI) for:
 * 1. `cleanClausesWithSources`: restores garbled Hebrew/Aramaic/Yiddish/domain terms
 *    in raw ASR transcripts using the loaded source text as context while keeping
 *    exact 1-to-1 clause IDs (preserving word timestamps).
 * 2. `alignBatchWithFrontier`: high-accuracy clause tracker (the async upper-bound
 *    baseline) that verifies every returned quote against exact source text.
 */

import { type LLMEnv, type LLMModelId, runLLM } from '@corpus/core/llm/llm';
import { verifyQuoteInSegment } from '../text/normalize.ts';
import type {
  ClauseKind,
  PipelineUsage,
  SourceIndex,
  SpokenClause,
  TrackClause,
} from '../types.ts';
import {
  advanceTrackerState,
  computeTrackAction,
  selectCandidateSegments,
  type TrackerState,
} from './state.ts';

export interface FrontierOptions {
  model?: LLMModelId;
  maxSegments?: number;
}

function extractJsonObject(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fenced) return fenced[1].trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) return raw.slice(start, end + 1);
  return raw.trim();
}

/**
 * Repair garbled Hebrew/Aramaic/Yiddish or domain-specific terms in raw ASR clauses
 * using the source documents as context. Keeps exact clause IDs so audio timestamps
 * stay intact.
 */
export async function cleanClausesWithSources(
  env: LLMEnv,
  index: SourceIndex,
  clauses: SpokenClause[],
  options?: FrontierOptions,
): Promise<{ clauses: SpokenClause[]; usage: PipelineUsage }> {
  const sampleText = clauses.map((c) => c.text).join(' ');
  const relevantSegs = selectCandidateSegments(
    index,
    {
      currentSegmentId: null,
      currentGlobalIndex: 0,
      currentWordIndex: undefined,
      recent: [],
      visitedSegmentIds: new Set(),
    },
    sampleText,
    40,
  );

  const system = [
    'Clean a raw speech-to-text transcript using the supplied source texts as vocabulary context.',
    'Fix garbled Hebrew, Aramaic, Yiddish, sage names, or technical terms into accurate spelling (write spoken Hebrew/Aramaic phrases in Hebrew letters).',
    'Preserve meaning, speaker wording, and clause boundaries strictly — do not summarize, omit, or add commentary.',
    'Return JSON: {"cleaned":[{"id":number,"text":string}]} with one entry per input clause id.',
  ].join(' ');

  const t0 = Date.now();
  const res = await runLLM(env, {
    model: options?.model,
    max_tokens: 4096,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: JSON.stringify({
          source_context: relevantSegs.map((s) => ({ ref: s.ref, text: s.text })),
          clauses: clauses.map((c) => ({ id: c.id, text: c.text })),
        }),
      },
    ],
  });
  const elapsed = Date.now() - t0;

  const parsed = JSON.parse(extractJsonObject(res.content)) as {
    cleaned?: Array<{ id: number; text: string }>;
  };
  const map = new Map<number, string>();
  for (const item of parsed.cleaned ?? []) {
    if (typeof item.id === 'number' && typeof item.text === 'string' && item.text.trim()) {
      map.set(item.id, item.text.trim());
    }
  }

  return {
    clauses: clauses.map((c) => ({
      ...c,
      cleanedText: map.get(c.id) ?? c.cleanedText ?? c.text,
    })),
    usage: {
      calls: 1,
      inputTokens: res.usage?.prompt_tokens ?? 0,
      outputTokens: res.usage?.completion_tokens ?? 0,
      estimatedCostUsd: res.usage?.cost ?? 0,
      totalLatencyMs: elapsed,
    },
  };
}

interface FrontierClauseOut {
  clauseId: number;
  kind: ClauseKind;
  segmentId: string | null;
  quote: string | null;
  confidence?: number;
  reason: string;
}

/**
 * Align a batch of clauses using a frontier LLM via @corpus/core/llm.
 * Verifies every returned quote verbatim against the indexed segment text.
 */
export async function alignBatchWithFrontier(
  env: LLMEnv,
  index: SourceIndex,
  state: TrackerState,
  clauses: SpokenClause[],
  options?: FrontierOptions,
): Promise<{ clauses: TrackClause[]; usage: PipelineUsage }> {
  const combined = clauses.map((c) => c.cleanedText ?? c.text).join(' ');
  const candidates = selectCandidateSegments(index, state, combined, options?.maxSegments ?? 80);

  const system = [
    'Track every spoken clause against the supplied source segments.',
    'Match by MEANING using both original text and translation — English translations and paraphrases advance through the same source phrases as direct reading.',
    'Distinguish commentary (e.g. Rashi) from main text using each segment role.',
    'Allow repetition and genuine revisits; do not force monotonic order.',
    'Select a minimal contiguous quote copied VERBATIM from one supplied segment.text; never invent or reconstruct wording.',
    'For unrelated or uncertain speech, set segmentId and quote to null.',
    'Return ONLY JSON: {"results":[{"clauseId":number,"kind":"reading|translation|paraphrase|commentary|navigation|unrelated|uncertain","segmentId":string|null,"quote":string|null,"confidence":number,"reason":string}]}.',
  ].join(' ');

  const t0 = Date.now();
  const res = await runLLM(env, {
    model: options?.model,
    max_tokens: 6000,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: JSON.stringify({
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
        }),
      },
    ],
  });
  const elapsed = Date.now() - t0;

  const parsed = JSON.parse(extractJsonObject(res.content)) as { results?: FrontierClauseOut[] };
  const byId = new Map<number, FrontierClauseOut>();
  for (const r of parsed.results ?? []) {
    byId.set(r.clauseId, r);
  }

  const perClauseMs = clauses.length > 0 ? Math.round(elapsed / clauses.length) : 0;
  const out: TrackClause[] = [];

  for (const spoken of clauses) {
    const r = byId.get(spoken.id);
    const seg = r?.segmentId ? index.segmentById.get(r.segmentId) : undefined;

    if (!r || !seg || r.kind === 'unrelated' || r.kind === 'uncertain') {
      const cleared: TrackClause = {
        id: spoken.id,
        raw: spoken.text,
        cleaned: spoken.cleanedText,
        kind: r?.kind ?? 'uncertain',
        action: 'clear',
        audioStart: spoken.start,
        audioEnd: spoken.end,
        match: null,
        validation: 'no_source',
        matcherLatencyMs: perClauseMs,
      };
      advanceTrackerState(state, cleared, index);
      out.push(cleared);
      continue;
    }

    if (r.quote) {
      const verified = verifyQuoteInSegment(seg.text, r.quote, {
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
        const matched: TrackClause = {
          id: spoken.id,
          raw: spoken.text,
          cleaned: spoken.cleanedText,
          kind: r.kind,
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
            confidence:
              typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : 0.85,
            reason: r.reason || 'frontier match',
          },
          validation: verified.status,
          matcherLatencyMs: perClauseMs,
        };
        advanceTrackerState(state, matched, index);
        out.push(matched);
        continue;
      }

      const rejected: TrackClause = {
        id: spoken.id,
        raw: spoken.text,
        cleaned: spoken.cleanedText,
        kind: r.kind,
        action: 'clear',
        audioStart: spoken.start,
        audioEnd: spoken.end,
        match: null,
        validation: 'rejected_quote',
        matcherLatencyMs: perClauseMs,
      };
      advanceTrackerState(state, rejected, index);
      out.push(rejected);
      continue;
    }

    const action = computeTrackAction(
      state.currentSegmentId,
      state.currentGlobalIndex,
      state.currentWordIndex,
      seg.id,
      seg.globalIndex,
      undefined,
      state.visitedSegmentIds,
    );
    const segOnly: TrackClause = {
      id: spoken.id,
      raw: spoken.text,
      cleaned: spoken.cleanedText,
      kind: r.kind,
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
        confidence: typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : 0.7,
        reason: r.reason || 'frontier segment match',
      },
      validation: 'segment_only',
      matcherLatencyMs: perClauseMs,
    };
    advanceTrackerState(state, segOnly, index);
    out.push(segOnly);
  }

  return {
    clauses: out,
    usage: {
      calls: 1,
      inputTokens: res.usage?.prompt_tokens ?? 0,
      outputTokens: res.usage?.completion_tokens ?? 0,
      estimatedCostUsd: res.usage?.cost ?? 0,
      totalLatencyMs: elapsed,
    },
  };
}
