/**
 * Core data shapes for Follow-Along.
 *
 * Corpus-agnostic by design: a SourceDocument can be a Talmud daf, a Mishnah,
 * a Chumash chapter with Rashi, a Sefaria source sheet, or an English article.
 * Both the async pipeline and the real-time tracker emit the same TrackEvent
 * shape so any viewer (including demo.talmud.dev) can play back either one.
 */

export type SourceKind = 'plain' | 'sefaria-ref' | 'sefaria-sheet' | 'commentary' | 'custom';

/** A short contiguous phrase inside a segment (roughly 5-15 words). */
export interface SourcePhrase {
  /** Globally unique phrase id within a SourceIndex, e.g. "d0:s3:p2". */
  id: string;
  docId: string;
  segmentId: string;
  /** Zero-based index of this phrase within its segment. */
  phraseIndex: number;
  /** Exact verbatim slice from segment.text. */
  text: string;
  /** Word range [startWord, endWord) in segment.text. */
  wordRange: [number, number];
  /** Character range [startChar, endChar) in segment.text. */
  charRange: [number, number];
}

/** One logical addressable unit in a source document (a daf segment, verse, or paragraph). */
export interface SourceSegment {
  /** Stable segment identifier, e.g. "Berakhot 33a:4" or "doc-1:p3". */
  id: string;
  /** Human-readable display label (usually same as id or ref). */
  ref: string;
  /** Primary text in the document's original language (e.g. Hebrew/Aramaic or English). */
  text: string;
  /** Optional parallel translation or secondary rendering (e.g. English alongside Hebrew). */
  altText?: string;
  /** Optional role hint so the aligner distinguishes main text from commentary (e.g. "main" | "rashi" | "tosafot"). */
  role?: 'main' | 'commentary' | 'footnote' | 'heading';
  /** Zero-based reading order index within its document. */
  order: number;
}

export interface SourceDocument {
  id: string;
  title: string;
  language: string;
  sourceKind: SourceKind;
  /** Optional provenance URL or Sefaria ref. */
  sourceRef?: string;
  segments: SourceSegment[];
}

/** Indexed view of one or more SourceDocuments ready for fast decision-model matching. */
export interface SourceIndex {
  documents: SourceDocument[];
  segments: Array<SourceSegment & { docId: string; globalIndex: number }>;
  phrasesBySegment: Map<string, SourcePhrase[]>;
  segmentById: Map<string, SourceSegment & { docId: string; globalIndex: number }>;
  phraseById: Map<string, SourcePhrase>;
  /** Up to 1,000 high-signal words/terms extracted for ASR vocabulary biasing. */
  biasTerms: string[];
}

/** One word with audio timing in seconds. */
export interface TranscriptWord {
  text: string;
  start: number;
  end: number;
  speaker?: string;
  confidence?: number;
}

export interface TimedTranscript {
  text: string;
  words: TranscriptWord[];
  duration?: number;
  language?: string;
  provider: 'sofer' | 'gemini-transcribe-1' | 'gemini-transcribe-live-1' | 'custom';
  /** Optional raw cleaned text produced in async post-processing. */
  cleanedText?: string;
}

/** A meaningful spoken unit (usually 3-20 words, ~1-6 seconds). */
export interface SpokenClause {
  id: number;
  text: string;
  /** Cleaned version of `text` if async transcript repair ran. */
  cleanedText?: string;
  start: number;
  end: number;
  wordStartIndex: number;
  wordEndIndex: number;
  speaker?: string;
}

export type ClauseKind =
  | 'reading'
  | 'translation'
  | 'paraphrase'
  | 'commentary'
  | 'navigation'
  | 'unrelated'
  | 'uncertain';

export type TrackAction = 'advance' | 'stay' | 'revisit' | 'clear';

/** Verified link from a spoken clause to an exact span inside a SourceDocument. */
export interface VerifiedSpan {
  docId: string;
  segmentId: string;
  ref: string;
  role?: SourceSegment['role'];
  /** Exact verbatim substring copied from segment.text (never invented). */
  quote: string;
  /** Word range [startWord, endWord) in segment.text, when uniquely matched. */
  wordRange: [number, number] | null;
  /** Character range [startChar, endChar) in segment.text. */
  charRange: [number, number] | null;
  /** 0..1 calibrated confidence from the matcher. */
  confidence: number;
  /** Short audit explanation of why this span was selected. */
  reason: string;
}

export type QuoteValidationStatus =
  | 'verified_exact'
  | 'verified_normalized'
  | 'segment_only'
  | 'rejected_quote'
  | 'no_source';

export type AnchorOpportunityKind =
  | 'concept'
  | 'term'
  | 'person'
  | 'outside_source'
  | 'legal_rule'
  | 'story_background';

/**
 * A decision-model-flagged moment where attaching extra context (a note, gloss,
 * biography card, or cross-reference) would help the listener — emitted even
 * when no note is generated or attached yet.
 */
export interface AnchorOpportunity {
  id: string;
  clauseId: number;
  audioStart: number;
  audioEnd: number;
  /** Calibrated 0..1 probability from the System One `noul` question. */
  score: number;
  kind: AnchorOpportunityKind;
  /** Spoken clause text that triggered this anchor opportunity. */
  triggerText: string;
  /** Pin to the source text when the speaker is currently on a matched passage. */
  sourceAnchor: {
    docId: string;
    segmentId: string;
    ref: string;
    quote: string;
    charRange: [number, number] | null;
  } | null;
  /** Set when a SmartNote or external card has been attached to this anchor. */
  attachedNoteId?: string | null;
}

/**
 * Two-level highlight state exposed on every clause (and live event):
 * - `region`: subtle general-area wash over the active passage/segment; stays
 *   calmly held while the speaker elaborates or gives examples.
 * - `focus`: bright active highlight on the exact phrase being read/paraphrased
 *   inside `region`; holds softly across short commentary pauses so highlights
 *   never blink nervously.
 */
export interface HighlightState {
  region: {
    docId: string;
    segmentId: string;
    ref: string;
    state: 'active' | 'held';
  } | null;
  focus: {
    docId: string;
    segmentId: string;
    ref: string;
    quote: string;
    charRange: [number, number] | null;
    wordRange: [number, number] | null;
    state: 'active' | 'held';
  } | null;
}

export interface TrackClause {
  id: number;
  raw: string;
  cleaned?: string;
  kind: ClauseKind;
  action: TrackAction;
  audioStart: number;
  audioEnd: number;
  match: VerifiedSpan | null;
  validation: QuoteValidationStatus;
  /** Two-level highlight (subtle region + active phrase focus) for smooth UI rendering. */
  highlight?: HighlightState;
  /** Optional short title/note when smartNotes is enabled or inline note is warranted. */
  title?: string | null;
  note?: string | null;
  /** Potential anchor flagged by the decision model on this clause, if above threshold. */
  anchorOpportunity?: AnchorOpportunity | null;
  /** Diagnostics for benchmarking latency & model decisions. */
  matcherLatencyMs?: number;
}

export interface TrackChapter {
  start: number;
  title: string;
  altTitle?: string;
  segmentId?: string;
}

export interface SmartNote {
  id: string;
  term: string;
  title: string;
  body: string;
  audioStart: number;
  audioEnd: number;
  clauseId: number;
  ref?: string;
  quote?: string;
}

export type MatcherBackend =
  | 'jev'
  | 'clef-2'
  | 'edge-clef-2'
  | 'clef-flash'
  | 'gemini-decision-2'
  | 'gemini-flash-lite'
  | 'frontier';

export interface PipelineUsage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  totalLatencyMs: number;
}

export interface TrackOutput {
  version: 'follow-along/v1';
  mode: 'async' | 'realtime';
  matcher: MatcherBackend;
  duration: number;
  audioUrl?: string;
  sources: Array<{
    id: string;
    title: string;
    language: string;
    sourceKind: SourceKind;
    sourceRef?: string;
    segmentCount: number;
  }>;
  chapters: TrackChapter[];
  clauses: TrackClause[];
  /** Decision-model-detected moments where extra context/notes can be attached. */
  anchorOpportunities: AnchorOpportunity[];
  smartNotes: SmartNote[];
  usage: PipelineUsage;
}

/** Live event emitted on each processed clause in real-time mode. */
export interface LiveTrackEvent {
  type: 'highlight' | 'clear' | 'anchor_opportunity' | 'note' | 'status';
  timestampMs: number;
  audioTimeSec: number;
  latencyMs: number;
  clause?: TrackClause;
  anchorOpportunity?: AnchorOpportunity;
  note?: SmartNote;
  message?: string;
}
