/**
 * Browser-safe types for `@corpus/follow-along/browser`.
 *
 * Compatible with both `@corpus/follow-along` `SourceDocument` and UI-specific
 * document shapes — zero Node.js or framework dependencies.
 */

export type LiveEngineId = 'auto' | 'soniox-v4' | 'cf-flux' | 'dual-dg-eu';
export type AnchorSensitivity = 'off' | 'quiet' | 'balanced' | 'aggressive';
export type LiveAnchorKind =
  | 'concept'
  | 'term'
  | 'person'
  | 'outside_source'
  | 'legal_rule'
  | 'story_background';

export interface LiveSegment {
  id: string;
  order: number;
  ref: string;
  text: string;
  altText?: string;
  role?: 'main' | 'commentary' | 'note' | 'footnote' | 'heading';
}

export interface LiveDocument {
  id: string;
  title: string;
  sourceKind?: string;
  language?: string;
  segments: LiveSegment[];
}

export interface LiveHighlightSpan {
  docId: string;
  segmentId: string;
  ref: string;
  charRange: [number, number] | null;
  quote: string;
  state: 'active' | 'held';
}

export interface LiveHighlightState {
  region: LiveHighlightSpan | null;
  focus: LiveHighlightSpan | null;
}

export interface LiveMatchEvent {
  highlight: LiveHighlightState;
  tier: 'tier0' | 'clef-2';
  latencyMs: number;
  ref: string;
  quote: string;
  flippedPage?: string;
}

export interface LiveAnchorEvent {
  id: string;
  clauseId: number;
  audioStart: number;
  audioEnd: number;
  kind: LiveAnchorKind;
  score: number;
  term: string;
  title: string;
  body: string;
  docId?: string;
  segmentId?: string;
  ref?: string;
  quote?: string;
  charRange?: [number, number] | null;
  liveDetected: true;
}

export interface LiveSessionOptions {
  /** Edge worker URL hosting `/ws/soniox`, `/ws/flux`, `/ws/deepgram`, and `/api/clef`. */
  edgeUrl?: string;
  /**
   * Live speech engine. Defaults to `'auto'`:
   *   - Any Hebrew/Aramaic in `documents` -> Soniox v4 (auto-routed US/EU on edge)
   *   - English-only `documents`          -> Cloudflare Edge Flux (~490 ms)
   */
  engine?: LiveEngineId;
  /** Source documents to track (pages, source sheets, or plain text). */
  documents: LiveDocument[];
  /** Human-readable title used to bias speech recognition vocabulary. */
  title?: string;
  /** Optional starting page/document ID or title (e.g. `"Bava Batra 173b"`). */
  initialPageHint?: string;
  /** Static or reactive anchor sensitivity (`'off' | 'quiet' | 'balanced' | 'aggressive'`). */
  anchorSensitivity?: AnchorSensitivity | (() => AnchorSensitivity);
  /** Optional clock getter in seconds (used to stamp live-detected anchors). */
  getAudioSec?: () => number;
  /** Called with human-readable connection / page-flip status updates. */
  onStatus?: (status: string) => void;
  /** Called with the latest rolling live caption tail. */
  onCaption?: (caption: string) => void;
  /** Called whenever a new phrase or page match lands. */
  onMatch?: (event: LiveMatchEvent) => void;
  /** Called when a background contextual note spot passes `anchorSensitivity`. */
  onAnchor?: (anchor: LiveAnchorEvent) => void;
  /** Called on connection or permission errors. */
  onError?: (message: string) => void;
}

export function anchorThreshold(sensitivity: AnchorSensitivity): number {
  switch (sensitivity) {
    case 'off':
      return 2;
    case 'quiet':
      return 0.8;
    case 'balanced':
      return 0.58;
    case 'aggressive':
      return 0.35;
  }
}

export function anchorKindLabel(kind: LiveAnchorKind): string {
  switch (kind) {
    case 'concept':
      return 'Concept';
    case 'term':
      return 'Key Term';
    case 'person':
      return 'Sage / Person';
    case 'outside_source':
      return 'Outside Source';
    case 'legal_rule':
      return 'Halachic Rule';
    case 'story_background':
      return 'Background';
  }
}
