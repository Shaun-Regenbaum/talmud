/**
 * Real-time alignment session and 1x replay harness.
 *
 * Live mode skips slow transcript cleanup and async multi-clause smoothing:
 * as words arrive from a streaming ASR (`gemini-transcribe-live-1` or any live
 * speech client), `RealtimeSession` detects natural phrase boundaries and fires
 * the fast closed-space matcher (TypeSafe Jev or Gemini Flash-Lite) immediately,
 * emitting LiveTrackEvents with sub-second matcher lag.
 *
 * `replayTranscriptRealtime` feeds a recorded TimedTranscript word-by-word through
 * the exact same session (either instantaneously at `speedMultiplier = 0` for fast
 * repeatable benchmarks, or paced at `speedMultiplier = 1` for real-time demos).
 */

import type {
  AnchorOpportunity,
  LiveTrackEvent,
  MatcherBackend,
  PipelineUsage,
  SourceIndex,
  SpokenClause,
  TimedTranscript,
  TrackClause,
  TrackOutput,
  TranscriptWord,
} from '../types.ts';
import type { ClauseMatchResult } from './jev-matcher.ts';
import { applyHighlightLayers, collectAnchorOpportunities } from './postprocess.ts';
import { createTrackerState, type TrackerState } from './state.ts';

export type FastClauseMatcher = (
  index: SourceIndex,
  state: TrackerState,
  clause: SpokenClause,
) => Promise<ClauseMatchResult>;

export interface RealtimeSessionOptions {
  /** Minimum words before flushing on punctuation or silence (default: 4). */
  minWords?: number;
  /** Maximum words buffered before forcing an immediate live flush (default: 14). */
  maxWords?: number;
  /** Silence gap in seconds that triggers an immediate clause flush (default: 0.6). */
  pauseThresholdSec?: number;
  /** Callback invoked on every live highlight/clear event. */
  onEvent?: (event: LiveTrackEvent) => void;
}

const SENTENCE_END = /[.!?׃]$/;

export class RealtimeSession {
  readonly index: SourceIndex;
  readonly state: TrackerState;
  private readonly matcher: FastClauseMatcher;
  private readonly minWords: number;
  private readonly maxWords: number;
  private readonly pauseThresholdSec: number;
  private readonly onEvent?: (event: LiveTrackEvent) => void;

  private buffer: TranscriptWord[] = [];
  private nextClauseId = 0;
  private wordCursor = 0;
  readonly clauses: TrackClause[] = [];
  readonly events: LiveTrackEvent[] = [];
  readonly usage: PipelineUsage = {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    totalLatencyMs: 0,
  };

  constructor(index: SourceIndex, matcher: FastClauseMatcher, options?: RealtimeSessionOptions) {
    this.index = index;
    this.matcher = matcher;
    this.state = createTrackerState();
    this.minWords = options?.minWords ?? 4;
    this.maxWords = options?.maxWords ?? 14;
    this.pauseThresholdSec = options?.pauseThresholdSec ?? 0.6;
    this.onEvent = options?.onEvent;
  }

  /** Push one or more newly finalized streaming ASR words into the live buffer. */
  async pushWords(words: TranscriptWord[]): Promise<LiveTrackEvent[]> {
    const emitted: LiveTrackEvent[] = [];
    for (const word of words) {
      const prev = this.buffer[this.buffer.length - 1];
      if (
        prev &&
        this.buffer.length >= this.minWords &&
        word.start - prev.end >= this.pauseThresholdSec
      ) {
        const ev = await this.flushBuffer();
        if (ev) emitted.push(ev);
      }

      this.buffer.push(word);

      const shouldFlush =
        this.buffer.length >= this.maxWords ||
        (this.buffer.length >= this.minWords && SENTENCE_END.test(word.text));

      if (shouldFlush) {
        const ev = await this.flushBuffer();
        if (ev) emitted.push(ev);
      }
    }
    return emitted;
  }

  /** Flush any remaining buffered words (e.g. on end-of-turn or stream stop). */
  async flush(): Promise<LiveTrackEvent | null> {
    if (this.buffer.length === 0) return null;
    return this.flushBuffer();
  }

  private async flushBuffer(): Promise<LiveTrackEvent | null> {
    if (this.buffer.length === 0) return null;
    const slice = this.buffer;
    this.buffer = [];

    const startIdx = this.wordCursor;
    this.wordCursor += slice.length;

    const spoken: SpokenClause = {
      id: this.nextClauseId++,
      text: slice.map((w) => w.text).join(' '),
      start: slice[0].start,
      end: slice[slice.length - 1].end,
      wordStartIndex: startIdx,
      wordEndIndex: this.wordCursor - 1,
      speaker: slice[0].speaker,
    };

    const t0 = Date.now();
    const res = await this.matcher(this.index, this.state, spoken);
    const latencyMs = Date.now() - t0;

    this.usage.calls += res.usage.calls;
    this.usage.inputTokens += res.usage.inputTokens;
    this.usage.outputTokens += res.usage.outputTokens;
    this.usage.estimatedCostUsd += res.usage.estimatedCostUsd;
    this.usage.totalLatencyMs += res.usage.totalLatencyMs;
    this.clauses.push(res.clause);
    // Compute smooth two-level highlight (`region` + `focus`) on the latest live clause.
    const layered = applyHighlightLayers(this.clauses.slice(-8));
    const currentClause = layered[layered.length - 1];
    this.clauses[this.clauses.length - 1] = currentClause;

    const event: LiveTrackEvent = {
      type: currentClause.highlight?.region || currentClause.match ? 'highlight' : 'clear',
      timestampMs: Date.now(),
      audioTimeSec: spoken.end,
      latencyMs,
      clause: currentClause,
      ...(currentClause.anchorOpportunity
        ? { anchorOpportunity: currentClause.anchorOpportunity }
        : {}),
    };
    this.events.push(event);
    this.onEvent?.(event);

    // Emit a dedicated real-time event whenever the decision model flags a potential anchor.
    if (res.clause.anchorOpportunity) {
      const anchorEvent: LiveTrackEvent = {
        type: 'anchor_opportunity',
        timestampMs: Date.now(),
        audioTimeSec: spoken.end,
        latencyMs,
        anchorOpportunity: res.clause.anchorOpportunity,
      };
      this.events.push(anchorEvent);
      this.onEvent?.(anchorEvent);
    }
    return event;
  }

  /** Export the accumulated live session as a standard TrackOutput. */
  toTrackOutput(matcherKind: MatcherBackend, audioUrl?: string): TrackOutput {
    const duration = this.clauses.length > 0 ? this.clauses[this.clauses.length - 1].audioEnd : 0;
    const anchorOpportunities: AnchorOpportunity[] = collectAnchorOpportunities(this.clauses);
    return {
      version: 'follow-along/v1',
      mode: 'realtime',
      matcher: matcherKind,
      duration: Number(duration.toFixed(2)),
      audioUrl,
      sources: this.index.documents.map((d) => ({
        id: d.id,
        title: d.title,
        language: d.language,
        sourceKind: d.sourceKind,
        sourceRef: d.sourceRef,
        segmentCount: d.segments.length,
      })),
      chapters: [],
      clauses: [...this.clauses],
      anchorOpportunities,
      smartNotes: [],
      usage: {
        ...this.usage,
        estimatedCostUsd: Number(this.usage.estimatedCostUsd.toFixed(6)),
      },
    };
  }
}

/**
 * Deterministic replay harness: streams a recorded TimedTranscript word-by-word
 * through a RealtimeSession to measure live accuracy and latency repeatably.
 *
 * Set `speedMultiplier = 0` (default) for instant offline evaluation, or `1` to
 * pace events at actual speaking speed.
 */
export async function replayTranscriptRealtime(
  transcript: TimedTranscript,
  index: SourceIndex,
  matcher: FastClauseMatcher,
  options?: RealtimeSessionOptions & {
    matcherKind?: MatcherBackend;
    audioUrl?: string;
    speedMultiplier?: number;
    maxWordsToReplay?: number;
  },
): Promise<{ output: TrackOutput; events: LiveTrackEvent[] }> {
  const session = new RealtimeSession(index, matcher, options);
  const speed = options?.speedMultiplier ?? 0;
  const words =
    options?.maxWordsToReplay !== undefined
      ? transcript.words.slice(0, options.maxWordsToReplay)
      : transcript.words;

  let prevEnd = 0;
  for (const word of words) {
    if (speed > 0 && word.end > prevEnd) {
      const waitMs = Math.min(2000, ((word.end - prevEnd) * 1000) / speed);
      if (waitMs > 5) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
      prevEnd = word.end;
    }
    await session.pushWords([word]);
  }
  await session.flush();

  return {
    output: session.toTrackOutput(options?.matcherKind ?? 'jev', options?.audioUrl),
    events: session.events,
  };
}
