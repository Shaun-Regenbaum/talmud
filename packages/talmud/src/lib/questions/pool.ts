/**
 * Source pool for the Questions chip.
 *
 * An answer may only lean on passages from a numbered list we build from text
 * we already hold: the Gemara lines of the daf and the Rashi / Tosafot /
 * rishonim comments Sefaria links to it. The model cites a passage by its id
 * ("G3", "C12") and gives the words it relies on. `groundAnswers` then checks
 * every citation against the real text and swaps in our own copy of the passage,
 * so a reader never sees a quote or a source the model made up.
 *
 * Pure functions: no network, no KV. The worker builds the pool, the check
 * pass in `lib/check/passes.ts` grounds the model output against it.
 */

import { normalizeHebrew } from '../place/verbatim';
import type { RishonComment } from '../sefref/sefaria/client';

/** gemara = a line of this daf; commentary = Rashi, Tosafot, rishonim;
 *  parallel = a passage Sefaria links from this daf (another Gemara, Mishnah,
 *  Tosefta, Yerushalmi, Midrash, Tanakh); code = a Rambam / Tur / Shulchan Arukh
 *  ruling linked to the daf. */
export type PoolKind = 'gemara' | 'commentary' | 'parallel' | 'code';

/** A linked passage the resolver hands to buildPool. */
export interface LinkedPassage {
  kind: 'parallel' | 'code';
  label: string;
  ref: string;
  hebrew: string;
  english: string;
  segStart: number;
  segEnd: number;
}

export interface PoolEntry {
  /** "G3" = Gemara line 3 of the daf (1-based), "C12" = the 12th commentary. */
  id: string;
  kind: PoolKind;
  /** "Gemara", "Rashi", "Tosafot", "Ramban", "Tosefta", "Mishneh Torah", ... */
  label: string;
  /** A ref a reader can follow (Sefaria style). */
  ref: string;
  he: string;
  en: string;
  /** Daf line (0-based) the passage sits on; commentary spans segStart..segEnd. */
  seg: number;
  segEnd: number;
}

/** A citation as stored on a finished answer. */
export interface GroundedCite {
  id: string;
  kind: PoolKind;
  label: string;
  ref: string;
  seg: number;
  segEnd: number;
  /** The words the answer leans on, verified to appear in the passage. */
  quote?: string;
  /** The passage itself (capped), so the panel can show it without a fetch. */
  he: string;
  en: string;
}

export interface GroundedClaim {
  text: string;
  cites: GroundedCite[];
  /** True when no valid citation survived: shown as the model's own reading. */
  inference: boolean;
  /** True when at least one cite carries words verified in the passage. A claim
   *  with a cite but no verified words is shown, marked "source not quoted". */
  quoted: boolean;
}

export interface GroundedQuestion {
  q: string;
  why: string;
  claims: GroundedClaim[];
  confidence: 'high' | 'medium' | 'low';
  /** Starter questions only: a first question for a newcomer, or a harder one. */
  level?: 'beginner' | 'advanced';
}

// Prompt budget. The full pool is kept for checking; only what fits is shown.
const PROMPT_HE_PER_PASSAGE = 600;
const PROMPT_TOTAL_CHARS = 140_000;
const CARD_HE_CAP = 700;
const CARD_EN_CAP = 900;

// Rashi and Tosafot first: they are what a reader expects to see cited.
const LABEL_PRIORITY = ['Rashi', 'Tosafot'];

function cap(s: string, max: number): string {
  const clean = (s ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()} …` : clean;
}

export function buildPool(input: {
  tractate: string;
  page: string;
  segmentsHe: string[];
  segmentsEn: string[];
  commentary: RishonComment[];
  /** Parallel passages and code rulings linked to the daf. */
  linked?: LinkedPassage[];
}): PoolEntry[] {
  const out: PoolEntry[] = [];
  input.segmentsHe.forEach((he, i) => {
    if (!he?.trim()) return;
    out.push({
      id: `G${i + 1}`,
      kind: 'gemara',
      label: 'Gemara',
      ref: `${input.tractate} ${input.page}:${i + 1}`,
      he: he.trim(),
      en: (input.segmentsEn[i] ?? '').trim(),
      seg: i,
      segEnd: i,
    });
  });
  const rank = (label: string) => {
    const k = LABEL_PRIORITY.indexOf(label);
    return k === -1 ? LABEL_PRIORITY.length : k;
  };
  const sorted = [...input.commentary]
    .filter((c) => (c.hebrew ?? '').trim())
    .sort((a, b) => rank(a.label) - rank(b.label) || a.segStart - b.segStart);
  sorted.forEach((c, i) => {
    out.push({
      id: `C${i + 1}`,
      kind: 'commentary',
      label: c.label,
      ref: c.ref,
      he: c.hebrew.trim(),
      en: (c.english ?? '').trim(),
      seg: c.segStart,
      segEnd: c.segEnd,
    });
  });
  // Linked passages come last: parallels (P1..) then codes (H1..), each in the
  // order of the daf line they hang from.
  const byLine = (a: LinkedPassage, b: LinkedPassage) => a.segStart - b.segStart;
  const linked = (input.linked ?? []).filter((l) => (l.hebrew ?? '').trim());
  let p = 0;
  let h = 0;
  for (const kind of ['parallel', 'code'] as const) {
    for (const l of linked.filter((x) => x.kind === kind).sort(byLine)) {
      out.push({
        id: kind === 'parallel' ? `P${++p}` : `H${++h}`,
        kind,
        label: l.label,
        ref: l.ref,
        he: l.hebrew.trim(),
        en: (l.english ?? '').trim(),
        seg: l.segStart,
        segEnd: l.segEnd,
      });
    }
  }
  return out;
}

/** The numbered list the model reads. Returns the text and the ids it shows. */
export function formatPoolForPrompt(pool: PoolEntry[]): { text: string; shown: Set<string> } {
  const shown = new Set<string>();
  const lines: string[] = [];
  let used = 0;
  for (const e of pool) {
    const body = cap(e.he, e.kind === 'gemara' ? 2000 : PROMPT_HE_PER_PASSAGE);
    const where =
      e.kind === 'commentary'
        ? ` on line ${e.seg + 1}`
        : e.kind === 'gemara'
          ? ''
          : ` (${e.ref}, linked to line ${e.seg + 1})`;
    const line = `[${e.id}] ${e.label}${where}: ${body}`;
    if (used + line.length > PROMPT_TOTAL_CHARS) break;
    lines.push(line);
    shown.add(e.id);
    used += line.length;
  }
  return { text: lines.join('\n'), shown };
}

interface RawCite {
  id?: unknown;
  quote?: unknown;
}
interface RawClaim {
  text?: unknown;
  cites?: unknown;
}
interface RawQuestion {
  level?: unknown;
  q?: unknown;
  why?: unknown;
  claims?: unknown;
  confidence?: unknown;
}

/** True when `quote` is (after Hebrew normalisation) a run of the passage. */
export function quoteInPassage(quote: string, passageHe: string): boolean {
  const q = normalizeHebrew(quote);
  if (q.split(' ').filter(Boolean).length < 2) return false;
  return normalizeHebrew(passageHe).includes(q);
}

function groundCite(raw: RawCite, byId: Map<string, PoolEntry>): GroundedCite | null {
  const id = typeof raw?.id === 'string' ? raw.id.trim().toUpperCase() : '';
  const e = byId.get(id);
  if (!e) return null;
  const quote =
    typeof raw.quote === 'string' && quoteInPassage(raw.quote, e.he) ? raw.quote.trim() : undefined;
  return {
    id: e.id,
    kind: e.kind,
    label: e.label,
    ref: e.ref,
    seg: e.seg,
    segEnd: e.segEnd,
    ...(quote ? { quote } : {}),
    he: cap(e.he, CARD_HE_CAP),
    en: cap(e.en, CARD_EN_CAP),
  };
}

export interface GroundStats {
  claims: number;
  cited: number;
  inference: number;
  droppedCites: number;
  droppedQuestions: number;
}

/**
 * Turn the model's raw `{questions:[{claims:[{text,cites:[{id,quote}]}]}]}` into
 * checked output. A cite to an id that is not in the pool is dropped; a quote
 * that is not in the cited passage is dropped (the cite stays). A claim with no
 * surviving cite is kept but marked `inference`. A question with fewer than
 * `minQuotedClaims` claims that quote a real passage is dropped: we do not ship
 * an answer with nothing behind it.
 */
export function groundAnswers(
  parsed: unknown,
  pool: PoolEntry[],
  opts: { minQuotedClaims?: number } = {},
): {
  parsed: { questions: GroundedQuestion[]; scope?: string; refusal?: string };
  stats: GroundStats;
} {
  const byId = new Map(pool.map((e) => [e.id, e]));
  const stats: GroundStats = {
    claims: 0,
    cited: 0,
    inference: 0,
    droppedCites: 0,
    droppedQuestions: 0,
  };
  const minQuoted = opts.minQuotedClaims ?? 1;
  const rawQs = Array.isArray((parsed as { questions?: unknown })?.questions)
    ? ((parsed as { questions: RawQuestion[] }).questions as RawQuestion[])
    : [];
  const questions: GroundedQuestion[] = [];
  for (const rq of rawQs) {
    const q = typeof rq?.q === 'string' ? rq.q.trim() : '';
    const rawClaims = Array.isArray(rq?.claims) ? (rq.claims as RawClaim[]) : [];
    if (!q || rawClaims.length === 0) {
      stats.droppedQuestions++;
      continue;
    }
    const claims: GroundedClaim[] = [];
    for (const rc of rawClaims) {
      const text = typeof rc?.text === 'string' ? rc.text.trim() : '';
      if (!text) continue;
      const rawCites = Array.isArray(rc.cites) ? (rc.cites as RawCite[]) : [];
      const cites: GroundedCite[] = [];
      for (const r of rawCites) {
        const g = groundCite(r, byId);
        if (g && !cites.some((x) => x.id === g.id)) cites.push(g);
        else if (!g) stats.droppedCites++;
      }
      stats.claims++;
      if (cites.length) stats.cited++;
      else stats.inference++;
      claims.push({
        text,
        cites,
        inference: cites.length === 0,
        quoted: cites.some((x) => !!x.quote),
      });
    }
    if (claims.filter((c) => c.quoted).length < minQuoted) {
      stats.droppedQuestions++;
      continue;
    }
    const conf = rq.confidence === 'high' || rq.confidence === 'low' ? rq.confidence : 'medium';
    questions.push({
      q,
      why: typeof rq.why === 'string' ? rq.why.trim() : '',
      claims,
      confidence: conf,
      ...(rq.level === 'beginner' || rq.level === 'advanced' ? { level: rq.level } : {}),
    });
  }
  const top = parsed as { scope?: unknown; refusal?: unknown } | null;
  const scope =
    top?.scope === 'on-daf' || top?.scope === 'general' || top?.scope === 'off-topic'
      ? top.scope
      : undefined;
  const refusal = typeof top?.refusal === 'string' ? top.refusal.trim() : undefined;
  return {
    parsed: {
      questions,
      ...(scope ? { scope } : {}),
      ...(refusal ? { refusal } : {}),
    },
    stats,
  };
}
