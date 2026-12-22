/**
 * Unified async alignment pipeline.
 *
 * Supports:
 * 1. Given sources (plain text, Sefaria refs, Sefaria source sheets, or pre-built SourceDocuments)
 *    OR search-first discovery over Sefaria (`discoverFromSefaria: true`).
 * 2. Transcript input via pre-built TimedTranscript, Sofer.AI ID, or raw audio bytes
 *    transcribed with `gemini-transcribe-1` (biased with up to 1,000 source terms).
 * 3. Optional frontier-model transcript cleanup before alignment.
 * 4. Pluggable matcher backend: `'jev'` (fast System One), `'gemini-flash-lite'`, or `'frontier'`.
 * 5. Post-processing (quote verification, flicker smoothing, chapters) + optional smart notes.
 */

import type { LLMModelId } from '@corpus/core/llm/llm';
import { loadPlainText, type PlainTextInput } from '../loaders/plain.ts';
import { loadSefariaRefs, loadSefariaSheet } from '../loaders/sefaria.ts';
import { discoverSefariaSources } from '../loaders/sefaria-search.ts';
import { fetchSoferTranscription } from '../loaders/sofer.ts';
import { buildSourceIndex } from '../text/chunk.ts';
import { type ClauseSplitOptions, splitTranscriptIntoClauses } from '../text/clauses.ts';
import { transcribeWithGemini } from '../transcribe/gemini.ts';
import type {
  MatcherBackend,
  PipelineUsage,
  SmartNote,
  SourceDocument,
  TimedTranscript,
  TrackClause,
  TrackOutput,
} from '../types.ts';
import type { DecisionEnv } from './decision-models.ts';
import { alignBatchWithFrontier, cleanClausesWithSources } from './frontier-matcher.ts';
import {
  DEFAULT_GEMINI_FAST_MODEL,
  matchBatchWithGemini,
  matchClauseWithGemini,
} from './gemini-matcher.ts';
import {
  type DecisionProvider,
  type JevMatcherOptions,
  matchClauseWithJev,
} from './jev-matcher.ts';
import { generateSmartNotes } from './notes.ts';
import {
  applyHighlightLayers,
  collectAnchorOpportunities,
  extractChapters,
  postprocessTrack,
} from './postprocess.ts';
import { createTrackerState } from './state.ts';

export interface AsyncPipelineEnv extends DecisionEnv {
  SOFER_API_KEY?: string;
}

export interface AsyncAlignmentRequest {
  // --- Sources (provide one or more, OR enable search-first discovery) ---
  documents?: SourceDocument[];
  plainTexts?: PlainTextInput[];
  sefariaRefs?: string[];
  sefariaSheetId?: string | number;
  includeRashi?: boolean;
  includeTosafot?: boolean;
  /** When true (and no explicit sources given, or to augment them), search Sefaria from the transcript. */
  discoverFromSefaria?: boolean;
  maxDiscoveredDocs?: number;

  // --- Audio / Transcript (provide one) ---
  transcript?: TimedTranscript;
  soferId?: string;
  audio?: { bytes: Uint8Array; mimeType: string; languageHints?: string[] };
  audioUrl?: string;

  // --- Pipeline options ---
  matcher?: MatcherBackend;
  /** Run a frontier-model transcript repair pass before alignment (default: false for Sofer, true for raw ASR). */
  cleanTranscript?: boolean;
  /** Generate sparse study notes linked to audio timestamps (default: false). */
  smartNotes?: boolean;
  /** For Gemini matcher: run per-clause (like live mode) or batched (default: 'batch'). */
  geminiMode?: 'batch' | 'per-clause';
  /** Number of clauses per batch for batched Gemini / frontier matchers (default: 25). */
  batchSize?: number;
  /** Optional cap on number of clauses processed (useful for fast benchmark slices). */
  maxClauses?: number;
  clauseSplitOptions?: ClauseSplitOptions;
  jevOptions?: JevMatcherOptions;
  geminiModel?: string;
  frontierModel?: LLMModelId;
  fetchImpl?: typeof fetch;
}

function addUsage(acc: PipelineUsage, delta: PipelineUsage): void {
  acc.calls += delta.calls;
  acc.inputTokens += delta.inputTokens;
  acc.outputTokens += delta.outputTokens;
  acc.estimatedCostUsd += delta.estimatedCostUsd;
  acc.totalLatencyMs += delta.totalLatencyMs;
}

export async function runAsyncAlignment(
  env: AsyncPipelineEnv,
  req: AsyncAlignmentRequest,
): Promise<TrackOutput & { discoveredRefs?: string[] }> {
  const fetchImpl = req.fetchImpl ?? fetch;
  const usage: PipelineUsage = {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    totalLatencyMs: 0,
  };

  // 1. Load explicitly supplied sources first (so we can extract ASR bias terms if transcribing audio).
  const docs: SourceDocument[] = [...(req.documents ?? [])];
  for (const pt of req.plainTexts ?? []) {
    docs.push(loadPlainText(pt));
  }
  if (req.sefariaRefs && req.sefariaRefs.length > 0) {
    const loaded = await loadSefariaRefs(req.sefariaRefs, {
      includeRashi: req.includeRashi,
      includeTosafot: req.includeTosafot,
      fetchImpl,
    });
    docs.push(...loaded);
  }
  if (req.sefariaSheetId !== undefined) {
    docs.push(await loadSefariaSheet(req.sefariaSheetId, { fetchImpl }));
  }

  // 2. Obtain timed transcript (provided, Sofer.AI, or Gemini Transcribe with source-word biasing).
  let transcript: TimedTranscript;
  if (req.transcript) {
    transcript = req.transcript;
  } else if (req.soferId) {
    if (!env.SOFER_API_KEY) throw new Error('SOFER_API_KEY is required when using soferId');
    const fetched = await fetchSoferTranscription(req.soferId, env.SOFER_API_KEY, { fetchImpl });
    transcript = fetched.transcript;
  } else if (req.audio) {
    if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is required to transcribe audio');
    const preIndex = docs.length > 0 ? buildSourceIndex(docs) : null;
    const t0 = Date.now();
    const res = await transcribeWithGemini({
      apiKey: env.GEMINI_API_KEY,
      audioBytes: req.audio.bytes,
      mimeType: req.audio.mimeType,
      biasTerms: preIndex?.biasTerms,
      languageHints: req.audio.languageHints,
      fetchImpl,
    });
    transcript = res.transcript;
    usage.calls += 1;
    usage.inputTokens += res.usage.inputTokens;
    usage.outputTokens += res.usage.outputTokens;
    usage.totalLatencyMs += Date.now() - t0;
  } else {
    throw new Error('Provide one of: transcript, soferId, or audio');
  }

  // 3. Search-first discovery when requested (or when no explicit sources were given).
  let discoveredRefs: string[] | undefined;
  if (req.discoverFromSefaria || docs.length === 0) {
    const discovery = await discoverSefariaSources(transcript.text, {
      maxDocs: req.maxDiscoveredDocs ?? 4,
      includeRashi: req.includeRashi,
      fetchImpl,
    });
    discoveredRefs = discovery.candidates
      .slice(0, req.maxDiscoveredDocs ?? 4)
      .map((c) => c.sectionRef);
    docs.push(...discovery.documents);
  }

  if (docs.length === 0) {
    throw new Error('No source documents loaded or discovered');
  }

  const index = buildSourceIndex(docs);
  let spokenClauses = splitTranscriptIntoClauses(transcript, req.clauseSplitOptions);
  if (req.maxClauses !== undefined && req.maxClauses > 0) {
    spokenClauses = spokenClauses.slice(0, req.maxClauses);
  }

  // 4. Optional frontier-model transcript cleanup pass (async only).
  if (req.cleanTranscript && spokenClauses.length > 0) {
    const cleanedAll = [];
    const cleanBatch = req.batchSize ?? 30;
    for (let i = 0; i < spokenClauses.length; i += cleanBatch) {
      const slice = spokenClauses.slice(i, i + cleanBatch);
      const cleaned = await cleanClausesWithSources(env, index, slice, {
        model: req.frontierModel,
      });
      cleanedAll.push(...cleaned.clauses);
      addUsage(usage, cleaned.usage);
    }
    spokenClauses = cleanedAll;
  }

  // 5. Run the selected matcher over spokenClauses.
  const matcher: MatcherBackend = req.matcher ?? 'jev';
  const state = createTrackerState();
  const rawTrack: TrackClause[] = [];
  const batchSize = req.batchSize ?? 25;

  const isDecisionModel =
    matcher === 'jev' ||
    matcher === 'clef-2' ||
    matcher === 'edge-clef-2' ||
    matcher === 'clef-flash' ||
    matcher === 'gemini-decision-2';

  if (isDecisionModel) {
    for (const clause of spokenClauses) {
      const r = await matchClauseWithJev(env, index, state, clause, {
        ...req.jevOptions,
        provider: matcher as DecisionProvider,
        fetchImpl,
      });
      rawTrack.push(r.clause);
      addUsage(usage, r.usage);
    }
  } else if (matcher === 'gemini-flash-lite') {
    if (!env.GEMINI_API_KEY)
      throw new Error('GEMINI_API_KEY is required for gemini-flash-lite matcher');
    const gemOpts = {
      apiKey: env.GEMINI_API_KEY,
      model: req.geminiModel ?? DEFAULT_GEMINI_FAST_MODEL,
      fetchImpl,
    };
    if (req.geminiMode === 'per-clause') {
      for (const clause of spokenClauses) {
        const r = await matchClauseWithGemini(index, state, clause, gemOpts);
        rawTrack.push(r.clause);
        addUsage(usage, r.usage);
      }
    } else {
      for (let i = 0; i < spokenClauses.length; i += batchSize) {
        const r = await matchBatchWithGemini(
          index,
          state,
          spokenClauses.slice(i, i + batchSize),
          gemOpts,
        );
        rawTrack.push(...r.clauses);
        addUsage(usage, r.usage);
      }
    }
  } else {
    for (let i = 0; i < spokenClauses.length; i += batchSize) {
      const r = await alignBatchWithFrontier(
        env,
        index,
        state,
        spokenClauses.slice(i, i + batchSize),
        { model: req.frontierModel },
      );
      rawTrack.push(...r.clauses);
      addUsage(usage, r.usage);
    }
  }

  // 6. Post-process: re-verify quotes, smooth flickers, add two-level highlights, chapters & anchors.
  const polished = applyHighlightLayers(postprocessTrack(rawTrack, index));
  const chapters = extractChapters(polished, index);
  const anchorOpportunities = collectAnchorOpportunities(polished);

  // 7. Optional smart notes pass (links any generated note back to a nearby anchor opportunity).
  let smartNotes: SmartNote[] = [];
  if (req.smartNotes) {
    const notesRes = await generateSmartNotes(env, polished, index, { model: req.frontierModel });
    smartNotes = notesRes.notes;
    addUsage(usage, notesRes.usage);
    for (const note of smartNotes) {
      const nearest = anchorOpportunities.find(
        (a) => !a.attachedNoteId && Math.abs(a.audioStart - note.audioStart) <= 12,
      );
      if (nearest) nearest.attachedNoteId = note.id;
    }
  }

  const duration =
    transcript.duration ?? (polished.length > 0 ? polished[polished.length - 1].audioEnd : 0);

  return {
    version: 'follow-along/v1',
    mode: 'async',
    matcher,
    duration: Number(duration.toFixed(2)),
    audioUrl: req.audioUrl,
    sources: docs.map((d) => ({
      id: d.id,
      title: d.title,
      language: d.language,
      sourceKind: d.sourceKind,
      sourceRef: d.sourceRef,
      segmentCount: d.segments.length,
    })),
    chapters,
    clauses: polished,
    anchorOpportunities,
    smartNotes,
    usage: {
      ...usage,
      estimatedCostUsd: Number(usage.estimatedCostUsd.toFixed(6)),
    },
    ...(discoveredRefs ? { discoveredRefs } : {}),
  };
}
