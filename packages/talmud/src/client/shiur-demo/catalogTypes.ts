export type CorpusBucket = 'gemara-daf' | 'structured-text' | 'topical-search';
export type LayoutStyle = 'tzurat-hadaf' | 'mikraot-gedolot' | 'tanach-scroll';
export type AnchorKind =
  | 'concept'
  | 'term'
  | 'person'
  | 'outside_source'
  | 'legal_rule'
  | 'story_background';
export type AnchorSensitivity = 'off' | 'quiet' | 'balanced' | 'aggressive';
export type PlayMode = 'async' | 'realtime' | 'mic';
export type LiveEngineId = 'auto' | 'dual-dg-eu' | 'soniox-v4' | 'cf-flux';

export interface HighlightSpan {
  docId: string;
  segmentId: string;
  ref: string;
  charRange: [number, number] | null;
  quote: string;
  state: 'active' | 'held';
}

export interface HighlightState {
  region: HighlightSpan | null;
  focus: HighlightSpan | null;
}

export interface DemoSegment {
  id: string;
  order: number;
  ref: string;
  text: string;
  altText?: string;
  role: 'main' | 'commentary' | 'note';
}

export interface DemoDocument {
  id: string;
  title: string;
  sourceKind: string;
  language: string;
  segments: DemoSegment[];
}

export interface DemoClause {
  id: number;
  raw: string;
  kind: string;
  action: string;
  audioStart: number;
  audioEnd: number;
  highlight?: HighlightState;
  match: {
    docId: string;
    segmentId: string;
    ref: string;
    quote: string;
    charRange: [number, number] | null;
    confidence: number;
  } | null;
}

export interface AnchorSourceExcerpt {
  ref: string;
  he?: string;
  en?: string;
  url: string;
}

export interface DemoContextualAnchor {
  id: string;
  clauseId: number;
  audioStart: number;
  audioEnd: number;
  kind: AnchorKind;
  score: number;
  term: string;
  title: string;
  body: string;
  whyHere?: string;
  deeperContext?: string;
  sourceExcerpt?: AnchorSourceExcerpt;
  docId?: string;
  segmentId?: string;
  ref?: string;
  quote?: string;
  charRange?: [number, number] | null;
  liveDetected?: boolean;
}

export interface DemoCatalogSummary {
  slug: string;
  title: string;
  speaker: string;
  bucket: CorpusBucket;
  layoutStyle: LayoutStyle;
  tractate?: string;
  pages?: string[];
  sourceMode: 'given' | 'search-first';
  audioUrl: string;
  fullDurationSec: number;
  clipStartSec?: number;
  clipEndSec?: number;
  trackedDurationSec: number;
  matchedRate: number;
  clauseCount: number;
  anchorCounts: { quiet: number; balanced: number; aggressive: number };
  refs: string[];
  isBaselineBerakhot?: boolean;
}

export interface DemoCatalog {
  generatedAt: string;
  edgeUrl: string;
  totalItems: number;
  items: DemoCatalogSummary[];
}

export interface DemoItemPayload extends DemoCatalogSummary {
  documents: DemoDocument[];
  clauses: DemoClause[];
  anchors: DemoContextualAnchor[];
}

export function anchorThreshold(sensitivity: AnchorSensitivity): number {
  if (sensitivity === 'off') return Number.POSITIVE_INFINITY;
  if (sensitivity === 'quiet') return 0.8;
  if (sensitivity === 'balanced') return 0.58;
  return 0.35;
}

export function filterAnchorsBySensitivity(
  anchors: DemoContextualAnchor[],
  sensitivity: AnchorSensitivity,
): DemoContextualAnchor[] {
  const minScore = anchorThreshold(sensitivity);
  return anchors.filter((a) => a.score >= minScore);
}

export function anchorKindLabel(kind: AnchorKind): string {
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

export function layoutStyleLabel(style: LayoutStyle): string {
  if (style === 'tzurat-hadaf') return 'Tzurat HaDaf';
  if (style === 'mikraot-gedolot') return 'Mikraot Gedolot';
  return 'Tanach Style';
}
