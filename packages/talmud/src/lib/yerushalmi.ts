import type { SpineDef } from '@corpus/core/model/spine';

export interface YerushalmiAddress {
  chapter: number;
  halakhah: number;
}

export interface YerushalmiCatalog {
  tractate: 'Berakhot';
  heTitle: string;
  /** Halakhah count for each chapter, in source order. */
  chapters: number[];
  /** Source segment counts indexed by chapter, then halakhah (both zero-based). */
  segmentCounts: number[][];
}

export interface YerushalmiVersion {
  title: string;
  license: string;
  source: string;
}

export interface YerushalmiSegment {
  ref: string;
  /** Source HTML, including footnotes. Sanitize before rendering. */
  he: string;
  en: string;
}

export interface YerushalmiPage extends YerushalmiAddress {
  ref: string;
  heRef: string;
  segments: YerushalmiSegment[];
  previous: YerushalmiAddress | null;
  next: YerushalmiAddress | null;
  versions: { he: YerushalmiVersion; en: YerushalmiVersion };
}

export type YerushalmiPassage = YerushalmiPage;

export const YERUSHALMI_BOOK = 'Jerusalem Talmud Berakhot';
export const YERUSHALMI_VERSIONS = {
  he: 'The Jerusalem Talmud, edition by Heinrich W. Guggenheimer. Berlin, De Gruyter, 1999-2015',
  en: 'The Jerusalem Talmud, translation and commentary by Heinrich W. Guggenheimer. Berlin, De Gruyter, 1999-2015',
} as const;

export const YERUSHALMI_SPINE: SpineDef = {
  id: 'yerushalmi',
  kind: 'text',
  levels: ['tractate', 'chapter', 'halakhah', 'segment'],
  ordered: true,
};

export function parseYerushalmiAddress(
  chapter: string,
  halakhah: string,
): YerushalmiAddress | null {
  if (!/^[1-9]\d*$/.test(chapter) || !/^[1-9]\d*$/.test(halakhah)) return null;
  const address = { chapter: Number(chapter), halakhah: Number(halakhah) };
  return Number.isSafeInteger(address.chapter) && Number.isSafeInteger(address.halakhah)
    ? address
    : null;
}

export function yerushalmiRef(address: YerushalmiAddress, segment?: number): string {
  if (
    !Number.isSafeInteger(address.chapter) ||
    address.chapter < 1 ||
    !Number.isSafeInteger(address.halakhah) ||
    address.halakhah < 1 ||
    (segment !== undefined && (!Number.isSafeInteger(segment) || segment < 1))
  )
    throw new RangeError('Invalid Yerushalmi address');
  return `${YERUSHALMI_BOOK} ${address.chapter}:${address.halakhah}${segment === undefined ? '' : `:${segment}`}`;
}

export function yerushalmiInRange(catalog: YerushalmiCatalog, address: YerushalmiAddress): boolean {
  return (
    Number.isSafeInteger(address.chapter) &&
    Number.isSafeInteger(address.halakhah) &&
    address.chapter >= 1 &&
    address.chapter <= catalog.chapters.length &&
    address.halakhah >= 1 &&
    address.halakhah <= catalog.chapters[address.chapter - 1]
  );
}

export function yerushalmiNeighbors(catalog: YerushalmiCatalog, address: YerushalmiAddress) {
  if (!yerushalmiInRange(catalog, address)) throw new RangeError('Yerushalmi address out of range');
  const { chapter, halakhah } = address;
  const previous: YerushalmiAddress | null =
    halakhah > 1
      ? { chapter, halakhah: halakhah - 1 }
      : chapter > 1
        ? { chapter: chapter - 1, halakhah: catalog.chapters[chapter - 2] }
        : null;
  const next: YerushalmiAddress | null =
    halakhah < catalog.chapters[chapter - 1]
      ? { chapter, halakhah: halakhah + 1 }
      : chapter < catalog.chapters.length
        ? { chapter: chapter + 1, halakhah: 1 }
        : null;
  return { previous, next };
}
