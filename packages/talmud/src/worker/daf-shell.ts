import { dafHtml } from '../lib/daf-render/core/markup';
import { resolveOptions } from '../lib/daf-render/core/options';
import {
  DAF_SHAPE_MAIN_WIDTH,
  DAF_SHAPE_VERSION,
  DAF_SHAPE_WIDTH,
  dafShapeKey,
  type SavedDafShape,
} from '../lib/daf-shape';
import { dafTextApiPath, parseDafPath } from '../lib/routes';
import { clampAmud } from '../lib/sefref/amudim';

/**
 * The hint a daf page's HTML carries: start fetching this daf's text now.
 * Without it a phone asks for the text only after the app's code has
 * downloaded and run. The reader turns a page past the tractate's end back to
 * its last page before fetching, so the hint does the same. Null when the
 * address names no page (the reader picks one itself).
 */
export function dafPreloadTag(pathname: string): string | null {
  const daf = parseDafPath(pathname);
  if (!daf?.page || !/^\d{1,3}[ab]$/.test(daf.page)) return null;
  const href = dafTextApiPath(daf.tractate, clampAmud(daf.tractate, daf.page));
  // fetch() asks in CORS mode without cookies across origins; a preload only
  // matches it with the crossorigin attribute set the same way.
  return `<link rel="preload" href="${href}" as="fetch" crossorigin="anonymous">`;
}

/** The page shell with the hint added at the end of <head>. */
export function withDafPreload(html: string, pathname: string): string {
  const tag = dafPreloadTag(pathname);
  if (!tag || !html.includes('</head>')) return html;
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

/**
 * The scale a phone draws the daf at: the 520px page fitted to the width of
 * its column, as DafViewer's dafScale does once the app runs. Runs inline,
 * straight after the server-drawn daf, so the first paint is already fitted.
 * Wider screens keep 1. Its hash goes into the page's CSP (serverDafScriptHash).
 */
export const SERVER_DAF_SCRIPT =
  "(function(){var w=document.querySelector('.ssr-daf-wrap');if(!w||innerWidth>767)return;var s=w.parentElement.clientWidth/520;if(s>0&&s<1)w.style.setProperty('--ssr-daf-scale',String(s))})()";

let scriptHash: Promise<string> | undefined;
/** The CSP source for SERVER_DAF_SCRIPT, e.g. 'sha256-…'. */
export function serverDafScriptHash(): Promise<string> {
  scriptHash ??= crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(SERVER_DAF_SCRIPT))
    .then((d) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(d)))}'`);
  return scriptHash;
}

const text = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A saved shape this server can draw for the page: the right version, width and page. */
export function usableShape(saved: unknown, tractate: string, page: string): SavedDafShape | null {
  const s = saved as SavedDafShape | null;
  if (!s || s.version !== DAF_SHAPE_VERSION || s.width !== DAF_SHAPE_WIDTH) return null;
  if (s.tractate !== tractate || s.page !== page) return null;
  const shape = s.shape;
  if (!shape || typeof shape.totalHeight !== 'number' || !shape.spacers) return null;
  const { main, inner, outer } = shape.texts ?? {};
  if (typeof main !== 'string' || typeof inner !== 'string' || typeof outer !== 'string')
    return null;
  return s;
}

/**
 * The page shell with the daf already drawn, so a phone shows it before the
 * app's code has arrived. It sits before #root in the same page frame the
 * reader uses (.daf-page, .daf-layout, .daf-surface), with plain stand-ins for
 * the header and page controls. #root starts hidden; the reader shows itself
 * and removes this once it has drawn its own daf (src/client/serverDaf.ts).
 */
export function withServerDaf(html: string, saved: SavedDafShape): string {
  if (!html.includes('<div id="root"></div>')) return html;
  const ref = text(`${saved.tractate} ${saved.page}`);
  const options = resolveOptions({
    contentWidth: DAF_SHAPE_WIDTH,
    mainWidth: DAF_SHAPE_MAIN_WIDTH,
  });
  const amud = saved.page.endsWith('b') ? 'b' : 'a';
  const drawn =
    `<main class="daf-page ssr-daf" id="ssr-daf" aria-busy="true">` +
    `<div class="ssr-daf-header"><span>${ref}</span></div>` +
    '<div class="daf-layout"><div class="daf-cluster"><section class="daf-body-col">' +
    `<div class="ssr-daf-nav">${ref}</div>` +
    '<div class="daf-surface" style="display:flex;justify-content:center">' +
    `<div class="daf-scale-wrap ssr-daf-wrap" style="--ssr-daf-h:${saved.shape.totalHeight}px">` +
    `<div class="ssr-daf-inner">${dafHtml(saved.shape, options, amud)}</div>` +
    '</div></div></section></div></div></main>' +
    `<script>${SERVER_DAF_SCRIPT}</script>`;
  return html.replace('<div id="root"></div>', `${drawn}<div id="root" class="ssr-hidden"></div>`);
}

/** Adds the inline script's hash to the page's CSP, so the policy allows it. */
export function allowServerDafScript(headers: Headers, hash: string): void {
  for (const name of ['content-security-policy', 'content-security-policy-report-only']) {
    const policy = headers.get(name);
    if (policy?.includes('script-src'))
      headers.set(name, policy.replace(/script-src([^;]*)/, `script-src$1 ${hash}`));
  }
}

/** The saved shape for a daf address, when SERVER_DAF is on and one is stored. */
export async function savedShapeFor(
  env: { SERVER_DAF?: string; CACHE?: KVNamespace },
  pathname: string,
): Promise<SavedDafShape | null> {
  if (env.SERVER_DAF !== '1' || !env.CACHE) return null;
  const daf = parseDafPath(pathname);
  if (!daf?.page || !/^\d{1,3}[ab]$/.test(daf.page)) return null;
  const page = clampAmud(daf.tractate, daf.page);
  // Only the page the address names. A page past the end is corrected by the
  // reader, which would then show a different page than the one drawn.
  if (page !== daf.page) return null;
  try {
    const saved = await env.CACHE.get(dafShapeKey(daf.tractate, page), {
      type: 'json',
      cacheTtl: 86400,
    });
    return usableShape(saved, daf.tractate, page);
  } catch {
    return null;
  }
}
