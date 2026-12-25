import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { computeGeometry, type LayoutResult } from '../core/layout';
import { layoutWithImages } from '../core/layout-images';
import {
  type DafShape,
  dafRootClass,
  dafRootVars,
  endSpacerClass,
  gapSpacerClass,
  sideColumnClass,
} from '../core/markup';
import { type PartialDafOptions, resolveOptions } from '../core/options';
import { applyPrintedPlan, type PrintedPlan, printedOptions, scaleSpacers } from '../core/printed';
import { settlePrinted } from '../core/printed-settle';
import type { Amud } from '../core/types';

import '../styles.css';

export interface DafRendererProps {
  main: string;
  inner: string;
  outer: string;
  amud?: Amud;
  options?: PartialDafOptions;
  onLayout?: (result: LayoutResult) => void;
  /**
   * The page's saved shape, measured earlier for this same text and width.
   * Drawn until this browser's own measurement is ready, so the daf appears
   * already in shape while the fonts load.
   */
  savedShape?: DafShape;
  /**
   * The page's layout from the printed page (core/printed.ts), fitted to this
   * same text. Its line breaks and spacers are drawn as they are, scaled to
   * the width, so nothing is measured.
   */
  printed?: PrintedPlan;
}

const [fontsReady, setFontsReady] = createSignal(false);
if (typeof document !== 'undefined') {
  // document.fonts.ready only waits for fonts already scheduled to load. On
  // first page load our @font-face rules may not yet be "in use", so it can
  // resolve before Mekorot fonts are actually fetched — leading to layout
  // measurements with fallback font metrics and a broken-looking render that
  // magically fixes on reload (once the fonts are in HTTP cache).
  //
  // Explicitly loading by name forces the browser to fetch those specific
  // fonts at representative sizes, and only flips fontsReady once all are in.
  const fontPromises = [
    '15px "Mekorot Vilna"',
    '10.5px "Mekorot Rashi"',
    '700 15px "Mekorot Vilna"',
    '10.5px "Mekorot Vilna"',
  ].map((spec) => document.fonts.load(spec).catch(() => null));
  Promise.all(fontPromises)
    .then(() => document.fonts.ready)
    .then(() => setFontsReady(true));
}

export function DafRenderer(props: DafRendererProps): JSX.Element {
  // The width has its own memo, so a window resize that leaves the daf's width
  // alone does not settle and parse the page again.
  const contentWidth = createMemo(() => props.options?.contentWidth);
  // The print plan, with its line breaks applied to this text. Null when there
  // is no plan, the text no longer has the words the plan was fitted to, or its
  // columns would run over each other: the page is then measured as usual.
  const planned = createMemo(() => {
    const plan = props.printed;
    if (!plan) return null;
    const source = { main: props.main, inner: props.inner, outer: props.outer };
    const width = contentWidth() ?? plan.width;
    const columns = fontsReady()
      ? settlePrinted(plan, source, props.amud ?? 'a', width)
      : plan.columns;
    const texts = columns && applyPrintedPlan(columns, source);
    return texts ? { plan, texts } : null;
  });

  const options = createMemo(() => {
    const plan = planned()?.plan;
    if (!plan) return resolveOptions(props.options);
    const width = props.options?.contentWidth ?? plan.width;
    return resolveOptions({ ...props.options, ...printedOptions(plan, width) });
  });

  // A page laid out from the print: its own line breaks and spacers.
  const printedLayout = createMemo<{ texts: DafShape['texts']; layout: LayoutResult } | null>(
    () => {
      const p = planned();
      if (!p) return null;
      const { plan, texts } = p;
      const o = options();
      const f = o.contentWidth / plan.width;
      return {
        texts,
        layout: {
          spacers: scaleSpacers(plan.spacers, f, plan.options.lineHeight.side),
          totalHeight: plan.totalHeight * f,
          geometry: computeGeometry(o),
          computeMs: 0,
        },
      };
    },
  );

  // Diagrams get a fixed size (so measuring is exact) and wrap with the text.
  // Their size depends on where they land, so layout and sizing happen together.
  const prepared = createMemo(() => {
    const fromPrint = printedLayout();
    if (fromPrint) return fontsReady() ? fromPrint : null;
    if (!fontsReady()) return null;
    return layoutWithImages(
      { main: props.main, inner: props.inner, outer: props.outer },
      options(),
      props.amud ?? 'a',
    );
  });
  const layout = createMemo(() => prepared()?.layout ?? null);
  // Before fonts load there is no layout yet: draw the saved shape when there
  // is one, otherwise the text as it came.
  const main = createMemo(
    () =>
      prepared()?.texts.main ??
      printedLayout()?.texts.main ??
      props.savedShape?.texts.main ??
      props.main,
  );
  const inner = createMemo(
    () =>
      prepared()?.texts.inner ??
      printedLayout()?.texts.inner ??
      props.savedShape?.texts.inner ??
      props.inner,
  );
  const outer = createMemo(
    () =>
      prepared()?.texts.outer ??
      printedLayout()?.texts.outer ??
      props.savedShape?.texts.outer ??
      props.outer,
  );
  // The spacer heights in use: this browser's measurement (or the print's),
  // else the saved shape.
  const shape = createMemo(() => {
    const result = layout() ?? printedLayout()?.layout;
    if (result) return { spacers: result.spacers, totalHeight: result.totalHeight };
    return props.savedShape ?? null;
  });

  createEffect(
    () => {
      const result = layout();
      return result ? { result, onLayout: props.onLayout } : null;
    },
    (v) => {
      if (v?.onLayout) v.onLayout(v.result);
    },
  );

  const rootStyle = createMemo<JSX.CSSProperties>(
    () => dafRootVars(options(), props.amud ?? 'a', shape()) as JSX.CSSProperties,
  );

  let rootRef: HTMLDivElement | undefined;

  createEffect(
    () => layout(),
    (result) => {
      if (!result || !rootRef) return;
      queueMicrotask(() => {
        if (!rootRef) return;
        const q = (sel: string) => rootRef!.querySelector(sel) as HTMLElement | null;
        const h = (el: HTMLElement | null) =>
          el ? Math.round(el.getBoundingClientRect().height) : 0;
        const spans = {
          main: h(q('.daf-main .daf-text span')),
          inner: h(q('.daf-inner .daf-text span')),
          outer: h(q('.daf-outer .daf-text span')),
        };
        const spacers = {
          'main-start': h(q('.daf-main .daf-start')),
          'main-inner-mid': h(q('.daf-main .daf-inner-mid')),
          'main-outer-mid': h(q('.daf-main .daf-outer-mid')),
          'inner-mid': h(q('.daf-inner .daf-mid')),
          'outer-mid': h(q('.daf-outer .daf-mid')),
          'inner-end': h(q('.daf-inner .daf-end')),
          'outer-end': h(q('.daf-outer .daf-end')),
          'inner-gap': h(q('.daf-inner .daf-gap')),
          'outer-gap': h(q('.daf-outer .daf-gap')),
        };
        console.log('[daf-render DOM] spans:', spans, 'spacers:', spacers);
      });
    },
  );

  return (
    <div class={dafRootClass(shape()?.spacers)} style={rootStyle()} ref={rootRef}>
      <Show when={!fontsReady() && !props.savedShape && !planned()}>
        <div style={{ padding: '1rem', color: '#888', 'font-style': 'italic' }}>Loading fonts…</div>
      </Show>

      <div class={sideColumnClass('outer', props.amud ?? 'a', shape()?.spacers.outerEnd, outer())}>
        <div class="daf-spacer daf-start" />
        <div class="daf-spacer daf-mid" />
        <div class={gapSpacerClass(shape()?.spacers.outerGap)} />
        <div class={endSpacerClass(shape()?.spacers.outerEnd)} />
        <div class="daf-text">
          <span innerHTML={outer()} />
        </div>
      </div>

      <div class={sideColumnClass('inner', props.amud ?? 'a', shape()?.spacers.innerEnd, inner())}>
        <div class="daf-spacer daf-start" />
        <div class="daf-spacer daf-mid" />
        <div class={gapSpacerClass(shape()?.spacers.innerGap)} />
        <div class={endSpacerClass(shape()?.spacers.innerEnd)} />
        <div class="daf-text">
          <span innerHTML={inner()} />
        </div>
      </div>

      <div class="daf-main">
        <div class="daf-spacer daf-start" />
        <div class="daf-spacer daf-inner-mid" />
        <div class="daf-spacer daf-outer-mid" />
        <div class="daf-text">
          <span innerHTML={main()} />
        </div>
      </div>
    </div>
  );
}
