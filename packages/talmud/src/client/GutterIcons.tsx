import type { GutterKind } from '@corpus/ui/ReaderIcon';

export { colorForKind, GutterGlyph, type GutterKind } from '@corpus/ui/ReaderIcon';

/**
 * GutterIcons — measurement-only component (publishes to gutterStack).
 *
 * Each instance measures the y-positions of its kind's anchor spans in
 * the daf DOM (`.daf-argument-anchor`, `.daf-halacha-anchor`, etc.) and
 * publishes the result to the shared `gutterStack` store. The unified
 * `GutterOverlay` reads the store, groups same-line items across kinds,
 * and renders the clusters with stack-and-expand behaviour.
 *
 * No rendering happens inside this component. Without the shared overlay,
 * same-line items from different kinds (e.g. halacha + aggadata +
 * rishonim) would stack directly on top of each other and only the
 * topmost would be clickable.
 */

import { createEffect, onCleanup, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { DafTexts } from '../lib/daf-render/core/types';
import { clearGutterEntry, type GutterSide, publishGutterEntry } from './gutterStack';
import { t } from './i18n';

export interface GutterItem {
  kind: GutterKind;
  index: number;
  /** y position in pixels, relative to the daf-root container's top. */
  top: number;
  /** Set when the anchor sits in a full-width text zone (top start spacer
   *  or bottom end spacer) rather than the narrow middle column. Icons
   *  move out to the daf edge in that case so they don't overlap text. */
  atEdge: boolean;
}

/** Per-kind side. Left holds argument + pesuk + halacha; the right gutter
 *  handles chart + aggadata + yerushalmi + rishonim. The overlay buckets items
 *  by this. */
export function gutterSideFor(kind: GutterKind): GutterSide {
  return kind === 'argument' || kind === 'pesuk' || kind === 'halacha' ? 'left' : 'right';
}

export interface GutterIconsProps {
  /** Accessor returning the daf-root container. Anchor y's are measured relative to it. */
  containerRef: () => HTMLElement | null;
  /** Re-measure after any printed column changes. */
  texts: DafTexts;
  onClick: (kind: GutterKind, index: number) => void;
  /** Which icon type to measure. One instance per kind. */
  kind: GutterKind;
  /** Currently-active item key across all kinds, e.g. "argument:2". The
   *  overlay highlights matching icons. */
  activeKey?: string | null;
}

export function GutterIcons(props: GutterIconsProps): JSX.Element {
  const measure = () => {
    const root = props.containerRef();
    if (!root) {
      clearGutterEntry(props.kind);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const rootTop = rootRect.top;
    // When the daf is CSS-transformed (mobile fit-to-width, or the desktop
    // text-size zoom) getBoundingClientRect reports visually-scaled
    // coordinates, but GutterOverlay applies the published `top` as a layout
    // value inside that same scaled frame — which scales it again. Cancel
    // the scale (visual width / layout width). scale === 1 when nothing is
    // transformed.
    const scale = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1;

    // Determining atEdge: on the anchor's visual line, does main text extend
    // past where the icon would normally sit? If yes (stairs / double-extend
    // regions where a side commentary ended and main widened into the
    // gutter), we must shove the icon all the way out to the daf margin so
    // it doesn't land on top of the text.
    const dafRoot = root.querySelector<HTMLElement>('.daf-root');
    const sidePct = dafRoot
      ? parseFloat(getComputedStyle(dafRoot).getPropertyValue('--daf-side-percent')) || 26
      : 26;
    const sideWidth = (sidePct / 100) * rootRect.width;
    const dafMain = root.querySelector<HTMLElement>('.daf-main .daf-text');
    const side = gutterSideFor(props.kind);
    // The icon's normal x in viewport coordinates — matches the column edge
    // GutterOverlay places clusters at.
    const iconViewportX =
      side === 'left' ? rootRect.left + sideWidth + 8 : rootRect.right - sideWidth - 8;

    const klass =
      props.kind === 'argument'
        ? '.daf-argument-anchor'
        : props.kind === 'halacha'
          ? '.daf-halacha-anchor'
          : props.kind === 'chart'
            ? '.daf-chart-anchor'
            : props.kind === 'aggadata'
              ? '.daf-aggadata-anchor'
              : props.kind === 'yerushalmi'
                ? '.daf-yerushalmi-anchor'
                : props.kind === 'rishonim'
                  ? '.daf-rishonim-anchor'
                  : '.daf-pesuk-anchor';
    const anchors = root.querySelectorAll<HTMLElement>(klass);
    const wordRects: DOMRect[] = [];
    if (anchors.length && dafMain) {
      for (const w of dafMain.querySelectorAll<HTMLElement>('.daf-word')) {
        const r = w.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) wordRects.push(r);
      }
    }

    const TOL = 4;
    const lineExtentAtY = (y: number): { left: number; right: number } | null => {
      let left = Infinity;
      let right = -Infinity;
      for (const r of wordRects) {
        if (y >= r.top - TOL && y <= r.bottom + TOL) {
          if (r.left < left) left = r.left;
          if (r.right > right) right = r.right;
        }
      }
      if (left === Infinity) return null;
      return { left, right };
    };

    const SLACK = 2;
    const out: GutterItem[] = [];
    for (const el of anchors) {
      const rect = el.getBoundingClientRect();
      const centerViewportY = rect.top + rect.height / 2;
      const extent = lineExtentAtY(centerViewportY);
      let atEdge = false;
      if (extent) {
        atEdge =
          side === 'left'
            ? extent.left < iconViewportX - SLACK
            : extent.right > iconViewportX + SLACK;
      }
      out.push({
        kind: props.kind,
        index: Number(el.getAttribute('data-idx') ?? -1),
        top: (rect.top - rootTop) / scale,
        atEdge,
      });
    }
    publishGutterEntry({
      kind: props.kind,
      side,
      items: out,
      activeKey: props.activeKey ?? null,
      onClick: props.onClick,
    });
  };

  // Notes, fonts and resize notifications can arrive together. Measure the
  // settled DOM once per frame, after the columns have updated.
  let frame = 0;
  let disposed = false;
  const schedule = () => {
    if (disposed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  };
  createEffect(() => {
    void props.texts;
    void props.activeKey;
    schedule();
  });

  onSettled(() => {
    window.addEventListener('resize', schedule);
    const root = props.containerRef();
    let ro: ResizeObserver | null = null;
    if (root && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(schedule);
      ro.observe(root);
    }
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(schedule).catch(() => {});
    }
    onCleanup(() => {
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      disposed = true;
      cancelAnimationFrame(frame);
      clearGutterEntry(props.kind);
    });
  });

  // Measurement-only — rendering happens in GutterOverlay.
  return null;
}

// Color + tooltip + glyph metadata per kind. Exported so GutterOverlay
// (and any future consumers) render consistently with what GutterIcons
// publishes to the shared store.
export function titleForKind(kind: GutterKind): string {
  return kind === 'argument'
    ? t('gutter.argument')
    : kind === 'halacha'
      ? t('gutter.halacha')
      : kind === 'chart'
        ? t('gutter.chart')
        : kind === 'aggadata'
          ? t('gutter.aggadata')
          : kind === 'yerushalmi'
            ? t('gutter.yerushalmi')
            : kind === 'rishonim'
              ? t('gutter.rishonim')
              : t('gutter.pesukim');
}
