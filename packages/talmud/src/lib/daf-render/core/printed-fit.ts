/**
 * Fits a page's print plan in a real browser (scripts/daf-shape and
 * scripts/daf-bench; the reader only draws saved plans). It picks the largest
 * type at which the printed lines fit our columns, then sets the few lines
 * that still wrap a little smaller, as a compositor squeezes a tight line.
 */
import { dafHtml } from './markup';
import { resolveOptions } from './options';
import {
  applyPrintedLines,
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

/** The page's printed-column shape as our columns, or null when the print cannot be matched. */
export function fitPrinted(
  host: HTMLElement,
  page: PrintedPage,
  texts: DafTexts,
  amud: Amud,
  settings: FitSettings,
): FitReport | null {
  // Diagrams are sized by measuring, so those pages keep the measured layout.
  if (COLUMNS.some((col) => texts[col].includes('<img'))) return null;
  const blocks = page.blocks.map(blockWords);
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
    columns[col] = { breaks: m.breaks };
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
  const draw = () => {
    const options = resolveOptions({
      contentWidth: W,
      ...base,
      fontSize: {
        main: settings.fontSize.main * scale.main,
        side: settings.fontSize.side * scale.side,
      },
    });
    const drawn = {
      main: columns.main ? applyPrintedLines(texts.main, columns.main) : texts.main,
      inner: columns.inner ? applyPrintedLines(texts.inner, columns.inner) : texts.inner,
      outer: columns.outer ? applyPrintedLines(texts.outer, columns.outer) : texts.outer,
    };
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

  // Lines that still wrap: set their words smaller, a step at a time. A line
  // that wraps even at the smallest step is left at full size.
  const setSize = (col: Column, line: number, size: number | undefined) => {
    for (const w of root.querySelectorAll<HTMLElement>(
      `.daf-${col} .daf-word[data-line="${line}"]`,
    ))
      w.style.fontSize = size ? `${size}em` : '';
  };
  for (const col of COLUMNS) {
    const column = columns[col];
    if (!column) continue;
    const squeeze: Record<number, number> = {};
    for (let step = 0; step < 6; step++) {
      const todo = wrappedLines(root, col).filter((line) => (squeeze[line] ?? 1) > 0.78);
      if (!todo.length) break;
      for (const line of todo) {
        squeeze[line] = round((squeeze[line] ?? 1) - 0.04);
        setSize(col, line, squeeze[line]);
      }
    }
    for (const line of wrappedLines(root, col)) {
      if (squeeze[line] === undefined) continue;
      delete squeeze[line];
      setSize(col, line, undefined);
    }
    if (Object.keys(squeeze).length) column.squeeze = squeeze;
  }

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

/** Our lines on screen: each a run of words sharing a top, with their data-line. */
export function screenLines(
  root: Element,
  col: Column,
): { top: number; lines: number[]; words: string[] }[] {
  const rows: { top: number; lines: number[]; words: string[] }[] = [];
  for (const w of root.querySelectorAll<HTMLElement>(`.daf-${col} .daf-text .daf-word`)) {
    const r = w.getBoundingClientRect();
    if (!r.width) continue;
    const line = Number(w.dataset.line ?? -1);
    const row = rows.find((x) => Math.abs(x.top - r.top) < 4);
    if (row) {
      row.lines.push(line);
      row.words.push(w.textContent ?? '');
    } else rows.push({ top: r.top, lines: [line], words: [w.textContent ?? ''] });
  }
  return rows.sort((a, b) => a.top - b.top);
}

/** The printed lines (by data-line) that our layout breaks onto a second line. */
export function wrappedLines(root: Element, col: Column): number[] {
  const rows = screenLines(root, col);
  const out = new Set<number>();
  for (let k = 1; k < rows.length; k++) {
    const first = rows[k].lines[0];
    if (first >= 0 && rows[k - 1].lines.includes(first)) out.add(first);
  }
  return [...out];
}
