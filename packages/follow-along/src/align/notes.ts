/**
 * Optional Smart Notes generator for async alignment.
 *
 * When enabled (`smartNotes: true`), scans the aligned clauses for a sparse set
 * of genuinely helpful terms, sages, legal rules, or background concepts and
 * attaches a short plain-English note linked to the exact audio timestamp and
 * source passage. Deliberately sparse (never creates a note for every clause).
 */

import { type LLMEnv, type LLMModelId, runLLM } from '@corpus/core/llm/llm';
import type { PipelineUsage, SmartNote, SourceIndex, TrackClause } from '../types.ts';

export interface SmartNotesOptions {
  /** Maximum notes to emit for the whole recording (default: 8). */
  maxNotes?: number;
  /** Minimum spacing in seconds between notes (default: 75). */
  minSpacingSec?: number;
  model?: LLMModelId;
}

interface RawSmartNote {
  clauseId: number;
  term: string;
  title: string;
  body: string;
}

function extractJsonObject(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fenced) return fenced[1].trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) return raw.slice(start, end + 1);
  return raw.trim();
}

export async function generateSmartNotes(
  env: LLMEnv,
  clauses: TrackClause[],
  index: SourceIndex,
  options?: SmartNotesOptions,
): Promise<{ notes: SmartNote[]; usage: PipelineUsage }> {
  const maxNotes = options?.maxNotes ?? 8;
  const minSpacingSec = options?.minSpacingSec ?? 75;

  if (clauses.length === 0) {
    return {
      notes: [],
      usage: { calls: 0, inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0, totalLatencyMs: 0 },
    };
  }

  const system = [
    'You generate sparse, genuinely useful study notes for a listener following a recorded talk alongside its source text.',
    `Return at most ${maxNotes} notes across the entire recording — only where a key term, historical person, technical concept, or crucial pivot deserves a quick explanation.`,
    'Keep each title <= 6 words and each body <= 28 words in plain English. Never invent facts not supported by the talk or source.',
    'Return ONLY JSON: {"notes":[{"clauseId":number,"term":string,"title":string,"body":string}]}.',
  ].join(' ');

  const compactClauses = clauses.map((c) => ({
    id: c.id,
    t: Math.round(c.audioStart),
    text: c.cleaned ?? c.raw,
    ref: c.match?.ref ?? null,
    quote: c.match?.quote?.slice(0, 80) ?? null,
  }));

  const t0 = Date.now();
  const res = await runLLM(env, {
    model: options?.model,
    max_tokens: 2048,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: JSON.stringify({
          sources: index.documents.map((d) => ({ title: d.title, language: d.language })),
          clauses: compactClauses,
        }),
      },
    ],
  });
  const elapsed = Date.now() - t0;

  const parsed = JSON.parse(extractJsonObject(res.content)) as { notes?: RawSmartNote[] };
  const byId = new Map<number, TrackClause>(clauses.map((c) => [c.id, c]));

  const notes: SmartNote[] = [];
  let lastStart = -minSpacingSec;

  for (const item of parsed.notes ?? []) {
    if (notes.length >= maxNotes) break;
    const clause = byId.get(item.clauseId);
    if (!clause) continue;
    if (clause.audioStart - lastStart < minSpacingSec) continue;
    const term = String(item.term ?? '').trim();
    const title = String(item.title ?? '').trim();
    const body = String(item.body ?? '').trim();
    if (!term || !title || !body) continue;

    notes.push({
      id: `note-${clause.id}-${notes.length + 1}`,
      term,
      title,
      body,
      audioStart: clause.audioStart,
      audioEnd: clause.audioEnd,
      clauseId: clause.id,
      ref: clause.match?.ref,
      quote: clause.match?.quote,
    });
    lastStart = clause.audioStart;
  }

  return {
    notes,
    usage: {
      calls: 1,
      inputTokens: res.usage?.prompt_tokens ?? 0,
      outputTokens: res.usage?.completion_tokens ?? 0,
      estimatedCostUsd: res.usage?.cost ?? 0,
      totalLatencyMs: elapsed,
    },
  };
}
