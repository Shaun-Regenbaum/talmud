/**
 * Every address in the Talmud app, in one place.
 *
 * A daf is /daf/<Tractate>/<page>, with the spaces in a tractate name written
 * as underscores, the way Sefaria writes them: /daf/Bava_Kamma/2a. Every
 * other page is a plain path: /sages, /sages/abaye, /about. View options such
 * as ?lang=he stay in the query string.
 *
 * Build in-app links with these helpers, never by hand, so an address only
 * ever changes here. This file has no browser code, so the Worker uses it too
 * (the Daf Yomi redirect, links in follow-up emails).
 *
 * Before the router, pages lived after a # (#sages/abaye) and a daf was
 * ?tractate=Berakhot&page=2a. legacyPath() turns those old addresses into new
 * ones, so links people saved or shared keep working.
 */

/** Pages with their own address, besides the daf reader. */
export const PAGES = [
  'tutorial',
  'align',
  'usage',
  'compare',
  'spike',
  'sages',
  'stories',
  'initial-readings',
  'source-person',
  'settings',
  'about',
  'changelog',
  'connect',
  'spine',
  'howitworks',
  'argument',
  'data',
] as const;
export type PageName = (typeof PAGES)[number];

const PAGE_SET: ReadonlySet<string> = new Set(PAGES);

/** "Bava Kamma" -> "Bava_Kamma". Tractate names never contain underscores. */
export function tractateToSlug(tractate: string): string {
  return tractate.replace(/ /g, '_');
}

/** "Bava_Kamma" -> "Bava Kamma". */
export function tractateFromSlug(slug: string): string {
  return slug.replace(/_/g, ' ');
}

/** /daf/Berakhot/2a, or /daf/Berakhot to open a tractate at its first page. */
export function dafHref(tractate: string, page?: string): string {
  const t = encodeURIComponent(tractateToSlug(tractate));
  return page ? `/daf/${t}/${encodeURIComponent(page)}` : `/daf/${t}`;
}

/**
 * A page and the parts under it, each encoded: pageHref('sages', 'abaye') is
 * /sages/abaye, pageHref('sages', 'abaye', 'with', 'rava') is
 * /sages/abaye/with/rava.
 */
export function pageHref(name: PageName, ...parts: string[]): string {
  return ['', name, ...parts.map(encodeURIComponent)].join('/');
}

/** The tractate and page a /daf/... path names, or null for any other path. */
export function parseDafPath(pathname: string): { tractate: string; page?: string } | null {
  const m = /^\/daf\/([^/]+)(?:\/([^/]+))?\/?$/.exec(pathname);
  if (!m) return null;
  return {
    tractate: tractateFromSlug(decodeURIComponent(m[1])),
    page: m[2] ? decodeURIComponent(m[2]) : undefined,
  };
}

/** Old # names that now open another page. #voices/... drops its rest. */
const HASH_ALIASES: Record<string, PageName | 'daf'> = {
  experiment: 'daf',
  enrichment: 'daf',
  'admin-rabbis': 'sages',
  mcp: 'connect',
  help: 'tutorial',
  network: 'sages',
  voices: 'argument',
};

/**
 * The current address for an old one, or null when the address is already
 * current or is not an old app address (a plain in-page anchor, say).
 *
 * - ?tractate=Berakhot&page=2a (with or without #daf) -> /daf/Berakhot/2a
 * - #sages/abaye -> /sages/abaye, and so on for every page
 * - the old aliases (#help, #mcp, #network/..., #voices) -> their new page
 *
 * Other query parameters (?lang=he) are kept. #yerushalmi/... links are
 * handled in yerushalmiRoute.ts, because the oldest of them need the Vilna
 * page index to resolve.
 */
export function legacyPath(url: URL): string | null {
  // Old addresses lived on the root. The server sends a bare visit on to
  // today's daf, and the browser keeps any # on the way, so an old #page also
  // arrives on a /daf/... address. The reader has no in-page anchors, so a
  // page name after # there is an old link. Elsewhere a # is an anchor.
  const onRoot = url.pathname === '/';
  if (!onRoot && !parseDafPath(url.pathname)) return null;

  const params = new URLSearchParams(url.search);
  const tractate = onRoot ? params.get('tractate') : null;
  const page = onRoot ? params.get('page') : null;
  params.delete('tractate');
  params.delete('page');
  const rest = params.toString();
  const query = onRoot ? (rest ? `?${rest}` : '') : url.search;
  const daf = tractate || page ? dafHref(tractate || 'Berakhot', page || undefined) : null;
  const here = onRoot ? daf : url.pathname;

  const hash = url.hash.replace(/^#/, '');
  const [first = '', ...more] = hash.split('/');
  const target = HASH_ALIASES[first] ?? first;

  if (hash === '' || target === 'daf') {
    if (here) return here === url.pathname && hash === '' ? null : `${here}${query}`;
    return target === 'daf' ? `/${query}` : null;
  }
  if (!PAGE_SET.has(target)) {
    // Not an old page address: leave an in-page anchor alone, but still move
    // an old ?tractate= daf address.
    return onRoot && daf ? `${daf}${query}${url.hash}` : null;
  }
  // The parts after the old # were already encoded, so they are kept as is.
  const keep = first === 'voices' ? [] : more;
  return `/${[target, ...keep].join('/')}${query}`;
}

/** The Yerushalmi tractate the staging trial reads. */
export const YERUSHALMI_BERAKHOT = 'Jerusalem Talmud Berakhot';
