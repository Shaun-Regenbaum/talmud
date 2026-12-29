export interface RectLike {
  left: number;
  right: number;
  top: number;
  width: number;
  height: number;
}

export interface VerseIconAnchor {
  side: 'left' | 'right';
  x: number;
  y: number;
}

/**
 * Place a verse's margin icon beside its first line, in the column where the
 * verse begins. A verse that wraps across two CSS columns has a bounding box
 * spanning both columns; picking the side from that box while taking the
 * vertical position from the first line strands the icon in the opposite margin.
 */
export function verseIconPosition(args: {
  main: RectLike;
  band: RectLike;
  vnum: RectLike | null;
  clientRects: readonly RectLike[];
  fallback: RectLike;
  iconSize: number;
  iconGap: number;
  /** The text is one column with something else to its left. */
  onlyRight?: boolean;
}): VerseIconAnchor | null {
  const { main, band, vnum, clientRects, fallback, iconSize, iconGap } = args;
  const nonEmpty = clientRects.filter((rect) => rect.width > 0 && rect.height > 0);
  const start = vnum && vnum.height > 0 ? vnum : (nonEmpty[0] ?? fallback);
  if (!start.height) return null;

  const mid = args.onlyRight ? Number.NEGATIVE_INFINITY : main.left + main.width / 2;
  const side: 'left' | 'right' = start.left + start.width / 2 < mid ? 'left' : 'right';
  const left =
    side === 'right'
      ? band.right - main.left + iconGap
      : band.left - main.left - iconSize - iconGap;
  if (left < 2 || left + iconSize > main.width - 2) return null;

  const firstLineOnSide =
    nonEmpty.find((rect) => (rect.left + rect.width / 2 < mid ? 'left' : 'right') === side) ??
    start;
  return {
    side,
    x: left + iconSize / 2,
    y: firstLineOnSide.top - main.top + firstLineOnSide.height / 2,
  };
}
