/**
 * The Yerushalmi opens in the same reader as the Bavli, addressed like a Bavli
 * page: ?tractate=Jerusalem Talmud Berakhot&page=1a. Old #yerushalmi links
 * (#yerushalmi, #yerushalmi/Berakhot/2b) land on the page they name, or on 1a.
 */
const PAGE_LINK = /^yerushalmi\/Berakhot\/([1-9]\d{0,3}[ab])$/;

/** The reader address for a #yerushalmi hash (without its leading #). */
export function yerushalmiReaderUrl(hash: string, base: string = window.location.href): string {
  const page = PAGE_LINK.exec(hash.replace(/^#/, ''))?.[1] ?? '1a';
  const url = new URL(base);
  url.hash = '';
  url.search = '';
  url.searchParams.set('tractate', 'Jerusalem Talmud Berakhot');
  url.searchParams.set('page', page);
  return url.toString();
}
