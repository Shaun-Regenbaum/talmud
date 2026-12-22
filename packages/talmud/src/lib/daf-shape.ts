import type { DafShape } from './daf-render/core/markup';
import type { PrintedPlan } from './daf-render/core/printed';

/**
 * A page's saved shape: what a server needs to send the daf already drawn.
 *
 * A browser measures each page once (scripts/daf-shape) with the reader's own
 * text preparation, CSS and fonts, at the width nearly every screen uses. The
 * shapes are stored in KV under dafShapeKey. When the reader's text
 * preparation, the daf's CSS or its fonts change, bump DAF_SHAPE_VERSION and
 * measure again: until then the server keeps drawing the old shape, and the
 * reader replaces it with its own a second later.
 */
export const DAF_SHAPE_VERSION = 2;

/** The layout width shapes are measured at: phones always, wide windows too. */
export const DAF_SHAPE_WIDTH = 520;
/** The reader's main-column share, as DafViewer passes it to DafRenderer. */
export const DAF_SHAPE_MAIN_WIDTH = 0.48;

export interface SavedDafShape {
  version: number;
  tractate: string;
  page: string;
  width: number;
  /** dafTextFingerprint of the daf text the shape was measured from. */
  fingerprint: string;
  measuredAt: string;
  shape: DafShape;
  /**
   * The page's layout from the printed Vilna page, when TorahLM publishes the
   * page and our text matches it (src/lib/daf-render/core/printed.ts). The
   * shape above is then this plan, drawn.
   */
  printed?: PrintedPlan;
}

/** What /api/daf-layout answers: a page's print plan and the text it was fitted to. */
export interface DafLayoutAnswer {
  tractate: string;
  page: string;
  fingerprint: string;
  printed: PrintedPlan;
}

/** The reader's request for a page's print plan. */
export const dafLayoutApiPath = (tractate: string, page: string) =>
  `/api/daf-layout/${encodeURIComponent(tractate)}/${page}`;

export const dafShapeKey = (tractate: string, page: string) =>
  `daf-shape:v${DAF_SHAPE_VERSION}:${tractate}:${page}`;

/** The parts of a /api/daf answer that the drawn text is made from. */
export interface DafTextSource {
  mainText: { hebrew: string };
  rashi?: { hebrew: string; pieces?: string[]; pieceKeys?: string[] };
  tosafot?: { hebrew: string; pieces?: string[]; pieceKeys?: string[] };
  mainSegmentsHe?: string[];
}

/** A short hash of the text a shape was measured from, to spot a stale shape. */
export async function dafTextFingerprint(d: DafTextSource): Promise<string> {
  const parts = [
    d.mainText.hebrew,
    d.rashi?.hebrew ?? null,
    d.rashi?.pieces ?? null,
    d.rashi?.pieceKeys ?? null,
    d.tosafot?.hebrew ?? null,
    d.tosafot?.pieces ?? null,
    d.tosafot?.pieceKeys ?? null,
    d.mainSegmentsHe ?? [],
  ];
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
