export type Amud = 'a' | 'b';

export type LayoutCase = 'double-wrap' | 'stairs' | 'double-extend';

export interface DafTexts {
  main: string;
  inner: string;
  outer: string;
}

export interface SpacerHeights {
  start: number;
  inner: number;
  outer: number;
  end: number;
  layoutCase: LayoutCase;
  exception: 0 | 1 | 2;
}

/**
 * Spacer settings read from the printed page, for pages whose layout comes
 * from the print (core/printed.ts). Each is optional: a page measured by
 * computeLayout has none, and the spacers behave as before.
 */
export interface PrintedSpacers {
  /** Where the Gemara starts, when that differs from the commentaries' top band. */
  mainStart?: number;
  /** How far down (from the top) the Gemara stays narrow beside each commentary. */
  mainInner?: number;
  mainOuter?: number;
  /**
   * A full-width pause in a commentary right after its narrow stretch, where
   * the Gemara runs across the whole page before the commentary resumes.
   */
  innerGap?: number;
  outerGap?: number;
  /**
   * The stretch below the narrow one is 70% wide, beside the other
   * commentary's narrow column, rather than half width.
   */
  innerEndWide?: boolean;
  outerEndWide?: boolean;
  /** Height of the opening word's box on a tractate's first page. */
  incipit?: number;
}

export interface ColumnGeometry {
  midWidth: number;
  sideWidth: number;
  fullWidth: number;
  totalContentWidth: number;
}
