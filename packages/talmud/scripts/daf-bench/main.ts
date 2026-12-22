/**
 * Lays out benchmark dafim with the reader's own code and reports which words
 * landed on which line of each column. run.mjs drives it; metrics.py compares
 * the lines with the printed page's (README.md).
 *
 *   layoutLines(pages, { measured: options })  today's engine, measuring the text
 *   layoutLines(pages, { print: settings })     the print plan (core/printed.ts),
 *                                               fitted here and drawn from the plan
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
import {
  applyPrintedLines,
  COLUMNS,
  type Column,
  type PrintedPage,
  printedOptions,
} from '../../src/lib/daf-render/core/printed';
import { fitPrinted, screenLines, wrappedLines } from '../../src/lib/daf-render/core/printed-fit';
import { iterAmudim } from '../../src/lib/sefref/amudim';

const fonts = [
  '15px "Mekorot Vilna"',
  '10.5px "Mekorot Rashi"',
  '700 15px "Mekorot Vilna"',
  '10.5px "Mekorot Vilna"',
];

interface Settings {
  measured?: PartialDafOptions;
  print?: { width: number; main: number; side: number; allow?: number; floor?: number };
}

declare global {
  interface Window {
    layoutLines: (
      pages: { tractate: string; page: string }[],
      settings: Settings,
    ) => Promise<unknown[]>;
  }
}

/** Each column's lines on screen, relative to the daf's top left. */
function lines(root: Element) {
  const box = root.getBoundingClientRect();
  const out: Record<string, unknown> = {};
  for (const col of COLUMNS)
    out[col] = screenLines(root, col).map((row) => ({
      top: Math.round(row.top - box.top),
      words: row.words,
      pl: [row.lines[0], row.lines.at(-1)],
    }));
  return out;
}

window.layoutLines = async (pages, settings) => {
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
      const texts = prepareDafTexts(d, first);
      const amud = page.endsWith('b') ? 'b' : 'a';
      if (settings.print) {
        const s = settings.print;
        const slug = `${tractate.replace(/ /g, '_')}-${page}`;
        const tlm = (await fetch(`/tlm/${slug}.json`).then((r) => r.json())) as {
          data: PrintedPage;
          attribution: { link: string };
        };
        const report = fitPrinted(host, tlm.data, texts, amud, {
          width: s.width,
          fontSize: { main: s.main, side: s.side },
          allow: s.allow,
          floor: s.floor,
          credit: { name: 'TorahApp', link: tlm.attribution.link },
        });
        if (!report) throw new Error('no print plan');
        // Draw from the saved plan alone, as the reader does.
        const plan = JSON.parse(JSON.stringify(report.plan)) as typeof report.plan;
        const drawn = {
          main: texts.main,
          inner: texts.inner,
          outer: texts.outer,
        };
        for (const col of COLUMNS) {
          const column = plan.columns[col];
          if (column) drawn[col] = applyPrintedLines(drawn[col], column);
        }
        host.innerHTML = dafHtml(
          { texts: drawn, spacers: plan.spacers, totalHeight: plan.totalHeight },
          resolveOptions(printedOptions(plan, s.width)),
          amud,
        );
        const root = host.querySelector('.daf-root') as Element;
        const wraps = Object.fromEntries(
          COLUMNS.map((col: Column) => [col, wrappedLines(root, col).length]),
        );
        out.push({
          tractate,
          page,
          scales: report.scale,
          trace: report.trace,
          fontSize: plan.options.fontSize,
          spacers: plan.spacers,
          squeezed: Object.fromEntries(
            COLUMNS.map((col) => [col, plan.columns[col]?.squeeze ?? {}]),
          ),
          wraps,
          ...lines(root),
        });
        continue;
      }
      const options = resolveOptions({ contentWidth: 520, mainWidth: 0.48, ...settings.measured });
      const r = layoutWithImages(texts, options, amud);
      host.innerHTML = dafHtml(
        { texts: r.texts, spacers: r.layout.spacers, totalHeight: r.layout.totalHeight },
        options,
        amud,
      );
      const root = host.querySelector('.daf-root') as Element;
      out.push({ tractate, page, spacers: r.layout.spacers, ...lines(root) });
    } catch (e) {
      out.push({ tractate, page, error: String((e as Error)?.message ?? e) });
    }
  }
  return out;
};
