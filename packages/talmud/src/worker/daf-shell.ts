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
