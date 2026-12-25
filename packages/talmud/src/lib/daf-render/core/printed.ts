/**
 * Pages laid out from the printed Vilna page.
 *
 * TorahLM's Daf Layout API (https://torahlm.org/daf/api) lists, for each
 * printed column, its lines and the stretches ("sections") they sit in: half
 * width at the top, narrow beside the Gemara, half or full width below it. We
 * keep our own text and our own float layout (the spacers in markup.ts), and
 * take three things from the print:
 *
 *   - where each printed line ends: a forced break after our matching word;
 *   - how many lines each stretch of a column holds, which sets the spacer
 *     heights (a stretch of n lines is n times the line spacing);
 *   - the print's line spacing.
 *
 * Everything here is plain data in, plain data out, except applyPrintedLines,
 * which edits HTML and needs a DOMParser (the browser, or the shape tool).
 */
import type { LayoutResult } from './layout';
import type { PartialDafOptions } from './options';
import type { PrintedSpacers } from './types';

export interface PrintedLine {
  text?: string;
}
export interface PrintedSection {
  placement: string;
  /** Fractions of the printed text frame's height. */
  top: number;
  bottom: number;
  lines: PrintedLine[];
}
export interface PrintedBlock {
  /** Line spacing as a fraction of the frame's width. */
  linePitchOfWidth?: number;
  sections: PrintedSection[];
}
/** The `data` of a TorahLM /json/daf/{tractate}/{amud} answer (the parts we read). */
export interface PrintedPage {
  heightOfWidth: number;
  /** Placement name to [left, right], as fractions of the frame's width. */
  placements: Record<string, [number, number]>;
  blocks: PrintedBlock[];
  layoutRevision?: string;
}

export type Column = 'main' | 'inner' | 'outer';
export const COLUMNS: readonly Column[] = ['main', 'inner', 'outer'];

/**
 * Words as compared with the print: Hebrew letters only, no vowels or
 * cantillation, the two geresh forms made plain. Punctuation, brackets and
 * numbers are dropped, so "גמ׳" and "גמ'" match.
 */
export function norm(text: string): string[] {
  const plain = text
    .normalize('NFD')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[״]/g, '"')
    .replace(/[׳]/g, "'")
    .replace(/[^\u05D0-\u05EA\s"']/g, ' ');
  return plain.split(/\s+/).filter((w) => /[\u05D0-\u05EA]/.test(w));
}

/**
 * Matches two word lists in order (longest common subsequence). Returns, for
 * each word of `a`, the index of its match in `b`, or -1.
 */
export function align(a: string[], b: string[]): number[] {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const dp = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * width + j] =
        a[i] === b[j]
          ? dp[(i + 1) * width + j + 1] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
  const out = new Array<number>(n).fill(-1);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out[i] = j;
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) i++;
    else j++;
  }
  return out;
}

/** A printed block's words in order, each with its printed line. Lines with no words are skipped. */
export interface BlockWords {
  words: string[];
  lineOf: number[];
  /** Printed lines (as in lineOf) set well short of their stretch's width. */
  short: Set<number>;
  /** The catchword: the next page's first word, alone on the block's last line. */
  catchword?: number;
}

/**
 * A printed line holding less than this share of the letters its stretch's
 * lines usually hold is set short: the end of a chapter, or a column's last
 * line. The print centers such a line rather than stretching its words.
 */
const SHORT_LINE = 0.4;

export function blockWords(
  block: PrintedBlock,
  placements?: PrintedPage['placements'],
): BlockWords {
  const words: string[] = [];
  const lineOf: number[] = [];
  const sizes: { letters: number; width: number }[] = [];
  let line = 0;
  let lastSectionLines = 0;
  for (const section of block.sections) {
    lastSectionLines = 0;
    const p = placements?.[section.placement];
    const width = p ? p[1] - p[0] : 1;
    for (const l of section.lines) {
      const ws = norm(l.text ?? '');
      if (!ws.length) continue;
      for (const w of ws) {
        words.push(w);
        lineOf.push(line);
      }
      sizes.push({ letters: ws.join(' ').length, width });
      lastSectionLines++;
      line++;
    }
  }
  // A usual line: the middle one, or in a block of a few lines the fullest.
  const perWidth = sizes.map((s) => s.letters / s.width).sort((a, b) => a - b);
  const usual =
    perWidth.length >= 4 ? perWidth[Math.floor(perWidth.length / 2)] : (perWidth.at(-1) ?? 0);
  const short = new Set<number>();
  sizes.forEach((s, k) => {
    if (s.letters < SHORT_LINE * usual * s.width) short.add(k);
  });
  const last = sizes.length - 1;
  const catchword = lastSectionLines === 1 && short.has(last) ? last : undefined;
  return { words, lineOf, short, ...(catchword === undefined ? {} : { catchword }) };
}

/** How alike two word lists are, ignoring order: 1 when they hold the same words. */
function likeness(a: string[], b: string[]): number {
  const count = new Map<string, number>();
  for (const w of a) count.set(w, (count.get(w) ?? 0) + 1);
  let common = 0;
  for (const w of b) {
    const n = count.get(w) ?? 0;
    if (n > 0) {
      common++;
      count.set(w, n - 1);
    }
  }
  return a.length + b.length ? (2 * common) / (a.length + b.length) : 0;
}

/**
 * Which printed block holds each of our columns. Tries every pairing and keeps
 * the one whose columns best resemble their blocks. (Counting shared words
 * alone hands the Gemara to a long Rashi block, since Rashi quotes it.) A
 * column with no block that resembles it is left out.
 */
export function matchColumns(
  ours: Record<Column, string[]>,
  blocks: BlockWords[],
): Partial<Record<Column, number>> {
  const score = COLUMNS.map((col) => blocks.map((b) => likeness(ours[col], b.words)));
  let best: number[] = [];
  let bestTotal = -1;
  const pick = (c: number, chosen: number[]) => {
    if (c === COLUMNS.length) {
      const total = chosen.reduce((sum, b, k) => sum + (b >= 0 ? score[k][b] : 0), 0);
      if (total > bestTotal) {
        bestTotal = total;
        best = [...chosen];
      }
      return;
    }
    pick(c + 1, [...chosen, -1]);
    blocks.forEach((_, b) => {
      if (!chosen.includes(b) && score[c][b] > 0.3) pick(c + 1, [...chosen, b]);
    });
  };
  pick(0, []);
  const out: Partial<Record<Column, number>> = {};
  COLUMNS.forEach((col, c) => {
    if (best[c] >= 0) out[col] = best[c];
  });
  return out;
}

/** Where the printed lines end in one of our columns, and how closely our words follow the print's. */
export interface ColumnMatch {
  /** Indices of our words after which a printed line ends. */
  breaks: number[];
  /** Share of our words found, in order, in the print. */
  oursFound: number;
  /** Share of the print's words found, in order, in ours. */
  printFound: number;
  /** Our lines (0 = first) whose printed line is set short. */
  short: number[];
  /** Our line holding the catchword, if it is on a line of its own. */
  catchword?: number;
}

/**
 * Matches one of our columns to its printed block. A printed line ends after
 * the last of our words matched into it; words the print does not have stay
 * with the words around them.
 */
export function matchColumn(ours: string[], block: BlockWords): ColumnMatch {
  const match = align(ours, block.words);
  const lineOf = match.map((j) => (j < 0 ? -1 : block.lineOf[j]));
  const breaks: number[] = [];
  for (let i = 0; i < ours.length - 1; i++) {
    if (lineOf[i] < 0) continue;
    let k = i + 1;
    while (k < ours.length && lineOf[k] < 0) k++;
    if (k < ours.length && lineOf[k] > lineOf[i]) breaks.push(i);
  }
  // Our line k is short when the printed line its first matched word is on is.
  const short: number[] = [];
  let catchword: number | undefined;
  const ends = new Set(breaks);
  let line = 0;
  let seen = false;
  for (let i = 0; i < ours.length; i++) {
    if (!seen && lineOf[i] >= 0) {
      if (block.catchword === lineOf[i]) catchword = line;
      else if (block.short.has(lineOf[i])) short.push(line);
      seen = true;
    }
    if (ends.has(i)) {
      line++;
      seen = false;
    }
  }
  const found = match.filter((j) => j >= 0).length;
  const words = ours.filter((w) => w).length;
  return {
    breaks,
    oursFound: words ? found / words : 0,
    printFound: block.words.length ? found / block.words.length : 0,
    short,
    ...(catchword === undefined ? {} : { catchword }),
  };
}

/** A size in whole 64ths of a pixel, the unit browsers lay out in. */
const px64 = (n: number) => Math.round(n * 64) / 64;

const widthOf = (page: PrintedPage, placement: string) => {
  const p = page.placements[placement];
  return p ? p[1] - p[0] : 1;
};
const isHalf = (w: number) => Math.abs(w - 0.49) < 0.06;
const isNarrow = (w: number) => w < 0.35;
const isWide = (w: number) => Math.abs(w - 0.7) < 0.06;

/** One printed commentary block, reduced to the stretches our spacers draw. */
interface SideStretches {
  /** Lines in the top band (half width, or full width when the other commentary has none). */
  startLines: number;
  /** Lines beside the Gemara. */
  narrowLines: number;
  /** Where the narrow stretch ends, as a fraction of the frame height. */
  narrowBottom: number;
  /** Where the commentary resumes after a full-width pause, if it pauses. */
  resumeTop?: number;
  /** Lines below the narrow stretch that are half (or 70%) wide. */
  endLines: number;
  endWide: boolean;
}

function sideStretches(
  page: PrintedPage,
  block: PrintedBlock,
  gemaraTop: number,
  pitchOfHeight: number,
): SideStretches {
  const sections = block.sections.filter((s) => s.lines.length > 0);
  const w = (i: number) => widthOf(page, sections[i].placement);
  let i = 0;
  let startLines = 0;
  // The top band sits above the Gemara.
  while (i < sections.length && !isNarrow(w(i)) && sections[i].bottom <= gemaraTop + pitchOfHeight)
    startLines += sections[i++].lines.length;
  let narrowLines = 0;
  let narrowBottom = sections[i - 1]?.bottom ?? 0;
  while (i < sections.length && isNarrow(w(i))) {
    // A one-line section closing the block is its catchword, set below the column.
    const catchword = sections[i].lines.length === 1 && i === sections.length - 1;
    if (!catchword) {
      narrowLines += sections[i].lines.length;
      narrowBottom = sections[i].bottom;
    }
    i++;
  }
  let resumeTop: number | undefined;
  if (i < sections.length && narrowLines && sections[i].top - narrowBottom > pitchOfHeight)
    resumeTop = sections[i].top;
  let endLines = 0;
  let endWide = false;
  while (i < sections.length && (isHalf(w(i)) || isWide(w(i)))) {
    if (isWide(w(i))) endWide = true;
    endLines += sections[i++].lines.length;
  }
  return { startLines, narrowLines, narrowBottom, resumeTop, endLines, endWide };
}

/** Line spacing, font sizes and spacers for a page laid out from the print, at one width. */
export interface PrintedSpacing {
  /** Line spacing in px: the print's, scaled to the width. */
  lineHeight: { main: number; side: number };
  spacers: LayoutResult['spacers'];
  totalHeight: number;
}

/**
 * The spacers for a printed page, in px at `width`. Each stretch is its count
 * of printed lines times our line spacing, so every line lands in the stretch
 * the print puts it in. Only where the Gemara starts, and where a commentary
 * resumes below a full-width Gemara, come from measured positions.
 */
export function printedSpacing(
  page: PrintedPage,
  blocks: Partial<Record<Column, PrintedBlock>>,
  width: number,
): PrintedSpacing {
  const height = page.heightOfWidth * width;
  const sidePitchOfWidth =
    blocks.inner?.linePitchOfWidth ?? blocks.outer?.linePitchOfWidth ?? 0.0245;
  // Whole 64ths of a pixel, the browser's own layout unit, so line after line
  // lands exactly where the spacers expect it.
  const lineHeight = {
    main: px64((blocks.main?.linePitchOfWidth ?? 0.0273) * width),
    side: px64(sidePitchOfWidth * width),
  };
  const pitchOfHeight = lineHeight.side / height;

  // The Gemara: an optional opening word in its own box (a tractate's first
  // page), then the body.
  const mainSections = (blocks.main?.sections ?? []).filter((s) => s.lines.length > 0);
  const first = mainSections[0];
  const opening =
    first && first.lines.length === 1 && widthOf(page, first.placement) < 0.35 ? first : null;
  const body = opening ? mainSections[1] : first;
  const gemaraTop = body?.top ?? 0;

  const inner = blocks.inner ? sideStretches(page, blocks.inner, gemaraTop, pitchOfHeight) : null;
  const outer = blocks.outer ? sideStretches(page, blocks.outer, gemaraTop, pitchOfHeight) : null;
  // A stretch ends exactly where the next line starts. (A line is set as
  // narrow as any stretch it overlaps, even by a fraction of a pixel.)
  const stretch = (lines: number) => lines * lineHeight.side;
  const start = stretch(Math.max(inner?.startLines ?? 0, outer?.startLines ?? 0));
  // A commentary with no top band starts below it: our exception layouts.
  const exception: 0 | 1 | 2 =
    inner && outer && !inner.startLines && outer.startLines
      ? 1
      : inner && outer && inner.startLines && !outer.startLines
        ? 2
        : !inner && outer
          ? 1
          : inner && !outer
            ? 2
            : 0;

  // The body starts on a commentary line, as in print.
  const bodyTop = body
    ? Math.round((body.top * height) / lineHeight.side) * lineHeight.side
    : start;
  const mainStart = opening ? opening.top * height : bodyTop;
  const narrow = (s: SideStretches | null) => stretch(s?.narrowLines ?? 0);
  const gap = (s: SideStretches | null) =>
    s?.resumeTop !== undefined
      ? Math.max(0, s.resumeTop * height - (start + narrow(s)))
      : undefined;

  const spacers: LayoutResult['spacers'] & PrintedSpacers = {
    start,
    inner: narrow(inner),
    outer: narrow(outer),
    innerEnd: stretch(inner?.endLines ?? 0),
    outerEnd: stretch(outer?.endLines ?? 0),
    end: 0,
    layoutCase: 'stairs',
    exception,
    mainStart,
    // The Gemara stays narrow down to where each commentary's narrow stretch ends.
    mainInner: Math.max(0, start + narrow(inner) - mainStart),
    mainOuter: Math.max(0, start + narrow(outer) - mainStart),
    innerGap: gap(inner),
    outerGap: gap(outer),
    innerEndWide: inner?.endWide || undefined,
    outerEndWide: outer?.endWide || undefined,
    incipit: opening ? Math.max(0, bodyTop - mainStart) : undefined,
  };
  return { lineHeight, spacers, totalHeight: height };
}

/**
 * The spacers at another width. Heights that are whole lines stay whole lines
 * of the new line spacing, so lines still meet the stretch ends exactly;
 * other heights grow or shrink with the page.
 */
export function scaleSpacers(
  spacers: LayoutResult['spacers'],
  factor: number,
  sideLineHeight: number,
): LayoutResult['spacers'] {
  if (factor === 1) return spacers;
  const newLine = px64(sideLineHeight * factor);
  const out: Record<string, unknown> = { ...spacers };
  for (const [key, value] of Object.entries(spacers)) {
    if (typeof value !== 'number' || key === 'exception') continue;
    const lines = value / sideLineHeight;
    out[key] =
      Math.abs(lines - Math.round(lines)) < 0.001 ? Math.round(lines) * newLine : value * factor;
  }
  return out as unknown as LayoutResult['spacers'];
}

/**
 * The spacers as drawn. A stretch of n lines is exactly n lines tall, and
 * browsers round line heights differently (Firefox to 60ths of a pixel, the
 * others to 64ths), so a line could overlap the next stretch by a hair and be
 * set at its width. Each step therefore moves an eighth of a line: later where
 * a column narrows or pauses, earlier where it widens.
 */
export function drawnSpacers(
  s: LayoutResult['spacers'],
  sideLineHeight: number,
): LayoutResult['spacers'] {
  const slack = sideLineHeight / 8;
  const start = s.start > 0 ? s.start + slack : s.start;
  const late = start - s.start;
  const column = (narrow: number, gap: number | undefined, end: number) => {
    // The pause starts late, below the last narrow line, and ends where it
    // did; a stretch after it starts there.
    if (gap)
      return {
        narrow: narrow + slack - late,
        gap: gap - slack,
        end: Math.max(0, end - slack),
      };
    const early = late + slack;
    if (narrow > 0) return { narrow: Math.max(0, narrow - early), gap, end };
    return { narrow, gap, end: Math.max(0, end - early) };
  };
  const inner = column(s.inner, s.innerGap, s.innerEnd);
  const outer = column(s.outer, s.outerGap, s.outerEnd);
  return {
    ...s,
    start,
    inner: inner.narrow,
    outer: outer.narrow,
    innerGap: inner.gap,
    outerGap: outer.gap,
    innerEnd: inner.end,
    outerEnd: outer.end,
  };
}

/** One column's printed lines, as saved: where they end, and which are set smaller to fit. */
export interface PrintedColumn {
  /** How many words (.daf-word) the column had when fitted. */
  words: number;
  /** Indices of our words (.daf-word, in order) after which a printed line ends. */
  breaks: number[];
  /** Line index (0 = first) to font scale, for lines squeezed to fit. */
  squeeze?: Record<number, number>;
  /** Lines (0 = first) the print sets short and centered. Gemara only: in a
   * commentary the line's own block would split a comment in two. */
  short?: number[];
  /** The line holding only the catchword, set at the line's end as in print. */
  catchword?: number;
}

/**
 * Our column's HTML with the printed lines applied: a <br class="daf-pl">
 * after each word that ends a printed line, each word tagged data-line with
 * its line, and squeezed lines' words set smaller. Null when the column no
 * longer has the words it was fitted with. Needs DOMParser.
 */
export function applyPrintedLines(html: string, column: PrintedColumn): string | null {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const words = doc.body.querySelectorAll<HTMLElement>('.daf-word');
  if (words.length !== column.words) return null;
  const breaks = new Set(column.breaks);
  let line = 0;
  words.forEach((word, i) => {
    word.setAttribute('data-line', String(line));
    const scale = column.squeeze?.[line];
    if (scale) word.style.fontSize = `${scale}em`;
    if (breaks.has(i) && i < words.length - 1) {
      const br = doc.createElement('br');
      br.className = 'daf-pl';
      word.parentNode?.insertBefore(br, word.nextSibling);
      line++;
    }
  });
  // A short line goes in a block of its own, so it can be centered while the
  // lines around it stay justified (text-align-last is set per block). The
  // block sits in the same flow, so the floats shape it like any other line.
  const own = [
    ...(column.short ?? []),
    ...(column.catchword === undefined ? [] : [column.catchword]),
  ];
  if (own.length) {
    const brs = [...doc.body.querySelectorAll('br.daf-pl')];
    for (const k of own.sort((a, b) => b - a)) {
      if (k > brs.length) continue;
      const range = doc.createRange();
      if (k === 0) range.setStart(doc.body, 0);
      else range.setStartAfter(brs[k - 1]);
      if (k < brs.length) range.setEndAfter(brs[k]);
      else range.setEnd(doc.body, doc.body.childNodes.length);
      const content = range.extractContents();
      content.querySelector('br.daf-pl')?.remove();
      const block = doc.createElement('div');
      block.className = k === column.catchword ? 'daf-pl-short daf-pl-catchword' : 'daf-pl-short';
      block.appendChild(content);
      range.insertNode(block);
      // Taking the opening word out splits its box in two. The half left
      // behind holds no words but would still be drawn at full height.
      const rest = block.nextElementSibling;
      if (rest?.matches('.gdropcap:not(.daf-word)') && !rest.querySelector('.daf-word'))
        rest.replaceWith(...rest.childNodes);
    }
  }
  return doc.body.innerHTML;
}

/** The words of a column's HTML as compared with the print, one entry per .daf-word. Needs DOMParser. */
export function columnWords(html: string): string[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return [...doc.body.querySelectorAll('.daf-word')].map((w) =>
    norm(w.textContent ?? '').join(' '),
  );
}

/** A page's layout from the print, as the shape tool saves it, at `width`. */
export interface PrintedPlan {
  width: number;
  /** The options the plan was fitted with, in px at `width`. */
  options: {
    mainWidth: number;
    halfway: number;
    padding: { vertical: number; horizontal: number };
    fontSize: { main: number; side: number };
    lineHeight: { main: number; side: number };
  };
  spacers: LayoutResult['spacers'];
  totalHeight: number;
  columns: Partial<Record<Column, PrintedColumn>>;
  /** The layout's source (credited on the About page). */
  credit: { name: string; link: string };
}

/** The plan's options at another width: every size in px grows or shrinks with the page. */
export function printedOptions(plan: PrintedPlan, contentWidth: number): PartialDafOptions {
  const f = contentWidth / plan.width;
  const o = plan.options;
  return {
    contentWidth,
    mainWidth: o.mainWidth,
    halfway: o.halfway,
    padding: { vertical: o.padding.vertical * f, horizontal: o.padding.horizontal * f },
    fontSize: { main: o.fontSize.main * f, side: o.fontSize.side * f },
    lineHeight: { main: px64(o.lineHeight.main * f), side: px64(o.lineHeight.side * f) },
  };
}

/**
 * All three columns with their printed lines applied, or null when any column
 * no longer has the words the plan was fitted with (the text changed since).
 */
export function applyPrintedPlan(
  columns: PrintedPlan['columns'],
  texts: { main: string; inner: string; outer: string },
): { main: string; inner: string; outer: string } | null {
  const out = { ...texts };
  for (const col of COLUMNS) {
    const column = columns[col];
    if (!column) continue;
    const html = applyPrintedLines(texts[col], column);
    if (html === null) return null;
    out[col] = html;
  }
  return out;
}
