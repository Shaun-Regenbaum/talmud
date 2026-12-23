/**
 * Physical topography & multi-weight model of a daf — computes coverage,
 * complexity, and three scholar-attention weights purely from live cached
 * daf-view data (zero extra API calls):
 *   - Commentators / Rishonim weight (Rashi, Tosafot, Ramban, Rashba, Rif, ...)
 *   - Halachic weight (practical rulings & codes: Rambam, Tur, Shulchan Aruch, Rema)
 *   - Aggadic weight (stories, homiletics, ethics)
 *
 * Also reads cached starter questions, top background terms, and Tidbit teaser
 * for the upgraded Daf Overview.
 */

import type { StatementSpine as StatementSpineData } from '../lib/typing/statementSpine';
import { type BackgroundGroup, orderBackgroundGroups } from './backgroundGroups';
import type { CommentaryAnchorIndex } from './commentaryAnchorIndex';
import { dafViewPiecesByProducer, dafViewVersion, dafViewWholeDafResult } from './dafViewStore';
import { lang } from './i18n';
import type { Section } from './shapes';

export type RegionKind = 'mishnah' | 'story' | 'dispute' | 'dialectic' | 'transition';

/** Active weight lens shared by the Skyline and the stepped Gemara margin spine. */
export type WeightLens = 'all' | 'commentators' | 'halacha' | 'aggadah';

/** Practical applicability era of a Halacha ruling, inferred deterministically
 *  from its codifiers (Tur / Shulchan Aruch / Rema = applies today; Rambam-only
 *  = classified by Mishneh Torah treatise into Temple, Sanhedrin, or Land of Israel). */
export type HalachaEra = 'today' | 'land' | 'temple' | 'sanhedrin' | 'historical' | 'discussed';

export const HALACHA_ERA_STYLE: Record<
  HalachaEra,
  { color: string; i18nKey: string; shortKey: string }
> = {
  today: { color: '#1f4f82', i18nKey: 'argmap.era.today', shortKey: 'argmap.era.todayShort' },
  land: { color: '#3b6b50', i18nKey: 'argmap.era.land', shortKey: 'argmap.era.landShort' },
  temple: { color: '#8a582e', i18nKey: 'argmap.era.temple', shortKey: 'argmap.era.templeShort' },
  sanhedrin: {
    color: '#6b4a69',
    i18nKey: 'argmap.era.sanhedrin',
    shortKey: 'argmap.era.sanhedrinShort',
  },
  historical: {
    color: '#665e54',
    i18nKey: 'argmap.era.historical',
    shortKey: 'argmap.era.historicalShort',
  },
  discussed: {
    color: '#526b80',
    i18nKey: 'argmap.era.discussed',
    shortKey: 'argmap.lawShort',
  },
};

export const WEIGHT_STYLE: Record<
  Exclude<WeightLens, 'all'>,
  { color: string; soft: string; label: string; shortLabel: string }
> = {
  commentators: {
    color: '#b8863b',
    soft: '#f8f2e4',
    label: 'Rishonim & commentaries',
    shortLabel: 'Rishonim',
  },
  halacha: {
    color: '#2b5c8f',
    soft: '#eaf2fa',
    label: 'Practical halacha',
    shortLabel: 'Halacha',
  },
  aggadah: {
    color: '#7b4ca0',
    soft: '#f4edf9',
    label: 'Aggadah & stories',
    shortLabel: 'Aggadah',
  },
};

export interface SectionTypeProfileLite {
  unit: { startSegIdx: number; endSegIdx: number };
  primary: string;
  isDispute: boolean;
}

export interface SectionSpineLite {
  index: number;
  title: string;
  spine: StatementSpineData;
  moves: Array<{
    startSegIdx: number;
    endSegIdx: number;
    excerpt?: string;
    fields: { id: string; summary?: string };
  }>;
}

export interface DafRegion {
  index: number;
  title: string;
  startSeg: number;
  endSeg: number;
  kind: RegionKind;
  /** Share of the daf's Gemara text (0..1, sums to ~1 across all sections). */
  coverage: number;
  /** Rounded percentage for display (e.g. 28). */
  pct: number;
  /** Complexity score (0.12..1.0) driving visual elevation / thickness. */
  complexity: number;
  complexityLabel: 'Light' | 'Moderate' | 'Dense';
  moveCount: number;
  questionCount: number;
  objectionCount: number;
  isTeiku: boolean;

  // --- Commentator / Rishonim weight ---
  rashiCount: number;
  tosafotCount: number;
  /** Total comment entries across all Rishonim (including Rashi/Tosafot) in this stretch. */
  rishonimComments: number;
  /** Unique Rishonim works (excluding Rashi & Tosafot) commenting here, e.g. Rashba, Rif, Meiri. */
  rishonimWorks: string[];
  /** Count of unique commentator works (Rashi + Tosafot + Rishonim) active here. */
  totalCommentatorWorks: number;
  /** Normalized commentator attention weight (0..1 relative to the daf's peak). */
  commentaryWeight: number;
  heavyCommentary: boolean;

  // --- Practical Halacha weight ---
  halachaCount: number;
  halachaTopics: string[];
  halachaCodes: string[];
  hasHalachaDispute: boolean;
  /** Primary applicability era of halacha in this section (null when halachaCount === 0). */
  halachaEra: HalachaEra | null;
  /** Normalized halachic weight (0..1). */
  halachaWeight: number;

  // --- Aggadic / Story weight ---
  aggadahCount: number;
  aggadahTitles: string[];
  aggadahSharePct: number;
  /** Normalized aggadic weight (0..1). */
  aggadahWeight: number;

  hasEmbeddedStory: boolean;
  storyTitle?: string;
}

export interface DafPhysicalSummary {
  regions: DafRegion[];
  realPartCount: number;
  totalQuestions: number;
  totalObjections: number;
  teikuCount: number;
  storyCount: number;
  transitionCount: number;
  storySharePct: number;
  halachaCount: number;
  totalRishonimComments: number;
  uniqueRishonimWorks: string[];
  hasCommentaryData: boolean;
  hasHalachaData: boolean;
  hasAggadahData: boolean;
  paceLabel: string;
}

export interface OverviewContextItem {
  id: string;
  title: string;
  tag: 'Concept' | 'Halacha' | 'Story' | 'Question' | 'Tidbit';
  tagColor: string;
  paragraphs: string[];
  codes?: string[];
  startSeg?: number;
  endSeg?: number;
  action?: {
    label: string;
    kind: 'halacha' | 'story' | 'tidbit' | 'background';
    index?: number;
    matchTitle?: string;
  };
}

export interface DafOverviewBriefData {
  contextItems: OverviewContextItem[];
  totalConceptCount: number;
}

export const REGION_STYLE: Record<
  RegionKind,
  { fill: string; stroke: string; soft: string; label: string }
> = {
  mishnah: {
    fill: '#9c8b70',
    stroke: '#7c6d54',
    soft: '#f5f1e8',
    label: 'Mishnah',
  },
  dialectic: {
    fill: '#3c6e8c',
    stroke: '#2b5269',
    soft: '#eef5f9',
    label: 'Back & forth',
  },
  dispute: {
    fill: '#9b3536',
    stroke: '#7a2526',
    soft: '#faeeee',
    label: 'Dispute',
  },
  story: {
    fill: '#7b4ca0',
    stroke: '#5e367d',
    soft: '#f5effa',
    label: 'Story',
  },
  transition: {
    fill: '#d6d2c8',
    stroke: '#bdb8ac',
    soft: '#f7f6f2',
    label: 'Break',
  },
};

function isFiller(sec: Section, spine?: SectionSpineLite): boolean {
  if (/^transition\s+to\s+/i.test((sec.title ?? '').trim())) return true;
  if (/^siman\s+for\s+/i.test((sec.title ?? '').trim())) return true;
  if (spine && spine.spine.nodes.length === 1 && spine.spine.nodes[0].role === 'shift') return true;
  return false;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

interface RawSpanInst {
  startSegIdx?: number;
  endSegIdx?: number;
  segIdx?: number;
  fields?: Record<string, unknown>;
}

function readCachedInstances(producerId: string, tractate: string, page: string): RawSpanInst[] {
  void dafViewVersion();
  const res = dafViewWholeDafResult(producerId, tractate, page, lang());
  const parsed = res?.parsed as { instances?: RawSpanInst[] } | undefined;
  return Array.isArray(parsed?.instances) ? parsed.instances : [];
}

function readCachedBgTerms(tractate: string, page: string): BackgroundGroup[] {
  void dafViewVersion();
  const res = dafViewWholeDafResult('daf-background.concepts', tractate, page, lang());
  const parsed = res?.parsed as { groups?: BackgroundGroup[] } | undefined;
  return orderBackgroundGroups(parsed?.groups);
}

function slugHint(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 20);
}

interface CodificationInfo {
  codes: string[];
  disputed: boolean;
  era: HalachaEra;
}

const LAND_MT_RE =
  /heave offering|tithe|first fruit|gifts to the poor|sabbatical|jubilee|diverse (?:kinds|species)|dough offering|terumot|maaser|bikkurim|shmita|shemita|kilayim|challah|תרומ(?:ות|ה)|מעשר|ביכורים|בכורים|מתנות עניים|שמיטה|יובל|כלאי?ים|חלה/i;

const TEMPLE_MT_RE =
  /temple|chosen house|vessels|sanctuary|altar|sacrific|daily offering|additional offering|festival offering|offerings for unintentional|atonement|trespass|paschal|sheqel|shekel|firstling|substitut|defile|red heifer|immersion pool|appraisal|devoted property|nazarite|korban|temurah|meilah|bechorot|nazir|tumah|parah|בית הבחירה|כלי המקדש|ביאת ה?מקדש|איסורי מזבח|מעשה הקו?רבנות|תמיד(?:ין|ים)|פסולי המוקדשין|עבודת יום|מעילה|קו?רבן פסח|חגיגה|שקלים|בכורות|שגגות|מחוסרי כפרה|תמורה|טומא(?:ת|ות)|פרה אדומה|משכב ומושב|כלים|מקוו?אות|ערכ(?:ין|ים)|נזירות/i;

const SANHEDRIN_MT_RE =
  /sanhedrin|new month|kings and wars|rebels|murderer|testimony|virgin maiden|infidelity|slaves|sotah|mamrim|kiddush hachodesh|סנהדרין|קידוש החודש|מלכים|ממרים|רוצח|עדות|נערה בתולה|סוטה|עבדים/i;

function hasCodRef(entry: unknown): boolean {
  if (!entry) return false;
  if (typeof entry === 'string') return entry.trim().length > 0;
  if (typeof entry === 'object') {
    const ref = (entry as { ref?: unknown }).ref;
    return typeof ref === 'string' && ref.trim().length > 0;
  }
  return false;
}

/** Classify a halacha ruling's practical era purely from its codifiers.
 *  Tur / Shulchan Aruch / Rema codify practical post-Temple halacha ("today").
 *  Rambam-only rulings are classified by their Mishneh Torah book. */
export function classifyHalachaEra(
  cod:
    | {
        mishnehTorah?: { ref?: string } | null;
        tur?: unknown;
        shulchanAruch?: unknown;
        rema?: unknown;
      }
    | null
    | undefined,
): HalachaEra {
  if (!cod) return 'discussed';
  if (hasCodRef(cod.shulchanAruch) || hasCodRef(cod.tur) || hasCodRef(cod.rema)) return 'today';
  if (!hasCodRef(cod.mishnehTorah)) return 'discussed';
  const ref = String(cod.mishnehTorah?.ref ?? '');
  if (LAND_MT_RE.test(ref)) return 'land';
  if (TEMPLE_MT_RE.test(ref)) return 'temple';
  if (SANHEDRIN_MT_RE.test(ref)) return 'sanhedrin';
  return 'historical';
}

const ERA_PRIORITY: HalachaEra[] = [
  'today',
  'land',
  'temple',
  'sanhedrin',
  'historical',
  'discussed',
];

function pickPrimaryEra(eras: HalachaEra[]): HalachaEra | null {
  if (eras.length === 0) return null;
  for (const e of ERA_PRIORITY) {
    if (eras.includes(e)) return e;
  }
  return eras[0];
}

function buildHalachaCodificationMap(
  tractate: string,
  page: string,
  halachot: RawSpanInst[],
): Map<number, CodificationInfo> {
  void dafViewVersion();
  const codPieces = dafViewPiecesByProducer('halacha.codification', tractate, page, lang());
  const dispPieces = dafViewPiecesByProducer('halacha.dispute', tractate, page, lang());
  const map = new Map<number, CodificationInfo>();

  halachot.forEach((h, idx) => {
    const topic = String(h.fields?.topic ?? '');
    const hint = slugHint(topic);
    const cod = codPieces.find((p) => {
      const id = (p.instanceId ?? '').toLowerCase();
      const lbl = (p.instanceLabel ?? '').toLowerCase();
      const prefix = hint.slice(0, 14);
      return (
        (prefix.length >= 4 && (id.includes(prefix) || lbl.includes(prefix))) ||
        (topic.length > 0 && lbl === topic.toLowerCase())
      );
    });
    const parsedCod = cod?.parsed as
      | {
          mishnehTorah?: { ref?: string } | null;
          tur?: unknown;
          shulchanAruch?: unknown;
          rema?: unknown;
        }
      | undefined;
    const codes: string[] = [];
    if (hasCodRef(parsedCod?.mishnehTorah)) codes.push('Rambam');
    if (hasCodRef(parsedCod?.tur)) codes.push('Tur');
    if (hasCodRef(parsedCod?.shulchanAruch)) codes.push('Shulchan Aruch');
    if (hasCodRef(parsedCod?.rema)) codes.push('Rema');

    const disp = dispPieces.find((p) => {
      const id = (p.instanceId ?? '').toLowerCase();
      const lbl = (p.instanceLabel ?? '').toLowerCase();
      const prefix = hint.slice(0, 14);
      return (
        (prefix.length >= 4 && (id.includes(prefix) || lbl.includes(prefix))) ||
        (topic.length > 0 && lbl === topic.toLowerCase())
      );
    });
    const parsedDisp = disp?.parsed as { present?: boolean } | undefined;
    map.set(idx, { codes, disputed: !!parsedDisp?.present, era: classifyHalachaEra(parsedCod) });
  });
  return map;
}

const STOP_WORDS = new Set([
  'the',
  'of',
  'on',
  'in',
  'for',
  'to',
  'a',
  'an',
  'and',
  'or',
  'is',
  'are',
  'was',
  'were',
  'why',
  'what',
  'how',
  'does',
  'do',
  'about',
  'this',
  'that',
  'from',
  'with',
  'when',
  'not',
  'one',
  'two',
  'three',
  'four',
  'prohibition',
  'entering',
  'number',
  'verse',
  'verses',
  'mishnah',
  'mishna',
  'gemara',
  'daf',
  'law',
  'laws',
  'rule',
  'ruling',
  'practice',
  'regarding',
  'between',
  'front',
  'before',
  'speaking',
  'reciting',
  'main',
  'topic',
  'question',
  'discusses',
  'discussion',
  'item',
  'items',
  'found',
  'lost',
  'king',
  'night',
]);

function normalizeStem(w: string): string {
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ches') || w.endsWith('shes')) return w.slice(0, -2);
  if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
  return w;
}

function extractKeywords(text: string): Set<string> {
  const out = new Set<string>();
  const tokens = text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .split(/[^a-z0-9\u0590-\u05ff]+/);
  for (const raw of tokens) {
    if (raw.length < 3 || STOP_WORDS.has(raw)) continue;
    out.add(normalizeStem(raw));
  }
  return out;
}

function overlapCount(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n += 1;
  return n;
}

function earliestOverviewPos(overviewLower: string, keys: Set<string>): number {
  if (!overviewLower || keys.size === 0) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  const overviewClean = overviewLower.replace(/['’`]/g, '');
  for (const k of keys) {
    const idx = overviewClean.indexOf(k);
    if (idx >= 0 && idx < best) best = idx;
  }
  return best;
}

function stripNumberPrefix(title: string): string {
  return title
    .replace(/^the\s+(three|four|two|five)\s+/i, '')
    .replace(/^the\s+/i, '')
    .trim();
}

/** Build ONE clean, deduplicated collapsed context list for Daf Overview,
 *  merging overlapping concepts, Halacha, stories, questions, and Tidbit and
 *  ordering items to match what the Daf Overview paragraph actually mentions. */
export function readDafOverviewBrief(tractate: string, page: string): DafOverviewBriefData {
  void dafViewVersion();
  const l = lang();

  const overviewSynth = (
    dafViewWholeDafResult('argument-overview.synthesis', tractate, page, l)?.parsed as
      | { synthesis?: string }
      | undefined
  )?.synthesis;
  const overviewLower = (overviewSynth ?? '').toLowerCase();

  const bgGroups = readCachedBgTerms(tractate, page);
  const allTerms = bgGroups.flatMap((g) =>
    g.terms
      .filter((item) => item.term && item.gloss)
      .map((item) => ({
        category: g.category,
        term: item.term.trim(),
        hebrew: item.termHe,
        gloss: item.gloss.trim(),
      })),
  );

  interface DraftItem extends OverviewContextItem {
    keys: Set<string>;
    overviewPos: number;
    priority: number;
  }

  const items: DraftItem[] = [];

  // Two items represent the same underlying subject if they share >=2 title
  // keywords, or share 1 distinctive keyword when either title is short.
  const sameSubject = (a: Set<string>, b: Set<string>): boolean => {
    const ov = overlapCount(a, b);
    if (ov >= 2) return true;
    if (ov === 1 && (a.size <= 2 || b.size <= 2)) return true;
    return false;
  };

  // 1. Merge sibling concepts using TITLE keywords only (so gloss chatter
  //    never prevents "A ruin" from folding into "Prohibition of entering a ruin").
  const mergedConcepts: Array<{
    title: string;
    paragraphs: string[];
    keys: Set<string>;
    category: string;
  }> = [];

  for (const term of allTerms) {
    const stem = stripNumberPrefix(term.term).toLowerCase();
    const titleKeys = extractKeywords(term.term);
    const existing = mergedConcepts.find((mc) => {
      const mStem = stripNumberPrefix(mc.title).toLowerCase();
      if (stem && mStem && stem === mStem) return true;
      return sameSubject(titleKeys, mc.keys);
    });

    if (existing) {
      if (stripNumberPrefix(existing.title).toLowerCase() === stem) {
        const cleanStem = stripNumberPrefix(term.term);
        existing.title = cleanStem.charAt(0).toUpperCase() + cleanStem.slice(1);
      }
      if (existing.paragraphs.length < 2 && !existing.paragraphs.includes(term.gloss)) {
        existing.paragraphs.push(term.gloss);
      }
      for (const k of titleKeys) existing.keys.add(k);
    } else {
      mergedConcepts.push({
        title: term.term,
        paragraphs: [term.gloss],
        keys: titleKeys,
        category: term.category,
      });
    }
  }

  // 2. Start with Stories / Aggadah (absorbing matching David/harp/advisor background concepts!)
  const aggadot = readCachedInstances('aggadata', tractate, page);
  const usedConceptIdxs = new Set<number>();

  aggadot.forEach((ag, index) => {
    const title = String(ag.fields?.title ?? '').trim();
    const summary = String(ag.fields?.summary ?? '').trim();
    if (!title) return;
    const keys = extractKeywords(title);
    const paragraphs = summary ? [summary] : [];

    // Fold directly related background notes sharing title keywords with this story
    mergedConcepts.forEach((mc, ci) => {
      if (usedConceptIdxs.has(ci)) return;
      if (sameSubject(keys, mc.keys)) {
        usedConceptIdxs.add(ci);
        const addsOverviewContext =
          earliestOverviewPos(overviewLower, mc.keys) < Number.POSITIVE_INFINITY &&
          mc.paragraphs[0] &&
          !paragraphs.some((p) =>
            p.toLowerCase().includes(mc.paragraphs[0].slice(0, 30).toLowerCase()),
          );
        if (addsOverviewContext && paragraphs.length < 2) {
          paragraphs.push(mc.paragraphs[0]);
        }
        for (const k of mc.keys) keys.add(k);
      }
    });

    items.push({
      id: `story-${index}`,
      title,
      tag: 'Story',
      tagColor: WEIGHT_STYLE.aggadah.color,
      paragraphs,
      startSeg: ag.startSegIdx ?? ag.segIdx,
      endSeg: ag.endSegIdx ?? ag.startSegIdx ?? ag.segIdx,
      action: { label: 'Open story →', kind: 'story', index, matchTitle: title },
      keys,
      overviewPos: earliestOverviewPos(overviewLower, keys),
      priority: 1,
    });
  });

  // 3. Add Concepts (legal-concepts first, then overview-referenced prior/realia)
  mergedConcepts.forEach((mc, ci) => {
    if (usedConceptIdxs.has(ci)) return;
    const ovPos = earliestOverviewPos(overviewLower, mc.keys);
    const inOverview = ovPos < Number.POSITIVE_INFINITY;
    if (mc.category !== 'legal-concepts' && !inOverview) return;
    items.push({
      id: `concept-${ci}`,
      title: mc.title,
      tag: 'Concept',
      tagColor: '#4c735c',
      paragraphs: mc.paragraphs,
      keys: new Set(mc.keys),
      overviewPos: ovPos,
      priority: mc.category === 'legal-concepts' ? 2 : 3,
    });
  });

  // 4. Merge or add Practical Halacha topics (never duplicate an existing row on the same subject!)
  const halachot = readCachedInstances('halacha', tractate, page);
  const codMap = buildHalachaCodificationMap(tractate, page, halachot);

  halachot.forEach((h, index) => {
    const topic = String(h.fields?.topic ?? '').trim();
    const summary = String(h.fields?.summary ?? '').trim();
    if (!topic) return;
    const codes = codMap.get(index)?.codes ?? [];
    const keys = extractKeywords(topic);
    const startSeg = h.startSegIdx ?? h.segIdx;
    const endSeg = h.endSegIdx ?? startSeg;

    const match = items.find((it) => sameSubject(it.keys, keys));

    if (match) {
      if (codes.length > 0 && !match.codes?.length) match.codes = codes;
      if (match.startSeg == null && startSeg != null) {
        match.startSeg = startSeg;
        match.endSeg = endSeg;
      }
      if (!match.action) {
        match.action = { label: 'Open halacha →', kind: 'halacha', index, matchTitle: topic };
      }
      if (match.tag === 'Concept' && codes.length > 0) {
        match.tag = 'Halacha';
        match.tagColor = WEIGHT_STYLE.halacha.color;
      }
      for (const k of keys) match.keys.add(k);
      const ovPos = earliestOverviewPos(overviewLower, match.keys);
      if (ovPos < match.overviewPos) match.overviewPos = ovPos;
    } else {
      items.push({
        id: `halacha-${index}`,
        title: topic,
        tag: 'Halacha',
        tagColor: WEIGHT_STYLE.halacha.color,
        paragraphs: summary ? [summary] : [],
        codes: codes.length > 0 ? codes : undefined,
        startSeg,
        endSeg,
        action: { label: 'Open halacha →', kind: 'halacha', index, matchTitle: topic },
        keys,
        overviewPos: earliestOverviewPos(overviewLower, keys),
        priority: 2,
      });
    }
  });

  // 5. Add genuinely additive beginner questions (skip generic "main topic" filler & duplicates)
  const qRes = dafViewWholeDafResult('questions.starter', tractate, page, l)?.parsed as
    | {
        questions?: Array<{
          q?: string;
          level?: string;
          claims?: Array<{ text?: string; cites?: Array<{ seg?: number; segEnd?: number }> }>;
        }>;
      }
    | undefined;
  const rawQs = Array.isArray(qRes?.questions) ? qRes.questions : [];
  for (let qi = 0; qi < rawQs.length; qi++) {
    const q = rawQs[qi];
    const qText = q.q?.trim() ?? '';
    if (!qText || q.level !== 'beginner') continue;
    if (/^what is the main (topic|question|point|subject)/i.test(qText)) continue;

    const claims = Array.isArray(q.claims) ? q.claims : [];
    const answer = claims
      .slice(0, 2)
      .map((c) => c.text?.trim())
      .filter(Boolean)
      .join(' ');
    if (!answer) continue;

    const qKeys = extractKeywords(qText);
    const existingMatch = items.find((it) => sameSubject(it.keys, qKeys));
    if (existingMatch) {
      // Absorb the starter question's grounded answer if the existing row only has 1 short paragraph
      if (existingMatch.paragraphs.length < 2 && answer) {
        existingMatch.paragraphs.push(answer);
      }
      continue;
    }

    let startSeg: number | undefined;
    let endSeg: number | undefined;
    for (const c of claims) {
      for (const cite of c.cites ?? []) {
        if (typeof cite.seg === 'number') {
          startSeg = startSeg == null ? cite.seg : Math.min(startSeg, cite.seg);
          const e = typeof cite.segEnd === 'number' ? cite.segEnd : cite.seg;
          endSeg = endSeg == null ? e : Math.max(endSeg, e);
        }
      }
    }

    items.push({
      id: `question-${qi}`,
      title: qText,
      tag: 'Question',
      tagColor: '#8c3c3c',
      paragraphs: [answer],
      startSeg,
      endSeg,
      keys: qKeys,
      overviewPos: earliestOverviewPos(overviewLower, qKeys),
      priority: 3,
    });
  }

  // Sort: items referenced in the Daf Overview paragraph come FIRST in the exact
  // order they appear in the paragraph, followed by remaining high-value items.
  items.sort((a, b) => {
    const aIn = a.overviewPos < Number.POSITIVE_INFINITY;
    const bIn = b.overviewPos < Number.POSITIVE_INFINITY;
    if (aIn && bIn && a.overviewPos !== b.overviewPos) return a.overviewPos - b.overviewPos;
    if (aIn !== bIn) return aIn ? -1 : 1;
    return a.priority - b.priority;
  });

  const finalItems: OverviewContextItem[] = items
    .slice(0, 5)
    .map(({ keys: _k, overviewPos: _o, priority: _p, ...rest }) => rest);

  // 6. Add Tidbit quietly at the end if present and not duplicating an existing title
  const tb = dafViewWholeDafResult('tidbit.essay', tractate, page, l)?.parsed as
    | { hook?: string; paragraphs?: string[] }
    | undefined;
  const tidbitHook = tb?.hook?.trim();
  if (tidbitHook) {
    const firstPara = Array.isArray(tb?.paragraphs) ? tb.paragraphs[0]?.trim() : undefined;
    finalItems.push({
      id: 'tidbit',
      title: tidbitHook,
      tag: 'Tidbit',
      tagColor: '#9c6b1c',
      paragraphs: firstPara ? [firstPara] : [tidbitHook],
      action: { label: 'Read full tidbit →', kind: 'tidbit' },
    });
  }

  return {
    contextItems: finalItems,
    totalConceptCount: allTerms.length,
  };
}

/** Compute the physical topography and multi-lens weights of a daf from its
 *  sections, spines, type-profiles, cached marks, segment text lengths, and
 *  Rashi/Tosafot index. */
export function buildDafPhysicalSummary(params: {
  tractate: string;
  page: string;
  sections: Section[];
  spines: SectionSpineLite[];
  profiles: SectionTypeProfileLite[];
  segLengths?: number[];
  commentaryIndex?: CommentaryAnchorIndex | null;
}): DafPhysicalSummary {
  const { tractate, page, sections, spines, profiles, segLengths, commentaryIndex } = params;

  const aggadot = readCachedInstances('aggadata', tractate, page);
  const halachot = readCachedInstances('halacha', tractate, page);
  const rishonim = readCachedInstances('rishonim', tractate, page);
  const codMap = buildHalachaCodificationMap(tractate, page, halachot);
  const bgGroups = readCachedBgTerms(tractate, page);
  const totalBgTerms = bgGroups.reduce((a, g) => a + g.terms.length, 0);

  const weights = sections.map((sec, idx) => {
    const start = typeof sec.startSegIdx === 'number' ? sec.startSegIdx : idx;
    const end = typeof sec.endSegIdx === 'number' ? sec.endSegIdx : start;
    if (segLengths && segLengths.length > 0) {
      let chars = 0;
      for (let s = Math.max(0, start); s <= Math.min(segLengths.length - 1, end); s++) {
        chars += Math.max(20, segLengths[s] ?? 20);
      }
      return Math.max(24, chars);
    }
    const segSpan = Math.max(1, end - start + 1);
    const spine = spines.find((sp) => sp.index === idx);
    return isFiller(sec, spine) ? 0.35 : segSpan;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  // Pass 1: Gather raw Commentators/Rishonim, Halacha, and Aggadah signals per section
  const allDafRishonimWorks = new Set<string>();
  let totalRishonimComments = 0;

  const rawSignals = sections.map((sec, idx) => {
    const startSeg = typeof sec.startSegIdx === 'number' ? sec.startSegIdx : idx;
    const endSeg = typeof sec.endSegIdx === 'number' ? sec.endSegIdx : startSeg;
    const segSpan = Math.max(1, endSeg - startSeg + 1);

    // 1. Commentators / Rishonim (Rashi + Tosafot + every Rishon in `rishonim` mark)
    const rashiSet = new Set<string>();
    const tosafotSet = new Set<string>();
    if (commentaryIndex) {
      for (let s = startSeg; s <= endSeg; s++) {
        const entry = commentaryIndex.segToPieces.get(s);
        if (!entry) continue;
        for (const k of entry.rashi) rashiSet.add(k);
        for (const k of entry.tosafot) tosafotSet.add(k);
      }
    }
    let rishonimComments = 0;
    const rishWorksSet = new Set<string>();
    const allWorksSet = new Set<string>();
    if (rashiSet.size > 0) allWorksSet.add('Rashi');
    if (tosafotSet.size > 0) allWorksSet.add('Tosafot');

    for (const r of rishonim) {
      const rs = r.segIdx ?? r.startSegIdx ?? -1;
      if (rs < startSeg || rs > endSeg) continue;
      const cnt = Number(r.fields?.commentCount ?? 1) || 1;
      rishonimComments += cnt;
      const works = Array.isArray(r.fields?.works) ? (r.fields?.works as string[]) : [];
      for (const w of works) {
        if (typeof w !== 'string' || !w.trim()) continue;
        allWorksSet.add(w);
        if (w !== 'Rashi' && w !== 'Tosafot') {
          rishWorksSet.add(w);
          allDafRishonimWorks.add(w);
        }
      }
    }
    totalRishonimComments += rishonimComments;
    // Combine Rashi + Tosafot + broader Rishonim breadth & comment volume
    const commScore =
      rashiSet.size * 0.9 +
      tosafotSet.size * 1.6 +
      rishonimComments * 0.75 +
      rishWorksSet.size * 1.4;

    // 2. Practical Halacha (topics + codifiers + live disputes + era)
    const halachaEntries: Array<{ topic: string; era: HalachaEra }> = [];
    const halachaCodesSet = new Set<string>();
    const halachaEras: HalachaEra[] = [];
    let hasHalachaDispute = false;
    let halachaScore = 0;
    halachot.forEach((h, hIdx) => {
      const h0 = h.startSegIdx ?? h.segIdx ?? -1;
      const h1 = h.endSegIdx ?? h0;
      if (h0 < 0 || !overlaps(startSeg, endSeg, h0, h1)) return;
      const topic = String(h.fields?.topic ?? '').trim();
      const info = codMap.get(hIdx);
      const era = info?.era ?? 'discussed';
      if (topic) halachaEntries.push({ topic, era });
      const codes = info?.codes ?? [];
      for (const c of codes) halachaCodesSet.add(c);
      if (info?.era) halachaEras.push(info.era);
      if (info?.disputed) hasHalachaDispute = true;
      // Practical modern-day rulings (Tur/Shulchan Aruch) carry slightly more
      // weight than historical Rambam-only rulings so they stand out visually.
      const eraBoost = info?.era === 'today' ? 0.9 : 0;
      halachaScore += 1.2 + codes.length * 0.75 + eraBoost + (info?.disputed ? 0.75 : 0);
    });
    const primaryHalachaEra = pickPrimaryEra(halachaEras);
    // Put a topic matching the primary era first so the detail line aligns with the bar color.
    halachaEntries.sort((a, b) => ERA_PRIORITY.indexOf(a.era) - ERA_PRIORITY.indexOf(b.era));
    const halachaTopics = halachaEntries.map((e) => e.topic);

    // 3. Aggadah / Story weight
    const overlappingStories = aggadot.filter((ag) => {
      const a0 = ag.startSegIdx ?? ag.segIdx ?? -1;
      const a1 = ag.endSegIdx ?? a0;
      return a0 >= 0 && overlaps(startSeg, endSeg, a0, a1);
    });
    const storyCoverageSegs = overlappingStories.reduce((acc, ag) => {
      const a0 = Math.max(startSeg, ag.startSegIdx ?? ag.segIdx ?? startSeg);
      const a1 = Math.min(endSeg, ag.endSegIdx ?? a0);
      return acc + Math.max(0, a1 - a0 + 1);
    }, 0);
    const aggadahShare = Math.min(1, storyCoverageSegs / segSpan);
    const aggadahTitles = overlappingStories
      .map((ag) => String(ag.fields?.title ?? '').trim())
      .filter(Boolean);
    const aggadahScore =
      overlappingStories.length > 0 ? aggadahShare * 2 + overlappingStories.length * 0.7 : 0;

    return {
      rashiCount: rashiSet.size,
      tosafotCount: tosafotSet.size,
      rishonimComments,
      rishonimWorks: Array.from(rishWorksSet),
      totalCommentatorWorks: allWorksSet.size,
      commScore,
      halachaCount: halachaTopics.length,
      halachaTopics,
      halachaCodes: Array.from(halachaCodesSet),
      hasHalachaDispute,
      halachaEra: primaryHalachaEra,
      halachaScore,
      aggadahCount: overlappingStories.length,
      aggadahTitles,
      aggadahSharePct: Math.round(aggadahShare * 100),
      storyCoverageSegs,
      aggadahScore,
    };
  });

  const maxCommScore = Math.max(0, ...rawSignals.map((s) => s.commScore));
  const maxHalachaScore = Math.max(0, ...rawSignals.map((s) => s.halachaScore));
  const maxAggadahScore = Math.max(0, ...rawSignals.map((s) => s.aggadahScore));

  const hasCommentaryData = maxCommScore > 0;
  const hasHalachaData = maxHalachaScore > 0;
  const hasAggadahData = maxAggadahScore > 0;

  const regions: DafRegion[] = sections.map((sec, idx) => {
    const startSeg = typeof sec.startSegIdx === 'number' ? sec.startSegIdx : idx;
    const endSeg = typeof sec.endSegIdx === 'number' ? sec.endSegIdx : startSeg;
    const segSpan = Math.max(1, endSeg - startSeg + 1);
    const spine = spines.find((sp) => sp.index === idx);
    const profile = profiles.find(
      (p) => p.unit.startSegIdx === startSeg && p.unit.endSegIdx === endSeg,
    );
    const nodes = spine?.spine.nodes ?? [];
    const links = spine?.spine.links ?? [];
    const moves = spine?.moves ?? [];
    const sig = rawSignals[idx];

    const questionCount =
      nodes.filter((n) => n.role === 'question').length +
      (nodes.length === 0 && /\?/.test(sec.title) ? 1 : 0);
    const objectionCount = nodes.filter(
      (n) => n.role === 'objection' || n.role === 'rejection',
    ).length;
    const hasOpposition =
      !!profile?.isDispute ||
      links.some((l) => l.relation === 'opposes') ||
      new Set(nodes.map((n) => n.side).filter((s) => s === 'A' || s === 'B')).size >= 2;

    const isTeiku =
      /teiku|תיקו|unresolved/i.test(sec.title) ||
      moves.some((m) => /teiku|תיקו|תֵּיקוּ/i.test(`${m.fields.summary ?? ''} ${m.excerpt ?? ''}`));

    let kind: RegionKind = 'dialectic';
    if (isFiller(sec, spine)) {
      kind = 'transition';
    } else if (profile?.primary === 'aggadata' || sig.storyCoverageSegs >= segSpan * 0.55) {
      kind = 'story';
    } else if (/\bopening mishnah\b|^mishnah[:\s]/i.test(sec.title.trim())) {
      kind = 'mishnah';
    } else if (hasOpposition) {
      kind = 'dispute';
    } else {
      kind = 'dialectic';
    }

    const coverage = weights[idx] / totalWeight;
    const pct = Math.max(1, Math.round(coverage * 100));

    const commentaryWeight = maxCommScore > 0 ? Math.min(1, sig.commScore / maxCommScore) : 0;
    const heavyCommentary =
      sig.tosafotCount >= 2 ||
      sig.rishonimComments >= 10 ||
      (maxCommScore >= 4 && commentaryWeight >= 0.65);

    const halachaWeight =
      maxHalachaScore > 0 ? Math.min(1, sig.halachaScore / Math.max(maxHalachaScore, 2.5)) : 0;
    const aggadahWeight =
      maxAggadahScore > 0 ? Math.min(1, sig.aggadahScore / Math.max(maxAggadahScore, 1.8)) : 0;

    let complexity = 0.14;
    if (kind === 'transition') {
      complexity = 0.12;
    } else {
      const friction =
        Math.min(objectionCount, 3) * 0.22 +
        Math.min(questionCount, 4) * 0.11 +
        (hasOpposition ? 0.18 : 0) +
        (isTeiku ? 0.12 : 0) +
        Math.max(0, Math.min(nodes.length, 7) - 2) * 0.055 +
        commentaryWeight * 0.14;
      const base = kind === 'story' ? 0.16 : kind === 'mishnah' ? 0.2 : 0.25;
      complexity = Math.max(0.16, Math.min(1, base + friction));
    }

    const complexityLabel: DafRegion['complexityLabel'] =
      complexity >= 0.7 ? 'Dense' : complexity >= 0.42 ? 'Moderate' : 'Light';

    return {
      index: idx,
      title: sec.title,
      startSeg,
      endSeg,
      kind,
      coverage,
      pct,
      complexity,
      complexityLabel,
      moveCount: nodes.length,
      questionCount,
      objectionCount,
      isTeiku,
      rashiCount: sig.rashiCount,
      tosafotCount: sig.tosafotCount,
      rishonimComments: sig.rishonimComments,
      rishonimWorks: sig.rishonimWorks,
      totalCommentatorWorks: sig.totalCommentatorWorks,
      commentaryWeight,
      heavyCommentary,
      halachaCount: sig.halachaCount,
      halachaTopics: sig.halachaTopics,
      halachaCodes: sig.halachaCodes,
      hasHalachaDispute: sig.hasHalachaDispute,
      halachaEra: sig.halachaEra,
      halachaWeight,
      aggadahCount: sig.aggadahCount,
      aggadahTitles: sig.aggadahTitles,
      aggadahSharePct: sig.aggadahSharePct,
      aggadahWeight,
      hasEmbeddedStory: sig.aggadahCount > 0 && kind !== 'story',
      storyTitle: sig.aggadahTitles[0],
    };
  });

  const realRegions = regions.filter((r) => r.kind !== 'transition');
  const totalQuestions = realRegions.reduce((a, r) => a + r.questionCount, 0);
  const totalObjections = realRegions.reduce((a, r) => a + r.objectionCount, 0);
  const teikuCount = realRegions.filter((r) => r.isTeiku).length;
  const storyCount = aggadot.length || realRegions.filter((r) => r.kind === 'story').length;
  const transitionCount = regions.length - realRegions.length;
  const storySharePct = Math.round(
    regions.filter((r) => r.kind === 'story').reduce((a, r) => a + r.coverage, 0) * 100,
  );
  const avgComplexity =
    realRegions.length > 0
      ? realRegions.reduce((a, r) => a + r.complexity, 0) / realRegions.length
      : 0.3;

  let paceLabel = 'Steady';
  if (storySharePct >= 45) paceLabel = `${storySharePct}% story`;
  else if (avgComplexity >= 0.68 || totalObjections >= 3) paceLabel = 'Dense';
  else if (totalBgTerms >= 16) paceLabel = `${totalBgTerms} terms`;
  else if (avgComplexity <= 0.38) paceLabel = 'Light';

  return {
    regions,
    realPartCount: realRegions.length,
    totalQuestions,
    totalObjections,
    teikuCount,
    storyCount,
    transitionCount,
    storySharePct,
    halachaCount: halachot.length,
    totalRishonimComments,
    uniqueRishonimWorks: Array.from(allDafRishonimWorks),
    hasCommentaryData,
    hasHalachaData,
    hasAggadahData,
    paceLabel,
  };
}
