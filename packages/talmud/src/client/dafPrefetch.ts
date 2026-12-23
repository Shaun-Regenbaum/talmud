/**
 * Daf-load prefetcher. When a daf's anchor marks have loaded, eagerly warm the
 * enrichments the reader is most likely to open next — the per-section and
 * per-move syntheses plus the suggested-questions lists — so opening a sidebar
 * shows content immediately instead of waiting on a cold generation.
 *
 * Scope:
 *   - Prefetched: argument/pesukim/places/halacha/rabbi/rishonim syntheses,
 *     pesukim/aggadata suggested-questions, AND the per-MOVE enrichments
 *     (argument-move.synthesis + argument-move.suggested-questions). Moves were
 *     previously deferred to section-open, but a daf has 15-40 of them and the
 *     scroll-deferred lazy loading left many never requested — so they now warm
 *     up front like everything else.
 *   - Never prefetched: QA answers (<mark>.qa) — fetched only when the reader
 *     clicks a specific question.
 *
 * Work funnels through the SAME bounded queue the cards use
 * (enqueueEnrichmentRun) at LOW priority, so prefetch warms the shared server
 * cache without ever starving a foreground anchor click. Progress is exposed
 * as a signal for the unified load bar.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { createSignal } from 'solid-js';
import { isStagingOnlyId, isStagingOrLocalHost } from '../lib/stagingOnly';
import { dafViewHas, ensureDafView, isViewDriven } from './dafViewStore';
import { isAbort, isPausedError } from './enrichmentQueue';
import { enqueueEnrichmentRun } from './MarkEnrichmentCards';
import { isSavedOnlyReader } from './readerMode';

export interface PrefetchProgress {
  /** `${tractate}:${page}` this cohort belongs to. */
  dafKey: string;
  total: number;
  done: number;
  /** i18n catalog KEY for the family currently being warmed (translated by the
   *  consumer via t()), or null when idle/done. */
  currentLabel: string | null;
  /** A warm task hit the spend-budget pause (429). Sticky for the cohort so the
   *  load bar can say so instead of silently filling. */
  paused: boolean;
  /** Count of warm tasks that errored for a non-pause, non-abort reason
   *  (provider down, missing key, etc.). Drives the systemic-failure notice. */
  failed: number;
}

const [progress, setProgress] = createSignal<PrefetchProgress>({
  dafKey: '',
  total: 0,
  done: 0,
  currentLabel: null,
  paused: false,
  failed: 0,
});

/** Read the live prefetch progress (consumed by DafLoadProgress). */
export const prefetchProgress = progress;

/** What top-level notice (if any) the load bar should surface for a cohort.
 *  'paused' the moment any task is budget-paused; 'failed' once several tasks
 *  have errored (a single transient hiccup stays quiet). Pure + tested. */
export function loadNotice(p: PrefetchProgress): 'paused' | 'failed' | null {
  if (p.paused) return 'paused';
  if (p.failed >= 3) return 'failed';
  return null;
}

// Enrichments to warm per mark instance, keyed by mark id. Keep in sync with
// the aggregate/suggested-questions enrichments registered in
// worker/code-marks.ts. `argument-move` instances come from the argument-move
// mark run, so its syntheses + questions fan out one-per-move.
const SECTION_PREFETCH: Record<string, string[]> = {
  argument: ['argument.synthesis'],
  'argument-move': ['argument-move.synthesis', 'argument-move.suggested-questions'],
  pesukim: ['pesukim.synthesis', 'pesukim.suggested-questions'],
  aggadata: ['aggadata.synthesis', 'aggadata.suggested-questions'],
  places: ['places.synthesis'],
  halacha: ['halacha.synthesis'],
  rabbi: ['rabbi.synthesis'],
  rishonim: ['rishonim.synthesis'],
};

// enrichmentId → i18n catalog KEY for the family label shown in the status
// line. DafLoadProgress runs the key through t() so the label localizes (and
// re-localizes live on a language switch) instead of being a hardcoded English
// string baked into the otherwise-translated progress sentence.
const FRIENDLY: Record<string, string> = {
  'argument.synthesis': 'dafLoad.family.arguments',
  'argument-move.synthesis': 'dafLoad.family.argumentMoves',
  'argument-move.suggested-questions': 'dafLoad.family.moveQuestions',
  'pesukim.synthesis': 'dafLoad.family.verses',
  'pesukim.suggested-questions': 'dafLoad.family.verseQuestions',
  'aggadata.synthesis': 'dafLoad.family.aggadot',
  'aggadata.suggested-questions': 'dafLoad.family.aggadahQuestions',
  'places.synthesis': 'dafLoad.family.places',
  'halacha.synthesis': 'dafLoad.family.halachot',
  'rabbi.synthesis': 'dafLoad.family.rabbis',
  'rishonim.synthesis': 'dafLoad.family.rishonim',
  'argument-overview.synthesis': 'dafLoad.family.argumentOverview',
  'daf-background.synthesis': 'dafLoad.family.background',
  'tidbit.essay': 'dafLoad.family.tidbit',
  'biyun.essay': 'dafLoad.family.biyun',
};

/** Notes the background daf job never generates, so the page must request them
 *  itself even while that job is running. The job skips the per-section
 *  `argument` family on purpose (see DafWarmWorkflow, "the excluded `argument`
 *  per-instance family"); without this, a missing section synthesis waited for
 *  the view-driven stall timeout before the page asked for it. */
const PAGE_OWNED_ENRICHMENTS: ReadonlySet<string> = new Set(['argument.synthesis']);

/** While the background job is generating the daf (`viewDriven`), the page asks
 *  only for the notes the job will not make. Otherwise it asks for everything. */
export function splitPrefetchTasks<T extends { enrichmentId: string }>(
  tasks: T[],
  viewDriven: boolean,
): { run: T[]; skip: T[] } {
  if (!viewDriven) return { run: tasks, skip: [] };
  return {
    run: tasks.filter((t) => PAGE_OWNED_ENRICHMENTS.has(t.enrichmentId)),
    skip: tasks.filter((t) => !PAGE_OWNED_ENRICHMENTS.has(t.enrichmentId)),
  };
}

interface MarkInstance {
  fields?: { id?: string; name?: string; verseRef?: string; topic?: string; title?: string };
  name?: string;
}

/** Stable-ish key per instance for activity dedup. The server cache key is
 *  derived from (enrichmentId, tractate, page, mark_input), NOT this key, so a
 *  later card mount still hits the warmed cache regardless. */
function instanceKeyOf(markId: string, inst: MarkInstance, idx: number): string {
  const f = inst?.fields ?? {};
  const tag = f.id ?? f.verseRef ?? f.name ?? f.topic ?? f.title ?? inst?.name ?? String(idx);
  return `${markId}:${tag}`;
}

// Monotonic token so a daf change supersedes an in-flight cohort — stale
// completions from the previous daf must not bump the new bar.
let gen = 0;

// AbortController for the in-flight cohort. A daf change (or a new prefetch
// for a different daf) aborts it so the previous daf's queued/polling tasks
// stop occupying the shared enrichment queue's concurrency slots — otherwise
// navigating away mid-prefetch left up-to-600s pending polls clogging the
// queue, starving the new daf's prefetch and the user's anchor clicks.
let activeController: AbortController | null = null;

/** Abort the in-flight prefetch cohort and clear the progress bar. Called on
 *  daf navigation so stale section-warming work is dropped immediately. */
export function cancelPrefetch(): void {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
  setProgress({ dafKey: '', total: 0, done: 0, currentLabel: null, paused: false, failed: 0 });
}

interface MarkRun {
  parsed?: unknown;
}

/**
 * Build the section-level plan from loaded mark instances and warm it. Safe to
 * call repeatedly; a new daf supersedes the prior cohort. No-op (clears the
 * bar) when no relevant marks are loaded.
 */
export function prefetchDaf(
  tractate: string,
  page: string,
  marks: Record<string, MarkRun | undefined>,
  opts?: { overview?: boolean; lang?: ContentLang },
): void {
  if (isSavedOnlyReader()) {
    cancelPrefetch();
    return;
  }
  const dafKey = `${tractate}:${page}`;
  const lang = opts?.lang ?? 'en';
  const myGen = ++gen;
  // Supersede any previous cohort: abort it so its tasks vacate the shared
  // queue, then arm a fresh controller for this daf's tasks.
  if (activeController) activeController.abort();
  const controller = new AbortController();
  activeController = controller;

  interface Task {
    enrichmentId: string;
    instance: unknown;
    instanceKey: string;
  }
  const tasks: Task[] = [];
  const hideStagingOnly = !isStagingOrLocalHost(window.location.hostname);
  for (const [markId, enrichmentIds] of Object.entries(SECTION_PREFETCH)) {
    const parsed = marks[markId]?.parsed as { instances?: MarkInstance[] } | undefined;
    const instances = parsed?.instances;
    if (!Array.isArray(instances)) continue;
    instances.forEach((inst, idx) => {
      const instanceKey = instanceKeyOf(markId, inst, idx);
      for (const enrichmentId of enrichmentIds) {
        // Staging-only producers (the Q&A suggested questions) are not warmed
        // on production; the server would refuse them anyway.
        if (hideStagingOnly && isStagingOnlyId(enrichmentId)) continue;
        tasks.push({ enrichmentId, instance: inst, instanceKey });
      }
    });
  }

  // Whole-daf argument overview — one daf-level run, COUNTED in the bar. Warms
  // argument-overview.synthesis, which pulls the cross-section flow graph
  // (argument-overview.flow, deepseek-v4-pro + reasoning) in as a dependency,
  // so opening the overview chip is a cache hit. Gated on `opts.overview` (dev
  // mode) — the chip is dev-only/experimental, so we don't pay the reasoning
  // pass on every daf load for users who can't open it. Only when the daf
  // actually has argument sections to relate.
  const argInstances = (marks.argument?.parsed as { instances?: MarkInstance[] } | undefined)
    ?.instances;
  if (opts?.overview && Array.isArray(argInstances) && argInstances.length > 0) {
    tasks.push({
      enrichmentId: 'argument-overview.synthesis',
      instance: { fields: {} },
      instanceKey: 'argument-overview:daf',
    });
    // Whole-daf Background concepts (terms a reader needs) — same daf-level
    // shape as the overview; its concepts leaf rides in as a dependency, so
    // opening the Background chip is a cache hit.
    tasks.push({
      enrichmentId: 'daf-background.synthesis',
      instance: { fields: {} },
      instanceKey: 'daf-background:daf',
    });
    // Whole-daf Tidbit — the curated "did you notice…" essay. Same daf-level
    // shape; counted in the bar like the other two reader chips. It pulls the
    // overview synthesis + background concepts in as dependencies, so the two
    // tasks above warm its inputs and opening the Tidbit chip is a cache hit.
    tasks.push({
      enrichmentId: 'tidbit.essay',
      instance: { fields: {} },
      instanceKey: 'tidbit:daf',
    });
    // Whole-daf Bi'yun — the deep rishonim dive. Same daf-level shape; counted
    // in the bar. Heaviest of the chips (it fans out the per-segment rishonim
    // analysis), so it warms last in the cohort and the bar reflects it.
    tasks.push({
      enrichmentId: 'biyun.essay',
      instance: { fields: {} },
      instanceKey: 'biyun:daf',
    });
  }

  setProgress({
    dafKey,
    total: tasks.length,
    done: 0,
    currentLabel: tasks.length > 0 ? 'dafLoad.sections' : null,
    paused: false,
    failed: 0,
  });
  if (tasks.length === 0) return;

  // Bump the bar for one finished (or skipped-because-already-warm) task.
  const markDone = (enrichmentId: string, paused: boolean, failed: boolean) => {
    setProgress((p) => {
      if (p.dafKey !== dafKey) return p;
      const done = p.done + 1;
      return {
        ...p,
        dafKey,
        total: p.total,
        done,
        paused: p.paused || paused,
        failed: p.failed + (failed ? 1 : 0),
        currentLabel: done < p.total ? (FRIENDLY[enrichmentId] ?? 'dafLoad.sections') : null,
      };
    });
  };

  // Warm only what the materialized view doesn't already serve. We wait for the
  // view to settle first (one fetch, shared with DafViewer's open), then for each
  // task: if the view already has the piece, count it done and skip the /api/run
  // (the card renders it from the view) — on a warm daf that's ALL of them, so
  // the old N-wide fan-out collapses to ~zero. A miss (cold daf, or view failed
  // to load) enqueues as before. Generation/abort guards drop a superseded daf.
  void (async () => {
    await ensureDafView(tractate, page, lang);
    if (myGen !== gen || controller.signal.aborted) return;
    // Cold daf in view-driven mode: the parallel Workflow (POST /api/daf-generate,
    // kicked by openDafView) is generating every piece it owns. Do NOT fan out our
    // own /api/run for those — mark them done and let the view-poll fill the cards
    // in. The per-section argument family is not the Workflow's, so it is still
    // requested here. If generation later stalls/fails, openDafView drops
    // view-driven and the cards fetch any straggler themselves.
    const viewDriven = isViewDriven(tractate, page, lang);
    const { run, skip } = splitPrefetchTasks(tasks, viewDriven);
    for (const t of skip) markDone(t.enrichmentId, false, false);
    for (const t of run) {
      if (myGen !== gen || controller.signal.aborted) return;
      if (await dafViewHas(t.enrichmentId, t.instance, tractate, page, lang)) {
        markDone(t.enrichmentId, false, false); // already warm — no request
        continue;
      }
      // Resolve with the error (or null) so we can classify the outcome — a card
      // still generates on open, but a budget pause or a wave of failures should
      // surface in the bar instead of filling silently.
      void enqueueEnrichmentRun(
        t.enrichmentId,
        tractate,
        page,
        t.instance,
        t.instanceKey,
        controller.signal,
      )
        .then(
          () => null,
          (err: unknown) => err,
        )
        .then((err: unknown) => {
          if (myGen !== gen || controller.signal.aborted || isAbort(err)) return; // superseded / navigated away
          const paused = isPausedError(err);
          const failed = err != null && !paused;
          markDone(t.enrichmentId, paused, failed);
        });
    }

    if (viewDriven) return;

    // Reverse-index capture (rabbi.observations) — one daf-level run, deliberately
    // NOT counted in the visible progress bar: it's an internal deterministic
    // collect step, not a card the reader opens. Skipped when the view already has
    // it. mark_input { id: 'daf' } shares the canonical daf-level cache key with
    // the cron path. Only when the daf has rabbis.
    const rabbiParsed = marks.rabbi?.parsed as { instances?: MarkInstance[] } | undefined;
    if (Array.isArray(rabbiParsed?.instances) && rabbiParsed.instances.length > 0) {
      if (!(await dafViewHas('rabbi.observations', { id: 'daf' }, tractate, page, lang))) {
        void enqueueEnrichmentRun(
          'rabbi.observations',
          tractate,
          page,
          { id: 'daf' },
          'rabbi.observations:daf',
          controller.signal,
        ).catch(() => undefined);
      }
    }
  })();
}
