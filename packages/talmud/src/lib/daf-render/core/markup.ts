import { mergedClasses } from './columns';
import type { LayoutResult } from './layout';
import type { DafOptions } from './options';
import { drawnSpacers } from './printed';
import type { Amud, DafTexts } from './types';

/**
 * A page's shape, saved so it can be drawn without measuring: the text as
 * drawn (diagrams sized) and the spacer heights that give the columns their
 * steps. A browser measures it once; a server can then send the daf already
 * drawn, and the reader can draw it before its fonts have loaded.
 */
export interface DafShape {
  texts: DafTexts;
  spacers: LayoutResult['spacers'];
  totalHeight: number;
}

/**
 * The CSS variables (and height) on the daf's root element. DafRenderer and
 * dafHtml both use this, so a server-drawn daf matches the reader's.
 */
export function dafRootVars(
  opts: DafOptions,
  amud: Amud,
  shape: Pick<DafShape, 'spacers' | 'totalHeight'> | null,
): Record<string, string> {
  const sidePercent = ((1 - opts.mainWidth) / 2) * 100;
  const halfwayPercent = opts.halfway * 100;
  const remainderPercent = 100 - sidePercent;
  const amudB = amud === 'b';
  const spacers =
    shape && isPrinted(shape.spacers)
      ? drawnSpacers(shape.spacers, opts.lineHeight.side)
      : shape?.spacers;

  const vars: Record<string, string> = {
    '--daf-content-width': `${opts.contentWidth}px`,
    '--daf-side-percent': `${sidePercent}%`,
    '--daf-halfway-percent': `${halfwayPercent}%`,
    '--daf-halfway-frac': `${opts.halfway}`,
    '--daf-remainder-percent': `${remainderPercent}%`,
    '--daf-padding-vertical': `${opts.padding.vertical}px`,
    '--daf-padding-horizontal': `${opts.padding.horizontal}px`,
    '--daf-font-main': `"${opts.fontFamily.main}"`,
    '--daf-font-inner': `"${opts.fontFamily.inner}"`,
    '--daf-font-outer': `"${opts.fontFamily.outer}"`,
    '--daf-direction': opts.direction,
    '--daf-font-size-main': `${opts.fontSize.main}px`,
    '--daf-font-size-side': `${opts.fontSize.side}px`,
    '--daf-line-height-main': `${opts.lineHeight.main}px`,
    '--daf-line-height-side': `${opts.lineHeight.side}px`,
    '--daf-inner-float': amudB ? 'right' : 'left',
    '--daf-outer-float': amudB ? 'left' : 'right',
    '--daf-start': `${spacers?.start ?? 0}px`,
    '--daf-inner': `${spacers?.inner ?? 0}px`,
    '--daf-outer': `${spacers?.outer ?? 0}px`,
    '--daf-inner-end': `${spacers?.innerEnd ?? 0}px`,
    '--daf-outer-end': `${spacers?.outerEnd ?? 0}px`,
  };
  // Spacers read from the printed page (core/printed.ts). Unset, the CSS
  // falls back to the measured spacers above.
  const px = (name: string, value: number | undefined) => {
    if (value !== undefined) vars[name] = `${value}px`;
  };
  px('--daf-main-start', spacers?.mainStart);
  px('--daf-main-inner', spacers?.mainInner);
  px('--daf-main-outer', spacers?.mainOuter);
  px('--daf-inner-gap', spacers?.innerGap);
  px('--daf-outer-gap', spacers?.outerGap);
  px('--daf-incipit-height', spacers?.incipit);
  if (spacers?.innerEndWide) vars['--daf-inner-end-width'] = `${sidePercent}%`;
  if (spacers?.outerEndWide) vars['--daf-outer-end-width'] = `${sidePercent}%`;

  // Exception-case start spacer overrides
  const exc = spacers?.exception ?? 0;
  const halfwayStr = `${halfwayPercent}%`;
  const halfPad = `${opts.padding.horizontal / 2}px`;
  const vertGap = `${opts.padding.vertical}px`;
  if (exc === 1) {
    // Inner too short → inner gets full-width start (text pushed below),
    // outer gets zero-width start (text flows at fullwidth in top region).
    vars['--daf-inner-start-width'] = '100%';
    vars['--daf-inner-start-pad'] = '0px';
    vars['--daf-inner-start-gap'] = vertGap;
    vars['--daf-outer-start-width'] = '0%';
    vars['--daf-outer-start-pad'] = '0px';
    vars['--daf-outer-start-gap'] = '0px';
  } else if (exc === 2) {
    vars['--daf-outer-start-width'] = '100%';
    vars['--daf-outer-start-pad'] = '0px';
    vars['--daf-outer-start-gap'] = vertGap;
    vars['--daf-inner-start-width'] = '0%';
    vars['--daf-inner-start-pad'] = '0px';
    vars['--daf-inner-start-gap'] = '0px';
  } else {
    vars['--daf-inner-start-width'] = halfwayStr;
    vars['--daf-inner-start-pad'] = halfPad;
    vars['--daf-inner-start-gap'] = '0px';
    vars['--daf-outer-start-width'] = halfwayStr;
    vars['--daf-outer-start-pad'] = halfPad;
    vars['--daf-outer-start-gap'] = '0px';
  }
  vars.height = shape ? `${shape.totalHeight}px` : 'auto';
  return vars;
}

/** The root's class: a page laid out from the print justifies every line, as the print does. */
export const dafRootClass = (spacers: LayoutResult['spacers'] | undefined) =>
  spacers && isPrinted(spacers) ? 'daf-root daf-printed' : 'daf-root';

const isPrinted = (s: LayoutResult['spacers']) =>
  s.mainStart !== undefined || s.mainInner !== undefined || s.mainOuter !== undefined;

/** A side column's class: diagrams beside a halfway end spacer merge the two floats. */
export function sideColumnClass(
  which: 'inner' | 'outer',
  amud: Amud,
  endHeight: number | undefined,
  text: string,
): string {
  return `daf-${which}${mergedClasses(which, amud, !!endHeight && text.includes('daf-img'))}`;
}

// A zero-height end spacer still counts as a float, and CSS never places a
// later float (a wrapped diagram) above an earlier one. Drop it when empty.
export const endSpacerClass = (height: number | undefined) =>
  height ? 'daf-spacer daf-end' : 'daf-spacer daf-end daf-empty';

/** The full-width pause below a commentary's narrow stretch; drawn only when the print has one. */
export const gapSpacerClass = (height: number | undefined) =>
  height ? 'daf-spacer daf-gap' : 'daf-spacer daf-gap daf-empty';

const attr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * The daf as HTML: the same elements DafRenderer draws, for a server to send
 * before the reader's code has loaded. The texts are the reader's own HTML.
 */
export function dafHtml(shape: DafShape, opts: DafOptions, amud: Amud): string {
  const style = Object.entries(dafRootVars(opts, amud, shape))
    .map(([name, value]) => `${name}: ${value}`)
    .join('; ');
  const side = (which: 'inner' | 'outer') => {
    const end = which === 'inner' ? shape.spacers.innerEnd : shape.spacers.outerEnd;
    const gap = which === 'inner' ? shape.spacers.innerGap : shape.spacers.outerGap;
    const text = shape.texts[which];
    return (
      `<div class="${sideColumnClass(which, amud, end, text)}">` +
      '<div class="daf-spacer daf-start"></div>' +
      '<div class="daf-spacer daf-mid"></div>' +
      `<div class="${gapSpacerClass(gap)}"></div>` +
      `<div class="${endSpacerClass(end)}"></div>` +
      `<div class="daf-text"><span>${text}</span></div>` +
      '</div>'
    );
  };
  return (
    `<div class="${dafRootClass(shape.spacers)}" style="${attr(style)}">` +
    side('outer') +
    side('inner') +
    '<div class="daf-main">' +
    '<div class="daf-spacer daf-start"></div>' +
    '<div class="daf-spacer daf-inner-mid"></div>' +
    '<div class="daf-spacer daf-outer-mid"></div>' +
    `<div class="daf-text"><span>${shape.texts.main}</span></div>` +
    '</div>' +
    '</div>'
  );
}
