import { dafHtml } from '../lib/daf-render/core/markup';
import { resolveOptions } from '../lib/daf-render/core/options';
import { type PrintedPlan, printedOptions } from '../lib/daf-render/core/printed';
import {
  DAF_SHAPE_MAIN_WIDTH,
  DAF_SHAPE_VERSION,
  DAF_SHAPE_WIDTH,
  type DafLayoutAnswer,
  dafShapeKey,
  type SavedDafShape,
} from '../lib/daf-shape';
import { dafTextApiPath, pageHref, parseDafPath } from '../lib/routes';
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
 * The two inline scripts in a server-drawn daf page. Their hashes go into the
 * page's CSP (serverDafScriptHashes).
 *
 * banner: removes the "New here?" tour bar for a reader who has taken or
 * dismissed the tour, as the reader's TourBanner does (same two
 * localStorage flags; a storage error hides it, as there). It runs straight
 * after the bar, before the browser paints it.
 *
 * scale: fits the 520px page to a phone's column width, as DafViewer's
 * dafScale does once the app runs, so the first paint is already fitted.
 * Wider screens keep 1.
 */
export const SERVER_DAF_SCRIPTS = {
  banner:
    "(function(){var b=document.getElementById('ssr-daf-banner');if(!b)return;try{if(localStorage.getItem('tutorial:completed')===null&&localStorage.getItem('tutorial:banner-dismissed')===null)return}catch(e){}b.remove()})()",
  scale:
    "(function(){var w=document.querySelector('.ssr-daf-wrap');if(!w||innerWidth>767)return;var s=w.parentElement.clientWidth/520;if(s>0&&s<1)w.style.setProperty('--ssr-daf-scale',String(s))})()",
} as const;

let scriptHashes: Promise<string[]> | undefined;
/** The CSP sources for SERVER_DAF_SCRIPTS, e.g. 'sha256-…'. */
export function serverDafScriptHashes(): Promise<string[]> {
  scriptHashes ??= Promise.all(
    Object.values(SERVER_DAF_SCRIPTS).map((script) =>
      crypto.subtle
        .digest('SHA-256', new TextEncoder().encode(script))
        .then((d) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(d)))}'`),
    ),
  );
  return scriptHashes;
}

/**
 * The credit a page laid out from the print carries (TorahLM's terms), the
 * same markup and words as the reader's (DafViewer, i18n 'daf.layoutCredit').
 */
export function layoutCreditHtml(credit: PrintedPlan['credit'], lang = 'en'): string {
  const label = LAYOUT_CREDIT[lang as keyof typeof LAYOUT_CREDIT] ?? LAYOUT_CREDIT.en;
  return (
    `<p class="daf-credit">${text(label)} ` +
    `<a class="daf-credit-link" href="${text(credit.link)}" target="_blank" rel="noopener">` +
    `Made by ${text(credit.name)}</a></p>`
  );
}
const LAYOUT_CREDIT = { en: 'Line layout:', he: 'עימוד השורות:' } as const;

/** The tour offer's words, as the reader's i18n catalog has them. */
const TOUR_BAR = {
  en: { text: 'New here?', action: 'Take the one-minute tour', dismiss: 'Dismiss' },
  he: { text: 'חדשים כאן?', action: 'סיור של דקה', dismiss: 'סגירה' },
} as const;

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
 * reader uses (.daf-page, .daf-layout, .daf-surface), with a plain stand-in
 * for the header and the first-visit tour bar the reader shows above the daf,
 * so the daf sits where the reader will put it. #root starts hidden; the
 * reader shows itself and removes this once it has drawn its own daf
 * (src/client/serverDaf.ts).
 */
export function withServerDaf(html: string, saved: SavedDafShape, lang = 'en'): string {
  if (!html.includes('<div id="root"></div>')) return html;
  const ref = text(`${saved.tractate} ${saved.page}`);
  const options = resolveOptions(
    saved.printed
      ? printedOptions(saved.printed, DAF_SHAPE_WIDTH)
      : { contentWidth: DAF_SHAPE_WIDTH, mainWidth: DAF_SHAPE_MAIN_WIDTH },
  );
  const credit = saved.printed ? layoutCreditHtml(saved.printed.credit, lang) : '';
  const height = saved.shape.totalHeight + (credit ? LAYOUT_CREDIT_HEIGHT : 0);
  const amud = saved.page.endsWith('b') ? 'b' : 'a';
  const bar = lang === 'he' ? TOUR_BAR.he : TOUR_BAR.en;
  const drawn =
    `<main class="daf-page ssr-daf" id="ssr-daf" aria-busy="true">` +
    `<div class="ssr-daf-header"><span>${ref}</span></div>` +
    '<div class="daf-layout"><div class="daf-cluster"><section class="daf-body-col">' +
    // The same markup as the reader's TourBanner (@corpus/ui/TourBanner), so
    // the line is the same height before and after the swap. A test compares
    // the two.
    `<div class="tour-banner" id="ssr-daf-banner"><span class="tour-banner-text">${bar.text}</span>` +
    `<a class="tour-banner-action" href="${pageHref('tutorial')}">${bar.action}</a>` +
    `<button type="button" class="tour-banner-dismiss" aria-label="${bar.dismiss}" title="${bar.dismiss}">×</button></div>` +
    `<script>${SERVER_DAF_SCRIPTS.banner}</script>` +
    '<div class="daf-surface" style="display:flex;justify-content:center">' +
    `<div class="daf-scale-wrap ssr-daf-wrap" style="--ssr-daf-h:${height}px">` +
    `<div class="ssr-daf-inner">${dafHtml(saved.shape, options, amud)}${credit}</div>` +
    '</div></div></section></div></div></main>' +
    `<script>${SERVER_DAF_SCRIPTS.scale}</script>`;
  return html.replace('<div id="root"></div>', `${drawn}<div id="root" class="ssr-hidden"></div>`);
}

/** Adds the inline scripts' hashes to the page's CSP, so the policy allows them. */
export function allowServerDafScripts(headers: Headers, hashes: string[]): void {
  const hash = hashes.join(' ');
  for (const name of ['content-security-policy', 'content-security-policy-report-only']) {
    const policy = headers.get(name);
    if (policy?.includes('script-src'))
      headers.set(name, policy.replace(/script-src([^;]*)/, `script-src$1 ${hash}`));
  }
}

/** The credit line's height, margin included (.daf-credit in the client styles). */
export const LAYOUT_CREDIT_HEIGHT = 24;

/**
 * A page's print plan, for the reader (GET /api/daf-layout/:tractate/:page).
 * Null when the page has no saved shape or was measured rather than printed.
 */
export async function dafLayoutFor(
  env: { CACHE?: KVNamespace },
  tractate: string,
  page: string,
): Promise<DafLayoutAnswer | null> {
  if (!env.CACHE || !/^\d{1,3}[ab]$/.test(page)) return null;
  try {
    const saved = await env.CACHE.get(dafShapeKey(tractate, page), {
      type: 'json',
      cacheTtl: 86400,
    });
    const s = usableShape(saved, tractate, page);
    return s?.printed ? { tractate, page, fingerprint: s.fingerprint, printed: s.printed } : null;
  } catch {
    return null;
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
