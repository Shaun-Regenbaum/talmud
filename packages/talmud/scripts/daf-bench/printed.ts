/**
 * Draws a daf from the printed page's own geometry (TorahLM's layout): every
 * section of every column at its printed position and width, every line
 * ending where the print ends it, with our own words.
 */

export interface PrintedLayout {
  heightOfWidth: number;
  placements: Record<string, [number, number]>;
  blocks: {
    linePitchOfWidth?: number;
    sections: {
      placement: string;
      top: number;
      bottom: number;
      lineCount?: number;
      lines: { text?: string }[];
    }[];
  }[];
}

/** Hebrew letters only: no vowels, cantillation or punctuation, as words. */
export function norm(text: string): string[] {
  const t = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[״]/g, '"')
    .replace(/[׳]/g, "'")
    .replace(/[^\u05d0-\u05ea\s"']/g, ' ');
  return t.split(/\s+/).filter((w) => /[\u05d0-\u05ea]/.test(w));
}

/** Longest common subsequence: for each word of a, its index in b, or -1. */
export function align(a: string[], b: string[]): number[] {
  const n = a.length;
  const m = b.length;
  const dp = new Uint16Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * (m + 1) + j] =
        a[i] === b[j]
          ? dp[(i + 1) * (m + 1) + j + 1] + 1
          : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
  const out = new Array<number>(n).fill(-1);
  let i = 0;
  let j = 0;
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

export interface Block {
  words: string[];
  lineOf: number[];
  sectionOfLine: number[];
  sections: PrintedLayout['blocks'][number]['sections'];
  pitch: number;
}

export function blocksOf(layout: PrintedLayout): Block[] {
  return layout.blocks.map((b) => {
    const words: string[] = [];
    const lineOf: number[] = [];
    const sectionOfLine: number[] = [];
    let line = 0;
    b.sections.forEach((s, si) => {
      for (const l of s.lines) {
        const ws = norm(l.text ?? '');
        if (!ws.length) continue;
        for (const w of ws) {
          words.push(w);
          lineOf.push(line);
        }
        sectionOfLine.push(si);
        line++;
      }
    });
    return {
      words,
      lineOf,
      sectionOfLine,
      sections: b.sections,
      pitch: b.linePitchOfWidth ?? 0.025,
    };
  });
}

type Col = 'main' | 'inner' | 'outer';

/** For each of our columns, the printed block sharing the most words with it. */
export function matchBlocks(texts: Record<Col, string>, blocks: Block[]) {
  const used = new Set<number>();
  const out: Partial<Record<Col, Block>> = {};
  for (const col of ['main', 'inner', 'outer'] as const) {
    const doc = new DOMParser().parseFromString(`<body>${texts[col]}</body>`, 'text/html');
    const ours = new Set(norm(doc.body.textContent ?? ''));
    let best = -1;
    let bestScore = 0;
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

/**
 * One column split into its printed sections: for each section, our HTML for
 * the words printed there, with a <br> after each printed line but the last.
 * Each word gets data-pl, its printed line.
 */
function sectionsOf(html: string, block: Block): { section: number; html: string }[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const spans = [...doc.body.querySelectorAll('.daf-word')];
  const ours = spans.map((s) => norm(s.textContent ?? '').join(' '));
  const map = align(ours, block.words);
  // A word that matched nothing takes the line of the word before it.
  const line: number[] = [];
  map.forEach((j, i) => {
    line.push(j >= 0 ? block.lineOf[j] : i > 0 ? line[i - 1] : 0);
  });
  spans.forEach((s, i) => s.setAttribute('data-pl', String(line[i])));
  for (let i = 0; i < spans.length - 1; i++) {
    const sameSection = block.sectionOfLine[line[i]] === block.sectionOfLine[line[i + 1]];
    if (line[i + 1] > line[i] && sameSection) {
      const br = doc.createElement('br');
      br.className = 'daf-pl';
      spans[i].after(br);
    }
  }
  const out: { section: number; html: string }[] = [];
  let start = 0;
  while (start < spans.length) {
    const section = block.sectionOfLine[line[start]];
    let end = start;
    while (end + 1 < spans.length && block.sectionOfLine[line[end + 1]] === section) end++;
    const range = doc.createRange();
    range.setStartBefore(start === 0 ? (doc.body.firstChild ?? spans[0]) : spans[start]);
    if (end + 1 < spans.length) range.setEndBefore(spans[end + 1]);
    else range.setEndAfter(doc.body.lastChild ?? spans[end]);
    const holder = doc.createElement('div');
    holder.append(range.cloneContents());
    out.push({ section, html: holder.innerHTML });
    start = end + 1;
  }
  return out;
}

/** The daf drawn from the printed geometry, `width` pixels wide. */
export function printedHtml(
  texts: Record<Col, string>,
  layout: PrintedLayout,
  width: number,
  fonts: { main: string; side: string },
): string {
  const height = layout.heightOfWidth * width;
  const blocks = matchBlocks(texts, blocksOf(layout));
  const parts: string[] = [];
  for (const col of ['outer', 'inner', 'main'] as const) {
    const block = blocks[col];
    if (!block) continue;
    for (const { section, html } of sectionsOf(texts[col], block)) {
      const s = block.sections[section];
      const place = layout.placements[s.placement] ?? [0, 1];
      const lines = Math.max(1, s.lineCount ?? s.lines.length);
      const pitch = ((s.bottom - s.top) * height) / lines;
      const font = col === 'main' ? fonts.main : fonts.side;
      // The tractate's opening word has its own small box: size it to the box.
      const incipit = col === 'main' && s.placement === 'C30' && lines === 1;
      const own = incipit ? ` data-size="${(0.62 * (s.bottom - s.top) * height).toFixed(1)}"` : '';
      parts.push(
        `<div class="daf-${col} daf-sec${incipit ? ' daf-incipit' : ''}"${own} data-sec="${section}" style="left:${(place[0] * width).toFixed(1)}px;top:${(s.top * height).toFixed(1)}px;width:${((place[1] - place[0]) * width).toFixed(1)}px;height:${((s.bottom - s.top) * height).toFixed(1)}px">` +
          `<div class="daf-text" style="line-height:${pitch.toFixed(2)}px;font-family:${font}"><span>${html}</span></div></div>`,
      );
    }
  }
  return `<div class="daf-root daf-printed" style="width:${width}px;height:${height.toFixed(1)}px">${parts.join('')}</div>`;
}

/** How many of a section's printed lines wrapped onto a second line. */
function wrapsIn(sec: Element): number {
  let wraps = 0;
  let lastTop = Number.NaN;
  let lastLine = -1;
  for (const w of sec.querySelectorAll('.daf-word')) {
    const r = w.getBoundingClientRect();
    if (r.width === 0) continue;
    const line = Number(w.getAttribute('data-pl') ?? -1);
    if (!Number.isNaN(lastTop) && Math.abs(r.top - lastTop) >= 4 && line === lastLine) wraps++;
    lastTop = r.top;
    lastLine = line;
  }
  return wraps;
}

/** Shrinks each section's type until none of its printed lines wraps (to 70%). */
export function fitSections(root: Element, base: { main: number; side: number }): number {
  let squeezed = 0;
  for (const sec of root.querySelectorAll<HTMLElement>('.daf-sec')) {
    const text = sec.querySelector<HTMLElement>('.daf-text');
    if (!text) continue;
    const own = Number(sec.getAttribute('data-size') ?? 0);
    const size = own || (sec.classList.contains('daf-main') ? base.main : base.side);
    let scale = 1;
    text.style.fontSize = `${size}px`;
    while (wrapsIn(sec) > 0 && scale > 0.7) {
      scale *= 0.97;
      text.style.fontSize = `${(size * scale).toFixed(2)}px`;
    }
    if (scale < 1) squeezed++;
  }
  return squeezed;
}
