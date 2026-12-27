/**
 * Talmud source resolvers — the app-specific halves of producer input
 * resolution (stage 4a). Each resolver here is the body of one string-dep
 * branch cut from index.ts's resolveDependencies; the corpus-agnostic walk
 * that invokes them lives in @corpus/core/run/producer-run.
 *
 * Helpers that remain index-private (they serve routes and other run paths
 * too) are injected via `RunSourceHelpers`; everything else is imported
 * directly.
 */

import {
  contextForAnchor,
  formatContextForPrompt,
  segsFromMarkInput,
} from '@corpus/core/context/select';
import { recordSource, type SourceResolver } from '@corpus/core/run/producer-run';
import { candidatesForLines, formatParallelCandidatesForPrompt } from '../lib/aggadata/parallels';
import {
  buildCodificationChain,
  codesForLines,
  formatDafCodesForMarkPrompt,
  formatGroundedRefsForPrompt,
  formatSaCommentariesForPrompt,
  lineRangeOf,
  NEAR_LINES,
} from '../lib/halacha/codifiers';
import {
  buildPool,
  formatPoolForPrompt,
  type LinkedPassage,
  type PoolEntry,
} from '../lib/questions/pool';
import { adjacentAmud } from '../lib/sefref';
import type { RishonComment } from '../lib/sefref/sefaria/client';
import { isYerushalmiTractate } from '../lib/sefref/tractates';
import type { DafBridge } from '../lib/typing/bridge';
import type { YerushalmiOutlinePoint } from '../lib/yerushalmiAlign';
import { type YerushalmiFloorGroup, yerushalmiFloorGroups } from '../lib/yerushalmiAlign';
import { type CuratedYerushalmiParallel, curatedParallelsForDaf } from '../lib/yerushalmiParallels';
import { keyForBridge } from './cache-keys';
import { collectContext } from './context-providers';
import { kvGetJSONAs } from './kv-json';
import { dafBridgeShape } from './kv-shapes';
import { formatTanakhLinksForPrompt } from './pasuk';
import { placeRevachWithAi } from './revach-ai-place';
import {
  getDafTanakhLinksCached,
  getHalachaRefsCached,
  getMishnaBundleCached,
  getParallelCandidatesCached,
  getRishonimCached,
  getSaCommentaryCached,
  getSefariaPageCached,
  getYerushalmiCached,
} from './source-cache';
import type { Bindings } from './types';

/** The slice of the run context the source resolvers need. The host's RunCtx
 *  is structurally assignable (it carries env plus url/ctx/lang on top). */
export interface RunSourceCtx {
  env: Bindings;
}

export interface GemaraSlice {
  tractate: string;
  page: string;
  hebrew: string;
  english: string;
  segments_he: string[];
  segments_en: string[];
}

export interface CommentariesSlice {
  tractate: string;
  page: string;
  /** Map of commentator name → { hebrew, english, ref }. Empty {} if Sefaria
   *  has nothing on this daf. */
  by_commentator: Record<string, { hebrew: string; english: string; ref: string }>;
}

function gemaraSliceToVars(s: GemaraSlice): Record<string, unknown> {
  return {
    tractate: s.tractate,
    page: s.page,
    hebrew: s.hebrew,
    english: s.english,
    gemara_he: s.hebrew,
    gemara_en: s.english,
    segments_he: s.segments_he,
    segments_en: s.segments_en,
    gemara: `${s.hebrew}\n\n---\n\n${s.english}`,
  };
}

// The full rishonim of a dense daf (e.g. Bava Metzia 2b) run to well over a
// million tokens — enough to blow past the model's 1,048,576-token context
// limit and HARD-FAIL the whole enrichment (a 400, so the daf got no synthesis
// at all). Cap the commentary text fed into prompts: per-commentator caps keep
// every commentator represented; the total budget is the backstop. Limits are
// generous so ordinary dapim are unaffected (their text is well under), and the
// cap never touches cache keys (those derive from markInput+recipe, not source
// text) — so existing cached output is untouched and only re-runs see the trim.
const COMMENTARY_PER_WORK_HE = 12_000;
const COMMENTARY_PER_WORK_EN = 16_000;
const COMMENTARY_TOTAL_BUDGET = 360_000;

function capText(s: string, max: number): string {
  const clean = (s ?? '').trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()} …[trimmed]` : clean;
}

const PARALLEL_LABEL: Record<string, string> = {
  'mesorat-hashas': 'Bavli parallel',
  bavli: 'Bavli parallel',
  yerushalmi: 'Yerushalmi',
  tosefta: 'Tosefta',
  midrash: 'Midrash',
  mishnah: 'Mishnah',
  tanakh: 'Tanakh',
};
const MAX_PARALLELS = 30;
const MAX_CODES = 25;

/** The parallel passages and code rulings Sefaria links to the daf, as citable
 *  passages. Capped so a dense daf cannot swamp the prompt. */
export function linkedPassages(
  parallels: Awaited<ReturnType<typeof getParallelCandidatesCached>>,
  codes: Awaited<ReturnType<typeof getHalachaRefsCached>> | undefined,
): LinkedPassage[] {
  const out: LinkedPassage[] = [];
  for (const c of parallels.slice(0, MAX_PARALLELS)) {
    const a = c.anchors[0];
    if (!a || !c.hebrew?.trim()) continue;
    out.push({
      kind: 'parallel',
      label: PARALLEL_LABEL[c.source] ?? 'Parallel',
      ref: c.ref,
      hebrew: c.hebrew,
      english: c.english,
      segStart: a.segStart,
      segEnd: a.segEnd,
    });
  }
  let n = 0;
  for (const [book, snippets] of Object.entries(codes ?? {})) {
    for (const sn of snippets) {
      if (n >= MAX_CODES) break;
      if (!sn.hebrew?.trim() || sn.segStart == null) continue;
      n++;
      out.push({
        kind: 'code',
        label: book,
        ref: sn.ref,
        hebrew: sn.hebrew,
        english: sn.english,
        segStart: sn.segStart,
        segEnd: sn.segEnd ?? sn.segStart,
      });
    }
  }
  return out;
}

/** Rashi / Tosafot pieces as citable comments. The key "S:P" is Sefaria's
 *  1-based line and piece, which is also how the ref is spelled. */
export function rashiTosafotComments(
  tractate: string,
  page: string,
  label: 'Rashi' | 'Tosafot',
  data: { pieces?: string[]; pieceKeys?: string[] } | undefined,
): RishonComment[] {
  const pieces = data?.pieces ?? [];
  const keys = data?.pieceKeys ?? [];
  const out: RishonComment[] = [];
  pieces.forEach((hebrew, i) => {
    const key = keys[i];
    const line = key ? Number.parseInt(key.split(':')[0], 10) - 1 : Number.NaN;
    if (!hebrew?.trim() || !Number.isFinite(line) || line < 0) return;
    out.push({
      label,
      ref: `${label} on ${tractate} ${page}:${key}`,
      hebrew,
      english: '',
      segStart: line,
      segEnd: line,
    });
  });
  return out;
}

const COMMENTARY_PRIORITY: Record<string, number> = { Rashi: 0, Tosafot: 1 };

export function commentariesSliceToString(s: CommentariesSlice): string {
  // Put Rashi and Tosafot first so dense pages that hit the total character
  // budget never drop the two primary commentaries on the daf.
  const names = Object.keys(s.by_commentator).sort((a, b) => {
    const pa = COMMENTARY_PRIORITY[a] ?? 2;
    const pb = COMMENTARY_PRIORITY[b] ?? 2;
    return pa !== pb ? pa - pb : a.localeCompare(b);
  });
  const parts: string[] = [];
  let used = 0;
  let omitted = 0;
  for (const n of names) {
    if (used >= COMMENTARY_TOTAL_BUDGET) {
      omitted++;
      continue;
    }
    const row = s.by_commentator[n];
    const block = `[${n}]\n${capText(row.hebrew, COMMENTARY_PER_WORK_HE)}\n${capText(
      row.english,
      COMMENTARY_PER_WORK_EN,
    )}`.trim();
    parts.push(block);
    used += block.length;
  }
  // Never silently truncate: tell the model (and the inspector) what was dropped.
  if (omitted > 0) {
    parts.push(`[… ${omitted} further commentaries omitted to fit the context budget]`);
  }
  return parts.join('\n\n---\n\n');
}

/**
 * Filter the daf's mishna bundle to those relevant for an enrichment with
 * the given markInput. Rule: include any mishna whose anchor START segment
 * is at-or-before the mark's END segment. This covers the "current" mishna
 * being discussed and any earlier-on-daf mishnayot that the argument may
 * still be elaborating on, while excluding mishnayot the gemara hasn't
 * reached yet. If markInput has no endSegIdx (e.g. daf-level aggregate),
 * include everything.
 */
function selectMishnaForMark(
  bundle: Awaited<ReturnType<typeof getMishnaBundleCached>>,
  markInput: unknown,
): typeof bundle {
  if (!bundle.length) return bundle;
  const m =
    markInput && typeof markInput === 'object' ? (markInput as Record<string, unknown>) : null;
  const endSeg =
    m && typeof m.endSegIdx === 'number'
      ? m.endSegIdx
      : m && typeof m.startSegIdx === 'number'
        ? m.startSegIdx
        : null;
  if (endSeg === null) return bundle;
  return bundle.filter((x) => x.anchorStartSeg <= endSeg);
}

function mishnaBundleToString(bundle: Awaited<ReturnType<typeof getMishnaBundleCached>>): string {
  if (!bundle.length) return '(no mishnah anchored to this daf)';
  return bundle
    .map((m) => {
      const range =
        m.anchorStartSeg === m.anchorEndSeg
          ? `segment ${m.anchorStartSeg}`
          : `segments ${m.anchorStartSeg}-${m.anchorEndSeg}`;
      return `[${m.ref}] (anchors gemara ${range})\nHE: ${m.hebrew}\nEN: ${m.english}`.trim();
    })
    .join('\n\n---\n\n');
}

// 'context-light' keep-list: the accessible, idea-rich study aids only. Drops
// the commentary + halachic-apparatus layers (sefaria-rashi/tosafot/rishonim/
// halacha/topic, dafyomi halacha/tosfos/hebcharts/review-of-mechanics) that
// pull a reader-facing piece toward lomdus.
const LIGHT_CONTEXT_SOURCES = new Set<string>([
  'sefaria-mishnah',
  'dafyomi:insights',
  'dafyomi:points',
  'dafyomi:background',
  'dafyomi:yerushalmi',
  'dafyomi:revach',
]);

/** Mark-instance shape as read back from the cache (matches index's RawInstance). */
export interface RawMarkInstance {
  startSegIdx?: unknown;
  endSegIdx?: unknown;
  fields?: Record<string, unknown>;
}

/** Index-private helpers the resolvers wrap — injected because they also serve
 *  routes / other run paths in index.ts (or depend on its private utilities),
 *  so they cannot move here without a circular import. `Curated` is the host's
 *  curated-Yerushalmi passage list type, opaque to the resolvers (fetched, then
 *  handed straight back to the host's formatter). */
export interface RunSourceHelpers<Curated> {
  getGemaraSlice(
    env: Bindings,
    tractate: string,
    page: string,
    bypass: boolean,
  ): Promise<GemaraSlice>;
  getCommentariesSlice(
    env: Bindings,
    tractate: string,
    page: string,
    bypass: boolean,
  ): Promise<CommentariesSlice>;
  readMarkInstances(
    env: Bindings,
    markId: string,
    tractate: string,
    page: string,
  ): Promise<RawMarkInstance[]>;
  computeDafBridge(env: Bindings, tractate: string, page: string): Promise<DafBridge>;
  fetchCuratedYerushalmi(parallels: CuratedYerushalmiParallel[]): Promise<Curated>;
  buildYerushalmiOutline(
    env: Bindings,
    tractate: string,
    page: string,
  ): Promise<YerushalmiOutlinePoint[]>;
  formatYerushalmiForPrompt(
    bundle: Awaited<ReturnType<typeof getYerushalmiCached>>,
    curated: Curated,
    outline: YerushalmiOutlinePoint[],
    floor: YerushalmiFloorGroup[],
  ): string;
}

/** Build the source-resolver map for the producer-run walk. Keys are the
 *  legacy dependency tokens; 'gemara' doubles as the default source applied
 *  when a producer declares no dependencies. */
export function buildSourceResolvers<Curated>(
  h: RunSourceHelpers<Curated>,
): Record<string, SourceResolver<RunSourceCtx>> {
  // Aggregated external context (dafyomi Points/Halacha/Charts + Sefaria
  // Rishonim/halacha/topics), SCOPED to the instance's segments: a section
  // enrichment gets the context grounded to its own lines; a whole-daf one
  // (no segment location) gets the full pool. Each source that fails
  // contributes nothing rather than throwing.
  // 'context-light' drops the commentary/halachic-apparatus layers (Rashi,
  // Tosafot, rishonim, sefaria-halacha/topic, dafyomi halacha/tosfos/charts)
  // and keeps only the accessible, idea-rich aids — so the Tidbit isn't fed
  // the lomdus that kept pulling it scholarly. The Bi'yun uses full 'context'.
  const context: SourceResolver<RunSourceCtx> = async ({
    ctx,
    name,
    out,
    tractate,
    page,
    markInput,
    sourcesOnly,
  }) => {
    // This amud's argument sections let Revach summaries be placed per-section
    // (English↔English alignment, conservative); a cheap cached read.
    const sections = (await h.readMarkInstances(ctx.env, 'argument', tractate, page))
      .filter((i) => typeof i.startSegIdx === 'number' && typeof i.endSegIdx === 'number')
      .map((i) => ({
        startSegIdx: i.startSegIdx as number,
        endSegIdx: i.endSegIdx as number,
        title: typeof i.fields?.title === 'string' ? i.fields.title : undefined,
        summary: typeof i.fields?.summary === 'string' ? i.fields.summary : undefined,
      }));
    const allItems = await collectContext(ctx.env, tractate, page, { sections });
    const items =
      name === 'context-light'
        ? allItems.filter((it) => LIGHT_CONTEXT_SOURCES.has(it.source))
        : allItems;
    // Back up the deterministic Revach placer with the cached AI matcher for
    // any entries it left whole-daf (once per daf; LLM-free on cache hit). In
    // the source-only inspector pass, run it cache-only so the preview still
    // reflects already-cached placements but NEVER triggers the matcher on a
    // cold daf.
    await placeRevachWithAi(ctx.env, tractate, page, items, sourcesOnly);
    const scoped = contextForAnchor(items, segsFromMarkInput(markInput));
    out.vars.context = formatContextForPrompt(scoped);
    // Break the aggregated context into its constituent study-aids for the
    // inspector instead of one opaque blob: group the scoped items by their
    // `source` (sefaria-rashi / sefaria-rishonim / sefaria-topic / dafyomi:* /
    // …) and record each part, rendered with the same formatter the prompt
    // uses so every part is faithful to that source's contribution. Key as
    // `context-<kind>` (provider prefix stripped) so chips read cleanly
    // ("Context rashi", "Context points", "Context revach"). `out.vars.context`
    // (above) stays the combined string the prompt actually consumes.
    const byContextSource = new Map<string, typeof scoped>();
    for (const it of scoped) {
      const group = byContextSource.get(it.source) ?? [];
      group.push(it);
      byContextSource.set(it.source, group);
    }
    for (const [src, group] of byContextSource) {
      const kind = src.replace(/^sefaria-/, '').replace(/^dafyomi:/, '');
      recordSource(out, `context-${kind}`, formatContextForPrompt(group));
    }
  };

  return {
    gemara: async ({ ctx, out, tractate, page, bypassCache }) => {
      const slice = await h.getGemaraSlice(ctx.env, tractate, page, bypassCache);
      Object.assign(out.vars, gemaraSliceToVars(slice));
      recordSource(out, 'gemara', out.vars.gemara);
    },
    commentaries: async ({ ctx, out, tractate, page, bypassCache }) => {
      const slice = await h.getCommentariesSlice(ctx.env, tractate, page, bypassCache);
      out.vars.commentaries = commentariesSliceToString(slice);
      recordSource(out, 'commentaries', out.vars.commentaries);
    },
    // The numbered passages (Gemara lines + Rashi/Tosafot/rishonim comments) the
    // Questions chip may cite. `__questionPool` is the full pool for the
    // questions-ground pass; the prompt shows what fits the budget.
    'question-sources': async ({ ctx, out, tractate, page, bypassCache }) => {
      const slice = await h.getGemaraSlice(ctx.env, tractate, page, bypassCache);
      const [rishonim, sefariaPage, parallels, codes] = await Promise.all([
        getRishonimCached(ctx.env.CACHE, tractate, page),
        getSefariaPageCached(ctx.env.CACHE, tractate, page),
        getParallelCandidatesCached(ctx.env.CACHE, tractate, page).catch(() => []),
        getHalachaRefsCached(ctx.env.CACHE, tractate, page).catch(() => undefined),
      ]);
      // Rashi and Tosafot come as pieces keyed "line:piece"; each becomes one
      // citable passage on its line, ahead of the later rishonim.
      // A Yerushalmi page's side columns are Penei Moshe and the outer
      // commentary, already in `rishonim` under their own names.
      const sideColumns = isYerushalmiTractate(tractate)
        ? []
        : [
            ...rashiTosafotComments(tractate, page, 'Rashi', sefariaPage?.rashi),
            ...rashiTosafotComments(tractate, page, 'Tosafot', sefariaPage?.tosafot),
          ];
      const commentary = [...sideColumns, ...rishonim];
      const pool = buildPool({
        tractate,
        page,
        segmentsHe: slice.segments_he,
        segmentsEn: slice.segments_en,
        commentary,
        linked: linkedPassages(parallels, codes),
      });
      const { text, shown } = formatPoolForPrompt(pool);
      out.vars.question_sources = text;
      out.vars.__questionPool = pool.filter((e) => shown.has(e.id)) satisfies PoolEntry[];
      recordSource(out, 'question-sources', text);
    },
    mishna: async ({ ctx, out, tractate, page, markInput }) => {
      // The Yerushalmi prints each Mishnah inside its own text, so there is no
      // separate Mishnah to attach.
      if (isYerushalmiTractate(tractate)) {
        out.vars.mishna =
          '(the Mishnah is printed inside the text above, in the passages that open with משנה)';
        recordSource(out, 'mishna', out.vars.mishna);
        return;
      }
      const bundle = await getMishnaBundleCached(ctx.env.CACHE, tractate, page);
      const filtered = selectMishnaForMark(bundle, markInput);
      out.vars.mishna = mishnaBundleToString(filtered);
      recordSource(out, 'mishna', out.vars.mishna);
    },
    'halacha-refs': async ({ ctx, out, tractate, page, markInput }) => {
      // The Mishneh Torah / Tur / Shulchan Aruch refs Sefaria links to THIS
      // topic's lines of the daf, with their exact text — so the halacha
      // enrichments read what the codes say and can only cite a linked ref.
      // A topic instance without a line range falls back to the whole daf.
      const bundle = await getHalachaRefsCached(ctx.env.CACHE, tractate, page);
      const range = lineRangeOf(markInput);
      const codes = codesForLines(bundle, range);
      out.vars.halacha_refs = formatGroundedRefsForPrompt(bundle, range);
      // Compact line-to-code map for the halacha mark extractor (no full texts).
      out.vars.halacha_refs_summary = formatDafCodesForMarkPrompt(bundle);
      // The same list, for the halacha-ground pass that drops any cited ref not
      // on it. Internal (double underscore): not a prompt placeholder.
      out.vars.__halachaCodes = codes;
      recordSource(out, 'halacha-refs', out.vars.halacha_refs);

      // For topic-level enrichments (range present), also pull the Shulchan
      // Aruch commentaries (Mishnah Berurah, Biur Halacha, Beur HaGra, Taz,
      // Shach, Kaf HaChayim, etc.) for up to 3 linked SA refs, plus any
      // directly-linked secondary codifiers (Arukh HaShulchan / Mishnah Berurah).
      if (range) {
        const saRefs =
          codes
            .find((c) => c.id === 'shulchan-aruch')
            ?.refs.slice(0, 3)
            .map((r) => r.ref) ?? [];
        const saEntries = await Promise.all(
          saRefs.map(async (saRef) => ({
            saRef,
            commentaries: await getSaCommentaryCached(ctx.env.CACHE, saRef).catch(() => ({})),
          })),
        );
        const secondarySnippets = buildCodificationChain(bundle, { includeSecondary: true })
          .filter((n) => n.tier === 'secondary')
          .flatMap((n) =>
            n.refs
              .filter((r) => {
                const anchors = r.anchors?.length
                  ? r.anchors
                  : typeof r.segStart === 'number'
                    ? [{ segStart: r.segStart, segEnd: r.segEnd ?? r.segStart }]
                    : [];
                return anchors.some(
                  (a) =>
                    a.segEnd >= range.start - NEAR_LINES && a.segStart <= range.end + NEAR_LINES,
                );
              })
              .map((r) => ({
                label: n.label,
                ref: r.ref,
                hebrew: r.hebrew,
                english: r.english,
              })),
          );
        out.vars.sa_commentaries = formatSaCommentariesForPrompt(saEntries, secondarySnippets);
        recordSource(out, 'sa-commentaries', out.vars.sa_commentaries);
      } else {
        out.vars.sa_commentaries = '';
      }
    },
    'tanakh-links': async ({ ctx, out, tractate, page }) => {
      // Canonical Tanakh verses Sefaria links to this daf's lines, used to
      // ground the `pesukim` mark so explicit citations are not missed and
      // verseRef strings stay canonical.
      const links = await getDafTanakhLinksCached(ctx.env.CACHE, tractate, page);
      out.vars.tanakh_links = formatTanakhLinksForPrompt(links);
      recordSource(out, 'tanakh-links', out.vars.tanakh_links);
    },
    'parallel-sources': async ({ ctx, out, tractate, page, markInput }) => {
      // The passages Sefaria links to THIS story's lines (or within two lines):
      // Mesorat HaShas, Yerushalmi, Tosefta, Midrash, Mishnah, Tanakh, each with
      // its text — the only parallels aggadata.parallels may cite.
      const all = await getParallelCandidatesCached(ctx.env.CACHE, tractate, page);
      const cands = candidatesForLines(all, lineRangeOf(markInput));
      out.vars.parallel_sources = formatParallelCandidatesForPrompt(cands);
      // For the aggadata-ground pass. Internal: not a prompt placeholder.
      out.vars.__parallelCandidates = cands;
      recordSource(out, 'parallel-sources', out.vars.parallel_sources);
    },
    'yerushalmi-text': async ({ ctx, out, tractate, page }) => {
      // Three grounding tiers: (1) curated Bavli<->Yerushalmi parallels a human
      // confirmed (often cross-tractate — the mishnah-mapping can't find them),
      // (2) the Jerusalem Talmud parallel(s) on the same mishnah (real text via
      // fetchYerushalmiForDaf), (3) the ALIGNED dafyomi "Yerushalmi to Match"
      // outline — a structured, segment-anchored summary of exactly what the
      // Yerushalmi says, so the producer contrasts the two PART-BY-PART rather
      // than from memory. Each source that fails contributes nothing.
      const [bundle, curated, outline] = await Promise.all([
        getYerushalmiCached(ctx.env.CACHE, tractate, page),
        h.fetchCuratedYerushalmi(curatedParallelsForDaf(tractate, page)),
        h.buildYerushalmiOutline(ctx.env, tractate, page),
      ]);
      // Deterministic floor anchors — the verbatim-shared spans the mark MUST
      // surface. Fed to the prompt (REQUIRED ANCHORS) so the model writes their
      // differences, and stashed for the yerushalmi-floor pass, which backstops
      // any the model still drops. The double-underscore key is internal (not a
      // prompt placeholder).
      const floor = yerushalmiFloorGroups(outline);
      out.vars.yerushalmi = h.formatYerushalmiForPrompt(bundle, curated, outline, floor);
      out.vars.__yerushalmiFloor = floor;
      recordSource(out, 'yerushalmi-text', out.vars.yerushalmi);
    },
    incoming: async ({ ctx, out, tractate, page, sourcesOnly }) => {
      // How this daf connects to the PREVIOUS one. Read the prev->this bridge
      // (computeDafBridge on the previous daf judges its last argument section
      // against this daf's first). When the sugya carries over, expose its
      // grounded note so a whole-daf overview can open with where the page comes
      // from — never recalled from the model's memory. Empty when the daf opens
      // fresh, the previous daf isn't warmed, or this is the tractate's first
      // daf. In the inspector's sourcesOnly pass, read cache-only so it never
      // triggers the bridge model. Best-effort: any failure contributes nothing.
      try {
        const prevPage = adjacentAmud(tractate, page, -1);
        if (prevPage) {
          let bridge: DafBridge | null = null;
          if (sourcesOnly) {
            bridge =
              (await kvGetJSONAs<DafBridge>(
                ctx.env.CACHE,
                keyForBridge(tractate, prevPage),
                dafBridgeShape,
              )) ?? null;
          } else {
            bridge = await h.computeDafBridge(ctx.env, tractate, prevPage);
          }
          if (bridge?.continues && typeof bridge.note === 'string' && bridge.note.trim()) {
            out.vars.incoming = `Continues the discussion from the previous daf (${tractate} ${prevPage}): ${bridge.note.trim()}`;
          }
        }
      } catch {
        /* no incoming context */
      }
      recordSource(out, 'incoming', (out.vars.incoming as string) ?? '');
    },
    context,
    'context-light': context,
  };
}
