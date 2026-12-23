import type { YerushalmiVersion } from './yerushalmi';

export interface YerushalmiDafFragment {
  ref: string;
  /** Source HTML. Sanitize before display. A split segment retains its canonical ref. */
  he: string;
  /** Only present for whole segments; English has no matching Vilna word boundaries. */
  en?: string;
  /** Part of this segment is printed on a neighboring page. */
  partial?: boolean;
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
export type YerushalmiCommentaryId = 'penei-moshe' | 'korban-haedah' | 'mareh-hapanim' | 'sirilio';
export interface YerushalmiCommentaryDef {
  id: YerushalmiCommentaryId;
  /** Sefaria collective title; a ref reads "<title> on Jerusalem Talmud <Tractate> c:h:s:n". */
  title: string;
  heTitle: string;
  /** Pinned Sefaria Hebrew versionTitle. Any other edition is rejected. */
  version: string;
}
const PIOTRKOW = 'Piotrków, 1898-1900';
export const YERUSHALMI_COMMENTARIES: Record<YerushalmiCommentaryId, YerushalmiCommentaryDef> = {
  'penei-moshe': { id: 'penei-moshe', title: 'Penei Moshe', heTitle: 'פני משה', version: PIOTRKOW },
  'korban-haedah': {
    id: 'korban-haedah',
    title: 'Korban HaEdah',
    heTitle: 'קרבן העדה',
    version: PIOTRKOW,
  },
  'mareh-hapanim': {
    id: 'mareh-hapanim',
    title: 'Mareh HaPanim',
    heTitle: 'מראה הפנים',
    version: PIOTRKOW,
  },
  // Sefaria lists this edition's license as "unknown". Chosen deliberately for its dense notes.
  sirilio: {
    id: 'sirilio',
    title: 'Sirilio',
    heTitle: 'פירוש שלמה סיריליו',
    version: 'Jerusalem, 1934-1967',
  },
};

/**
 * The commentary beside the outer edge of the page. Penei Moshe is always inner.
 * Korban HaEdah wherever Sefaria has it (Moed, Nashim, Sanhedrin, Shevuot, Makkot).
 * Its author never wrote on Zeraim, so Zeraim takes Sirilio. The rest take Mareh HaPanim.
 * Checked against Sefaria's index on 2026-12-16.
 */
const OUTER_COMMENTARY: Record<string, YerushalmiCommentaryId> = {
  // Zeraim
  Berakhot: 'sirilio',
  Peah: 'sirilio',
  Demai: 'sirilio',
  Kilayim: 'sirilio',
  Sheviit: 'sirilio',
  Terumot: 'sirilio',
  Maasrot: 'sirilio',
  'Maaser Sheni': 'sirilio',
  Challah: 'sirilio',
  Orlah: 'sirilio',
  Bikkurim: 'sirilio',
  // Moed
  Shabbat: 'korban-haedah',
  Eruvin: 'korban-haedah',
  Pesachim: 'korban-haedah',
  Yoma: 'korban-haedah',
  Shekalim: 'korban-haedah',
  Sukkah: 'korban-haedah',
  'Rosh Hashanah': 'korban-haedah',
  Beitzah: 'korban-haedah',
  Taanit: 'korban-haedah',
  Megillah: 'korban-haedah',
  Chagigah: 'korban-haedah',
  'Moed Katan': 'korban-haedah',
  // Nashim
  Yevamot: 'korban-haedah',
  Sotah: 'korban-haedah',
  Ketubot: 'korban-haedah',
  Nedarim: 'korban-haedah',
  Nazir: 'korban-haedah',
  Gittin: 'korban-haedah',
  Kiddushin: 'korban-haedah',
  // Nezikin
  'Bava Kamma': 'mareh-hapanim',
  'Bava Metzia': 'mareh-hapanim',
  'Bava Batra': 'mareh-hapanim',
  Sanhedrin: 'korban-haedah',
  Shevuot: 'korban-haedah',
  'Avodah Zarah': 'mareh-hapanim',
  Makkot: 'korban-haedah',
  Horayot: 'mareh-hapanim',
  // Tahorot
  Niddah: 'mareh-hapanim',
};

/** Inner then outer column for a tractate, or null for a name that is not a Yerushalmi tractate. */
export function yerushalmiCommentaryColumns(
  tractate: string,
): [YerushalmiCommentaryDef, YerushalmiCommentaryDef] | null {
  const outer = Object.hasOwn(OUTER_COMMENTARY, tractate) ? OUTER_COMMENTARY[tractate] : null;
  return outer ? [YERUSHALMI_COMMENTARIES['penei-moshe'], YERUSHALMI_COMMENTARIES[outer]] : null;
}

/** The pinned commentary a ref belongs to, from its "<title> on Jerusalem Talmud " prefix. */
export function yerushalmiCommentaryForRef(ref: string): YerushalmiCommentaryDef | null {
  return (
    Object.values(YERUSHALMI_COMMENTARIES).find((c) =>
      ref.startsWith(`${c.title} on Jerusalem Talmud `),
    ) ?? null
  );
}

export interface YerushalmiDafCommentary {
  id: YerushalmiCommentaryId;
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
