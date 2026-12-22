/**
 * Fast closed-space decision matcher powered by TypeSafe Jev (System One).
 *
 * Designed for BOTH real-time (sub-second lag) and high-speed async alignment:
 * - Call 1 asks Jev in parallel:
 *     (a) `kind`: reading / translation / paraphrase / commentary / navigation / unrelated
 *     (b) `segment`: which segment in the candidate window (or NONE)
 *     (c) `phrase_here` (when already positioned on a segment): which exact phrase
 *         inside the current segment matches — so staying on the same segment takes
 *         ONE ~250ms round-trip total!
 * - Call 2 (only when moving to a *different* segment that has >1 phrase) asks Jev
 *   which exact phrase inside the new segment matches.
 *
 * Every matched quote comes straight from a pre-indexed SourcePhrase (verbatim slice
 * of segment.text with exact wordRange & charRange), so invented quotes are impossible.
 */

import {
  choice,
  type JevCallOptions,
  type JevQuestion,
  type JevResult,
  noul,
  runJev,
} from '@corpus/core/llm/jev';
import type {
  AnchorOpportunity,
  AnchorOpportunityKind,
  ClauseKind,
  PipelineUsage,
  SourceIndex,
  SourcePhrase,
  SpokenClause,
  TrackClause,
} from '../types.ts';
import {
  type DecisionEnv,
  type DecisionRunner,
  decisionInputUsdPer1M,
  resolveDecisionRunner,
} from './decision-models.ts';
import {
  advanceTrackerState,
  compactPreview,
  computeTrackAction,
  selectCandidatePhrases,
  selectCandidateSegments,
  type TrackerState,
} from './state.ts';

export type DecisionProvider = 'jev' | 'clef-2' | 'clef-flash' | 'gemini-decision-2';

export interface JevMatcherOptions {
  /** Which System One decision model to call (default: 'jev'). */
  provider?: DecisionProvider;
  /** Minimum probability on the chosen segment to emit a match (default: 0.35). */
  minSegmentProb?: number;
  /** Minimum probability on a phrase to narrow below segment level (default: 0.25). */
  minPhraseProb?: number;
  /** Maximum candidate segments offered in Call 1 (default: 50; hard cap 250). */
  maxSegments?: number;
  /**
   * Pack parallel anchor-opportunity questions (`needs_context` + `context_kind`)
   * into Call 1 at zero extra round-trip cost (default: true).
   */
  detectAnchors?: boolean;
  /** Minimum calibrated `noul` probability to emit an AnchorOpportunity (default: 0.62). */
  minAnchorProb?: number;
  /** Model override (e.g. 'jev-latest'). */
  model?: string;
  /** Optional runner injection for unit tests or custom System One endpoints. */
  jevRunner?: <Q extends Record<string, JevQuestion>>(
    env: DecisionEnv,
    opts: JevCallOptions<Q>,
  ) => Promise<JevResult<Q>>;
  fetchImpl?: typeof fetch;
}

const KIND_CRITERIA: Record<Exclude<ClauseKind, 'uncertain'>, string> = {
  reading:
    'Speaker is directly reading or quoting words from the source text (original language or verbatim).',
  translation: 'Speaker is translating a clause of the source text into another language.',
  paraphrase:
    'Speaker is retelling, summarizing, or explaining a specific clause/event of the source text in their own words.',
  commentary:
    'Speaker is analyzing, asking a question, or elaborating on the current source passage without advancing to a new clause.',
  navigation:
    'Speaker is orienting the listener (page number, where we left off, turning the page, citing a book name without content).',
  unrelated:
    'Off-topic banter, announcements, greetings, filler words, or digressions unrelated to the supplied source texts.',
};

const ANCHOR_KIND_CRITERIA: Record<AnchorOpportunityKind | 'none', string> = {
  concept:
    'Introduces a novel conceptual idea, distinction, or key framework worth a short explanatory note.',
  term: 'Introduces a technical, legal, or foreign term/measure (e.g. perutah, simfon, makpedet) a listener may want defined.',
  person:
    'Introduces a named sage, commentator, or historical figure worth a brief bio or timeline link.',
  outside_source:
    'Cites a verse, Mishnah, Gemara, halachic code, or book from outside the supplied text.',
  legal_rule:
    'States a legal/halachic rule, dispute pivot, or logical principle worth highlighting.',
  story_background:
    'Mentions historical setting, geography, or narrative context that adds clarity.',
  none: 'Ordinary narration, continuation of a point already explained, or filler — no anchor needed.',
};

export interface ClauseMatchResult {
  clause: TrackClause;
  usage: PipelineUsage;
}

function buildAnchorOpportunity(
  spoken: SpokenClause,
  answers: Record<string, { type: string; noul?: number; choice?: string }>,
  minAnchorProb: number,
  match: TrackClause['match'],
): AnchorOpportunity | null {
  const needs = answers.needs_context;
  const kindAns = answers.context_kind;
  if (!needs || needs.type !== 'noul' || typeof needs.noul !== 'number') return null;
  if (needs.noul < minAnchorProb) return null;

  const chosenKind =
    kindAns && kindAns.type === 'choice' && typeof kindAns.choice === 'string'
      ? kindAns.choice
      : 'concept';
  if (chosenKind === 'none') return null;

  return {
    id: `anchor-${spoken.id}`,
    clauseId: spoken.id,
    audioStart: spoken.start,
    audioEnd: spoken.end,
    score: Number(needs.noul.toFixed(3)),
    kind: chosenKind as AnchorOpportunityKind,
    triggerText: spoken.cleanedText ?? spoken.text,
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
}

export async function matchClauseWithJev(
  env: DecisionEnv,
  index: SourceIndex,
  state: TrackerState,
  spoken: SpokenClause,
  options?: JevMatcherOptions,
): Promise<ClauseMatchResult> {
  const provider: DecisionProvider = options?.provider ?? 'jev';
  const runner: DecisionRunner =
    options?.jevRunner ??
    (provider === 'jev' ? runJev : resolveDecisionRunner(provider, options?.fetchImpl));
  const usdPer1M = decisionInputUsdPer1M(provider);
  const minSegmentProb = options?.minSegmentProb ?? 0.35;
  const minPhraseProb = options?.minPhraseProb ?? 0.25;
  const maxSegments = Math.min(options?.maxSegments ?? 50, 250);
  const detectAnchors = options?.detectAnchors ?? true;
  const minAnchorProb = options?.minAnchorProb ?? 0.62;

  const clauseText = spoken.cleanedText ?? spoken.text;
  const candidates = selectCandidateSegments(index, state, clauseText, maxSegments);

  const usage: PipelineUsage = {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    totalLatencyMs: 0,
  };

  if (candidates.length === 0) {
    const empty: TrackClause = {
      id: spoken.id,
      raw: spoken.text,
      cleaned: spoken.cleanedText,
      kind: 'uncertain',
      action: 'clear',
      audioStart: spoken.start,
      audioEnd: spoken.end,
      match: null,
      validation: 'no_source',
      matcherLatencyMs: 0,
    };
    advanceTrackerState(state, empty, index);
    return { clause: empty, usage };
  }

  // Build compact segment table in `state.segments` ONCE (never duplicated in criteria)
  // with a strict character budget so state + questions always stay well below Jev's 32k token cap.
  const MAX_STATE_CHARS = 18_000;
  const perSegTextCap = candidates.length > 35 ? 200 : 320;
  const perSegTransCap = candidates.length > 35 ? 140 : 220;

  const segmentCriteria: Record<string, string | null> = {
    NONE: 'Clause does not match any segment in `segments` (unrelated, filler, or external source).',
  };
  const stateSegments: Array<{
    id: string;
    ref: string;
    role: string;
    text: string;
    translation?: string;
  }> = [];
  let charBudget = 0;

  for (const seg of candidates) {
    const text = compactPreview(seg.text, perSegTextCap);
    const translation = seg.altText ? compactPreview(seg.altText, perSegTransCap) : undefined;
    const cost = seg.id.length + seg.ref.length + text.length + (translation?.length ?? 0) + 40;
    if (stateSegments.length > 0 && charBudget + cost > MAX_STATE_CHARS) break;
    charBudget += cost;

    segmentCriteria[seg.id] = seg.role === 'commentary' ? `${seg.ref} (commentary)` : null;
    stateSegments.push({
      id: seg.id,
      ref: seg.ref,
      role: seg.role ?? 'main',
      text,
      ...(translation ? { translation } : {}),
    });
  }

  // Pack current-segment phrase selection into Call 1 so staying on the current
  // segment finishes in a single ~250ms Jev call.
  const currentPhrases: SourcePhrase[] = state.currentSegmentId
    ? selectCandidatePhrases(index, state.currentSegmentId)
    : [];
  const canPackPhrase = currentPhrases.length > 1;

  const phraseHereCriteria: Record<string, string | null> = {
    WHOLE_SEGMENT: 'General commentary on the whole segment, or no single phrase fits best.',
  };
  if (canPackPhrase) {
    for (const p of currentPhrases) {
      phraseHereCriteria[p.id] = null;
    }
  }

  const currentSeg = state.currentSegmentId
    ? index.segmentById.get(state.currentSegmentId)
    : undefined;
  const baseState = {
    current_segment_id: state.currentSegmentId,
    recent_clauses: state.recent.slice(-4),
    spoken_clause: clauseText,
    segments: stateSegments,
    ...(canPackPhrase
      ? {
          ...(currentSeg?.altText
            ? { current_segment_translation: compactPreview(currentSeg.altText, 1200) }
            : {}),
          current_segment_phrases: currentPhrases.map((p) => ({
            id: p.id,
            text: p.text,
          })),
        }
      : {}),
  };

  const questions: Record<string, JevQuestion> = {
    kind: choice(
      'Classify `spoken_clause` in context of `recent_clauses` and `segments`.',
      KIND_CRITERIA,
    ),
    segment: choice(
      [
        'Which segment in `segments` is `spoken_clause` reading, translating, paraphrasing, or directly commenting on?',
        'Match by MEANING using both original text and translation, not isolated shared words.',
        'Respect commentary vs main text: if the speaker is discussing Rashi/commentary, pick the commentary segment rather than main text.',
        'Use `current_segment_id` and `recent_clauses` for continuity, but allow forward advances and genuine revisits.',
        'Choose NONE if the clause is unrelated, pure filler, or refers to a source not in `segments`.',
      ].join(' '),
      segmentCriteria,
    ),
  };

  if (canPackPhrase) {
    questions.phrase_here = choice(
      'Assuming `spoken_clause` is on `current_segment_id`, which phrase in `current_segment_phrases` best matches the exact words or meaning being discussed right now? Choose WHOLE_SEGMENT if unsure.',
      phraseHereCriteria,
    );
  }

  if (detectAnchors) {
    questions.needs_context = noul(
      'Does `spoken_clause` introduce a novel concept, technical/foreign term, named person, legal rule, or outside citation that would benefit from an attachable context card or note? Answer true ONLY at the moment the concept/term/citation is first introduced or pivoted to — answer false for ordinary narration, filler, or repeating a point already in `recent_clauses`.',
      {
        true: 'First mention or clear pivot to a novel concept, technical term, sage/person, legal rule, or external source worth offering an anchor for.',
        false:
          'Routine narration, continuation of an already-introduced idea, navigation, or filler.',
      },
    );
    questions.context_kind = choice(
      'If `spoken_clause` warrants an attachable context anchor, what kind of anchor is it? Pick `none` if nothing needs attaching.',
      ANCHOR_KIND_CRITERIA,
    );
  }

  const res1 = await runner(env, {
    state: baseState,
    questions,
    model: options?.model,
    tag: 'follow-along.jev.coarse',
  });

  usage.calls += 1;
  usage.inputTokens += res1.usage.input_tokens;
  usage.outputTokens += res1.usage.output_tokens;
  usage.totalLatencyMs += res1.elapsed_ms;
  usage.estimatedCostUsd += (res1.usage.input_tokens / 1_000_000) * usdPer1M;

  const kindAns = res1.answers.kind;
  const segAns = res1.answers.segment;
  const kind = (kindAns.type === 'choice' ? kindAns.choice : 'uncertain') as ClauseKind;
  const chosenSegId = segAns.type === 'choice' ? segAns.choice : 'NONE';
  const segProb = segAns.type === 'choice' ? (segAns.probabilities[chosenSegId] ?? 0) : 0;

  const isCleared =
    kind === 'unrelated' ||
    chosenSegId === 'NONE' ||
    segProb < minSegmentProb ||
    (kind === 'navigation' && segProb < 0.7);

  if (isCleared) {
    const anchorOpportunity = detectAnchors
      ? buildAnchorOpportunity(spoken, res1.answers, minAnchorProb, null)
      : null;
    const cleared: TrackClause = {
      id: spoken.id,
      raw: spoken.text,
      cleaned: spoken.cleanedText,
      kind,
      action: 'clear',
      audioStart: spoken.start,
      audioEnd: spoken.end,
      match: null,
      validation: 'no_source',
      anchorOpportunity,
      matcherLatencyMs: usage.totalLatencyMs,
    };
    advanceTrackerState(state, cleared, index);
    return { clause: cleared, usage };
  }

  const seg = index.segmentById.get(chosenSegId);
  if (!seg) {
    const missing: TrackClause = {
      id: spoken.id,
      raw: spoken.text,
      cleaned: spoken.cleanedText,
      kind,
      action: 'clear',
      audioStart: spoken.start,
      audioEnd: spoken.end,
      match: null,
      validation: 'no_source',
      matcherLatencyMs: usage.totalLatencyMs,
    };
    advanceTrackerState(state, missing, index);
    return { clause: missing, usage };
  }

  // Step 2: Determine the exact phrase inside `seg`.
  const segPhrases = selectCandidatePhrases(index, seg.id);
  let pickedPhrase: SourcePhrase | null = null;
  let phraseProb = segProb;

  if (segPhrases.length === 1) {
    pickedPhrase = segPhrases[0];
  } else if (segPhrases.length > 1) {
    if (
      canPackPhrase &&
      seg.id === state.currentSegmentId &&
      res1.answers.phrase_here?.type === 'choice'
    ) {
      const phChoice = res1.answers.phrase_here.choice;
      const p = res1.answers.phrase_here.probabilities[phChoice] ?? 0;
      if (phChoice !== 'WHOLE_SEGMENT' && p >= minPhraseProb) {
        pickedPhrase = index.phraseById.get(phChoice) ?? null;
        phraseProb = p;
      }
    } else {
      // Moved to a new segment with multiple phrases -> fast Step 2 call on just this segment.
      const phraseCriteria: Record<string, string | null> = {
        WHOLE_SEGMENT: 'General commentary on the whole segment, or no single phrase fits best.',
      };
      for (const p of segPhrases) {
        phraseCriteria[p.id] = null;
      }

      const res2 = await runner(env, {
        state: {
          recent_clauses: state.recent.slice(-3),
          spoken_clause: clauseText,
          segment: {
            id: seg.id,
            ref: seg.ref,
            text: compactPreview(seg.text, 2500),
            ...(seg.altText ? { translation: compactPreview(seg.altText, 2000) } : {}),
          },
          phrases: segPhrases.map((p) => ({ id: p.id, text: compactPreview(p.text, 200) })),
        },
        questions: {
          phrase: choice(
            'Which exact phrase in `phrases` does `spoken_clause` read, translate, paraphrase, or discuss? Match by meaning using both the original text and translation. Pick WHOLE_SEGMENT if discussing the segment broadly.',
            phraseCriteria,
          ),
        },
        model: options?.model,
        tag: 'follow-along.jev.fine',
      });

      usage.calls += 1;
      usage.inputTokens += res2.usage.input_tokens;
      usage.outputTokens += res2.usage.output_tokens;
      usage.totalLatencyMs += res2.elapsed_ms;
      usage.estimatedCostUsd += (res2.usage.input_tokens / 1_000_000) * usdPer1M;

      const phAns = res2.answers.phrase;
      if (phAns.type === 'choice') {
        const phChoice = phAns.choice;
        const p = phAns.probabilities[phChoice] ?? 0;
        if (phChoice !== 'WHOLE_SEGMENT' && p >= minPhraseProb) {
          pickedPhrase = index.phraseById.get(phChoice) ?? null;
          phraseProb = p;
        }
      }
    }
  }

  const prevSegId = state.currentSegmentId;
  const prevGlobal = state.currentGlobalIndex;
  const prevWord = state.currentWordIndex;
  const action = computeTrackAction(
    prevSegId,
    prevGlobal,
    prevWord,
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
        reason: `${provider} ${kind} (${seg.ref}, p_seg=${segProb.toFixed(2)}, p_phr=${phraseProb.toFixed(2)})`,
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
        reason: `${provider} ${kind} segment-level (${seg.ref}, p_seg=${segProb.toFixed(2)})`,
      };
  const anchorOpportunity = detectAnchors
    ? buildAnchorOpportunity(spoken, res1.answers, minAnchorProb, match)
    : null;
  const clause: TrackClause = {
    id: spoken.id,
    raw: spoken.text,
    cleaned: spoken.cleanedText,
    kind,
    action,
    audioStart: spoken.start,
    audioEnd: spoken.end,
    match,
    validation: pickedPhrase ? 'verified_exact' : 'segment_only',
    anchorOpportunity,
    matcherLatencyMs: usage.totalLatencyMs,
  };

  advanceTrackerState(state, clause, index);
  return { clause, usage };
}
