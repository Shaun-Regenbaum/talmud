/**
 * Print-driven flow: our own float/spacer engine, given the printed page's
 * line breaks and the spacer heights read from the printed page's sections,
 * instead of measuring them. No absolute positioning: the text still flows
 * around the same floats DafRenderer draws.
 */
import type { LayoutResult } from '../../src/lib/daf-render/core/layout';
import type { PrintedLayout } from './printed';

type Side = 'inner' | 'outer';

const widthOf = (layout: PrintedLayout, placement: string) => {
  const p = layout.placements[placement] ?? [0, 1];
  return p[1] - p[0];
};

/** One printed side block reduced to our three regions, counted in printed lines. */
function regions(
  layout: PrintedLayout,
  block: { sections: PrintedLayout['blocks'][number]['sections'] },
) {
  const secs = block.sections.filter((s) => s.lines.length > 0);
  let i = 0;
  let startLines = 0;
  let narrowLines = 0;
  let endLines = 0;
  let narrowBottom = 0;
  // Top band: half width (about 49%).
  while (i < secs.length && Math.abs(widthOf(layout, secs[i].placement) - 0.49) < 0.06)
    startLines += secs[i++].lines.length;
  // Narrow middle beside the Gemara (about 26%). A last one-line section is the catchword.
  while (i < secs.length && widthOf(layout, secs[i].placement) < 0.35) {
    const catchword = secs[i].lines.length === 1 && i === secs.length - 1;
    if (!catchword) {
      narrowLines += secs[i].lines.length;
      narrowBottom = secs[i].bottom;
    }
    i++;
  }
  // Half width again once the Gemara has ended on this side.
  while (i < secs.length && Math.abs(widthOf(layout, secs[i].placement) - 0.49) < 0.06)
    endLines += secs[i++].lines.length;
  return { startLines, narrowLines, endLines, narrowBottom, hasStart: startLines > 0 };
}

/**
 * Our spacers from the printed page, in pixels. Each stretch is its number of
 * printed lines times our line spacing, so every line lands in the stretch
 * the print puts it in. Only where the Gemara starts comes from a measured
 * position on the page.
 */
export function spacersFromPrint(
  layout: PrintedLayout,
  blocks: Partial<Record<Side, { sections: PrintedLayout['blocks'][number]['sections'] }>>,
  width: number,
  main: { sections: PrintedLayout['blocks'][number]['sections'] } | undefined,
  pitch: { main: number; side: number },
): LayoutResult['spacers'] & {
  totalHeight: number;
  mainStart?: number;
  mainInner?: number;
  mainOuter?: number;
  incipit?: number;
} {
  const height = layout.heightOfWidth * width;
  const inner = blocks.inner ? regions(layout, blocks.inner) : null;
  const outer = blocks.outer ? regions(layout, blocks.outer) : null;
  const start = Math.max(inner?.startLines ?? 0, outer?.startLines ?? 0) * pitch.side;
  const exception: 0 | 1 | 2 =
    !inner || !inner.hasStart ? (outer ? 1 : 0) : !outer || !outer.hasStart ? 2 : 0;
  const innerNarrow = inner ? inner.narrowLines * pitch.side : 0;
  const outerNarrow = outer ? outer.narrowLines * pitch.side : 0;
  // Where the print starts the Gemara, and how tall its opening-word box is.
  const mainSecs = (main?.sections ?? []).filter((x) => x.lines.length > 0);
  const opening =
    mainSecs[0] && mainSecs[0].placement === 'C30' && mainSecs[0].lines.length === 1
      ? mainSecs[0]
      : null;
  const body = opening ? mainSecs[1] : mainSecs[0];
  // The Gemara body starts this many side lines below the top of the page.
  const bodyTop = body ? Math.round((body.top * height) / pitch.side) * pitch.side : start;
  const mainStart = opening ? Math.max(0, opening.top * height) : bodyTop;
  const incipit = opening ? Math.max(0, bodyTop - mainStart) : 0;
  return {
    start,
    inner: innerNarrow,
    outer: outerNarrow,
    innerEnd: inner ? inner.endLines * pitch.side : 0,
    outerEnd: outer ? outer.endLines * pitch.side : 0,
    end: 0,
    layoutCase: 'stairs',
    exception,
    totalHeight: height,
    mainStart,
    incipit,
    // The Gemara stays narrow down to where each commentary's narrow column ends.
    mainInner: inner ? Math.max(0, start + innerNarrow - mainStart) : 0,
    mainOuter: outer ? Math.max(0, start + outerNarrow - mainStart) : 0,
  };
}
