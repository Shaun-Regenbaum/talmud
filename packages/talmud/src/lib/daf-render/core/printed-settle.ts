/**
 * Settles a saved print plan in the browser that will show it. A plan is
 * fitted once, in one browser, but each browser sets type a little
 * differently, and some of our lines hold more words than the print's. So
 * before a plan is used it is drawn off screen: lines that wrap are squeezed,
 * and a page whose columns still run over each other is not drawn from the
 * print at all.
 */
import { dafHtml } from './markup';
import { resolveOptions } from './options';
import {
  applyPrintedPlan,
  COLUMNS,
  type Column,
  type PrintedPlan,
  printedOptions,
  scaleSpacers,
} from './printed';
import type { Amud, DafTexts } from './types';

type Columns = PrintedPlan['columns'];

/** A tight line is set smaller, 0.04 at a time, until it is at or below this
 * share of the column's type (so 0.76 at the least). */
const MIN_SQUEEZE = 0.78;

/** One line on screen: a run of words side by side, with their data-line. */
export interface ScreenLine {
  top: number;
  middle: number;
  left: number;
  right: number;
  lines: number[];
  words: string[];
  /** The tractate's opening word, set large in a box of its own. */
  opening: boolean;
}

/** A column's lines on screen, top to bottom. */
export function screenLines(root: Element, col: Column): ScreenLine[] {
  const rows: ScreenLine[] = [];
  for (const w of root.querySelectorAll<HTMLElement>(`.daf-${col} .daf-text .daf-word`)) {
    const r = w.getBoundingClientRect();
    if (!r.width) continue;
    const line = Number(w.dataset.line ?? -1);
    const middle = (r.top + r.bottom) / 2;
    const row = rows.find((x) => Math.abs(x.middle - middle) < 4);
    if (row) {
      row.left = Math.min(row.left, r.left);
      row.right = Math.max(row.right, r.right);
      row.lines.push(line);
      row.words.push(w.textContent ?? '');
    } else
      rows.push({
        top: r.top,
        middle,
        left: r.left,
        right: r.right,
        lines: [line],
        words: [w.textContent ?? ''],
        opening: !!w.closest('.gdropcap'),
      });
  }
  return rows.sort((a, b) => a.middle - b.middle);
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

/**
 * Sets the words of lines that wrap smaller, a step at a time, as a compositor
 * squeezes a tight line. A line that wraps even at the smallest step goes back
 * to the size it had. Returns each column's squeezed lines.
 */
export function squeezeLines(
  root: Element,
  columns: Columns,
): Partial<Record<Column, Record<number, number>>> {
  const out: Partial<Record<Column, Record<number, number>>> = {};
  const setSize = (col: Column, line: number, size: number | undefined) => {
    for (const w of root.querySelectorAll<HTMLElement>(
      `.daf-${col} .daf-word[data-line="${line}"]`,
    ))
      w.style.fontSize = size ? `${size}em` : '';
  };
  for (const col of COLUMNS) {
    const column = columns[col];
    if (!column) continue;
    const before = column.squeeze ?? {};
    const squeeze: Record<number, number> = { ...before };
    let wrapped = wrappedLines(root, col);
    for (;;) {
      const todo = wrapped.filter((line) => (squeeze[line] ?? 1) > MIN_SQUEEZE);
      if (!todo.length) break;
      for (const line of todo) {
        squeeze[line] = Math.round(((squeeze[line] ?? 1) - 0.04) * 100) / 100;
        setSize(col, line, squeeze[line]);
      }
      wrapped = wrappedLines(root, col);
    }
    for (const line of wrapped) {
      if (before[line] === undefined) delete squeeze[line];
      else squeeze[line] = before[line];
      setSize(col, line, squeeze[line]);
    }
    if (Object.keys(squeeze).length) out[col] = squeeze;
  }
  return out;
}

/** How many times a line of one column is drawn over a line of another. */
export function overlappingLines(root: Element, fontSize: { main: number; side: number }): number {
  const rows = COLUMNS.map((col) => {
    // Letters fill about the middle 70% of the type's height.
    const reach = 0.35 * (col === 'main' ? fontSize.main : fontSize.side);
    return screenLines(root, col)
      .filter((row) => !row.opening)
      .map((row) => ({ ...row, reach }));
  });
  let count = 0;
  rows.forEach((column, i) => {
    for (const b of rows.slice(i + 1).flat())
      for (const a of column)
        if (
          Math.abs(a.middle - b.middle) < a.reach + b.reach &&
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3
        )
          count++;
  });
  return count;
}

const settled = new WeakMap<PrintedPlan, Map<number, Columns | null>>();

/**
 * The plan's columns as this browser can draw them at this width, or null when
 * the columns would run over each other. The answer is kept per plan and
 * width: marks added to the text later do not change its lines.
 */
export function settlePrinted(
  plan: PrintedPlan,
  texts: DafTexts,
  amud: Amud,
  width: number,
): Columns | null {
  const known = settled.get(plan) ?? new Map<number, Columns | null>();
  settled.set(plan, known);
  const before = known.get(width);
  if (before !== undefined) return before;
  const drawn = applyPrintedPlan(plan.columns, texts);
  if (!drawn) return null;

  const options = resolveOptions(printedOptions(plan, width));
  const factor = width / plan.width;
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;top:-99999px;left:0;width:${width}px;visibility:hidden`;
  host.innerHTML = dafHtml(
    {
      texts: drawn,
      spacers: scaleSpacers(plan.spacers, factor, plan.options.lineHeight.side),
      totalHeight: plan.totalHeight * factor,
    },
    options,
    amud,
  );
  document.body.appendChild(host);
  const squeezed = squeezeLines(host, plan.columns);
  const clean = overlappingLines(host, options.fontSize) === 0;
  host.remove();

  let columns: Columns | null = null;
  if (clean) {
    columns = {};
    for (const col of COLUMNS) {
      const column = plan.columns[col];
      if (column) columns[col] = { ...column, squeeze: squeezed[col] };
    }
  }
  known.set(width, columns);
  return columns;
}
