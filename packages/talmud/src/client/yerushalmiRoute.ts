import { dafHref, YERUSHALMI_BERAKHOT } from '../lib/routes';
import { pageForYerushalmiRef, type YerushalmiDafCatalog } from '../lib/yerushalmi-daf';

/**
 * The Yerushalmi opens in the same reader as the Bavli, addressed like a Bavli
 * page: /daf/Jerusalem_Talmud_Berakhot/1a. Old #yerushalmi links land on the
 * page they name: #yerushalmi/Berakhot/2b directly, and the older chapter
 * links (#yerushalmi/Berakhot/1/1/8) through the Vilna page index.
 */
const PAGE_LINK = /^yerushalmi\/Berakhot\/([1-9]\d{0,3}[ab])$/;
const CHAPTER_LINK = /^yerushalmi\/Berakhot\/([1-9]\d{0,2})\/([1-9]\d{0,2})(?:\/([1-9]\d{0,3}))?$/;

/** The reader address for a Yerushalmi page. */
export function yerushalmiPageUrl(page: string, base: string = window.location.href): string {
  return new URL(dafHref(YERUSHALMI_BERAKHOT, page), base).toString();
}

/** True for an old #yerushalmi link. */
export function isYerushalmiLink(hash: string): boolean {
  const raw = hash.replace(/^#/, '');
  return raw === 'yerushalmi' || raw.startsWith('yerushalmi/');
}

/** The reader address for a #yerushalmi hash that names a page, or 1a. */
export function yerushalmiReaderUrl(hash: string, base: string = window.location.href): string {
  return yerushalmiPageUrl(PAGE_LINK.exec(hash.replace(/^#/, ''))?.[1] ?? '1a', base);
}

/** The chapter, halakhah and passage an old chapter link names, or null. */
export function chapterLinkAddress(
  hash: string,
): { chapter: number; halakhah: number; segment?: number } | null {
  const m = CHAPTER_LINK.exec(hash.replace(/^#/, ''));
  if (!m) return null;
  return {
    chapter: Number(m[1]),
    halakhah: Number(m[2]),
    ...(m[3] ? { segment: Number(m[3]) } : {}),
  };
}

/** The reader address for an old chapter link: the Vilna page that prints it, or 1a. */
export async function chapterLinkUrl(
  hash: string,
  loadCatalog: () => Promise<YerushalmiDafCatalog> = async () => {
    const res = await fetch('/api/yerushalmi-daf/catalog');
    if (!res.ok) throw new Error(`catalog ${res.status}`);
    return (await res.json()) as YerushalmiDafCatalog;
  },
  base: string = window.location.href,
): Promise<string> {
  const address = chapterLinkAddress(hash);
  if (!address) return yerushalmiPageUrl('1a', base);
  try {
    return yerushalmiPageUrl(pageForYerushalmiRef(await loadCatalog(), address) ?? '1a', base);
  } catch {
    return yerushalmiPageUrl('1a', base);
  }
}
