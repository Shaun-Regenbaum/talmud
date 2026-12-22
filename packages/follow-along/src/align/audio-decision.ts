/**
 * Direct-Audio System One matcher (`gemini-decision-2`).
 *
 * Skips speech-to-text completely: sends a short rolling audio clip (typically
 * 3-6 seconds of WAV/WebM/MP3) alongside the closed source document index directly
 * to Google's `/v1beta/decisions` endpoint.
 *
 * In one ~600-850 ms forward pass ($0 output tokens, ~30 audio tokens/sec), it
 * hears Hebrew, Aramaic, Yiddish, and English directly and returns:
 *   - speech kind (`reading`, `translation`, `paraphrase`, `commentary`, `navigation`, `unrelated`)
 *   - matching segment (across main text + Rashi/commentaries)
 *   - exact phrase inside the current segment (or a 2nd ~400ms pass on segment move)
 *   - potential anchor opportunity (`needs_context` + `context_kind`)
 */

import type {
  AnchorOpportunity,
  AnchorOpportunityKind,
  ClauseKind,
  PipelineUsage,
  SourceIndex,
  SourcePhrase,
  TrackClause,
} from '../types.ts';
import type { DecisionEnv } from './decision-models.ts';
import { applyHighlightLayers } from './postprocess.ts';
import {
  advanceTrackerState,
  compactPreview,
  computeTrackAction,
  selectCandidatePhrases,
  selectCandidateSegments,
  type TrackerState,
} from './state.ts';

const GEMINI_DECISION_URL = 'https://generativelanguage.googleapis.com/v1beta/decisions';
const GEMINI_DECISION_USD_PER_1M = 0.1;

export interface AudioChunkInput {
  id: number;
  audioBytes: Uint8Array;
  mimeType: string;
  audioStart: number;
  audioEnd: number;
  /** Optional label for the caption strip (since direct-audio skips ASR). */
  label?: string;
}

export interface DirectAudioOptions {
  model?: 'gemini-decision-2' | 'gemini-decision-1';
  minSegmentProb?: number;
  minPhraseProb?: number;
  minAnchorProb?: number;
  maxSegments?: number;
  detectAnchors?: boolean;
  fetchImpl?: typeof fetch;
}

const KIND_CRITERIA: Record<Exclude<ClauseKind, 'uncertain'>, string> = {
  reading: 'Speaker is directly reading or quoting words from the source text.',
  translation: 'Speaker is translating a clause of the source text into another language.',
  paraphrase: 'Speaker is retelling or explaining a specific clause of the source text.',
  commentary: 'Speaker is analyzing, asking a question, or elaborating on the current passage.',
  navigation: 'Speaker is orienting the listener (page number, where we are, turning the page).',
  unrelated: 'Off-topic banter, silence, announcements, or speech unrelated to the supplied texts.',
};

const ANCHOR_KIND_CRITERIA: Record<AnchorOpportunityKind | 'none', string> = {
  concept: 'Introduces a novel conceptual idea or distinction worth a short note.',
  term: 'Introduces a technical or foreign term/measure worth defining.',
  person: 'Introduces a named sage, commentator, or historical figure.',
  outside_source: 'Cites a verse, Mishnah, Gemara, or book outside the supplied pages.',
  legal_rule: 'States a legal/halachic rule or dispute pivot.',
  story_background: 'Mentions historical or narrative background.',
  none: 'Routine narration, silence, or continuation — no anchor needed.',
};

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

interface RawDecisionResponse {
  answers?: Record<
    string,
    {
      type: string;
      choice?: string;
      probabilities?: Record<string, number>;
      confidence?: number;
      noul?: number;
    }
  >;
  usage?: {
    total_input_tokens?: number;
    input_tokens?: number;
  };
}

async function postAudioDecision(
  apiKey: string,
  model: string,
  textState: unknown,
  audioBase64: string,
  mimeType: string,
  questions: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<{ data: RawDecisionResponse; elapsedMs: number; inputTokens: number }> {
  const t0 = Date.now();
  const res = await fetchImpl(`${GEMINI_DECISION_URL}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      input: [
        { type: 'text', text: JSON.stringify(textState) },
        { type: 'audio', mime_type: mimeType, data: audioBase64 },
      ],
      questions,
    }),
  });
  const elapsedMs = Date.now() - t0;
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Gemini direct-audio decision HTTP ${res.status}: ${err.slice(0, 400)}`);
  }
  const data = (await res.json()) as RawDecisionResponse;
  const inputTokens = data.usage?.total_input_tokens ?? data.usage?.input_tokens ?? 0;
  return { data, elapsedMs, inputTokens };
}

/**
 * Match a raw audio clip directly against a SourceIndex with zero ASR step.
 */
export async function matchAudioChunkDirect(
  env: DecisionEnv,
  index: SourceIndex,
  state: TrackerState,
  chunk: AudioChunkInput,
  options?: DirectAudioOptions,
): Promise<{ clause: TrackClause; usage: PipelineUsage }> {
  if (!env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is required for direct-audio decision matching');
  }
  const fetchImpl = options?.fetchImpl ?? fetch;
  const model = options?.model ?? 'gemini-decision-2';
  const minSegmentProb = options?.minSegmentProb ?? 0.35;
  const minPhraseProb = options?.minPhraseProb ?? 0.25;
  const minAnchorProb = options?.minAnchorProb ?? 0.65;
  const detectAnchors = options?.detectAnchors ?? true;
  const maxSegments = Math.min(options?.maxSegments ?? 50, 250);

  const candidates = selectCandidateSegments(index, state, '', maxSegments);
  const audioB64 = toBase64(chunk.audioBytes);

  const usage: PipelineUsage = {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    totalLatencyMs: 0,
  };

  const MAX_STATE_CHARS = 18_000;
  const perSegTextCap = candidates.length > 35 ? 200 : 320;
  const perSegTransCap = candidates.length > 35 ? 140 : 220;

  const segmentCriteria: Record<string, string | null> = {
    NONE: 'Audio is silence, unrelated, navigation without specific text, or cites an outside source.',
  };
  const stateSegments: Array<{
    id: string;
    ref: string;
    role: string;
    text: string;
    translation?: string;
  }> = [];
  let chars = 0;

  for (const seg of candidates) {
    const text = compactPreview(seg.text, perSegTextCap);
    const translation = seg.altText ? compactPreview(seg.altText, perSegTransCap) : undefined;
    const cost = seg.id.length + seg.ref.length + text.length + (translation?.length ?? 0) + 40;
    if (stateSegments.length > 0 && chars + cost > MAX_STATE_CHARS) break;
    chars += cost;
    segmentCriteria[seg.id] = seg.role === 'commentary' ? `${seg.ref} (commentary)` : null;
    stateSegments.push({
      id: seg.id,
      ref: seg.ref,
      role: seg.role ?? 'main',
      text,
      ...(translation ? { translation } : {}),
    });
  }

  const currentPhrases: SourcePhrase[] = state.currentSegmentId
    ? selectCandidatePhrases(index, state.currentSegmentId)
    : [];
  const canPackPhrase = currentPhrases.length > 1;
  const currentSeg = state.currentSegmentId
    ? index.segmentById.get(state.currentSegmentId)
    : undefined;

  const phraseHereCriteria: Record<string, string | null> = {
    WHOLE_SEGMENT: 'General commentary on the whole segment, or no single phrase fits best.',
  };
  if (canPackPhrase) {
    for (const p of currentPhrases) phraseHereCriteria[p.id] = null;
  }

  const textState = {
    current_segment_id: state.currentSegmentId,
    recent_positions: state.recent.slice(-4).map((r) => ({
      kind: r.kind,
      segmentId: r.segmentId,
      quote: r.quote,
    })),
    segments: stateSegments,
    ...(canPackPhrase
      ? {
          ...(currentSeg?.altText
            ? { current_segment_translation: compactPreview(currentSeg.altText, 1200) }
            : {}),
          current_segment_phrases: currentPhrases.map((p) => ({ id: p.id, text: p.text })),
        }
      : {}),
  };

  const questions: Record<string, unknown> = {
    kind: {
      type: 'choice',
      instructions:
        'Listen to the attached audio clip and classify what the speaker is doing relative to `segments`.',
      criteria: KIND_CRITERIA,
    },
    segment: {
      type: 'choice',
      instructions: [
        'Listen to the attached audio clip (which may mix Hebrew, Aramaic, Yiddish, and English).',
        'Which segment in `segments` is the speaker reading, translating, paraphrasing, or directly discussing right now?',
        'Match by both spoken Hebrew/Aramaic words and English meaning against `text` and `translation`.',
        'Distinguish Rashi/commentary from main text. Use `current_segment_id` and `recent_positions` for continuity, allowing forward advances and revisits.',
        'Pick NONE if silence, unrelated, or pure navigation.',
      ].join(' '),
      criteria: segmentCriteria,
    },
  };

  if (canPackPhrase) {
    questions.phrase_here = {
      type: 'choice',
      instructions:
        'Assuming the speaker is still on `current_segment_id`, which exact phrase in `current_segment_phrases` matches what is spoken in the audio right now? Choose WHOLE_SEGMENT if broad commentary.',
      criteria: phraseHereCriteria,
    };
  }

  if (detectAnchors) {
    questions.needs_context = {
      type: 'noul',
      instructions:
        'Does the attached audio clip introduce a novel concept, technical/foreign term, named sage/person, legal rule, or external source citation that deserves an attachable context note? Answer true ONLY when first introduced or pivoted to — false for ordinary narration, repetition, or silence.',
    };
    questions.context_kind = {
      type: 'choice',
      instructions:
        'If the audio clip warrants an attachable context anchor, pick its category; otherwise pick `none`.',
      criteria: ANCHOR_KIND_CRITERIA,
    };
  }

  const r1 = await postAudioDecision(
    env.GEMINI_API_KEY,
    model,
    textState,
    audioB64,
    chunk.mimeType,
    questions,
    fetchImpl,
  );
  usage.calls += 1;
  usage.inputTokens += r1.inputTokens;
  usage.totalLatencyMs += r1.elapsedMs;
  usage.estimatedCostUsd += (r1.inputTokens / 1_000_000) * GEMINI_DECISION_USD_PER_1M;

  const ans1 = r1.data.answers ?? {};
  const kind = (ans1.kind?.choice ?? 'uncertain') as ClauseKind;
  const chosenSegId = ans1.segment?.choice ?? 'NONE';
  const segProb = ans1.segment?.probabilities?.[chosenSegId] ?? 0;

  const buildAnchor = (match: TrackClause['match']): AnchorOpportunity | null => {
    if (!detectAnchors) return null;
    const score = ans1.needs_context?.noul ?? 0;
    const cKind = ans1.context_kind?.choice ?? 'none';
    if (score < minAnchorProb || cKind === 'none') return null;
    return {
      id: `audio-anchor-${chunk.id}`,
      clauseId: chunk.id,
      audioStart: chunk.audioStart,
      audioEnd: chunk.audioEnd,
      score: Number(score.toFixed(3)),
      kind: cKind as AnchorOpportunityKind,
      triggerText:
        chunk.label ?? `Live audio (${chunk.audioStart.toFixed(1)}s–${chunk.audioEnd.toFixed(1)}s)`,
      sourceAnchor: match
        ? {
            docId: match.docId,
            segmentId: match.segmentId,
            ref: match.ref,
            quote: match.quote,
            charRange: match.charRange,
          }
        : null,
      attachedNoteId: null,
    };
  };

  const isCleared =
    kind === 'unrelated' ||
    chosenSegId === 'NONE' ||
    segProb < minSegmentProb ||
    (kind === 'navigation' && segProb < 0.7);

  if (isCleared) {
    const cleared: TrackClause = {
      id: chunk.id,
      raw: chunk.label ?? `[audio ${chunk.audioStart.toFixed(1)}s–${chunk.audioEnd.toFixed(1)}s]`,
      kind,
      action: 'clear',
      audioStart: chunk.audioStart,
      audioEnd: chunk.audioEnd,
      match: null,
      validation: 'no_source',
      anchorOpportunity: buildAnchor(null),
      matcherLatencyMs: usage.totalLatencyMs,
    };
    advanceTrackerState(state, cleared, index);
    return { clause: cleared, usage };
  }

  const seg = index.segmentById.get(chosenSegId);
  if (!seg) {
    const missing: TrackClause = {
      id: chunk.id,
      raw: chunk.label ?? `[audio ${chunk.audioStart.toFixed(1)}s–${chunk.audioEnd.toFixed(1)}s]`,
      kind,
      action: 'clear',
      audioStart: chunk.audioStart,
      audioEnd: chunk.audioEnd,
      match: null,
      validation: 'no_source',
      anchorOpportunity: null,
      matcherLatencyMs: usage.totalLatencyMs,
    };
    advanceTrackerState(state, missing, index);
    return { clause: missing, usage };
  }

  // Step 2: phrase selection (either already packed in Call 1 or one fast focused call).
  const segPhrases = selectCandidatePhrases(index, seg.id);
  let pickedPhrase: SourcePhrase | null = null;
  let phraseProb = segProb;

  if (segPhrases.length === 1) {
    pickedPhrase = segPhrases[0];
  } else if (segPhrases.length > 1) {
    if (canPackPhrase && seg.id === state.currentSegmentId && ans1.phrase_here?.choice) {
      const ch = ans1.phrase_here.choice;
      const p = ans1.phrase_here.probabilities?.[ch] ?? 0;
      if (ch !== 'WHOLE_SEGMENT' && p >= minPhraseProb) {
        pickedPhrase = index.phraseById.get(ch) ?? null;
        phraseProb = p;
      }
    } else {
      const phraseCriteria: Record<string, string | null> = {
        WHOLE_SEGMENT: 'General commentary on the whole segment, or no single phrase fits best.',
      };
      for (const p of segPhrases) phraseCriteria[p.id] = null;

      const r2 = await postAudioDecision(
        env.GEMINI_API_KEY,
        model,
        {
          segment: {
            id: seg.id,
            ref: seg.ref,
            text: compactPreview(seg.text, 2500),
            ...(seg.altText ? { translation: compactPreview(seg.altText, 2000) } : {}),
          },
          phrases: segPhrases.map((p) => ({ id: p.id, text: compactPreview(p.text, 200) })),
        },
        audioB64,
        chunk.mimeType,
        {
          phrase: {
            type: 'choice',
            instructions:
              'Listen to the attached audio clip and pick which exact phrase in `phrases` the speaker is reading, translating, paraphrasing, or discussing right now. Pick WHOLE_SEGMENT if broad commentary.',
            criteria: phraseCriteria,
          },
        },
        fetchImpl,
      );
      usage.calls += 1;
      usage.inputTokens += r2.inputTokens;
      usage.totalLatencyMs += r2.elapsedMs;
      usage.estimatedCostUsd += (r2.inputTokens / 1_000_000) * GEMINI_DECISION_USD_PER_1M;

      const ph = r2.data.answers?.phrase;
      if (ph?.choice && ph.choice !== 'WHOLE_SEGMENT') {
        const p = ph.probabilities?.[ph.choice] ?? 0;
        if (p >= minPhraseProb) {
          pickedPhrase = index.phraseById.get(ph.choice) ?? null;
          phraseProb = p;
        }
      }
    }
  }

  const action = computeTrackAction(
    state.currentSegmentId,
    state.currentGlobalIndex,
    state.currentWordIndex,
    seg.id,
    seg.globalIndex,
    pickedPhrase?.wordRange[0],
    state.visitedSegmentIds,
  );

  const confidence = Number(
    Math.min(segProb, pickedPhrase ? Math.max(phraseProb, 0.5 * segProb) : segProb).toFixed(3),
  );
  const match = pickedPhrase
    ? {
        docId: seg.docId,
        segmentId: seg.id,
        ref: seg.ref,
        role: seg.role,
        quote: pickedPhrase.text,
        wordRange: pickedPhrase.wordRange,
        charRange: pickedPhrase.charRange,
        confidence,
        reason: `direct-audio ${model} ${kind} (${seg.ref}, p_seg=${segProb.toFixed(2)}, p_phr=${phraseProb.toFixed(2)})`,
      }
    : {
        docId: seg.docId,
        segmentId: seg.id,
        ref: seg.ref,
        role: seg.role,
        quote: seg.text,
        wordRange: null,
        charRange: [0, seg.text.length] as [number, number],
        confidence: Number(segProb.toFixed(3)),
        reason: `direct-audio ${model} ${kind} segment (${seg.ref}, p_seg=${segProb.toFixed(2)})`,
      };

  const clause: TrackClause = {
    id: chunk.id,
    raw: chunk.label ?? `[audio ${chunk.audioStart.toFixed(1)}s–${chunk.audioEnd.toFixed(1)}s]`,
    kind,
    action,
    audioStart: chunk.audioStart,
    audioEnd: chunk.audioEnd,
    match,
    validation: pickedPhrase ? 'verified_exact' : 'segment_only',
    anchorOpportunity: buildAnchor(match),
    matcherLatencyMs: usage.totalLatencyMs,
  };

  advanceTrackerState(state, clause, index);
  return { clause, usage };
}

/** Stateful live direct-audio session for browser mic or 1x MP3 replay. */
export class DirectAudioSession {
  readonly index: SourceIndex;
  readonly state: TrackerState;
  readonly clauses: TrackClause[] = [];
  private nextId = 0;

  constructor(index: SourceIndex) {
    this.index = index;
    this.state = {
      currentSegmentId: null,
      currentGlobalIndex: -1,
      currentWordIndex: undefined,
      recent: [],
      visitedSegmentIds: new Set(),
    };
  }

  async pushAudioChunk(
    env: DecisionEnv,
    audioBytes: Uint8Array,
    mimeType: string,
    audioStart: number,
    audioEnd: number,
    options?: DirectAudioOptions,
  ): Promise<{ clause: TrackClause; usage: PipelineUsage }> {
    const res = await matchAudioChunkDirect(
      env,
      this.index,
      this.state,
      {
        id: this.nextId++,
        audioBytes,
        mimeType,
        audioStart,
        audioEnd,
      },
      options,
    );
    this.clauses.push(res.clause);
    const layered = applyHighlightLayers(this.clauses.slice(-8));
    const current = layered[layered.length - 1];
    this.clauses[this.clauses.length - 1] = current;
    return { clause: current, usage: res.usage };
  }
}
