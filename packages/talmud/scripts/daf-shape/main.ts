/**
 * Measures each page's shape with the reader's own code, styles and fonts,
 * the way DafViewer does before drawing. measure.mjs loads this page in a
 * headless browser and calls window.measureDafShapes with a list of pages.
 * It only reads /api/daf, the daf text, so it cannot start note writing.
 *
 * When the printed page's layout is on hand (/print/, from fetch-print.mjs),
 * the page is fitted to it (core/printed-fit.ts) and the plan is saved with
 * the shape; the reader then draws the daf from the plan. Otherwise the shape
 * is measured as before.
 */
import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/talmud.css';
import '@corpus/ui/components.css';
import '../../src/lib/daf-render/styles.css';
import type { ReaderDaf } from '../../src/client/dafCommentary';
import { prepareDafTexts } from '../../src/client/prepareDaf';
import { layoutWithImages } from '../../src/lib/daf-render/core/layout-images';
import { dafHtml } from '../../src/lib/daf-render/core/markup';
import { resolveOptions } from '../../src/lib/daf-render/core/options';
import {
  applyPrintedPlan,
  type Column,
  type PrintedPage,
  type PrintedPlan,
  printedOptions,
  scaleSpacers,
} from '../../src/lib/daf-render/core/printed';
import { fitPrinted } from '../../src/lib/daf-render/core/printed-fit';
import {
  overlappingLines,
  settlePrinted,
  squeezeLines,
  wrappedLines,
} from '../../src/lib/daf-render/core/printed-settle';
import {
  DAF_SHAPE_MAIN_WIDTH,
  DAF_SHAPE_VERSION,
  DAF_SHAPE_WIDTH,
  dafTextFingerprint,
  type SavedDafShape,
} from '../../src/lib/daf-shape';
import { iterAmudim } from '../../src/lib/sefref/amudim';
import { TRACTATE_OPTIONS } from '../../src/lib/sefref/tractates';

const fonts = [
  '15px "Mekorot Vilna"',
  '10.5px "Mekorot Rashi"',
  '700 15px "Mekorot Vilna"',
  '10.5px "Mekorot Vilna"',
];

/**
 * The largest type a printed page is tried at, in px at DAF_SHAPE_WIDTH. The
 * fit shrinks it until the printed lines fit (scripts/daf-bench measured the
 * Gemara fitting at about 14px and Rashi and Tosafot at about 9px).
 */
const PRINT_FONT = { main: 14, side: 10.5 };

/** TorahLM's name for a tractate: "Bava Kamma" is bava_kamma. */
const printId = (tractate: string) => tractate.toLowerCase().replace(/ /g, '_');

interface PrintedAnswer {
  data: PrintedPage;
  attribution: { names?: string[]; link: string };
}

async function printedPage(tractate: string, page: string): Promise<PrintedAnswer | null> {
  const res = await fetch(`/print/${printId(tractate)}/${page}.json`);
  if (!res.ok) return null;
  try {
    return (await res.json()) as PrintedAnswer;
  } catch {
    return null;
  }
}

/** A box the size of the daf, off screen, for fitting pages in. */
function fitHost(): HTMLElement {
  let host = document.getElementById('fit-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'fit-host';
    host.style.cssText = `position:absolute;left:-10000px;top:0;width:${DAF_SHAPE_WIDTH}px`;
    document.body.append(host);
  }
  return host;
}

async function measureOne(
  tractate: string,
  page: string,
): Promise<SavedDafShape | { tractate: string; page: string; error: string }> {
  const res = await fetch(`/api/daf/${encodeURIComponent(tractate)}/${page}`);
  if (!res.ok) return { tractate, page, error: `HTTP ${res.status}` };
  const d = (await res.json()) as ReaderDaf;
  const first = [...iterAmudim(tractate)][0] === page;
  const prepared = prepareDafTexts(d, first);
  const options = resolveOptions({
    contentWidth: DAF_SHAPE_WIDTH,
    mainWidth: DAF_SHAPE_MAIN_WIDTH,
  });
  const amud = page.endsWith('b') ? 'b' : 'a';
  const base = {
    version: DAF_SHAPE_VERSION,
    tractate,
    page,
    width: DAF_SHAPE_WIDTH,
    fingerprint: await dafTextFingerprint(d),
    measuredAt: new Date().toISOString(),
  };
  const print = await printedPage(tractate, page);
  if (print) {
    const report = fitPrinted(fitHost(), print.data, prepared, amud, {
      width: DAF_SHAPE_WIDTH,
      fontSize: PRINT_FONT,
      credit: { name: print.attribution.names?.[0] ?? 'TorahApp', link: print.attribution.link },
    });
    const texts = report && applyPrintedPlan(report.plan.columns, prepared);
    if (report && texts) {
      const { plan } = report;
      return {
        ...base,
        shape: { texts, spacers: plan.spacers, totalHeight: plan.totalHeight },
        printed: plan,
      };
    }
  }
  const { texts, layout } = layoutWithImages(
    { main: prepared.main, inner: prepared.inner, outer: prepared.outer },
    options,
    amud,
  );
  return {
    ...base,
    shape: { texts, spacers: layout.spacers, totalHeight: layout.totalHeight },
  };
}

interface CheckedShape {
  tractate: string;
  page: string;
  /** Printed lines that wrap onto a second line, per column. */
  wraps: Record<Column, number[]>;
  /** Lines of two columns drawn over each other in the plan as saved. */
  before: number;
  /** The same once settled; the reader measures a page that still has any. */
  overlaps: number;
  /** Boxes drawn for a tractate's opening word; more than one is a fault. */
  openings: number;
}

/**
 * Draws a saved page as the reader does, in whatever browser this is, and
 * reports lines that wrap and columns that run over each other. A plan is
 * fitted in one browser, and each browser rounds line heights its own way.
 */
function checkOne(
  saved: Pick<SavedDafShape, 'tractate' | 'page' | 'shape' | 'printed'>,
  width: number,
): CheckedShape {
  const { tractate, page, printed: plan } = saved;
  if (!plan) throw new Error('not laid out from the print');
  const f = width / plan.width;
  const options = resolveOptions(printedOptions(plan, width));
  const host = fitHost();
  host.style.width = `${width}px`;
  host.innerHTML = dafHtml(
    {
      texts: saved.shape.texts,
      spacers: scaleSpacers(plan.spacers, f, plan.options.lineHeight.side),
      totalHeight: plan.totalHeight * f,
    },
    options,
    page.endsWith('b') ? 'b' : 'a',
  );
  const root = host.querySelector('.daf-root') as Element;
  for (const col of ['main', 'inner', 'outer'] as const) {
    if (!plan.columns[col]?.words) continue;
    const word = root.querySelector(`.daf-${col} .daf-text .daf-word`);
    if (!word?.getBoundingClientRect().width)
      throw new Error(`${tractate} ${page}: no visible word in ${col}`);
  }
  const before = overlappingLines(root, options.fontSize);
  squeezeLines(root, plan.columns);
  const overlaps = overlappingLines(root, options.fontSize);
  return {
    tractate,
    page,
    wraps: {
      main: wrappedLines(root, 'main'),
      inner: wrappedLines(root, 'inner'),
      outer: wrappedLines(root, 'outer'),
    },
    before,
    overlaps,
    openings: [...root.querySelectorAll('.gdropcap')].filter(
      (el) => el.getBoundingClientRect().height > 0,
    ).length,
  };
}

declare global {
  interface Window {
    checkBerakhot: (reader: ReaderDaf, plan: PrintedPlan) => Promise<CheckedShape>;
    checkDafShapes: (shapes: SavedDafShape[], width: number) => Promise<CheckedShape[]>;
    dafShapePages: () => { tractate: string; page: string }[];
    measureDafShapes: (pages: { tractate: string; page: string }[]) => Promise<unknown[]>;
  }
}

/** Every Bavli page, in order. */
window.dafShapePages = () =>
  TRACTATE_OPTIONS.flatMap((t) =>
    [...iterAmudim(t.value)].map((page) => ({ tractate: t.value, page })),
  );

const loadFonts = async () => {
  await Promise.all(fonts.map((f) => document.fonts.load(f, 'אבג')));
  await document.fonts.ready;
};

window.checkDafShapes = async (shapes, width) => {
  await loadFonts();
  return shapes.map((s) => checkOne(s, width));
};

window.measureDafShapes = async (pages) => {
  await loadFonts();
  const out: unknown[] = [];
  for (const { tractate, page } of pages) {
    try {
      out.push(await measureOne(tractate, page));
    } catch (e) {
      out.push({ tractate, page, error: String((e as Error)?.message ?? e) });
    }
  }
  return out;
};

// Exercise the real reader path as well as the first drawing from the saved plan.
window.checkBerakhot = async (reader, plan) => {
  await loadFonts();
  const prepared = prepareDafTexts(reader, true);
  const texts = applyPrintedPlan(plan.columns, prepared);
  if (!texts) throw new Error('Berakhot 2a no longer matches the saved plan');
  if (!settlePrinted(plan, prepared, 'a', plan.width))
    throw new Error('Berakhot 2a lost its printed layout');
  return checkOne(
    {
      tractate: 'Berakhot',
      page: '2a',
      printed: plan,
      shape: { texts, spacers: plan.spacers, totalHeight: plan.totalHeight },
    },
    plan.width,
  );
};
