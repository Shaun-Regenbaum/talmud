/**
 * Lays out a daf with the reader's own engine, then reports which words
 * landed on which line of each column. bench.mjs drives it and compares the
 * lines with the printed page's (README.md). Layout options can be varied to
 * test changes to the engine without rebuilding.
 */
import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/talmud.css';
import '@corpus/ui/components.css';
import '../../src/lib/daf-render/styles.css';
import type { ReaderDaf } from '../../src/client/dafCommentary';
import { prepareDafTexts } from '../../src/client/prepareDaf';
import { layoutWithImages } from '../../src/lib/daf-render/core/layout-images';
import { dafHtml } from '../../src/lib/daf-render/core/markup';
import { type PartialDafOptions, resolveOptions } from '../../src/lib/daf-render/core/options';
import { iterAmudim } from '../../src/lib/sefref/amudim';
import { spacersFromPrint } from './flow';
import { blocksOf, fitSections, matchBlocks as matchPrinted, printedHtml } from './printed';

const fonts = [
  '15px "Mekorot Vilna"',
  '10.5px "Mekorot Rashi"',
  '700 15px "Mekorot Vilna"',
  '10.5px "Mekorot Vilna"',
];

interface Line {
  top: number;
  left: number;
  right: number;
  words: string[];
  /** Printed line of the first and last word, when known (-1 when not). */
  pl: [number, number];
}

/** Words of one column, grouped into lines by their top edge. */
function columnLines(root: Element, col: 'main' | 'inner' | 'outer'): Line[] {
  const box = root.getBoundingClientRect();
  const lines: Line[] = [];
  for (const w of root.querySelectorAll(`.daf-${col} .daf-text .daf-word`)) {
    const r = w.getBoundingClientRect();
    if (r.width === 0) continue;
    const top = r.top - box.top;
    const last = lines.at(-1);
    const pl = Number(w.getAttribute('data-pl') ?? -1);
    if (last && Math.abs(top - last.top) < 4) {
      last.left = Math.min(last.left, r.left - box.left);
      last.right = Math.max(last.right, r.right - box.left);
      last.words.push(w.textContent ?? '');
      if (pl >= 0) last.pl = [last.pl[0] >= 0 ? last.pl[0] : pl, pl];
    } else {
      lines.push({
        top,
        left: r.left - box.left,
        right: r.right - box.left,
        words: [w.textContent ?? ''],
        pl: [pl, pl],
      });
    }
  }
  return lines.map((l) => ({
    ...l,
    top: Math.round(l.top),
    left: Math.round(l.left),
    right: Math.round(l.right),
  }));
}

/** Hebrew letters only: no vowels, cantillation or punctuation, as words. */
function norm(text: string): string[] {
  const t = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[״]/g, '"')
    .replace(/[׳]/g, "'")
    .replace(/[^\u05d0-\u05ea\s"']/g, ' ');
  return t.split(/\s+/).filter((w) => /[\u05d0-\u05ea]/.test(w));
}

/** Longest common subsequence of two word lists: index in b for each word of a, or -1. */
function align(a: string[], b: string[]): number[] {
  const n = a.length,
    m = b.length;
  const dp = new Uint16Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * (m + 1) + j] =
        a[i] === b[j]
          ? dp[(i + 1) * (m + 1) + j + 1] + 1
          : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
  const out = new Array<number>(n).fill(-1);
  let i = 0,
    j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out[i] = j;
      i++;
      j++;
    } else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) i++;
    else j++;
  }
  return out;
}

interface PrintedBlock {
  words: string[];
  lineOf: number[];
}

/** The printed page's columns as word lists, each word with its printed line. */
function printedBlocks(layout: {
  blocks: { sections: { lines: { text?: string }[] }[] }[];
}): PrintedBlock[] {
  return layout.blocks.map((b) => {
    const words: string[] = [];
    const lineOf: number[] = [];
    let line = 0;
    for (const s of b.sections)
      for (const l of s.lines) {
        const ws = norm(l.text ?? '');
        if (!ws.length) continue;
        for (const w of ws) {
          words.push(w);
          lineOf.push(line);
        }
        line++;
      }
    return { words, lineOf };
  });
}

/**
 * Puts a line break after each of our words that ends a printed line. Our
 * words are matched to the printed words in order; a printed line ends after
 * the last of our words matched into it.
 */
function withPrintedBreaks(html: string, block: PrintedBlock): { html: string; breaks: number } {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const spans = [...doc.body.querySelectorAll('.daf-word')];
  const ours = spans.map((s) => norm(s.textContent ?? '').join(' '));
  const map = align(ours, block.words);
  const lineOfOurs = map.map((j) => (j < 0 ? -1 : block.lineOf[j]));
  let breaks = 0;
  spans.forEach((span, i) => span.setAttribute('data-pl', String(lineOfOurs[i])));
  for (let i = 0; i < spans.length - 1; i++) {
    if (lineOfOurs[i] < 0) continue;
    let k = i + 1;
    while (k < spans.length && lineOfOurs[k] < 0) k++;
    if (k < spans.length && lineOfOurs[k] > lineOfOurs[i]) {
      spans[i].after(doc.createElement('br'));
      (spans[i].nextSibling as Element).className = 'daf-pl';
      breaks++;
    }
  }
  return { html: doc.body.innerHTML, breaks };
}

/** For each of our columns, the printed block sharing the most words with it. */
function matchBlocks(
  texts: { main: string; inner: string; outer: string },
  blocks: PrintedBlock[],
) {
  const used = new Set<number>();
  const out: Partial<Record<'main' | 'inner' | 'outer', PrintedBlock>> = {};
  for (const col of ['main', 'inner', 'outer'] as const) {
    const doc = new DOMParser().parseFromString(`<body>${texts[col]}</body>`, 'text/html');
    const ours = new Set(norm(doc.body.textContent ?? ''));
    let best = -1,
      bestScore = 0;
    blocks.forEach((b, i) => {
      if (used.has(i)) return;
      const score = b.words.filter((w) => ours.has(w)).length;
      if (score > bestScore) {
        best = i;
        bestScore = score;
      }
    });
    if (best >= 0 && bestScore > 20) {
      used.add(best);
      out[col] = blocks[best];
    }
  }
  return out;
}

declare global {
  interface Window {
    layoutLines: (
      pages: { tractate: string; page: string }[],
      options?: PartialDafOptions & {
        printed?: boolean;
        fit?: boolean;
        geometry?: { width: number; main: number; side: number };
      },
    ) => Promise<unknown[]>;
  }
}

window.layoutLines = async (pages, overrides = {}) => {
  await Promise.all(fonts.map((f) => document.fonts.load(f)));
  await document.fonts.ready;
  const host = document.getElementById('host') as HTMLElement;
  const out: unknown[] = [];
  for (const { tractate, page } of pages) {
    try {
      const res = await fetch(`/api/daf/${encodeURIComponent(tractate)}/${page}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = (await res.json()) as ReaderDaf;
      const first = [...iterAmudim(tractate)][0] === page;
      const prepared = prepareDafTexts(d, first);
      const geometry = (overrides as { geometry?: { width: number; main: number; side: number } })
        .geometry;
      const flow = (overrides as { flow?: { width: number; main: number; side: number } }).flow;
      if (flow) {
        const slug = `${tractate.replace(/ /g, '_')}-${page}`;
        const tlm = (await fetch(`/tlm/${slug}.json`).then((r) => r.json())).data;
        const W = flow.width;
        const blocks = matchPrinted(prepared, blocksOf(tlm));
        const texts = { main: prepared.main, inner: prepared.inner, outer: prepared.outer };
        const breaksN: Record<string, number> = {};
        for (const col of ['main', 'inner', 'outer'] as const) {
          const b = blocks[col];
          if (!b) continue;
          const r = withPrintedBreaks(texts[col], b);
          texts[col] = r.html;
          breaksN[col] = r.breaks;
        }
        const pitchMain = (tlm.blocks[0]?.linePitchOfWidth ?? 0.0273) * W;
        const pitchSide = (tlm.blocks[1]?.linePitchOfWidth ?? 0.0245) * W;
        const sp = spacersFromPrint(
          tlm,
          { inner: blocks.inner, outer: blocks.outer },
          W,
          blocks.main,
          { main: pitchMain, side: pitchSide },
        );
        const { totalHeight, mainStart, mainInner, mainOuter, incipit, ...spacers } = sp;
        const amudF = page.endsWith('b') ? 'b' : 'a';
        const sizes = { main: flow.main, side: flow.side };
        const draw = () => {
          const o = resolveOptions({
            contentWidth: W,
            // The printed page's proportions: Gemara 40.4%, narrow commentary
            // 26.25%, half bands 48.5%, gutters 3.5% of the width.
            mainWidth: 0.475,
            halfway: 0.48,
            padding: { vertical: 0, horizontal: 0.0352 * W },
            fontSize: { main: sizes.main, side: sizes.side },
            lineHeight: { main: pitchMain, side: pitchSide },
          });
          host.innerHTML = dafHtml({ texts, spacers, totalHeight }, o, amudF);
          const rootEl = host.querySelector('.daf-root') as HTMLElement;
          // The Gemara's own start and narrow heights, read from the print.
          rootEl.style.setProperty('--daf-main-start', `${mainStart ?? spacers.start}px`);
          rootEl.style.setProperty('--daf-main-inner', `${mainInner ?? spacers.inner}px`);
          rootEl.style.setProperty('--daf-main-outer', `${mainOuter ?? spacers.outer}px`);
          rootEl.style.setProperty('--daf-incipit-h', `${incipit ?? 0}px`);
          return rootEl;
        };
        host.classList.add('printed');
        let root = draw();
        const wrapsOf = (col: 'main' | 'inner' | 'outer') => {
          const ls = columnLines(root, col);
          let n = 0;
          for (let k = 1; k < ls.length; k++)
            if (ls[k].pl[0] >= 0 && ls[k].pl[0] === ls[k - 1].pl[1]) n++;
          return n;
        };
        const scales = { main: 1, side: 1 };
        // The largest type for each column at which nearly every printed line
        // fits: a line or two that still splits is a word-matching slip, not
        // a sign the type is too big. Binary search between 70% and 100%.
        for (const role of ['main', 'side'] as const) {
          const spills = () =>
            role === 'main' ? wrapsOf('main') : wrapsOf('inner') + wrapsOf('outer');
          const printedLines =
            role === 'main'
              ? (breaksN.main ?? 0) + 1
              : (breaksN.inner ?? 0) + (breaksN.outer ?? 0) + 2;
          const allowed = Math.max(1, Math.floor(printedLines * 0.02));
          const base = sizes[role];
          const setScale = (x: number) => {
            scales[role] = x;
            sizes[role] = base * x;
            root = draw();
          };
          setScale(1);
          if (spills() > allowed) {
            let lo = 0.7;
            let hi = 1;
            for (let k = 0; k < 6; k++) {
              const mid = (lo + hi) / 2;
              setScale(mid);
              if (spills() > allowed) hi = mid;
              else lo = mid;
            }
            setScale(lo);
          }
        }
        out.push({
          tractate,
          page,
          scales,
          spacers,
          wraps: { main: wrapsOf('main'), inner: wrapsOf('inner'), outer: wrapsOf('outer') },
          main: columnLines(root, 'main'),
          inner: columnLines(root, 'inner'),
          outer: columnLines(root, 'outer'),
        });
        continue;
      }
      if (geometry) {
        const slug = `${tractate.replace(/ /g, '_')}-${page}`;
        const tlm = await fetch(`/tlm/${slug}.json`).then((r) => r.json());
        host.innerHTML = printedHtml(prepared, tlm.data, geometry.width, {
          main: '"Mekorot Vilna"',
          side: '"Mekorot Rashi"',
        });
        const root = host.querySelector('.daf-root') as Element;
        const squeezed = fitSections(root, { main: geometry.main, side: geometry.side });
        const lines = (col: 'main' | 'inner' | 'outer') => columnLines(root, col);
        const wraps = (col: 'main' | 'inner' | 'outer') => {
          const ls = lines(col);
          let n = 0;
          for (let k = 1; k < ls.length; k++)
            if (ls[k].pl[0] >= 0 && ls[k].pl[0] === ls[k - 1].pl[1]) n++;
          return n;
        };
        out.push({
          tractate,
          page,
          squeezed,
          wraps: { main: wraps('main'), inner: wraps('inner'), outer: wraps('outer') },
          main: lines('main'),
          inner: lines('inner'),
          outer: lines('outer'),
        });
        continue;
      }
      const {
        printed,
        fit: _fit,
        geometry: _g,
        flow: _flow,
        ...rest
      } = overrides as PartialDafOptions & {
        printed?: boolean;
        fit?: boolean;
        geometry?: unknown;
        flow?: unknown;
      };
      const options = resolveOptions({ contentWidth: 520, mainWidth: 0.48, ...rest });
      const breaks: Record<string, number> = {};
      if (printed) {
        const slug = `${tractate.replace(/ /g, '_')}-${page}`;
        const tlm = await fetch(`/tlm/${slug}.json`).then((r) => r.json());
        const blocks = printedBlocks(tlm.data);
        const matched = matchBlocks(prepared, blocks);
        for (const col of ['main', 'inner', 'outer'] as const) {
          const b = matched[col];
          if (!b) continue;
          const r = withPrintedBreaks(prepared[col], b);
          prepared[col] = r.html;
          breaks[col] = r.breaks;
        }
        host.classList.add('printed');
      } else host.classList.remove('printed');
      const amud = page.endsWith('b') ? 'b' : 'a';
      const amudSide = amud;
      // Lay out, and with `fit`, shrink a column's type until no printed line
      // spills onto a second line (the rendered lines equal the printed ones).
      const run = (o: typeof options) => {
        const r = layoutWithImages(
          { main: prepared.main, inner: prepared.inner, outer: prepared.outer },
          o,
          amudSide,
        );
        host.innerHTML = dafHtml(
          { texts: r.texts, spacers: r.layout.spacers, totalHeight: r.layout.totalHeight },
          o,
          amudSide,
        );
        const root = host.querySelector('.daf-root') as Element;
        const spill = (col: 'main' | 'inner' | 'outer') => {
          const lines = columnLines(root, col);
          let wraps = 0;
          for (let k = 1; k < lines.length; k++)
            if (lines[k].pl[0] >= 0 && lines[k].pl[0] === lines[k - 1].pl[1]) wraps++;
          return wraps;
        };
        return { r, spill };
      };
      let current = run(options);
      const fit = (overrides as { fit?: boolean }).fit;
      const scales = { main: 1, side: 1 };
      if (printed && fit) {
        for (const role of ['main', 'side'] as const) {
          const spillsOf = (c: typeof current) =>
            role === 'main' ? c.spill('main') : c.spill('inner') + c.spill('outer');
          // Shrink in 3% steps until no printed line is split, down to 70%.
          while (spillsOf(current) > 0 && scales[role] * 0.97 >= 0.7) {
            options.fontSize = { ...options.fontSize, [role]: options.fontSize[role] * 0.97 };
            scales[role] *= 0.97;
            current = run(options);
          }
        }
        current = run(options);
      }
      const { texts, layout } = current.r;
      const root = host.querySelector('.daf-root') as Element;
      out.push({
        tractate,
        page,
        totalHeight: layout.totalHeight,
        spacers: layout.spacers,
        breaks,
        scales,
        wraps: {
          main: current.spill('main'),
          inner: current.spill('inner'),
          outer: current.spill('outer'),
        },
        main: columnLines(root, 'main'),
        inner: columnLines(root, 'inner'),
        outer: columnLines(root, 'outer'),
      });
    } catch (e) {
      out.push({ tractate, page, error: String((e as Error)?.message ?? e) });
    }
  }
  return out;
};
