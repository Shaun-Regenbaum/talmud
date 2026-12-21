/**
 * Measures each page's shape with the reader's own code, styles and fonts,
 * the way DafViewer does before drawing. measure.mjs loads this page in a
 * headless browser and calls window.measureDafShapes with a list of pages.
 * It only reads /api/daf, the daf text, so it cannot start note writing.
 */
import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/talmud.css';
import '@corpus/ui/components.css';
import '../../src/lib/daf-render/styles.css';
import type { ReaderDaf } from '../../src/client/dafCommentary';
import { prepareDafTexts } from '../../src/client/prepareDaf';
import { layoutWithImages } from '../../src/lib/daf-render/core/layout-images';
import { resolveOptions } from '../../src/lib/daf-render/core/options';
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
  const { texts, layout } = layoutWithImages(
    { main: prepared.main, inner: prepared.inner, outer: prepared.outer },
    options,
    amud,
  );
  return {
    version: DAF_SHAPE_VERSION,
    tractate,
    page,
    width: DAF_SHAPE_WIDTH,
    fingerprint: await dafTextFingerprint(d),
    measuredAt: new Date().toISOString(),
    shape: { texts, spacers: layout.spacers, totalHeight: layout.totalHeight },
  };
}

declare global {
  interface Window {
    dafShapePages: () => { tractate: string; page: string }[];
    measureDafShapes: (pages: { tractate: string; page: string }[]) => Promise<unknown[]>;
  }
}

/** Every Bavli page, in order. */
window.dafShapePages = () =>
  TRACTATE_OPTIONS.flatMap((t) =>
    [...iterAmudim(t.value)].map((page) => ({ tractate: t.value, page })),
  );

window.measureDafShapes = async (pages) => {
  await Promise.all(fonts.map((f) => document.fonts.load(f)));
  await document.fonts.ready;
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
