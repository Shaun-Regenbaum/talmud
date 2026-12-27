/**
 * Every address in the Tanach app, in one place.
 *
 * A chapter is /chapter/<Book>/<chapter>, with the spaces in a book name
 * written as underscores, the way Sefaria writes them: /chapter/I_Samuel/3.
 * The other pages are plain paths: /usage, /align, /connect, /changelog, /tutorial. Reader options
 * such as ?lang=he and ?nikud=0 stay in the query string.
 *
 * Build in-app links with these helpers, never by hand, so an address only
 * ever changes here. This file has no browser code, so the Worker uses it
 * too. The chapter address itself is in @corpus/core/links/tanach, because the
 * Talmud app links verses to their chapter here as well.
 *
 * A chapter was once /?book=Genesis&chapter=1, and the usage dashboard's tabs
 * were /usage#usage/cost. legacyPath() turns those old addresses into new
 * ones, so links people saved or shared keep working.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { chapterHref } from '@corpus/core/links/tanach';

export { bookFromSlug, bookToSlug, chapterHref } from '@corpus/core/links/tanach';

/** Pages with their own address, besides the reader. */
export const PAGES = ['usage', 'align', 'connect', 'changelog', 'tutorial', 'archaeology'] as const;
export type PageName = (typeof PAGES)[number];

/**
 * A page and the parts under it, each encoded: pageHref('usage') is /usage,
 * pageHref('usage', 'cost') is /usage/cost.
 */
export function pageHref(name: PageName, ...parts: string[]): string {
  return ['', name, ...parts.map(encodeURIComponent)].join('/');
}

/**
 * The alignment workbench for a chapter: /align?book=Genesis&chapter=1. The
 * chapter is one of the workbench's options, so it stays in the query string.
 */
export function alignHref(book: string, chapter: number, lang?: ContentLang): string {
  const query = new URLSearchParams({ book, chapter: String(chapter) });
  if (lang) query.set('lang', lang);
  return `${pageHref('align')}?${query}`;
}

/**
 * The release history, remembering the chapter its "back to reader" link
 * returns to: /changelog?book=Genesis&chapter=1.
 */
export function changelogHref(book: string, chapter: number, lang?: ContentLang): string {
  const query = new URLSearchParams({ book, chapter: String(chapter) });
  if (lang) query.set('lang', lang);
  return `${pageHref('changelog')}?${query}`;
}

/**
 * The current address for an old one, or null when the address is already
 * current or is not an old app address.
 *
 * - /?book=Genesis&chapter=1 -> /chapter/Genesis/1. Other options (?lang=he)
 *   are kept. A ?chapter= without a ?book= was ignored by the reader, which
 *   opened the week's portion, so it is dropped.
 * - /usage#usage/cost -> /usage/cost
 */
export function legacyPath(url: URL): string | null {
  if (/^\/usage\/?$/.test(url.pathname)) {
    const tab = /^#usage\/([^/]+)$/.exec(url.hash)?.[1];
    // The tab name after the old # was already encoded, so it is kept as is.
    return tab ? `${pageHref('usage')}/${tab}${url.search}` : null;
  }
  if (url.pathname !== '/') return null;
  const params = new URLSearchParams(url.search);
  const book = params.get('book');
  const chapter = params.get('chapter');
  if (book === null && chapter === null) return null;
  params.delete('book');
  params.delete('chapter');
  const rest = params.toString();
  const here = book ? chapterHref(book, chapter ?? undefined) : '/';
  return `${here}${rest ? `?${rest}` : ''}${url.hash}`;
}
