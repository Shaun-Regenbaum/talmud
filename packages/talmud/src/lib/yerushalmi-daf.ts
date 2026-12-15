import type { YerushalmiVersion } from './yerushalmi';

export interface YerushalmiDafFragment {
  ref: string;
  /** Source HTML. Sanitize before display. A split segment retains its canonical ref. */
  he: string;
  /** Only present for whole segments; English has no matching Vilna word boundaries. */
  en?: string;
}
export interface YerushalmiDafSource extends YerushalmiVersion {
  url: string;
}
export interface YerushalmiDafCatalog {
  tractate: 'Berakhot';
  heTitle: string;
  pages: string[];
  /** Some chapter transitions share a printed page. Preserve both mapped ranges. */
  refs: Record<string, string[]>;
  source: { url: string; pagination: 'Vilna Pages' };
}
export interface YerushalmiDafCommentary {
  id: 'penei-moshe' | 'mareh-hapanim';
  title: string;
  heTitle: string;
  column: 'inner' | 'outer';
  availability: 'available' | 'empty' | 'unavailable';
  placement: 'source-segment';
  fragments: (YerushalmiDafFragment & { sourceRef: string })[];
  source: YerushalmiDafSource | null;
}
export interface YerushalmiDafPage {
  tractate: 'Berakhot';
  page: string;
  previous: string | null;
  next: string | null;
  ref: string;
  refs: string[];
  fragments: YerushalmiDafFragment[];
  columns: { main: string; inner: string; outer: string };
  commentaries: YerushalmiDafCommentary[];
  source: YerushalmiDafSource;
  warnings: string[];
}

/** Native links lack a word offset. For shared boundary segments, choose the first page. */
export function pageForYerushalmiRef(
  catalog: YerushalmiDafCatalog,
  address: { chapter: number; halakhah: number; segment?: number },
): string | null {
  const target = [address.chapter, address.halakhah, address.segment ?? 1];
  if (target.some((n) => !Number.isSafeInteger(n) || n < 1)) return null;
  const compare = (a: number[], b: number[]): number => {
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
  };
  for (const page of catalog.pages) {
    for (const ref of catalog.refs[page] ?? []) {
      const match =
        /^Jerusalem Talmud Berakhot ([1-9]\d*:[1-9]\d*:[1-9]\d*)(?:-([1-9]\d*(?::[1-9]\d*){0,2}))?$/.exec(
          ref,
        );
      if (!match) continue;
      const start = match[1].split(':').map(Number);
      const suffix = (match[2] ?? match[1]).split(':').map(Number);
      const end = [...start.slice(0, 3 - suffix.length), ...suffix];
      if (compare(start, target) <= 0 && compare(target, end) <= 0) return page;
    }
  }
  return null;
}

export function vilnaPageNumber(page: string): number | null {
  if (!/^[1-9]\d{0,3}[ab]$/.test(page)) return null;
  return Number(page.slice(0, -1)) * 2 - (page.endsWith('a') ? 1 : 0);
}
export function vilnaPageLabel(value: number): string {
  return `${Math.ceil(value / 2)}${value % 2 ? 'a' : 'b'}`;
}
