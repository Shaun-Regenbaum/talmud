/**
 * Fits a page's print plan in a real browser (scripts/daf-shape and
 * scripts/daf-bench; the reader only settles saved plans, printed-settle.ts).
 * It picks the largest type at which the printed lines fit our columns, then
 * squeezes the few lines that still wrap.
 */
import { dafHtml } from './markup';
import { resolveOptions } from './options';
import {
  applyPrintedPlan,
  blockWords,
  COLUMNS,
  type Column,
  columnWords,
  matchColumn,
  matchColumns,
  type PrintedColumn,
  type PrintedPage,
  type PrintedPlan,
  printedSpacing,
} from './printed';
import { overlappingLines, squeezeLines, wrappedLines } from './printed-settle';
import type { Amud, DafTexts } from './types';

/** The least share of words that must match, both ways, in every column. */
const MIN_FOUND = 0.85;

export interface FitSettings {
  width: number;
  /** The largest type tried, in px at `width`; the fit only shrinks it. */
  fontSize: { main: number; side: number };
  /** Share of printed lines allowed to wrap before the type shrinks further. */
  allow?: number;
  /** The smallest type tried, as a share of fontSize. */
  floor?: number;
  credit: PrintedPlan['credit'];
}

export interface FitReport {
  plan: PrintedPlan;
  /** Printed lines that still wrap onto a second line, per column. */
  wraps: Record<Column, number>;
  scale: { main: number; side: number };
  /** Each size tried while fitting: [role, scale, lines wrapping]. */
  trace: [string, number, number][];
}

/** The page's printed-column shape as our columns, or null when the print cannot be matched or drawn cleanly. */
export function fitPrinted(
  host: HTMLElement,
  page: PrintedPage,
  texts: DafTexts,
  amud: Amud,
  settings: FitSettings,
): FitReport | null {
  // Diagrams are sized by measuring, so those pages keep the measured layout.
  if (COLUMNS.some((col) => texts[col].includes('<img'))) return null;
  const blocks = page.blocks.map((b) => blockWords(b, page.placements));
  const ours = {
    main: columnWords(texts.main),
    inner: columnWords(texts.inner),
    outer: columnWords(texts.outer),
  };
  const match = matchColumns(ours, blocks);
  if (match.main === undefined) return null;
  // A commentary we have but the print does not place cannot be drawn from it.
  if ((texts.inner && match.inner === undefined) || (texts.outer && match.outer === undefined))
    return null;

  const columns: Partial<Record<Column, PrintedColumn>> = {};
  for (const col of COLUMNS) {
    const b = match[col];
    if (b === undefined) continue;
    const m = matchColumn(ours[col], blocks[b]);
    // Our text must be the print's text, give or take a few words: the print's
    // line breaks cannot place words it does not have.
    if (m.oursFound < MIN_FOUND || m.printFound < MIN_FOUND) return null;
    columns[col] = {
      words: ours[col].length,
      breaks: m.breaks,
      ...(col === 'main' && m.short.length ? { short: m.short } : {}),
      ...(col === 'main' && m.catchword !== undefined ? { catchword: m.catchword } : {}),
    };
  }
  const printedBlocks = {
    main: page.blocks[match.main],
    inner: match.inner !== undefined ? page.blocks[match.inner] : undefined,
    outer: match.outer !== undefined ? page.blocks[match.outer] : undefined,
  };
  const { lineHeight, spacers, totalHeight } = printedSpacing(page, printedBlocks, settings.width);
  const W = settings.width;
  const base = {
    mainWidth: 0.475,
    halfway: 0.48,
    padding: { vertical: 0, horizontal: 0.0352 * W },
    lineHeight,
  };
  const scale = { main: 1, side: 1 };
  const trace: FitReport['trace'] = [];
  const fontSize = () => ({
    main: settings.fontSize.main * scale.main,
    side: settings.fontSize.side * scale.side,
  });
  const draw = () => {
    const options = resolveOptions({
      contentWidth: W,
      ...base,
      fontSize: fontSize(),
    });
    const drawn = applyPrintedPlan(columns, texts) ?? texts;
    host.innerHTML = dafHtml({ texts: drawn, spacers, totalHeight }, options, amud);
    return host.querySelector('.daf-root') as HTMLElement;
  };
  let root = draw();

  const allow = settings.allow ?? 0.02;
  const floor = settings.floor ?? 0.7;
  const sides: Column[] = ['inner', 'outer'];
  for (const role of ['main', 'side'] as const) {
    const cols: Column[] = role === 'main' ? ['main'] : sides;
    const lines = cols.reduce((n, col) => n + (columns[col]?.breaks.length ?? -1) + 1, 0);
    const allowed = Math.max(1, Math.floor(lines * allow));
    const wrapping = () => {
      const n = cols.reduce((sum, col) => sum + wrappedLines(root, col).length, 0);
      trace.push([role, round(scale[role]), n]);
      return n;
    };
    if (wrapping() <= allowed) continue;
    // Some lines wrap at any size (our text has words the print's line does
    // not). Shrinking cannot help those, so they do not count against the fit.
    scale[role] = floor;
    root = draw();
    const target = wrapping() + allowed;
    let lo = floor;
    let hi = 1;
    for (let k = 0; k < 6; k++) {
      scale[role] = (lo + hi) / 2;
      root = draw();
      if (wrapping() > target) hi = scale[role];
      else lo = scale[role];
    }
    scale[role] = lo;
    root = draw();
  }

  const squeezed = squeezeLines(root, columns);
  for (const col of COLUMNS) {
    const column = columns[col];
    if (column && squeezed[col]) column.squeeze = squeezed[col];
  }
  // Some pages cannot hold the print's lines (a chapter opening whose large
  // first word we set differently): their columns would run over each other.
  if (overlappingLines(root, fontSize()) > 0) return null;

  const plan: PrintedPlan = {
    width: W,
    options: {
      ...base,
      fontSize: {
        main: round(settings.fontSize.main * scale.main),
        side: round(settings.fontSize.side * scale.side),
      },
    },
    spacers,
    totalHeight,
    columns,
    credit: settings.credit,
  };
  return {
    plan,
    wraps: {
      main: wrappedLines(root, 'main').length,
      inner: wrappedLines(root, 'inner').length,
      outer: wrappedLines(root, 'outer').length,
    },
    scale,
    trace,
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
