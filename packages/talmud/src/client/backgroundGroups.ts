/**
 * Whole-daf Background: the terms/concepts a reader needs to follow the daf,
 * grouped into themed categories. DOM-free types + the pure normalizer that
 * canonicalizes the `daf-background.concepts` LLM output for display. Kept in its
 * own module (no JSX / no solid imports) so it's cheaply unit-testable in the
 * node project — the renderer (BackgroundGroups in ArgumentSidebar.tsx) imports
 * from here.
 */

export type BackgroundCategory = 'legal-concepts' | 'realia' | 'assumed-prior';
export interface BackgroundTerm {
  term: string;
  termHe?: string;
  gloss: string;
}
export interface BackgroundGroup {
  category: BackgroundCategory;
  terms: BackgroundTerm[];
}

/** Fixed display order — also the allowlist of known categories. (No 'persons':
 *  who-argues-what is the daf's argument, owned by the Overview pill.) */
export const BACKGROUND_CATEGORY_ORDER: BackgroundCategory[] = [
  'legal-concepts',
  'realia',
  'assumed-prior',
];

/** Canonicalize the LLM's background groups for display: keep only known
 *  categories that actually carry usable terms, in the fixed order, merging any
 *  duplicate category emissions and dropping terms missing a label or gloss.
 *  Pure (no DOM) so the grouping is unit-testable, mirroring filterFlowConnections. */
export function orderBackgroundGroups(groups: BackgroundGroup[] | undefined): BackgroundGroup[] {
  if (!Array.isArray(groups)) return [];
  const byCat = new Map<BackgroundCategory, BackgroundTerm[]>();
  for (const g of groups) {
    if (!g || !BACKGROUND_CATEGORY_ORDER.includes(g.category) || !Array.isArray(g.terms)) continue;
    const terms = g.terms.filter(
      (tm) =>
        tm &&
        typeof tm.term === 'string' &&
        tm.term.trim() &&
        typeof tm.gloss === 'string' &&
        tm.gloss.trim(),
    );
    if (terms.length === 0) continue;
    const existing = byCat.get(g.category);
    if (existing) existing.push(...terms);
    else byCat.set(g.category, [...terms]);
  }
  return BACKGROUND_CATEGORY_ORDER.filter((c) => byCat.has(c)).map((c) => ({
    category: c,
    terms: byCat.get(c)!,
  }));
}

export interface PartitionedBackground {
  /** Top 3–5 essential concepts shown expanded first (empty when the whole
   *  daf only has <=5 terms, in which case all groups stay expanded). */
  essential: BackgroundTerm[];
  /** Remaining terms in their canonical categories, collapsed by default when
   *  `essential` is non-empty. */
  restGroups: BackgroundGroup[];
  /** True when the daf is large enough to prioritize & collapse secondary groups. */
  prioritized: boolean;
}

const NIKUD_RE = /[\u0591-\u05bd\u05bf-\u05c7]/g;

function stripNikud(s: string): string {
  return s
    .replace(/\u05be/g, ' ')
    .replace(NIKUD_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findLatinWord(haystack: string, needle: string): number {
  if (needle.length < 3) return -1;
  const re = new RegExp(`(?<![a-z0-9])${escapeRe(needle)}(?![a-z0-9])`);
  const m = re.exec(haystack);
  return m ? m.index : -1;
}

function matchPositionIn(haystack: string, haystackNoNikud: string, tm: BackgroundTerm): number {
  let best = Number.POSITIVE_INFINITY;
  const he = tm.termHe ? stripNikud(tm.termHe) : '';
  if (he.length >= 3) {
    const i = haystackNoNikud.indexOf(he);
    if (i >= 0 && i < best) best = i;
  }
  const label = tm.term.trim().toLowerCase();
  if (label.length >= 3) {
    // Try full label first, then the lead phrase before a dash (e.g. "Leviticus 27:10 — ...")
    const i = findLatinWord(haystack, label);
    if (i >= 0 && i < best) best = i;
    const beforeDash = label.split(/\s+[—–-]\s+/)[0]?.trim() ?? '';
    if (beforeDash.length >= 4 && beforeDash !== label) {
      const j = findLatinWord(haystack, beforeDash);
      if (j >= 0 && j < best) best = j;
    }
  }
  return best;
}

/** Split normalized background groups into a compact top tier of essential
 *  concepts (expanded by default) and the remaining categories (collapsed by
 *  default). Terms explicitly named in the Background intro sentence come first
 *  in the order mentioned, followed by terms named in the Daf Overview, then
 *  top legal concepts. Dapim with <=5 total terms are left flat and expanded. */
export function partitionBackgroundTerms(
  groups: BackgroundGroup[],
  opts: { introText?: string | null; overviewText?: string | null; maxEssential?: number } = {},
): PartitionedBackground {
  const total = groups.reduce((acc, g) => acc + g.terms.length, 0);
  if (total <= 5) {
    return { essential: [], restGroups: groups, prioritized: false };
  }

  const maxEssential = opts.maxEssential ?? 5;
  const introLower = (opts.introText ?? '').toLowerCase();
  const introNoNikud = stripNikud(opts.introText ?? '');
  const ovLower = (opts.overviewText ?? '').toLowerCase();
  const ovNoNikud = stripNikud(opts.overviewText ?? '');

  interface Candidate {
    category: BackgroundCategory;
    term: BackgroundTerm;
    catOrder: number;
    termIdx: number;
    introPos: number;
    ovPos: number;
    tier: number;
  }

  const candidates: Candidate[] = [];
  groups.forEach((g, catOrder) => {
    g.terms.forEach((tm, termIdx) => {
      const introPos = introLower ? matchPositionIn(introLower, introNoNikud, tm) : Infinity;
      const ovPos = ovLower ? matchPositionIn(ovLower, ovNoNikud, tm) : Infinity;
      let tier = 3;
      if (introPos < Infinity) tier = 0;
      else if (ovPos < Infinity) tier = 1;
      else if (g.category === 'legal-concepts') tier = 2;
      candidates.push({ category: g.category, term: tm, catOrder, termIdx, introPos, ovPos, tier });
    });
  });

  candidates.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.tier === 0 && a.introPos !== b.introPos) return a.introPos - b.introPos;
    if (a.tier === 1 && a.ovPos !== b.ovPos) return a.ovPos - b.ovPos;
    if (a.catOrder !== b.catOrder) return a.catOrder - b.catOrder;
    return a.termIdx - b.termIdx;
  });

  // Take all terms named directly in the intro sentence (up to maxEssential),
  // padding to at least 4 items using overview matches / top legal concepts.
  const pickedSet = new Set<BackgroundTerm>();
  const essential: BackgroundTerm[] = [];
  for (const c of candidates) {
    if (essential.length >= maxEssential) break;
    if (c.tier === 0) {
      essential.push(c.term);
      pickedSet.add(c.term);
    }
  }
  const targetMin = Math.min(4, maxEssential, Math.max(0, total - 2));
  for (const c of candidates) {
    if (essential.length >= targetMin) break;
    if (pickedSet.has(c.term)) continue;
    if (c.tier <= 2) {
      essential.push(c.term);
      pickedSet.add(c.term);
    }
  }

  const restGroups: BackgroundGroup[] = [];
  for (const g of groups) {
    const remaining = g.terms.filter((tm) => !pickedSet.has(tm));
    if (remaining.length > 0) {
      restGroups.push({ category: g.category, terms: remaining });
    }
  }

  if (restGroups.length === 0 || essential.length === 0) {
    return { essential: [], restGroups: groups, prioritized: false };
  }
  return { essential, restGroups, prioritized: true };
}
