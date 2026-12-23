import { Button } from '@corpus/ui/Button';
import { paintRangeOverlay as paintSharedRangeOverlay } from '@corpus/ui/highlightOverlay';
import { LangToggle } from '@corpus/ui/LangToggle';
import { PageNavigation } from '@corpus/ui/PageNavigation';
import { ReaderHeader } from '@corpus/ui/ReaderHeader';
import { createResource } from '@corpus/ui/resource';
import { Select } from '@corpus/ui/Select';
import { StatusMessage } from '@corpus/ui/Study';
import {
  countsEnabled,
  resourceOutcome,
  setCountsEnabled,
  startStudy,
  watchStudy,
} from '@corpus/ui/studyMetrics';
import { ToolbarMenu } from '@corpus/ui/ToolbarMenu';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onSettled,
  Show,
  untrack,
} from 'solid-js';
import { dedupeBy, partitionSections } from '../lib/argumentMoves';
import { DafRenderer } from '../lib/daf-render';
import type { DafTexts } from '../lib/daf-render/core/types';
import { type DafLayoutAnswer, dafLayoutApiPath } from '../lib/daf-shape';
import type { DafGeoModel } from '../lib/geographyModel';
import { perakimOf, perekAt } from '../lib/perakim';
import {
  dafHref,
  dafTextApiPath,
  pageHref,
  pageWithDafHref,
  YERUSHALMI_BERAKHOT,
} from '../lib/routes';
import type { InitialPlacement } from '../lib/sage-graph/initial-placement';
import { graphPins, type ReadingPins, readingPins } from '../lib/sage-graph/reading-pins';
import {
  adjacentAmud,
  clampAmud,
  dafRefHe,
  isYerushalmiTractate,
  TRACTATE_OPTIONS,
  YERUSHALMI_TRACTATE_OPTIONS,
} from '../lib/sefref';
import { conceptToTerm, glossaryForDaf, type Term } from '../lib/terms/registry';
import { notesAllowedOn, yerushalmiInMenuOnHost } from '../lib/yerushalmi-trial';
import { cachedYomi, fetchYomi } from '../lib/yomi';
import {
  ArgumentSidebar,
  type GeographyExtras,
  type PlaceInstance,
  type SidebarContent,
} from './ArgumentSidebar';
import {
  injectAggadataAnchors,
  injectAnchorMarkers,
  injectOpinionMarkers,
  injectPesukimAnchors,
  injectYerushalmiAnchors,
} from './anchorMarkers';
import { BugReport } from './BugReport';
import { type BackgroundGroup, orderBackgroundGroups } from './backgroundGroups';
import ChecksPanel from './ChecksPanel';
import type { CommentaryComment, CommentaryWork } from './CommentaryPicker';
import { fetchCheckedGraph } from './checkedGraph';
import {
  type CommentaryAnchorIndex,
  fetchCommentaryAnchorIndex,
  indexFromPieceKeys,
} from './commentaryAnchorIndex';
import DafLoadProgress from './DafLoadProgress';
import DafMarginSpine from './DafMarginSpine';
import { readDevMode, setDevModeActive } from './DevModeShelf';
import { type ReaderDaf, withCommentaryLinks } from './dafCommentary';
import {
  buildDafPhysicalSummary,
  type SectionSpineLite,
  type SectionTypeProfileLite,
  type WeightLens,
} from './dafPhysicalModel';
import { cancelPrefetch, prefetchDaf } from './dafPrefetch';
import { setDafRunsTarget } from './dafRunsStore';
import { openDafView } from './dafViewStore';
import { GutterIcons, type GutterKind } from './GutterIcons';
import { GutterOverlay } from './GutterOverlay';
import type { GenerationId } from './generations';
import { buildTokenRange } from './highlightRange';
import { lang, setLang, t, UI_LANGS, uiLang } from './i18n';
import { injectCheckedNames } from './injectCheckedNames';
import { injectInitialNames } from './injectInitialNames';
import { type GenerationRabbi, injectRabbiUnderlines } from './injectRabbiUnderlines';
import { inspectRequest } from './inspectBridge';
import { enqueueEnrichmentRun } from './MarkEnrichmentCards';
import MarksRegistryPanel, {
  enabledMarkDefs,
  markRunsByMarkId,
  markStatuses,
} from './MarksRegistryPanel';
import { MobileShelf } from './MobileShelf';
import { goTo } from './navigate';
import { PagePins } from './pagePins';
import { prepareDafTexts } from './prepareDaf';
import { TextZoomControl } from './TextZoomControl';
import { findTappedPhrase, readingRanges, type TappedPhrase } from './tappedPhrase';
import {
  pageScaleFrame,
  readingScale,
  resetTextZoom,
  textZoom,
  textZoomKeyAction,
  zoomIn,
  zoomOut,
} from './textZoom';
import './reader-controls.css';
import RunTreeDock from './RunTreeDock';
import { recordStage } from './rendererActivity';
import { applyMarkRenderers } from './renderers/dispatch';
import { buildSeedMarks } from './seed-marks';
import { revealReader } from './serverDaf';
import type {
  AggadataResult,
  ChartResult,
  DafAnalysis,
  HalachaResult,
  PesukimResult,
  Section,
  YerushalmiResult,
} from './shapes';
import { ACCENTS } from './sidebar/primitives';
import { TranslationPopup, type TranslationScope } from './TranslationPopup';
import { TutorialBanner } from './TutorialBanner';
import TypeProfilePanel from './TypeProfilePanel';
import {
  hasCompletedTutorial,
  hasDismissedBanner,
  setTutorialSeen,
  type TourSeen,
  TUTORIAL_CLOSE_NOTE_EVENT,
  TUTORIAL_HEADER_EVENT,
  TUTORIAL_OPEN_NOTE_EVENT,
  TUTORIAL_TAP_EVENT,
  tutorialDemoName,
  tutorialDemoWord,
  tutorialNoteInteractive,
} from './tutorial';
import { HighlightNotePopover, NotesPanel } from './UserHighlightUI';
import {
  bgForColor,
  highlightCoversWord,
  loadUserHighlights,
  saveUserHighlights,
  type UserHighlight,
  wordCoordFromTarget,
} from './userHighlights';
import { resolveVoiceGroup, voiceGroupNames } from './voiceGroups';

/** Normalize a rabbi name for fuzzy lookup: drop honorific prefixes, lower
 *  case, collapse whitespace. Mirrors rabbiLinks.normalizeRabbiName but
 *  inlined to avoid a circular module dependency for the resolver. */
function normalizeRabbiName(s: string): string {
  return s
    .replace(/\b(Rabbi|Rabban|Rav|Rabbah|R\.)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

interface Ref {
  tractate: string;
  page: string;
}

function parsePage(raw: string): { num: number; amud: 'a' | 'b' } {
  const m = raw.match(/^(\d+)([ab])$/i);
  if (!m) return { num: 2, amud: 'a' };
  return { num: parseInt(m[1], 10), amud: m[2].toLowerCase() as 'a' | 'b' };
}

function formatPage(num: number, amud: 'a' | 'b'): string {
  return `${num}${amud}`;
}

function nextPage(p: string): string {
  const { num, amud } = parsePage(p);
  return amud === 'a' ? formatPage(num, 'b') : formatPage(num + 1, 'a');
}

function prevPage(p: string): string {
  const { num, amud } = parsePage(p);
  if (amud === 'b') return formatPage(num, 'a');
  return num > 2 ? formatPage(num - 1, 'b') : formatPage(2, 'a');
}

/** The page before `p`. A Yerushalmi tractate starts at 1a, a Bavli one at 2a. */
function pageBefore(tractate: string, p: string): string {
  if (isYerushalmiTractate(tractate)) return adjacentAmud(tractate, p, -1) ?? p;
  return prevPage(p);
}

/** Where a tractate opens: 1a in the Vilna Yerushalmi, 2a in the Bavli. */
function firstPage(tractate: string): string {
  return isYerushalmiTractate(tractate) ? '1a' : '2a';
}

/**
 * The page's layout from the printed Vilna page, when one is saved. Null when
 * there is none or it cannot be fetched: the daf is then measured as before.
 */
async function fetchDafLayout(ref: Ref): Promise<DafLayoutAnswer | null> {
  try {
    const res = await fetch(dafLayoutApiPath(ref.tractate, ref.page));
    return res.ok ? ((await res.json()) as DafLayoutAnswer) : null;
  } catch {
    return null;
  }
}

async function fetchDaf(ref: Ref): Promise<ReaderDaf> {
  const t0 = performance.now();
  const res = await fetch(dafTextApiPath(ref.tractate, ref.page));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as ReaderDaf & { _source?: string };
  const ms = Math.round(performance.now() - t0);
  // The worker emits x-cache: hit|miss|partial reflecting KV state across
  // the three slice reads. 'partial' (some hit, some miss) renders as
  // 'miss' since at least one upstream fetch ran.
  const xCache = res.headers.get('x-cache');
  const cache: 'hit' | 'miss' = xCache === 'hit' ? 'hit' : 'miss';
  const cacheDetail = xCache === 'partial' ? ' (partial)' : '';
  const detail = `${ref.tractate} ${ref.page} · ${json._source ?? 'unknown'}${cacheDetail}`;
  recordStage('daf-fetch', 'Daf fetch', ms, { cache, detail });
  return json;
}

interface ActiveWord {
  printPosition?: { columnClass: string; firstIndex: number };
  phrase?: TappedPhrase;
  sentence?: HTMLElement[];
  scope: TranslationScope;
  selectionOrigin?: HTMLElement;
  word: string;
  anchor: { top: number; left: number; bottom: number; right: number };
  els: HTMLElement[];
  hebrewBefore: string;
  hebrewAfter: string;
  /** Sefaria segment index (from data-seg on the first clicked .daf-word). */
  segIdx?: number;
  /** Set when the tap landed on a rabbi's name or a place (mobile). The popup
   *  then shows the name and a link to its card instead of a translation. */
  entity?: { kind: 'rabbi' | 'place'; name: string; slug?: string };
}

type RangeHighlightKind =
  | 'section'
  | 'halacha'
  | 'chart'
  | 'aggadata'
  | 'yerushalmi'
  | 'pesuk'
  | 'rishonim'
  | 'move'
  | 'commentary'
  | 'commentary-active'
  | 'comm-anchor'
  | 'user';

// One continuous band per line of each range, painted into `overlay` against
// `origin` (a positioned ancestor). Geometry is shared with the Tanach reader.
function paintRangeOverlay(
  overlay: HTMLElement,
  origin: HTMLElement,
  ranges: Range[],
  kind: RangeHighlightKind,
  /** Optional per-range inline background color. */
  bgFor?: (rangeIdx: number) => string | undefined,
): void {
  paintSharedRangeOverlay(overlay, origin, ranges, {
    className: `daf-range-highlight daf-range-highlight-${kind}`,
    firstClass: 'daf-range-highlight-first',
    lastClass: 'daf-range-highlight-last',
    bgFor,
  });
}

const MAX_PHRASE_WORDS = 20;
const CONTEXT_WINDOW_WORDS = 30;

/** Side-column normalization for matching a Sefaria commentary's textHe
 *  against the rendered HebrewBooks Rashi/Tosafot column. Strips nikkud,
 *  Hebrew gereshim, final-letter variants, and all punctuation — same
 *  shape as the alignment module's `normalizeHebrew`. */
const SIDE_FINAL_MAP: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
function sideColumnNormalize(s: string): string {
  return s
    .replace(/<[^>]+>/g, ' ')
    .replace(/[֑-ׇװ-״]/g, '')
    .replace(/[ךםןףץ]/g, (m) => SIDE_FINAL_MAP[m] ?? m)
    .replace(/[^א-ת\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Locate a single commentary comment inside a side-column span stream by
 *  matching its first few normalized words. Extends the match as far as
 *  consecutive words agree. Returns the Range + the end index (for the
 *  caller to advance its search pointer). */
function findCommentRangeInColumn(
  spans: HTMLElement[],
  colNorm: string[],
  commentTextHe: string,
  searchFrom: number,
): { range: Range; endIdx: number } | null {
  const commentWords = sideColumnNormalize(commentTextHe).split(' ').filter(Boolean);
  if (commentWords.length < 2) return null;
  const probeLen = Math.min(4, commentWords.length);
  for (let i = Math.max(0, searchFrom); i <= colNorm.length - probeLen; i++) {
    let ok = true;
    for (let k = 0; k < probeLen; k++) {
      if (colNorm[i + k] !== commentWords[k]) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    // Greedily extend the match; stop at first word that drifts.
    let end = i + probeLen;
    let cj = probeLen;
    while (end < colNorm.length && cj < commentWords.length) {
      if (colNorm[end] !== commentWords[cj]) break;
      end++;
      cj++;
    }
    const range = document.createRange();
    range.setStartBefore(spans[i]);
    range.setEndAfter(spans[end - 1]);
    return { range, endIdx: end };
  }
  return null;
}

/** Walk the daf text and collect up to N .daf-word text contents immediately
 *  before the first selected element, and N immediately after the last selected
 *  element. Scoped to the main column (ignores Rashi / Tosafot neighbors). */
function collectSurroundingHebrew(
  els: HTMLElement[],
  windowSize = CONTEXT_WINDOW_WORDS,
): { before: string; after: string } {
  if (els.length === 0) return { before: '', after: '' };
  const mainRoot = els[0].closest('.daf-main .daf-text');
  if (!mainRoot) return { before: '', after: '' };
  const all = Array.from(mainRoot.querySelectorAll<HTMLElement>('.daf-word'));
  const first = all.indexOf(els[0]);
  const last = all.indexOf(els[els.length - 1]);
  if (first < 0 || last < 0) return { before: '', after: '' };
  const pick = (range: HTMLElement[]) =>
    range
      .map((e) => (e.textContent ?? '').trim())
      .filter(Boolean)
      .join(' ');
  return {
    before: pick(all.slice(Math.max(0, first - windowSize), first)),
    after: pick(all.slice(last + 1, last + 1 + windowSize)),
  };
}

import { LruMap } from '../lib/lruMap';
// Module-level session caches shared across remounts. Bounded with LRU
// eviction so they restore instantly on back-nav / language flip but don't
// grow without limit over a long session (one entry per daf × lang). ~16 dapim
// per language is far more than any realistic back-nav window.
import { dedupRabbiList, type IdentifiedRabbi } from './dafContext';

const SESSION_CACHE_MAX = 32;
const analysisSessionCache = new LruMap<string, DafAnalysis>(SESSION_CACHE_MAX);
const halachaSessionCache = new LruMap<string, HalachaResult>(SESSION_CACHE_MAX);
const chartSessionCache = new LruMap<string, ChartResult>(SESSION_CACHE_MAX);
const aggadataSessionCache = new LruMap<string, AggadataResult>(SESSION_CACHE_MAX);
const yerushalmiSessionCache = new LruMap<string, YerushalmiResult>(SESSION_CACHE_MAX);
const pesukimSessionCache = new LruMap<string, PesukimResult>(SESSION_CACHE_MAX);

const GEN_KEY = 'daf.showGenMarkers';
const COMMENTARIES_KEY = 'daf.toggle.commentaries';
const ARGUMENTS_KEY = 'daf.toggle.arguments';
const HALACHOT_KEY = 'daf.toggle.halachot';
const CHART_KEY = 'daf.toggle.chart';
const AGGADATOT_KEY = 'daf.toggle.aggadatot';
const YERUSHALMI_KEY = 'daf.toggle.yerushalmi';
const PESUKIM_KEY = 'daf.toggle.pesukim';
function loadToggle(key: string, def: boolean): boolean {
  if (typeof localStorage === 'undefined') return def;
  const v = localStorage.getItem(key);
  return v === null ? def : v === 'true';
}

/** Pill-shaped toggle switch for the daf picker. Persistence is handled by
 *  the caller via createEffect + localStorage. */
function _ToggleSwitch(props: {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
}): JSX.Element {
  return (
    <label class="daf-toggle" data-on={props.value ? 'true' : 'false'} title={props.label}>
      <input
        type="checkbox"
        checked={props.value}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />
      <span class="daf-toggle-track" aria-hidden="true">
        <span class="daf-toggle-thumb" />
      </span>
      <span class="daf-toggle-label">{props.label}</span>
    </label>
  );
}

/** Find all .daf-word elements that intersect the given Range. */
function collectSnappedWords(range: Range): HTMLElement[] {
  const out: HTMLElement[] = [];
  const all = document.querySelectorAll<HTMLElement>('.daf-word');
  for (const el of all) {
    if (range.intersectsNode(el)) out.push(el);
  }
  return out;
}

/** Live viewport-coord bounding box of a set of word elements, or null when
 *  none are connected. Used to re-measure the translation popup's anchor after
 *  an auto-scroll (the rect captured at click time goes stale once we scroll). */
function unionRectOf(
  els: HTMLElement[],
): { top: number; left: number; bottom: number; right: number } | null {
  let top = Infinity,
    left = Infinity,
    bottom = -Infinity,
    right = -Infinity;
  for (const el of els) {
    if (!el.isConnected) continue;
    const r = el.getBoundingClientRect();
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    bottom = Math.max(bottom, r.bottom);
    right = Math.max(right, r.right);
  }
  return Number.isFinite(top) ? { top, left, bottom, right } : null;
}

/** Props let the tutorial pin a fixed daf and run "embedded": the reader is
 *  rendered inside the /tutorial page (not as the route) so the coach can walk
 *  around it. Embedded mode initialises from the props instead of the address
 *  and never changes the address, so touring doesn't disturb where the real
 *  reader sits. */
export interface DafViewerProps {
  /** The daf the address names (/daf/<tractate>/<page>), from the router. */
  routeTractate?: string;
  routePage?: string;
  /** The address's query string ("?lang=he"), from the router. */
  routeSearch?: string;
  initialTractate?: string;
  initialPage?: string;
  embedded?: boolean;
  /** Optional host-controlled page, without replacing the reader or its study state. */
  followPage?: string;
  followRevision?: number;
  onNavigate?: () => void;
  studyPoint?: { key: string; page: string; segment: number; explicit?: boolean };
  onStudyPoint?: (key: string, opened: boolean) => void;
}

export default function DafViewer(props: DafViewerProps = {}): JSX.Element {
  // The daf the address names when the reader opens. Later address changes
  // (back, forward, a link) reach the reader through the effect below.
  const routeTractate = untrack(() => props.routeTractate);
  const routePage = untrack(() => props.routePage);
  // A bare visit (no daf in the address, not pinned by the tutorial) opens
  // today's Daf Yomi. If today's answer is not saved yet it is fetched after
  // mount; the reader shows Berakhot 2a for that moment.
  const wantsYomi =
    !props.embedded && props.initialTractate === undefined && !routeTractate && !routePage;
  const savedYomi = wantsYomi ? cachedYomi() : null;
  const initialTractate =
    props.initialTractate ?? routeTractate ?? savedYomi?.tractate ?? 'Berakhot';
  const [tractate, setTractate] = createSignal(initialTractate);
  // Clamp the arrival page too — a shared/stale URL past the tractate's end
  // (?page=32b on Megillah) would otherwise open a page that doesn't exist
  // and trigger generation for it.
  const [page, setPage] = createSignal(
    clampAmud(
      initialTractate,
      props.initialPage ?? routePage ?? savedYomi?.page ?? firstPage(initialTractate),
    ),
  );
  createEffect(
    () => {
      props.followRevision;
      const followed = props.followPage;
      return followed ? clampAmud(tractate(), followed) : undefined;
    },
    (next) => {
      if (next) setPage(next);
    },
  );
  const [active, setActive] = createSignal<ActiveWord | null>(null);

  // Daf sizing. On desktop, scale down for narrow viewports; on phones the
  // daf stays at full 520px and the wrapping .daf-surface scrolls
  // horizontally (with browser pinch-zoom) so the traditional Tzurat
  // HaDaf layout is preserved verbatim.
  // 16px main padding × 2 + 12px edge-icon slack × 2 = 56px clearance so
  // edge-positioned gutter icons stay on-screen on narrow desktops.
  const [viewportW, setViewportW] = createSignal(window.innerWidth);
  onSettled(() => {
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });
  const dafWidth = () => {
    if (viewportW() <= 767) return 520;
    return Math.min(520, Math.max(280, viewportW() - 56));
  };

  // Two scales share one frame, and only one applies at a time.
  //   - Phones (≤767px): the daf stays at its sacred 520px and is visually
  //     scaled down (CSS transform) so the whole page fits on load. The
  //     reader pinch-zooms from there. The saved text size is not applied,
  //     so pinch and pan stay native.
  //   - Desktop: the page lays out at dafWidth (scale 1). The text-size
  //     control then scales that finished page. The layout engine is not
  //     re-run, so line breaks and the Tzurat HaDaf stay as computed. At
  //     the default 100% the frame is untransformed.
  // `surfaceW` is the measured width of the scroll surface; `dafNaturalH`
  // is the un-scaled rendered height, needed so the wrapper reserves the
  // scaled vertical space and content below the daf stays put.
  // NOTE: transforming the daf double-scales any overlay painted from
  // getBoundingClientRect deltas — paintRangeOverlay and GutterIcons both
  // divide by the measured ancestor scale to compensate.
  // Seed with an innerWidth-based estimate (minus rough section padding) so
  // the first mobile paint is already scaled; the ResizeObserver refines it.
  const [surfaceW, setSurfaceW] = createSignal(
    typeof window !== 'undefined' && window.innerWidth <= 767 ? window.innerWidth - 24 : 0,
  );
  const [dafNaturalH, setDafNaturalH] = createSignal(0);
  const dafScale = () => {
    if (viewportW() > 767) return 1;
    const w = surfaceW();
    if (w <= 0) return 1;
    return Math.min(1, w / 520);
  };
  let surfaceEl: HTMLDivElement | undefined;
  onSettled(() => {
    if (typeof ResizeObserver === 'undefined' || !surfaceEl) return;
    const ro = new ResizeObserver(() => {
      if (surfaceEl) setSurfaceW(surfaceEl.clientWidth);
    });
    ro.observe(surfaceEl);
    setSurfaceW(surfaceEl.clientWidth);
    return () => ro.disconnect();
  });

  const ref = createMemo<Ref>(() => ({ tractate: tractate(), page: page() }));
  // On the first visit of the day we do not yet know which daf to open. Hold
  // the daf load until goToYomi answers, so Berakhot 2a never flashes first.
  const [yomiPending, setYomiPending] = createSignal(wantsYomi && !savedYomi);
  const loadRef = () => (yomiPending() ? false : ref());
  const [daf, { mutate: updateDaf }] = createResource(loadRef, fetchDaf);
  // Fetched alongside the text, so the daf is drawn once, in its printed shape.
  const [dafLayout] = createResource(loadRef, fetchDafLayout);
  const printPlan = createMemo(() => {
    if (dafLayout.loading) return undefined;
    const answer = dafLayout();
    const r = ref();
    return answer && answer.tractate === r.tractate && answer.page === r.page
      ? answer.printed
      : undefined;
  });
  // Whether the daf on screen was drawn from the print plan (the renderer
  // measures instead when the text no longer matches the plan).
  const [drawnFromPrint, setDrawnFromPrint] = createSignal(false);
  const layoutCreditLabel = () => t('daf.layoutCredit');
  const [pendingCommentary, setPendingCommentary] = createSignal<{
    initial: ReaderDaf;
    complete: ReaderDaf;
  } | null>(null);
  createEffect(
    () => {
      const pending = pendingCommentary();
      // Replacing commentary columns must not move a word being translated.
      if (!pending || active() || daf.loading || daf() !== pending.initial) return null;
      return pending;
    },
    (pending) => {
      if (!pending) return;
      setPendingCommentary(null);
      updateDaf(withCommentaryLinks(pending.initial, pending.complete));
    },
  );
  createEffect(
    () => {
      const target = loadRef();
      if (!target || daf.loading) return { target, initial: undefined };
      return { target, initial: daf() };
    },
    ({ target, initial }) => {
      setPendingCommentary(null);
      if (!target || !initial?.commentaryPending) return;
      const controller = new AbortController();
      let active = true;
      const timeout = setTimeout(() => controller.abort(), 15_000);
      // Keep the readable page on screen while optional commentary links arrive.
      void fetch(`/api/daf/${encodeURIComponent(target.tractate)}/${target.page}`, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) return;
          const complete = (await response.json()) as ReaderDaf;
          if (active) setPendingCommentary({ initial, complete });
        })
        .catch(() => {
          // The first response remains readable if commentary is unavailable.
        })
        .finally(() => clearTimeout(timeout));
      return () => {
        active = false;
        clearTimeout(timeout);
        controller.abort();
      };
    },
  );
  let nextTarget: string | undefined;
  watchStudy(
    () => !props.embedded && loadRef(),
    (target) => {
      const isNext = nextTarget === target.page;
      nextTarget = undefined;
      return isNext ? 'next' : 'reader';
    },
    () => resourceOutcome(daf, (d) => Boolean(d.mainText.hebrew || d.mainText.english)),
  );
  // The checked sage links are reviewed from Bavli pages only; a Yerushalmi page
  // has none to load, which is not an error.
  const [checkedGraph, { refetch: retryCheckedGraph }] = createResource(loadRef, (value) =>
    isYerushalmiTractate(value.tractate)
      ? Promise.resolve(undefined)
      : fetchCheckedGraph(value).catch(() => null),
  );

  const [initialNames] = createResource(
    () =>
      !checkedGraph.loading && checkedGraph()?.revision
        ? { ref: `${tractate()} ${page()}`, revision: checkedGraph()!.revision }
        : undefined,
    async (value) => {
      try {
        const params = new URLSearchParams({ ...value, placement: 'v1' });
        const response = await fetch(`/api/sage-graph/initial?${params}`);
        if (!response.ok) return null;
        const result = (await response.json()) as {
          revision: string;
          sourceRevisions?: Record<'bavli' | 'other', string | null>;
          placement?: InitialPlacement;
        };
        // Cards opened from these names read the same graph and store revisions as the page.
        return result.revision === value.revision &&
          result.placement?.version === 'initial-name-placement-v1'
          ? {
              ...value,
              placement: result.placement,
              pins: readingPins(result.revision, result.sourceRevisions),
            }
          : null;
      } catch {
        return null;
      }
    },
  );

  // Open the materialized daf-view as early as the daf itself: load the cached
  // pieces in ONE fetch so warm cards render from it, and if the daf is COLD,
  // drive generation from the parallel Workflow (POST /api/daf-generate) +
  // re-poll the view so cards fill in progressively — instead of each card
  // fanning out its own /api/run. Best-effort + fail-safe (see openDafView).
  // Notes exist only for Bavli pages and the Yerushalmi trial pages. Elsewhere
  // the reader shows the text and commentary, and asks for no notes at all.
  const notesHere = createMemo(() => notesAllowedOn(tractate(), page()));
  createEffect(
    () => [notesHere(), tractate(), page(), lang()] as const,
    ([allowed, t, p, l]) => {
      if (allowed) void openDafView(t, p, l);
    },
  );

  // Per-daf rabbi list — derived from the `rabbi` mark run (see dafRabbis()
  // below). The legacy /api/daf-context fetch + its dafContext signal were
  // removed; the mark + rabbi.identity enrichment are the single source now.
  // Defaults flipped to false — fresh users see an unannotated daf, then
  // opt into individual layers via the marks panel. Existing users keep
  // their persisted state in localStorage.
  const [showGenMarkers, setShowGenMarkers] = createSignal(loadToggle(GEN_KEY, false));
  const [showCommentaries, _setShowCommentaries] = createSignal(
    loadToggle(COMMENTARIES_KEY, false),
  );
  const [showArguments, setShowArguments] = createSignal(loadToggle(ARGUMENTS_KEY, false));
  const [showHalachot, setShowHalachot] = createSignal(loadToggle(HALACHOT_KEY, false));
  const [showChart, setShowChart] = createSignal(loadToggle(CHART_KEY, false));
  const [showAggadatot, setShowAggadatot] = createSignal(loadToggle(AGGADATOT_KEY, false));
  const [showYerushalmi, setShowYerushalmi] = createSignal(loadToggle(YERUSHALMI_KEY, false));
  const [showPesukim, setShowPesukim] = createSignal(loadToggle(PESUKIM_KEY, false));
  // Dev shelf — bottom drawer with marks toggles + activity panels.
  const [devOpen, setDevOpen] = createSignal(readDevMode());
  // The effects that keep devOpen in step with isMobile() sit below isMobile's
  // declaration: an effect's compute runs as soon as it is created.

  // Adapter: derive analysis() from the new registry-driven `argument` mark
  // run output. The new schema is { instances: [{startSegIdx, endSegIdx,
  // fields: { title, summary, excerpt, rabbiNames }}] } — we map it to the
  // legacy DafAnalysis shape so existing gutter+sidebar rendering continues
  // to work. rabbiNames map to per-section rabbi entries with empty rich
  // fields (period/location/role/opinionStart will come from a follow-up
  // per-section enrichment).
  createEffect(
    () => {
      const runs = markRunsByMarkId();
      const argRun = runs.argument;
      if (!argRun?.parsed) return null;
      const p = argRun.parsed as {
        summary?: string;
        instances?: Array<{
          startSegIdx: number;
          endSegIdx: number;
          fields: { title: string; summary: string; excerpt: string; rabbiNames?: string[] };
        }>;
      };
      if (!Array.isArray(p.instances)) return null;
      // Collapse a doubled / overlapping section partition (the Shabbat 126a
      // class: the argument extractor occasionally emits its partition twice).
      // Without this, an already-cached doubled blob renders duplicate gutter
      // icons and duplicate sidebar sections. Mirrors the server's
      // postProcessArgument so client + worker agree on the partition.
      const lastSeg = Math.max(0, ...p.instances.map((i) => i.endSegIdx));
      const cleanInstances = partitionSections(p.instances, lastSeg);
      const sections: Section[] = cleanInstances.map((inst) => ({
        title: inst.fields.title,
        summary: inst.fields.summary,
        excerpt: inst.fields.excerpt,
        startSegIdx: inst.startSegIdx,
        endSegIdx: inst.endSegIdx,
        rabbis: (inst.fields.rabbiNames ?? []).map((name) => ({
          name,
          nameHe: '',
          period: '',
          location: '',
          role: '',
          opinionStart: '',
        })),
      }));
      const adapted: DafAnalysis = { summary: p.summary ?? '', sections };
      return { adapted, key: `${tractate()}:${page()}:${lang()}` };
    },
    (v) => {
      if (!v) return;
      setAnalysis(v.adapted);
      analysisSessionCache.set(v.key, v.adapted);
    },
  );

  // Adapter: halacha mark instances → HalachaResult shape consumed by the
  // gutter+sidebar renderer.
  createEffect(
    () => {
      const runs = markRunsByMarkId();
      const r = runs.halacha;
      if (!r?.parsed) return null;
      const p = r.parsed as {
        instances?: Array<{
          startSegIdx: number;
          endSegIdx: number;
          fields: { topic: string; topicHe?: string; summary?: string; excerpt?: string };
        }>;
      };
      if (!Array.isArray(p.instances)) return null;
      // Defensive: drop exact-duplicate topics (same topic at the same range)
      // a doubled LLM output could emit, without collapsing distinct topics.
      const topicInstances = dedupeBy(
        p.instances,
        (i) => `${i.fields.topic}|${i.startSegIdx}|${i.endSegIdx}`,
      );
      const adapted: HalachaResult = {
        topics: topicInstances.map((inst) => ({
          topic: inst.fields.topic,
          topicHe: inst.fields.topicHe,
          excerpt: inst.fields.excerpt,
          startSegIdx: inst.startSegIdx,
          endSegIdx: inst.endSegIdx,
          rulings: {},
        })),
      };
      return { adapted, key: `${tractate()}:${page()}:${lang()}` };
    },
    (v) => {
      if (!v) return;
      setHalacha(v.adapted);
      halachaSessionCache.set(v.key, v.adapted);
    },
  );

  // Adapter: chart mark instances → ChartResult (experimental). Each instance's
  // fields ARE the comparison table.
  createEffect(
    () => {
      const runs = markRunsByMarkId();
      const r = runs.chart;
      if (!r?.parsed) return null;
      type BiCell = { en: string; he: string };
      const p = r.parsed as {
        instances?: Array<{
          startSegIdx: number;
          endSegIdx: number;
          fields: {
            caption?: string;
            captionHe?: string;
            headers?: BiCell[];
            rows?: BiCell[][];
            notes?: { marker: string; en: string; he: string }[];
            excerpt?: string;
            grounded?: boolean;
            confidence?: string;
          };
        }>;
      };
      if (!Array.isArray(p.instances)) return null;
      const adapted: ChartResult = {
        charts: p.instances
          .filter(
            (inst) =>
              Array.isArray(inst.fields.headers) &&
              Array.isArray(inst.fields.rows) &&
              inst.fields.rows.length > 0,
          )
          .map((inst) => ({
            caption: inst.fields.caption,
            captionHe: inst.fields.captionHe,
            headers: inst.fields.headers ?? [],
            rows: inst.fields.rows ?? [],
            notes: inst.fields.notes,
            excerpt: inst.fields.excerpt,
            grounded: inst.fields.grounded,
            confidence: inst.fields.confidence,
            startSegIdx: inst.startSegIdx,
            endSegIdx: inst.endSegIdx,
          })),
      };
      return { adapted, key: `${tractate()}:${page()}:${lang()}` };
    },
    (v) => {
      if (!v) return;
      setChart(v.adapted);
      chartSessionCache.set(v.key, v.adapted);
    },
  );

  // Adapter: aggadata mark instances → AggadataResult.
  createEffect(
    () => {
      const runs = markRunsByMarkId();
      const r = runs.aggadata;
      if (!r?.parsed) return null;
      const p = r.parsed as {
        instances?: Array<{
          startSegIdx: number;
          endSegIdx: number;
          fields: {
            title: string;
            titleHe?: string;
            summary: string;
            excerpt: string;
            endExcerpt?: string;
            tokenStart?: number;
            tokenEnd?: number;
            theme?: string;
          };
        }>;
      };
      if (!Array.isArray(p.instances)) return null;
      // Defensive: drop exact-duplicate stories (same title at the same range).
      const storyInstances = dedupeBy(
        p.instances,
        (i) => `${i.fields.title}|${i.startSegIdx}|${i.endSegIdx}`,
      );
      const adapted: AggadataResult = {
        stories: storyInstances.map((inst) => ({
          title: inst.fields.title,
          titleHe: inst.fields.titleHe,
          summary: inst.fields.summary,
          excerpt: inst.fields.excerpt,
          endExcerpt: inst.fields.endExcerpt,
          startSegIdx: inst.startSegIdx,
          endSegIdx: inst.endSegIdx,
          tokenStart: inst.fields.tokenStart,
          tokenEnd: inst.fields.tokenEnd,
          theme: inst.fields.theme,
        })),
      };
      return { adapted, key: `${tractate()}:${page()}:${lang()}` };
    },
    (v) => {
      if (!v) return;
      setAggadata(v.adapted);
      aggadataSessionCache.set(v.key, v.adapted);
    },
  );

  // Adapter: pesukim mark instances → PesukimResult.
  createEffect(
    () => {
      const runs = markRunsByMarkId();
      const r = runs.pesukim;
      if (!r?.parsed) return null;
      const p = r.parsed as {
        instances?: Array<{
          startSegIdx: number;
          endSegIdx: number;
          fields: {
            verseRef?: string;
            citationStyle?: string;
            excerpt?: string;
            endExcerpt?: string;
            summary?: string;
            tokenStart?: number;
            tokenEnd?: number;
          };
        }>;
      };
      if (!Array.isArray(p.instances)) return null;
      // Defensive: drop exact-duplicate citations (same verse, same spot, same
      // excerpt). The location is in the key so the same verse cited at two
      // different points on the daf is preserved.
      const pesukimInstances = dedupeBy(
        p.instances,
        (i) =>
          `${i.fields.verseRef ?? ''}|${i.startSegIdx}|${i.endSegIdx}|${i.fields.excerpt ?? ''}`,
      );
      const pesukim = pesukimInstances.map((inst) => ({
        verseRef: inst.fields.verseRef ?? '',
        citationStyle: inst.fields.citationStyle ?? 'explicit',
        excerpt: inst.fields.excerpt ?? '',
        endExcerpt: inst.fields.endExcerpt,
        summary: inst.fields.summary ?? '',
        startSegIdx: inst.startSegIdx,
        endSegIdx: inst.endSegIdx,
        tokenStart: inst.fields.tokenStart,
        tokenEnd: inst.fields.tokenEnd,
      })) as unknown as PesukimResult['pesukim'];
      const adapted: PesukimResult = { pesukim };
      return { adapted, key: `${tractate()}:${page()}:${lang()}` };
    },
    (v) => {
      if (!v) return;
      setPesukim(v.adapted);
      pesukimSessionCache.set(v.key, v.adapted);
    },
  );

  // Adapter: yerushalmi mark instances → YerushalmiResult.
  createEffect(
    () => {
      const runs = markRunsByMarkId();
      const r = runs.yerushalmi;
      if (!r?.parsed) return null;
      const p = r.parsed as {
        instances?: Array<{
          startSegIdx: number;
          endSegIdx: number;
          fields: {
            yerushalmiRef?: string;
            yerushalmiRefHe?: string;
            summary?: string;
            differences?: string;
            excerpt?: string;
          };
        }>;
      };
      if (!Array.isArray(p.instances)) return null;
      // Defensive: drop exact-duplicate parallels (same ref at the same span).
      const instances = dedupeBy(
        p.instances,
        (i) => `${i.fields.yerushalmiRef ?? ''}|${i.startSegIdx}|${i.endSegIdx}`,
      );
      const adapted: YerushalmiResult = {
        parallels: instances.map((inst) => ({
          yerushalmiRef: inst.fields.yerushalmiRef ?? '',
          yerushalmiRefHe: inst.fields.yerushalmiRefHe,
          summary: inst.fields.summary ?? '',
          differences: inst.fields.differences ?? '',
          excerpt: inst.fields.excerpt ?? '',
          startSegIdx: inst.startSegIdx,
          endSegIdx: inst.endSegIdx,
        })),
      };
      return { adapted, key: `${tractate()}:${page()}:${lang()}` };
    },
    (v) => {
      if (!v) return;
      setYerushalmi(v.adapted);
      yerushalmiSessionCache.set(v.key, v.adapted);
    },
  );

  // Bridge: when a code-defined registry mark is enabled (rabbi already has
  // its own renderer; argument/halacha/aggadata/pesukim still rely on the
  // legacy createResource + sidebar code paths), flip the corresponding
  // legacy signal so the existing rendering kicks in. When the registry
  // mark is disabled, flip it off. This is the transitional glue while the
  // four segment-range marks remain `legacy-endpoint` proxies.
  createEffect(
    () => ({
      ids: new Set(enabledMarkDefs().map((m) => m.id)),
      rabbi: showGenMarkers(),
      argument: showArguments(),
      halacha: showHalachot(),
      chart: showChart(),
      aggadata: showAggadatot(),
      yerushalmi: showYerushalmi(),
      pesukim: showPesukim(),
    }),
    (shown) => {
      const want = (id: string) => shown.ids.has(id);
      // showGenMarkers gates a CSS class (`daf-no-rabbi-underlines`) that
      // hides the rabbi-underline spans. Without this bridge the renderer
      // dispatcher injects the markup correctly but CSS keeps it invisible.
      if (shown.rabbi !== want('rabbi')) setShowGenMarkers(want('rabbi'));
      if (shown.argument !== want('argument')) setShowArguments(want('argument'));
      if (shown.halacha !== want('halacha')) setShowHalachot(want('halacha'));
      if (shown.chart !== want('chart')) setShowChart(want('chart'));
      if (shown.aggadata !== want('aggadata')) setShowAggadatot(want('aggadata'));
      if (shown.yerushalmi !== want('yerushalmi')) setShowYerushalmi(want('yerushalmi'));
      if (shown.pesukim !== want('pesukim')) setShowPesukim(want('pesukim'));
    },
  );

  // Prefetch trigger: once the daf's anchor marks have settled (none still
  // loading), warm the section-level syntheses + suggested-questions so the
  // reader doesn't wait on a cold generation when they open a sidebar. The
  // signature (daf + per-mark instance counts) guards against re-firing and
  // self-corrects if a daf change briefly leaves stale mark runs visible — the
  // generation-guarded prefetchDaf supersedes any stale cohort.
  // Point the shared daf-runs store (Inspect waterfall + the load bar's cache
  // grounding) at the open daf, so both consume one snapshot for this daf/lang.
  createEffect(
    () => [tractate(), page(), lang()] as const,
    ([t, p, l]) => {
      setDafRunsTarget(t, p, l);
    },
  );

  let lastPrefetchSig = '';
  createEffect(
    () => {
      const t = tractate();
      const p = page();
      const l = lang();
      if (!notesAllowedOn(t, p)) return null;
      const statuses = markStatuses();
      const relevant = statuses.filter((s) => s.kind !== 'idle');
      if (relevant.length === 0) return null; // no marks enabled / loaded yet
      if (relevant.some((s) => s.kind === 'loading')) return null; // anchors not done
      return { t, p, l, runs: markRunsByMarkId() };
    },
    (v) => {
      if (!v) return;
      const { t, p, l, runs } = v;
      // The Overview is promoted to readers, so warm its flow on every daf load
      // (cache-respecting — a hit on already-warmed dapim costs nothing). Keyed on
      // lang too, so an EN↔HE switch re-evaluates against the view for that lang.
      const sig =
        `${t}:${p}:${l}:ov|` +
        Object.entries(runs)
          .map(
            ([m, r]) =>
              `${m}=${(r?.parsed as { instances?: unknown[] } | undefined)?.instances?.length ?? 0}`,
          )
          .sort()
          .join(',');
      if (sig === lastPrefetchSig) return;
      lastPrefetchSig = sig;
      prefetchDaf(t, p, runs, { overview: true, lang: l });
    },
  );

  // Prefetch the adjacent dapim's assembled TEXT on idle (zero LLM cost) so
  // forward/back navigation renders instantly. Deliberately NO deep-warm here:
  // it used to also POST /api/warm-daf for both neighbours, which on a COLD
  // neighbour is a full paid generation (~a dollar-plus per daf) for a page the
  // reader may never open — browsing one cold daf could bill for three. A cold
  // neighbour now generates only when actually opened (openDafView's
  // single-flight Workflow + progressive render). Fired ~2.5s after the daf
  // settles and aborted on daf change so we don't fetch a page the reader left.
  createEffect(
    () => [tractate(), page()] as const,
    ([t, p]) => {
      const controller = new AbortController();
      const timer = setTimeout(() => {
        // clampAmud folds an off-the-end neighbour back onto the current page;
        // the Set drop skips it (nothing to prefetch past the tractate's end).
        for (const np of new Set([clampAmud(t, nextPage(p)), clampAmud(t, pageBefore(t, p))])) {
          if (np === p) continue;
          void fetch(`/api/daf/${encodeURIComponent(t)}/${np}`, {
            signal: controller.signal,
          }).catch(() => {});
        }
      }, 2500);
      return () => {
        clearTimeout(timer);
        controller.abort();
      };
    },
  );

  // The `rabbi` mark run (post-augmentWithKnownRabbis) is the single source of
  // identified rabbis on the daf.
  const rabbiMarkInstances = createMemo(() => {
    const parsed = markRunsByMarkId().rabbi?.parsed as
      | {
          instances?: Array<{
            excerpt?: string;
            fields?: {
              name?: string;
              nameHe?: string;
              generation?: GenerationId;
              // Grounding stamps (groundRabbiInstances): registry slug,
              // resolution basis, homonym candidate count.
              slug?: string;
              genSource?: string;
              homonyms?: number;
            };
          }>;
        }
      | undefined;
    return parsed?.instances ?? [];
  });

  // Underline injection + timeline take a GenerationRabbi[]; derive it from the
  // rabbi mark (every occurrence, no dedup — underlines wrap each match).
  const generations = createMemo<GenerationRabbi[] | null>(() => {
    const insts = rabbiMarkInstances();
    if (insts.length === 0) return null;
    return insts
      .map((i) => ({
        name: String(i.fields?.name ?? ''),
        nameHe: String(i.fields?.nameHe ?? i.excerpt ?? ''),
        generation: (i.fields?.generation ?? 'unknown') as GenerationId,
      }))
      .filter((r) => r.nameHe || r.name);
  });

  // Daf rabbi list as IdentifiedRabbi[] for the sidebar + routing. Thin —
  // region/places are null/empty here; the per-rabbi bio sidebar fills them
  // from the rabbi.identity enrichment when a rabbi is opened. Carries the
  // grounding stamps (slug/genSource/homonyms) so list identity dedups
  // slug-first ("Rabbi Yirmiyah"/"Rabbi Yirmeyah" are one rabbi) and the card
  // can surface homonym uncertainty.
  const dafRabbis = createMemo<IdentifiedRabbi[]>(() => {
    const entries: IdentifiedRabbi[] = [];
    for (const i of rabbiMarkInstances()) {
      const name = String(i.fields?.name ?? '');
      const nameHe = String(i.fields?.nameHe ?? i.excerpt ?? '');
      if (!name && !nameHe) continue;
      entries.push({
        slug: typeof i.fields?.slug === 'string' ? i.fields.slug : null,
        name,
        nameHe,
        generation: (i.fields?.generation ?? 'unknown') as GenerationId,
        region: null,
        places: [],
        moved: null,
        bio: null,
        image: null,
        wiki: null,
        genSource: typeof i.fields?.genSource === 'string' ? i.fields.genSource : undefined,
        homonyms: typeof i.fields?.homonyms === 'number' ? i.fields.homonyms : undefined,
      });
    }
    return dedupRabbiList(entries);
  });

  // This daf's background terms (daf-background.concepts), flattened for the
  // concept-tooltip layer. Reads the SAME daf-background.synthesis run the
  // prefetcher already warms on daf load (its deps_resolved carries the
  // concepts), so this is a cache hit, not a second generation. Failures /
  // not-yet-warm degrade to no tooltips. Keyed on the daf so it refetches on
  // navigation.
  // Keyed on lang() too — the synthesis run is language-specific (/api/run
  // sends lang), so a language switch must refetch the glossary, not show stale
  // EN terms. Each fetch aborts the previous so quick daf-flipping doesn't pile
  // stale runs onto the shared enrichment queue.
  let bgTermsAbort: AbortController | null = null;
  const [dafBackgroundTermsRes] = createResource(
    () => `${tractate()}/${page()}/${lang()}`,
    async () => {
      bgTermsAbort?.abort();
      if (!notesAllowedOn(tractate(), page())) return [];
      const ac = new AbortController();
      bgTermsAbort = ac;
      try {
        const r = await enqueueEnrichmentRun(
          'daf-background.synthesis',
          tractate(),
          page(),
          { fields: {} },
          'daf-background:daf',
          ac.signal,
        );
        const concepts = r.deps_resolved?.['daf-background.concepts'] as
          | { groups?: BackgroundGroup[] }
          | undefined;
        const out: Term[] = [];
        for (const g of orderBackgroundGroups(concepts?.groups)) {
          for (const tm of g.terms) {
            const t = conceptToTerm({
              term: tm.term,
              termHe: tm.termHe,
              gloss: tm.gloss,
              category: g.category,
            });
            if (t) out.push(t);
          }
        }
        return out;
      } catch {
        return [];
      }
    },
  );
  // The tooltip pool: the always-known globals ∪ this daf's background concepts
  // (daf wins on a Hebrew-key collision). Wrapping with glossaryForDaf here —
  // not inside the resource — keeps the globals present even before the daf
  // enrichment resolves or if it errors.
  const glossaryTerms = createMemo<Term[]>(() => glossaryForDaf(dafBackgroundTermsRes() ?? []));

  // ── Whole-daf geography map — the `geography` computed mark ───────────────
  // The model is assembled SERVER-SIDE (the geography-model compute fn reads the
  // cached rabbi + places marks and the cached rabbi.geography enrichments — no
  // LLM, so it never spins) and arrives as the mark's instance body, like any
  // other whole-daf chip mark. The chip + sidebar panel come from the registry
  // (the `geography` mark def + GEOGRAPHY_RECIPE); here we only read the run's
  // model out for the sidebar's geography-map block.
  const dafGeoModel = createMemo<DafGeoModel | null>(() => {
    const run = markRunsByMarkId().geography;
    const inst = (
      run?.parsed as { instances?: Array<{ fields?: { model?: DafGeoModel } }> } | undefined
    )?.instances?.[0];
    return inst?.fields?.model ?? null;
  });

  // Argument / halacha / aggadata / pesukim state — populated by the
  // registry-mark adapter effects from `markRunsByMarkId()`. Loading and
  // error states are surfaced via `markStatuses()` from the registry.
  const [analysis, setAnalysis] = createSignal<DafAnalysis | null>(null);

  // Physical topography inputs (type-profiles + statement spines) fetched once
  // per Bavli daf in the active language to power the margin spine and Skyline.
  const [physicalInputs] = createResource(
    () => (notesHere() ? `${tractate()}|${page()}|${lang()}` : false),
    async (): Promise<{
      profiles: SectionTypeProfileLite[];
      spines: SectionSpineLite[];
    }> => {
      const tEnc = encodeURIComponent(tractate());
      const pEnc = encodeURIComponent(page());
      const lEnc = encodeURIComponent(lang());
      const [profRes, spineRes] = await Promise.all([
        fetch(`/api/type-profiles/${tEnc}/${pEnc}`).catch(() => null),
        fetch(`/api/statement-spine/${tEnc}/${pEnc}?lang=${lEnc}`).catch(() => null),
      ]);
      const profJson = profRes?.ok
        ? ((await profRes.json().catch(() => ({}))) as { profiles?: SectionTypeProfileLite[] })
        : {};
      const spineJson = spineRes?.ok
        ? ((await spineRes.json().catch(() => ({}))) as { sections?: SectionSpineLite[] })
        : {};
      return {
        profiles: Array.isArray(profJson.profiles) ? profJson.profiles : [],
        spines: Array.isArray(spineJson.sections) ? spineJson.sections : [],
      };
    },
  );
  const [halacha, setHalacha] = createSignal<HalachaResult | null>(null);
  const [chart, setChart] = createSignal<ChartResult | null>(null);
  const [aggadata, setAggadata] = createSignal<AggadataResult | null>(null);
  const [yerushalmi, setYerushalmi] = createSignal<YerushalmiResult | null>(null);
  const [pesukim, setPesukim] = createSignal<PesukimResult | null>(null);

  // Other-commentary state (Sefaria links). Driven by the picker in the
  // right sidebar and the data-seg alignment in the daf text.
  const [commentaryWorks, setCommentaryWorks] = createSignal<CommentaryWork[] | null>(null);
  const [_commentariesLoading, setCommentariesLoading] = createSignal(false);
  const [activeCommentaryWork, setActiveCommentaryWork] = createSignal<string | null>(null);
  // Segment currently expanded inside the CommentaryPicker card (not in the
  // argument/halacha/rabbi sidebar). `null` means dropdown-only; a number
  // means the picker card expands to show that segment's comments inline.
  const [activeCommentarySegIdx, setActiveCommentarySegIdx] = createSignal<number | null>(null);

  // Sidebar state — a navigation stack. The TOP of the stack is the view
  // currently rendered. Most callers replace the stack outright (a gutter
  // click opens a fresh argument); cross-enrichment jumps (rabbi chip
  // inside an argument, bio link inside a rabbi) PUSH so the back chip
  // can pop them and restore the previous view.
  const [sidebarStack, setSidebarStack] = createSignal<SidebarContent[]>([]);
  const sidebar = (): SidebarContent | null => {
    const s = sidebarStack();
    return s.length > 0 ? s[s.length - 1] : null;
  };
  let sidebarNavigation = 0;
  const setSidebar = (content: SidebarContent | null) => {
    if (content && !props.embedded) startStudy(content.kind)('opened');
    sidebarNavigation++;
    setSidebarStack(content ? [content] : []);
    // Switching the active card (or closing) clears the prior card's transient
    // move-range band so it can't linger over an unrelated card — e.g. opening
    // the Overview chip while an argument move was highlighted.
    setArgumentMoveHighlight(null);
  };
  const pushSidebar = (content: SidebarContent) => {
    sidebarNavigation++;
    setSidebarStack((s) => {
      // Skip a redundant push if the top of stack is already this exact
      // entry (same kind + same primary id). Cheap idempotence so a
      // double-click on a chip doesn't pile duplicates.
      const top = s[s.length - 1];
      if (top && sidebarKey(top) === sidebarKey(content)) return s;
      if (!props.embedded) startStudy(content.kind)('opened');
      return [...s, content];
    });
  };
  const popSidebar = () => {
    sidebarNavigation++;
    setSidebarStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    // A move-range band belongs to the card being popped (e.g. an argument
    // section's sub-move); clear it so it doesn't linger over the card beneath
    // (e.g. the Overview the reader just returned to).
    setArgumentMoveHighlight(null);
  };
  // Short label for a stack entry — used to title the back chip so the
  // user sees what they're returning to.
  const sidebarLabel = (c: SidebarContent): string => {
    if (c.kind === 'argument') return c.section.title || 'Argument';
    if (c.kind === 'halacha') return c.topic.topic || 'Halacha';
    if (c.kind === 'chart') return c.chart.caption || 'Chart';
    if (c.kind === 'aggadata') return c.story.title || 'Aggada';
    if (c.kind === 'yerushalmi') return c.parallel.yerushalmiRef || 'Yerushalmi';
    if (c.kind === 'pesuk') return c.pasuk.verseRef || 'Pasuk';
    if (c.kind === 'source-person') return t('sourcePerson.title');
    if (c.kind === 'rabbi') return c.rabbi.name || 'Rabbi';
    if (c.kind === 'place') return c.place.fields.name || 'Place';
    if (c.kind === 'voice-group') return c.group.name;
    if (c.kind === 'rishonim') return `Rishonim · seg ${c.instance.segIdx + 1}`;
    if (c.kind === 'argument-overview')
      return c.mapFirst
        ? (c.focus != null && analysis()?.sections[c.focus]?.title) || t('sidebar.kind.argument')
        : t('overview.chip');
    if (c.kind === 'argument-map') return t('argmap.title');
    if (c.kind === 'daf-background') return t('background.chip');
    if (c.kind === 'tidbit') return t('tidbit.chip');
    if (c.kind === 'questions') return t('questions.chip');
    if (c.kind === 'biyun') return t('biyun.chip');
    if (c.kind === 'geography') return t('geography.chip');
    return 'Back';
  };
  const sidebarKey = (c: SidebarContent): string => {
    if (c.kind === 'argument') return `argument:${c.section.startSegIdx}-${c.section.endSegIdx}`;
    if (c.kind === 'halacha') return `halacha:${c.topic.topic}`;
    if (c.kind === 'chart') return `chart:${c.index}:${c.chart.caption ?? c.chart.excerpt ?? ''}`;
    if (c.kind === 'aggadata') return `aggadata:${c.story.title}`;
    if (c.kind === 'yerushalmi') return `yerushalmi:${c.parallel.yerushalmiRef}`;
    if (c.kind === 'pesuk') return `pesuk:${c.pasuk.verseRef}`;
    if (c.kind === 'source-person') return `source-person:${c.id}`;
    if (c.kind === 'rabbi') return `rabbi:${c.rabbi.slug ?? c.rabbi.name}`;
    if (c.kind === 'place') return `place:${c.place.fields.name}`;
    if (c.kind === 'voice-group') return `voice-group:${c.group.name}`;
    if (c.kind === 'rishonim') return `rishonim:${c.instance.segIdx}`;
    if (c.kind === 'argument-overview') return 'argument-overview';
    if (c.kind === 'argument-map') return 'argument-map';
    if (c.kind === 'daf-background') return 'daf-background';
    if (c.kind === 'tidbit') return 'tidbit';
    if (c.kind === 'questions') return 'questions';
    if (c.kind === 'biyun') return 'biyun';
    if (c.kind === 'geography') return 'geography';
    return 'unknown';
  };

  // Whole-daf 'chip' marks (anchor: 'whole-daf', render.kind: 'chip') surface
  // as a button bar above the daf. Clicking opens the mark's daf-level sidebar
  // panel. Generic over the registry — any future chip mark gets a button; the
  // open routing is per-mark id.
  const chipMarks = createMemo(() =>
    enabledMarkDefs().filter((m) => (m.render as { kind?: string }).kind === 'chip'),
  );
  const openChip = (id: string) => {
    if (id === 'argument-overview') setSidebar({ kind: 'argument-overview' });
    else if (id === 'argument-map') setSidebar({ kind: 'argument-map' });
    else if (id === 'daf-background') setSidebar({ kind: 'daf-background' });
    else if (id === 'tidbit') setSidebar({ kind: 'tidbit' });
    else if (id === 'questions') setSidebar({ kind: 'questions' });
    else if (id === 'biyun') setSidebar({ kind: 'biyun' });
    else if (id === 'geography') setSidebar({ kind: 'geography' });
  };
  // Set by ArgumentSidebar when the user clicks an argument-move card. Paints
  // a yellow band over the move's segment range in the main daf text. When
  // tokenStart/tokenEnd are present, paints just those words within the
  // segment(s) — sub-segment precision when the LLM emitted token offsets
  // (see postProcessArgumentMove in the worker). Cleared on daf change
  // and on sidebar close.
  const [argumentMoveHighlight, setArgumentMoveHighlight] = createSignal<{
    start: number;
    end: number;
    key: string;
    tokenStart?: number;
    tokenEnd?: number;
  } | null>(null);
  const [activeRabbi, setActiveRabbi] = createSignal<string | null>(null);

  // Bidirectional commentary anchor: clicking a daf word lights up the
  // Rashi/Tosafot pieces glossing that segment; clicking a Rashi/Tosafot
  // piece lights up the matching daf segment(s). Sourced from Sefaria's
  // link API via commentaryAnchorIndex.ts. Cleared on daf change.
  const [commentaryAnchorIndex, setCommentaryAnchorIndex] =
    createSignal<CommentaryAnchorIndex | null>(null);
  const [weightLens, setWeightLens] = createSignal<WeightLens>('all');
  const physicalSummary = createMemo(() =>
    buildDafPhysicalSummary({
      tractate: tractate(),
      page: page(),
      sections: analysis()?.sections ?? [],
      spines: physicalInputs()?.spines ?? [],
      profiles: physicalInputs()?.profiles ?? [],
      segLengths: (daf()?.mainSegmentsHe ?? []).map((s) => s.length),
      commentaryIndex: commentaryAnchorIndex(),
    }),
  );
  const [commAnchorActive, setCommAnchorActive] = createSignal<{
    /** Which side initiated the click. Determines which surface gets the
     *  highlight:
     *    - 'from-main' → only the linked Rashi/Tosafot pieces light up.
     *      The daf itself stays untouched (the user already knows what
     *      they clicked).
     *    - 'from-piece' → the matching daf segment(s) get the continuous
     *      range overlay (same painter argument-move uses) AND the
     *      clicked piece keeps its highlight as the source. */
    direction: 'from-main' | 'from-piece';
    segs: number[];
    pieces: Array<{ comm: 'rashi' | 'tosafot'; key: string }>;
  } | null>(null);

  // Commentary and argument previously shared an aside-reorder signal; now
  // they live in separate regions (commentary = left strip, argument =
  // right aside) so no reordering is needed. Kept as a no-op to minimize
  // churn in the setters that still reference it.
  const setLastInteractedCard = (_v: 'argument' | 'commentary' | null): void => {
    /* no-op after layout split */
  };

  // Mobile-only viewport detection + interaction mode. Default `read` is a
  // quiet survey posture: pan/zoom freely, tap-and-hold for copy/paste, and
  // tap rabbi/city icons to open their drawer — but plain word taps do
  // nothing. `translate` re-enables the desktop word-click translation popup.
  const [isMobile, setIsMobile] = createSignal(
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches,
  );
  onSettled(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  });
  // Dev tooling is desktop-only. On mobile force it off so a flag persisted from
  // a prior desktop session can't leak dev affordances (inspect dots, etc.).
  createEffect(
    () => isMobile(),
    (mobile) => {
      if (mobile) {
        setDevOpen(false);
        setDevModeActive(false);
      }
    },
  );
  // An inspect affordance (a sidebar card's (i)) asks to open the Inspect panel.
  createEffect(
    () => inspectRequest() && !isMobile(),
    (open) => {
      if (open) {
        setDevOpen(true);
        setDevModeActive(true);
      }
    },
  );
  // Tracked here so the scale frame follows text size, the phone fit, and resizes.
  const scaleFrame = createMemo(() =>
    pageScaleFrame(readingScale(isMobile(), dafScale(), textZoom()), dafWidth(), dafNaturalH()),
  );

  // Mobile top drawer: the daf-picker / nav header starts collapsed to a slim
  // handle, since open it takes a large share of a phone screen. The handle
  // stays pinned at the top, so the controls are one tap away, and it folds
  // back as soon as you scroll or tap the daf. Desktop ignores this entirely.
  const [headerOpen, setHeaderOpen] = createSignal(false);
  const collapseHeader = () => {
    if (isMobile() && headerOpen()) setHeaderOpen(false);
  };
  onSettled(() => {
    // In the tutorial the coach fully controls the header drawer (opening it for
    // the language / nav steps), so the scroll-to-collapse behaviour must stand
    // down — otherwise the coach's scroll-into-view would slam it shut again.
    if (props.embedded) return;
    const onScroll = () => {
      // On iPhone, focusing the page box scrolls the page to make room for the
      // keyboard. Folding the header then hides the box, focus is lost, and the
      // keyboard never opens. Stay open while a header control has focus.
      if (document.activeElement?.closest('.ui-reader-header')) return;
      if (window.scrollY > 16) collapseHeader();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  });

  // Mobile "Layers" sheet — the annotation-layer toggles (MarksRegistryPanel)
  // live in the desktop dev shelf, which is hidden on mobile; without this
  // sheet a phone user has no way to turn gutter marks on. Dev tooling stays
  // desktop-only, but the layer switches are a normal reader feature.
  const [layersOpen, setLayersOpen] = createSignal(false);

  // Geography-driven highlight: when the user clicks a city/region on the
  // GeographyMap, we highlight every rabbi in the set across the whole daf,
  // not scoped to a single argument section.
  const [activeLocation, setActiveLocation] = createSignal<string | null>(null);
  const [activeLocationRabbis, setActiveLocationRabbis] = createSignal<string[]>([]);

  // Transient hover highlight — driven by hovering a row in the Migration
  // list. Additive on top of click-driven highlights so hovering doesn't
  // stomp the sidebar / active-location state the user already committed to.
  const [hoveredRabbi, setHoveredRabbi] = createSignal<string | null>(null);

  // Place-dot highlight: clicking a city dot (not a rabbi dot) lights up
  // every `.city-marker[data-city="<name>"]` in the daf body. Mutually
  // exclusive with the rabbi/location highlights above.
  const [activePlace, setActivePlace] = createSignal<string | null>(null);

  // Ref to the DafRenderer's .daf-root — resolved imperatively because
  // DafRenderer renders it internally.
  const [dafRootEl, setDafRootEl] = createSignal<HTMLElement | null>(null);

  // ── User pieces — personal highlights + notes (client-only) ──────────────
  // Stored in localStorage per (tractate, page), re-painted through the same
  // overlay machinery as the worker-anchored pieces. No backend, no auth.
  const [userHighlights, setUserHighlights] = createSignal<UserHighlight[]>([]);
  // An existing highlight opened (by clicking it) for view/edit/delete.
  const [openHighlight, setOpenHighlight] = createSignal<{
    id: string;
    rect: { left: number; top: number; bottom: number };
  } | null>(null);
  const [showNotesList, setShowNotesList] = createSignal(false);
  // Pending "scroll then open popover" timer from the notes panel (see
  // jumpToHighlight); cleared on daf change / unmount.
  let jumpTimer: ReturnType<typeof setTimeout> | undefined;

  // Load this daf's saved highlights whenever the daf changes.
  createEffect(
    () => [tractate(), page()] as const,
    ([t, p]) => {
      setUserHighlights(loadUserHighlights(t, p));
      setOpenHighlight(null);
      setShowNotesList(false);
      if (jumpTimer) {
        clearTimeout(jumpTimer);
        jumpTimer = undefined;
      }
    },
  );

  // Persist on every mutation (untrack the daf identity — the load effect owns
  // switching dapim; this one only mirrors in-memory changes to storage).
  const persistHighlights = (next: UserHighlight[]) => {
    setUserHighlights(next);
    saveUserHighlights(tractate(), page(), next);
  };
  const deleteHighlight = (id: string) =>
    persistHighlights(userHighlights().filter((h) => h.id !== id));
  const updateHighlightNote = (id: string, note: string) =>
    persistHighlights(userHighlights().map((h) => (h.id === id ? { ...h, note } : h)));

  // The main-text `.daf-text` column, or null when the daf isn't mounted.
  const mainTextCol = (): HTMLElement | null => {
    const root = dafRootEl();
    if (!root) return null;
    const dafRootDiv = root.querySelector<HTMLElement>('.daf-root') ?? root;
    return dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
  };

  // A plain click on a word already covered by a personal highlight opens that
  // highlight's note popover (view/edit/delete) instead of translating it.
  // Returns true when it consumed the click.
  const tryOpenUserHighlight = (wordEl: HTMLElement, e: MouseEvent): boolean => {
    const mainCol = mainTextCol();
    if (!mainCol?.contains(wordEl)) return false;
    const wc = wordCoordFromTarget(wordEl, mainCol);
    if (!wc) return false;
    // Search newest-first so an overlap opens the highlight painted on top
    // (highlights paint in array order; later entries sit above earlier ones).
    const list = userHighlights();
    let hit: UserHighlight | undefined;
    for (let i = list.length - 1; i >= 0; i--) {
      if (highlightCoversWord(list[i], wc.seg, wc.tok)) {
        hit = list[i];
        break;
      }
    }
    if (!hit) return false;
    const r = wordEl.getBoundingClientRect();
    setOpenHighlight({ id: hit.id, rect: { left: r.left, top: r.top, bottom: r.bottom } });
    clearActive();
    e.stopPropagation();
    return true;
  };

  // From the notes panel: scroll the highlight into view + open its popover.
  const jumpToHighlight = (h: UserHighlight) => {
    setShowNotesList(false);
    const mainCol = mainTextCol();
    if (!mainCol) return;
    const range = buildTokenRange(mainCol, h.startSeg, h.endSeg, h.startTok, h.endTok);
    if (!range) return;
    const r = range.getBoundingClientRect();
    const desiredTop = window.innerHeight * 0.3;
    window.scrollBy({ top: r.top - desiredTop, behavior: 'smooth' });
    // Re-measure after the scroll settles so the popover lands on the word.
    if (jumpTimer) clearTimeout(jumpTimer);
    jumpTimer = setTimeout(() => {
      jumpTimer = undefined;
      // The daf may have changed during the scroll — only open if this
      // highlight is still live on the current page.
      if (!userHighlights().some((x) => x.id === h.id)) return;
      const r2 = range.getBoundingClientRect();
      setOpenHighlight({ id: h.id, rect: { left: r2.left, top: r2.top, bottom: r2.bottom } });
    }, 350);
  };
  onCleanup(() => {
    if (jumpTimer) clearTimeout(jumpTimer);
  });

  // Track the un-scaled daf height so the mobile scale wrapper can reserve the
  // correct (scaled) vertical space. offsetHeight is a layout value, so it is
  // unaffected by the CSS transform applied to the same element.
  createEffect(
    () => dafRootEl(),
    (root) => {
      if (!root || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => setDafNaturalH(root.offsetHeight));
      ro.observe(root);
      setDafNaturalH(root.offsetHeight);
      return () => ro.disconnect();
    },
  );

  const persistToggle = (key: string, value: boolean) => {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, String(value));
  };
  createEffect(
    () => showGenMarkers(),
    (v) => persistToggle(GEN_KEY, v),
  );
  createEffect(
    () => showCommentaries(),
    (v) => persistToggle(COMMENTARIES_KEY, v),
  );
  createEffect(
    () => showArguments(),
    (v) => persistToggle(ARGUMENTS_KEY, v),
  );
  createEffect(
    () => showHalachot(),
    (v) => persistToggle(HALACHOT_KEY, v),
  );
  createEffect(
    () => showChart(),
    (v) => persistToggle(CHART_KEY, v),
  );
  createEffect(
    () => showAggadatot(),
    (v) => persistToggle(AGGADATOT_KEY, v),
  );
  createEffect(
    () => showYerushalmi(),
    (v) => persistToggle(YERUSHALMI_KEY, v),
  );
  createEffect(
    () => showPesukim(),
    (v) => persistToggle(PESUKIM_KEY, v),
  );

  // Turning off arguments/halachot/aggadatot should also dismiss any open
  // sidebar content for that category so the view doesn't strand state.
  createEffect(
    () => !showArguments() && sidebar()?.kind === 'argument',
    (close) => {
      if (close) {
        setSidebar(null);
        setActiveRabbi(null);
      }
    },
  );
  createEffect(
    () => !showHalachot() && sidebar()?.kind === 'halacha',
    (close) => {
      if (close) {
        setSidebar(null);
        setActiveRabbi(null);
      }
    },
  );
  createEffect(
    () => !showChart() && sidebar()?.kind === 'chart',
    (close) => {
      if (close) {
        setSidebar(null);
        setActiveRabbi(null);
      }
    },
  );
  createEffect(
    () => !showAggadatot() && sidebar()?.kind === 'aggadata',
    (close) => {
      if (close) setSidebar(null);
    },
  );
  createEffect(
    () => !showYerushalmi() && sidebar()?.kind === 'yerushalmi',
    (close) => {
      if (close) setSidebar(null);
    },
  );
  // Close any pesuk sidebar when the toggle is turned off.
  createEffect(
    () => !showPesukim() && sidebar()?.kind === 'pesuk',
    (close) => {
      if (close) setSidebar(null);
    },
  );
  createEffect(
    () => showCommentaries(),
    (show) => {
      if (!show) {
        setActiveCommentaryWork(null);
        setActiveCommentarySegIdx(null);
      }
    },
  );

  // Generic fetcher used by both geography and generations endpoints. Probes
  // cache with ?cached_only=1 first to avoid triggering a slow AI call if the
  // daf hasn't been classified yet.
  const _runMarkerFetch = <T,>(params: {
    tractate: string;
    page: string;
    urlFor: (cachedOnly: boolean) => string;
    parseOk: (json: unknown) => T | null;
    setData: (data: T | null) => void;
    setLoading: (v: boolean) => void;
    setError: (v: string | null) => void;
  }) => {
    const { tractate: t, page: p, urlFor, parseOk, setData, setLoading, setError } = params;
    const controller = new AbortController();
    const go = async () => {
      const fetchOne = async (cachedOnly: boolean): Promise<T | null> => {
        const res = await fetch(urlFor(cachedOnly), { signal: controller.signal });
        if (res.status === 404) return null;
        const json = (await res.json()) as { error?: string; attempts?: string[] };
        if (!res.ok || json.error) {
          const detail = `${json.error ?? ''} ${(json.attempts ?? []).join(' ')}`;
          if (/1031|UpstreamError/i.test(detail)) {
            throw new Error('Cloudflare AI temporarily unavailable (1031).');
          }
          throw new Error(json.error ?? `HTTP ${res.status}`);
        }
        return parseOk(json);
      };
      try {
        const cached = await fetchOne(true);
        if (t !== tractate() || p !== page()) return;
        if (cached) {
          setData(cached);
          return;
        }
        setLoading(true);
        const fresh = await fetchOne(false);
        if (t !== tractate() || p !== page()) return;
        if (fresh) setData(fresh);
      } catch (err) {
        if (t !== tractate() || p !== page()) return;
        if ((err as Error).name === 'AbortError') return;
        setError(String((err as Error).message ?? err));
      } finally {
        if (t === tractate() && p === page()) setLoading(false);
      }
    };
    void go();
    return () => controller.abort();
  };

  // analysis()/halacha()/aggadata()/pesukim() are now hydrated entirely by
  // the registry-mark adapter effects above (search "Adapter:"). On daf change
  // — or a language switch — we clear the stale data; the adapter effect
  // re-fires once the corresponding mark run lands under the new lang. Session
  // caches are keyed per-lang so back-nav and EN↔HE both restore instantly
  // without showing the other language's text.
  createEffect(
    () => `${tractate()}:${page()}:${lang()}`,
    (key) => {
      setAnalysis(analysisSessionCache.get(key) ?? null);
      setHalacha(halachaSessionCache.get(key) ?? null);
      setChart(chartSessionCache.get(key) ?? null);
      setAggadata(aggadataSessionCache.get(key) ?? null);
      setYerushalmi(yerushalmiSessionCache.get(key) ?? null);
      setPesukim(pesukimSessionCache.get(key) ?? null);
    },
  );

  // Fetch the list of commentaries for this daf (Sefaria links, non-Rashi/
  // Tosafot). Clears any previously-active selection on daf change.
  createEffect(
    () => [tractate(), page()] as const,
    ([t, p]) => {
      setActiveCommentaryWork(null);
      setActiveCommentarySegIdx(null);
      setCommentaryWorks(null);
      setCommentariesLoading(true);
      const controller = new AbortController();
      fetch(`/api/commentaries/${encodeURIComponent(t)}/${p}`, { signal: controller.signal })
        .then(async (res) => (res.ok ? ((await res.json()) as { works?: CommentaryWork[] }) : null))
        .then((d) => {
          if (t !== tractate() || p !== page()) return;
          setCommentaryWorks(d?.works ?? []);
        })
        .catch(() => {})
        .finally(() => {
          if (t === tractate() && p === page()) setCommentariesLoading(false);
        });
      return () => controller.abort();
    },
  );

  // Build a Map<name, GenerationId> so the sidebar can color-code each rabbi.
  const generationByName = createMemo<Map<string, GenerationId>>(() => {
    const m = new Map<string, GenerationId>();
    for (const r of generations() ?? []) m.set(r.name, r.generation);
    return m;
  });

  // Daf-wide rabbi-name pool. Joins dafRabbis() (the rabbi mark) with every
  // name the LLM mentioned in structured fields: argument section.rabbiNames,
  // argument-move.rabbiNames, and argument.voices[].name. Used by the
  // sidebar's RabbiText to make rabbi mentions in enrichment prose clickable
  // even when the rabbi isn't covered by the rabbi-places dataset.
  const dafRabbiNames = createMemo<string[]>(() => {
    const names = new Set<string>();
    for (const r of dafRabbis()) {
      if (r.name) names.add(r.name);
    }
    const runs = markRunsByMarkId();
    const argParsed = runs.argument?.parsed as
      | {
          instances?: Array<{ fields?: { rabbiNames?: string[] } }>;
        }
      | undefined;
    for (const inst of argParsed?.instances ?? []) {
      for (const n of inst.fields?.rabbiNames ?? []) if (n) names.add(n);
    }
    const moveParsed = runs['argument-move']?.parsed as
      | {
          instances?: Array<{ fields?: { rabbiNames?: string[]; voice?: string } }>;
        }
      | undefined;
    for (const inst of moveParsed?.instances ?? []) {
      for (const n of inst.fields?.rabbiNames ?? []) if (n) names.add(n);
    }
    const rabbiParsed = runs.rabbi?.parsed as
      | {
          instances?: Array<{ fields?: { name?: string } }>;
        }
      | undefined;
    for (const inst of rabbiParsed?.instances ?? []) {
      if (inst.fields?.name) names.add(inst.fields.name);
    }
    // Collective voices ("Sages", "Tanna Kamma", etc.) always match — they
    // appear in prose constantly but rarely show up in rabbiNames since
    // the LLM treats them as anonymous. pushRabbi routes them to a static
    // descriptive bio via VOICE_GROUPS.
    for (const n of voiceGroupNames()) names.add(n);
    return Array.from(names);
  });

  // Reset sidebar state on daf change.
  createEffect(
    () => [tractate(), page()] as const,
    () => {
      setWeightLens('all');
      // Abort the previous daf's section-prefetch cohort so its queued/polling
      // tasks free the shared enrichment-queue slots immediately; the
      // prefetch-trigger effect re-arms a fresh cohort once the new daf's marks
      // settle.
      cancelPrefetch();
      setSidebar(null);
      setActiveRabbi(null);
      setActiveLocation(null);
      setActiveLocationRabbis([]);
      setActivePlace(null);
      setArgumentMoveHighlight(null);
      setCommAnchorActive(null);
      setCommentaryAnchorIndex(null);
      // The mobile "Layers" sheet is a transient overlay for THIS daf's marks; it
      // shouldn't linger open over the next daf after navigation (the sidebar
      // above already closes on daf change — keep the two consistent).
      setLayersOpen(false);
    },
  );

  // Close any open sidebar when the language flips. Its contents are being
  // re-fetched under the new lang (see the per-lang adapter + enrichment-card
  // logic), so the stale panel — still showing the old language's text —
  // shouldn't linger. Skip the initial run (nothing is open at mount).
  let langInited = false;
  createEffect(
    () => lang(),
    () => {
      if (!langInited) {
        langInited = true;
        return;
      }
      setSidebar(null);
      setArgumentMoveHighlight(null);
    },
  );

  // Fetch the bidirectional commentary anchor index for the current daf
  // (Sefaria links → segToPieces + pieceToSegs maps). Session-cached
  // inside the helper, so re-mounts within a single page session are
  // free. Silently noops on fetch failure — the bidirectional anchor is
  // a best-effort affordance, not load-bearing.
  createEffect(
    () => {
      const t = tractate();
      const p = page();
      const d = t && p && isYerushalmiTractate(t) ? daf() : undefined;
      return { t, p, d };
    },
    ({ t, p, d }) => {
      if (!t || !p) return;
      // A Yerushalmi page's commentary is not linked on Sefaria by page; its
      // piece keys already name the passage each note explains.
      if (isYerushalmiTractate(t)) {
        if (d)
          setCommentaryAnchorIndex(indexFromPieceKeys(d.rashi?.pieceKeys, d.tosafot?.pieceKeys));
        return;
      }
      void (async () => {
        try {
          const idx = await fetchCommentaryAnchorIndex(t, p);
          // Discard the result if the user changed daf mid-fetch.
          if (t !== tractate() || p !== page()) return;
          setCommentaryAnchorIndex(idx);
        } catch (err) {
          console.warn('[commentary-anchor] failed to fetch index:', err);
        }
      })();
    },
  );

  // Tracks the selection identity (sidebar item + optional sub-move) we last
  // auto-scrolled into view on mobile, so repaints from hover / resize / late
  // font-load don't re-yank the scroll position. Reset to null when the
  // selection clears so reopening the same item scrolls again.
  let lastScrolledSelKey: string | null = null;

  // Apply all highlights (section / halacha range + per-rabbi accent) based
  // on the current sidebar + activeRabbi state. Range tints are drawn as
  // absolute-positioned overlay divs computed from Range.getClientRects() so
  // multi-word spans read as one continuous band — no per-word gaps from
  // .daf-word padding, no unpainted justification whitespace.
  const applyHighlights = () => {
    const s = sidebar();
    const name = activeRabbi();
    if (typeof document === 'undefined') return;
    const root = dafRootEl();
    if (!root) return;

    const dafRootDiv = root.querySelector<HTMLElement>('.daf-root') ?? root;

    // Clear prior rabbi-name highlights.
    dafRootDiv.querySelectorAll('.rabbi-underline.rabbi-highlighted').forEach((el) => {
      el.classList.remove('rabbi-highlighted');
    });
    // Clear prior city-name highlights.
    dafRootDiv.querySelectorAll('.city-marker.city-highlighted').forEach((el) => {
      el.classList.remove('city-highlighted');
    });

    const sectionRanges: Range[] = [];
    const halachaRanges: Range[] = [];
    const chartRanges: Range[] = [];
    const aggadataRanges: Range[] = [];
    const yerushalmiRanges: Range[] = [];
    const pesukRanges: Range[] = [];
    const rishonimRanges: Range[] = [];
    const moveRanges: Range[] = [];
    const commentaryRanges: Range[] = [];
    const commentaryActiveRanges: Range[] = [];
    /** Continuous band painted over the daf seg(s) that a clicked
     *  Rashi/Tosafot piece anchors to. Populated only when
     *  commAnchorActive.direction === 'from-piece'. */
    const commAnchorRanges: Range[] = [];

    const collectRange = (
      range: Range,
      bucket: 'section' | 'halacha' | 'chart' | 'aggadata' | 'yerushalmi' | 'pesuk' | 'rishonim',
    ) => {
      if (range.collapsed) return;
      if (bucket === 'section') sectionRanges.push(range);
      else if (bucket === 'halacha') halachaRanges.push(range);
      else if (bucket === 'chart') chartRanges.push(range);
      else if (bucket === 'aggadata') aggadataRanges.push(range);
      else if (bucket === 'yerushalmi') yerushalmiRanges.push(range);
      else if (bucket === 'pesuk') pesukRanges.push(range);
      else rishonimRanges.push(range);
    };

    // Build a Range covering all `.daf-word[data-seg=N]` spans (first→last) in
    // the given column. Returns null if the segment has no tagged words.
    const rangeForSegment = (columnRoot: HTMLElement | null, segIdx: number): Range | null => {
      if (!columnRoot) return null;
      const spans = columnRoot.querySelectorAll<HTMLElement>(`.daf-word[data-seg="${segIdx}"]`);
      if (spans.length === 0) return null;
      const range = document.createRange();
      range.setStartBefore(spans[0]);
      range.setEndAfter(spans[spans.length - 1]);
      return range;
    };

    // ── Sidebar-card highlight ──────────────────────────────────────────
    // The daf-text range(s) tinted for the currently-open sidebar card,
    // dispatched on sidebar().kind (+ activeRabbi for the per-rabbi argument
    // case). Each kind resolves its span differently — opinion anchors, an
    // excerpt-length marker walk, a token range, or a single segment — so they
    // stay as distinct blocks rather than one forced union. The move /
    // commentary / rabbi-class highlights further below are independent of
    // sidebar().kind and intentionally remain separate.
    //
    // Argument: whole section (no rabbi) or a single rabbi's opinion range(s).
    // Skip the section-wide tint when the user has clicked a specific
    // sub-section card — the move-range highlight (painted below) is the
    // more specific selection and stacking the two reads as one large blob.
    //
    // The section's true span lives on the Section object as
    // (startSegIdx, endSegIdx) — both anchored server-side to the LLM's
    // verbatim Hebrew (excerpt + endExcerpt, resolved by
    // postProcessArgument). Paint by walking the .daf-word spans for that
    // seg range. The earlier implementation painted "from this section's
    // start anchor to the NEXT section's start anchor" which (a) ignored
    // endSegIdx entirely and (b) for the last section had no "next anchor"
    // and ran to the end of mainText — i.e. highlighted the whole rest of
    // the daf. The per-rabbi case still uses per-opinion anchors since
    // those mark sub-section positions the seg range can't express.
    if (s?.kind === 'argument' && !argumentMoveHighlight()) {
      const a = analysis();
      const section = a?.sections?.[s.index];
      const mainCol = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');

      const startSeg = section?.startSegIdx;
      const endSeg = section?.endSegIdx;
      const hasRange =
        section && mainCol && typeof startSeg === 'number' && typeof endSeg === 'number';

      if (hasRange && name) {
        // Per-rabbi sub-section paint. Per-opinion anchors still drive this
        // because opinionStart sits inside the section, not at seg boundaries.
        const sectionOpinions = Array.from(
          dafRootDiv.querySelectorAll<HTMLElement>(
            `.daf-opinion-anchor[data-section-idx="${s.index}"]`,
          ),
        );
        let painted = 0;
        const rangeBetween = (start: Node, end: Node | null): Range | null => {
          const range = document.createRange();
          range.setStartAfter(start);
          if (end) range.setEndBefore(end);
          else {
            // Bound by the section's last word, not the end of mainText.
            const lastWords = mainCol.querySelectorAll<HTMLElement>(
              `.daf-word[data-seg="${endSeg}"]`,
            );
            if (lastWords.length === 0) return null;
            range.setEndAfter(lastWords[lastWords.length - 1]);
          }
          return range;
        };
        for (let i = 0; i < sectionOpinions.length; i++) {
          const op = sectionOpinions[i];
          if (op.getAttribute('data-rabbi') !== name) continue;
          const next = sectionOpinions[i + 1] ?? null;
          const range = rangeBetween(op, next);
          if (range) {
            collectRange(range, 'section');
            painted++;
          }
        }
        // No opinion anchors hit — fall back to the whole section.
        if (painted === 0) {
          const range = buildTokenRange(mainCol, startSeg, endSeg);
          if (range) collectRange(range, 'section');
        }
      } else if (hasRange) {
        // Whole-section paint: use the seg range directly.
        const range = buildTokenRange(mainCol, startSeg, endSeg);
        if (range) collectRange(range, 'section');
      }
    }

    // Halacha: the 2-4 word excerpt anchored by the injected marker.
    if (s?.kind === 'halacha') {
      const anchor = dafRootDiv.querySelector<HTMLElement>(
        `.daf-halacha-anchor[data-idx="${s.index}"]`,
      );
      const len = Number(anchor?.getAttribute('data-excerpt-len') ?? 0);
      const mainText = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      if (anchor && len > 0 && mainText) {
        const words = Array.from(mainText.querySelectorAll<HTMLElement>('.daf-word'));
        const after = words.filter(
          (w) => !!(anchor.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING),
        );
        const target = after.slice(0, len);
        if (target.length > 0) {
          const range = document.createRange();
          range.setStartBefore(target[0]);
          range.setEndAfter(target[target.length - 1]);
          collectRange(range, 'halacha');
        }
      }
    }

    // Chart (experimental): the excerpt anchored by the injected marker.
    if (s?.kind === 'chart') {
      const anchor = dafRootDiv.querySelector<HTMLElement>(
        `.daf-chart-anchor[data-idx="${s.index}"]`,
      );
      const len = Number(anchor?.getAttribute('data-excerpt-len') ?? 0);
      const mainText = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      if (anchor && len > 0 && mainText) {
        const words = Array.from(mainText.querySelectorAll<HTMLElement>('.daf-word'));
        const after = words.filter(
          (w) => !!(anchor.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING),
        );
        const target = after.slice(0, len);
        if (target.length > 0) {
          const range = document.createRange();
          range.setStartBefore(target[0]);
          range.setEndAfter(target[target.length - 1]);
          collectRange(range, 'chart');
        }
      }
    }

    if (s?.kind === 'aggadata') {
      const story = s.story;
      const mainText = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      const hasTokens =
        typeof story.tokenStart === 'number' &&
        typeof story.tokenEnd === 'number' &&
        typeof story.startSegIdx === 'number' &&
        typeof story.endSegIdx === 'number';
      if (hasTokens && mainText) {
        // Worker post-processor resolved both anchors to (seg, tok) — paint
        // exactly that span, ignoring the injected anchor markers entirely.
        const r = buildTokenRange(
          mainText,
          story.startSegIdx!,
          story.endSegIdx!,
          story.tokenStart,
          story.tokenEnd,
        );
        if (r) collectRange(r, 'aggadata');
      } else {
        const anchor = dafRootDiv.querySelector<HTMLElement>(
          `.daf-aggadata-anchor[data-idx="${s.index}"]`,
        );
        if (anchor && mainText) {
          // Fallback: rely on the injected anchor markers. Prefer the
          // story's explicit closing anchor; otherwise the next story's
          // start; otherwise (worst case) the end of the amud.
          const endAnchor = dafRootDiv.querySelector<HTMLElement>(
            `.daf-aggadata-end-anchor[data-idx="${s.index}"]`,
          );
          const range = document.createRange();
          range.setStartAfter(anchor);
          if (endAnchor) {
            range.setEndAfter(endAnchor);
          } else {
            const allStoryAnchors = Array.from(
              dafRootDiv.querySelectorAll<HTMLElement>('.daf-aggadata-anchor'),
            ).sort(
              (a, b) =>
                Number(a.getAttribute('data-idx') ?? 0) - Number(b.getAttribute('data-idx') ?? 0),
            );
            const pos = allStoryAnchors.indexOf(anchor);
            const next =
              pos >= 0 && pos + 1 < allStoryAnchors.length ? allStoryAnchors[pos + 1] : null;
            if (next) range.setEndBefore(next);
            else range.setEndAfter(mainText);
          }
          collectRange(range, 'aggadata');
        }
      }
    }

    // Yerushalmi: highlight the Bavli span that has the open Yerushalmi
    // parallel. The mark carries explicit segment bounds, so paint the whole
    // startSegIdx→endSegIdx range (first word of the start seg → last word of
    // the end seg) rather than just the anchor word.
    if (s?.kind === 'yerushalmi') {
      const par = s.parallel;
      const mainText = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      if (mainText && typeof par.startSegIdx === 'number') {
        const endSeg = typeof par.endSegIdx === 'number' ? par.endSegIdx : par.startSegIdx;
        const startWords = mainText.querySelectorAll<HTMLElement>(
          `.daf-word[data-seg="${par.startSegIdx}"]`,
        );
        const endWords = mainText.querySelectorAll<HTMLElement>(`.daf-word[data-seg="${endSeg}"]`);
        if (startWords.length > 0 && endWords.length > 0) {
          const range = document.createRange();
          range.setStartBefore(startWords[0]);
          range.setEndAfter(endWords[endWords.length - 1]);
          collectRange(range, 'yerushalmi');
        }
      }
    }

    // Pesuk: highlight the citation's start→end span when the matching
    // pasuk is open in the sidebar. Preference order:
    //   1. tokenStart/tokenEnd on the pasuk instance (worker post-
    //      processor wrote them) → exact word-range paint via
    //      buildTokenRange, ignoring the injected anchor markers.
    //   2. Explicit .daf-pesuk-end-anchor (legacy /api/pesukim).
    //   3. Bound by endSegIdx alone (anchor → end of segment).
    //   4. Fall through to the next pesuk anchor (wide upper bound).
    const sidebarPasuk =
      sidebar()?.kind === 'pesuk'
        ? (sidebar() as Extract<SidebarContent, { kind: 'pesuk' }>)
        : null;
    if (sidebarPasuk) {
      const mainText = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      const pasuk = sidebarPasuk.pasuk;
      const hasTokens =
        typeof pasuk.tokenStart === 'number' &&
        typeof pasuk.tokenEnd === 'number' &&
        typeof pasuk.startSegIdx === 'number' &&
        typeof pasuk.endSegIdx === 'number';
      if (hasTokens && mainText) {
        const r = buildTokenRange(
          mainText,
          pasuk.startSegIdx!,
          pasuk.endSegIdx!,
          pasuk.tokenStart,
          pasuk.tokenEnd,
        );
        if (r) collectRange(r, 'pesuk');
      } else {
        const anchor = dafRootDiv.querySelector<HTMLElement>(
          `.daf-pesuk-anchor[data-idx="${sidebarPasuk.index}"]`,
        );
        if (anchor && mainText) {
          const endAnchor = dafRootDiv.querySelector<HTMLElement>(
            `.daf-pesuk-end-anchor[data-idx="${sidebarPasuk.index}"]`,
          );
          const range = document.createRange();
          range.setStartAfter(anchor);
          if (endAnchor) {
            range.setEndAfter(endAnchor);
          } else if (typeof pasuk.endSegIdx === 'number') {
            let endSpans: NodeListOf<HTMLElement> | null = null;
            for (let s = pasuk.endSegIdx; s >= (pasuk.startSegIdx ?? s) && !endSpans; s--) {
              const found = mainText.querySelectorAll<HTMLElement>(`.daf-word[data-seg="${s}"]`);
              if (found.length > 0) endSpans = found;
            }
            if (endSpans && endSpans.length > 0) {
              range.setEndAfter(endSpans[endSpans.length - 1]);
            } else {
              const allPesukAnchors = Array.from(
                dafRootDiv.querySelectorAll<HTMLElement>('.daf-pesuk-anchor'),
              ).sort(
                (a, b) =>
                  Number(a.getAttribute('data-idx') ?? 0) - Number(b.getAttribute('data-idx') ?? 0),
              );
              const pos = allPesukAnchors.indexOf(anchor);
              const next =
                pos >= 0 && pos + 1 < allPesukAnchors.length ? allPesukAnchors[pos + 1] : null;
              if (next) range.setEndBefore(next);
              else range.setEndAfter(mainText);
            }
          } else {
            const allPesukAnchors = Array.from(
              dafRootDiv.querySelectorAll<HTMLElement>('.daf-pesuk-anchor'),
            ).sort(
              (a, b) =>
                Number(a.getAttribute('data-idx') ?? 0) - Number(b.getAttribute('data-idx') ?? 0),
            );
            const pos = allPesukAnchors.indexOf(anchor);
            const next =
              pos >= 0 && pos + 1 < allPesukAnchors.length ? allPesukAnchors[pos + 1] : null;
            if (next) range.setEndBefore(next);
            else range.setEndAfter(mainText);
          }
          collectRange(range, 'pesuk');
        }
      }
    }

    // Rishonim: tint the single segment the open rishonim card covers. The
    // mark is per-segment (segIdx, not a range), so paint start == end.
    if (s?.kind === 'rishonim') {
      const mainText = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      const seg = s.instance.segIdx;
      const r = mainText ? buildTokenRange(mainText, seg, seg) : null;
      if (r) collectRange(r, 'rishonim');
    }

    // Argument-move highlight — set by ArgumentSidebar when the user clicks
    // a subsection card. Paints a yellow band over the move's segment range
    // in the main column. When tokenStart/tokenEnd are present (worker's
    // post-processor extracted them), paints exactly those words within
    // the matching segments — sub-segment precision so multiple moves
    // packaged into one Sefaria segment (Mishnah block) each highlight
    // their own words. Independent of `sidebar` kind so the highlight stays
    // visible while the user reads the per-move synthesis.
    const moveHL = argumentMoveHighlight();
    if (moveHL) {
      const mainCol = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      if (mainCol) {
        const r = buildTokenRange(
          mainCol,
          moveHL.start,
          moveHL.end,
          moveHL.tokenStart,
          moveHL.tokenEnd,
        );
        if (r) moveRanges.push(r);
      }
    }

    // Daf↔commentary anchor — when the user clicks a Rashi/Tosafot piece,
    // paint a continuous band over the daf seg(s) the piece anchors to.
    // Only active for direction='from-piece' since clicking the daf
    // itself shouldn't re-highlight the daf (that's noisy and redundant).
    const commActive = commAnchorActive();
    if (commActive && commActive.direction === 'from-piece' && commActive.segs.length > 0) {
      const mainCol = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      if (mainCol) {
        // Build one range per contiguous seg run. The simplest correct
        // thing: one range per seg. paintRangeOverlay handles per-line
        // banding so multiple segs render as a single visual block when
        // they sit on the same line.
        for (const seg of commActive.segs) {
          const r = buildTokenRange(mainCol, seg, seg);
          if (r) commAnchorRanges.push(r);
        }
      }
    } else if (commActive && commActive.direction === 'from-main' && commActive.pieces.length > 0) {
      // User clicked a daf word → paint a continuous teal band over each
      // Rashi/Tosafot piece that glosses it, in the inner/outer column.
      // Painting a range overlay (rather than a CSS outline on the wrapping
      // .daf-comm-piece span) gives one clean band per line; an inline
      // outline on a span that wraps across lines renders as a separate
      // broken-up box per line fragment, which reads as a glitch.
      for (const p of commActive.pieces) {
        // Piece keys are "S:P" (digits + colon), so a literal selector is fine.
        dafRootDiv
          .querySelectorAll<HTMLElement>(
            `.daf-comm-piece[data-piece-key="${p.key}"][data-comm="${p.comm}"]`,
          )
          .forEach((el) => {
            const r = document.createRange();
            r.selectNodeContents(el);
            commAnchorRanges.push(r);
          });
      }
    }

    // Commentary: whenever a work is active, tint every main-text segment
    // the work anchors to (ambient). If a specific segment is currently
    // open in the sidebar, paint it with the darker "active" color.
    //
    // Additionally: when the active work is Rashi or Tosafot, try to paint
    // the actual gloss text in the inner / outer column for each open
    // comment, by finding the comment's textHe as a normalized-word run
    // inside the column's .daf-word spans.
    const activeWork = activeCommentaryWorkObj();
    const openCommentSegIdx = activeCommentarySegIdx();
    const openComments = activeCommentaryComments();
    if (activeWork) {
      const mainColumn = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      const coveredSegs = Array.from(commentaryBySegIdx().keys());
      const openSegIdx = openCommentSegIdx ?? -1;
      for (const segIdx of coveredSegs) {
        const r = rangeForSegment(mainColumn, segIdx);
        if (!r) continue;
        if (segIdx === openSegIdx) commentaryActiveRanges.push(r);
        else commentaryRanges.push(r);
      }

      // Side-column painting for Rashi/Tosafot: the open segment's comments
      // are located by substring-matching each comment's Hebrew text against
      // the normalized .daf-word stream of the right column.
      const colSel =
        activeWork.title === 'Rashi'
          ? '.daf-inner .daf-text'
          : activeWork.title === 'Tosafot'
            ? '.daf-outer .daf-text'
            : null;
      if (colSel && openCommentSegIdx !== null && openComments.length > 0) {
        const colRoot = dafRootDiv.querySelector<HTMLElement>(colSel);
        if (colRoot) {
          const spans = Array.from(colRoot.querySelectorAll<HTMLElement>('.daf-word'));
          const colNorm = spans.map((el) => sideColumnNormalize(el.textContent ?? ''));
          let searchFrom = 0;
          for (const comment of openComments) {
            const rr = findCommentRangeInColumn(spans, colNorm, comment.textHe, searchFrom);
            if (rr) {
              commentaryActiveRanges.push(rr.range);
              searchFrom = rr.endIdx;
            }
          }
        }
      }
    }

    // Paint the collected ranges as absolute-positioned overlay divs, one
    // per line of text, merging all the per-word client rects on each line
    // into a single band. This fills the padding dead-zones between .daf-word
    // spans and the justification whitespace that ::highlight() leaves bare.
    let overlay = dafRootDiv.querySelector<HTMLElement>(':scope > .daf-range-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'daf-range-overlay';
      dafRootDiv.appendChild(overlay);
    }
    overlay.replaceChildren();
    paintRangeOverlay(overlay, dafRootDiv, commentaryRanges, 'commentary');
    paintRangeOverlay(overlay, dafRootDiv, commentaryActiveRanges, 'commentary-active');
    paintRangeOverlay(overlay, dafRootDiv, sectionRanges, 'section');
    paintRangeOverlay(overlay, dafRootDiv, halachaRanges, 'halacha');
    paintRangeOverlay(overlay, dafRootDiv, chartRanges, 'chart');
    paintRangeOverlay(overlay, dafRootDiv, aggadataRanges, 'aggadata');
    paintRangeOverlay(overlay, dafRootDiv, yerushalmiRanges, 'yerushalmi');
    paintRangeOverlay(overlay, dafRootDiv, pesukRanges, 'pesuk');
    paintRangeOverlay(overlay, dafRootDiv, rishonimRanges, 'rishonim');
    paintRangeOverlay(overlay, dafRootDiv, moveRanges, 'move');
    paintRangeOverlay(overlay, dafRootDiv, commAnchorRanges, 'comm-anchor');

    // User pieces — personal highlights painted under everything else's logic
    // but on top visually (appended last). Each carries its own color; paint
    // in one batch with a per-range bgFor so a single overlay pass covers all.
    {
      const mainCol = dafRootDiv.querySelector<HTMLElement>('.daf-main .daf-text');
      if (mainCol) {
        const list = userHighlights();
        const ranges: Range[] = [];
        const colors: string[] = [];
        for (const h of list) {
          const r = buildTokenRange(mainCol, h.startSeg, h.endSeg, h.startTok, h.endTok);
          if (r) {
            ranges.push(r);
            colors.push(bgForColor(h.color));
          }
        }
        paintRangeOverlay(overlay, dafRootDiv, ranges, 'user', (i) => colors[i]);
      }
    }

    // Per-rabbi name accent (yellow) — always applied on top of any tint.
    if (name) {
      const selector = `.rabbi-underline[data-rabbi="${name.replace(/"/g, '\\"')}"]`;
      dafRootDiv.querySelectorAll(selector).forEach((el) => {
        el.classList.add('rabbi-highlighted');
      });
    }

    // Geography-driven multi-rabbi highlight — light up every mention of
    // each rabbi from the clicked city/region across the whole daf.
    const locRabbis = activeLocationRabbis();
    if (locRabbis.length > 0) {
      for (const rn of locRabbis) {
        const sel = `.rabbi-underline[data-rabbi="${rn.replace(/"/g, '\\"')}"]`;
        dafRootDiv.querySelectorAll(sel).forEach((el) => {
          el.classList.add('rabbi-highlighted');
        });
      }
    }

    // Transient hover highlight (Migration rows). Additive — applied last so
    // hover always wins visually, and clears when the mouse leaves without
    // touching the click-driven state.
    const hover = hoveredRabbi();
    if (hover) {
      const sel = `.rabbi-underline[data-rabbi="${hover.replace(/"/g, '\\"')}"]`;
      dafRootDiv.querySelectorAll(sel).forEach((el) => {
        el.classList.add('rabbi-highlighted');
      });
    }

    // Place-dot highlight — light up every mention of the selected city.
    const place = activePlace();
    if (place) {
      const sel = `.city-marker[data-city="${place.replace(/"/g, '\\"')}"]`;
      dafRootDiv.querySelectorAll(sel).forEach((el) => {
        el.classList.add('city-highlighted');
      });
    }

    // Mobile: when the selection (a section / halacha / aggadata / pesuk, or a
    // sub-move clicked in the shelf) changes, scroll the daf so the
    // highlighted span sits near the top of the viewport — otherwise it
    // routinely lands behind the fixed bottom shelf or off-screen and the
    // user never sees the highlight they just triggered. Keyed on the
    // selection identity so the many non-selection repaints (hover, resize,
    // font-load) don't fight the user's own scrolling.
    const moveKey = argumentMoveHighlight()?.key ?? '';
    const selKey = s ? `${sidebarActiveKey() ?? ''}#${moveKey}` : null;
    if (!selKey) {
      lastScrolledSelKey = null;
    } else if (isMobile() && selKey !== lastScrolledSelKey) {
      lastScrolledSelKey = selKey;
      // Scroll to the topmost *selection* band only (ignore the ambient
      // commentary tint, which can sit higher up the daf).
      const bands = overlay.querySelectorAll<HTMLElement>(
        '.daf-range-highlight-section, .daf-range-highlight-halacha, .daf-range-highlight-chart, .daf-range-highlight-aggadata, .daf-range-highlight-yerushalmi, .daf-range-highlight-pesuk, .daf-range-highlight-move',
      );
      let topY = Infinity;
      bands.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top < topY) topY = r.top;
      });
      if (topY !== Infinity) {
        // Park the span ~12% down from the top of the viewport: clears the
        // page header while keeping it well above the bottom shelf.
        const desiredTop = window.innerHeight * 0.12;
        window.scrollBy({ top: topY - desiredTop, behavior: 'smooth' });
      }
    }
  };

  // Overlay rects are pixel-absolute, so we need to repaint whenever the
  // daf reflows: window resize, column-width changes, or late font loading
  // (Mekorot Vilna loads async and shifts line breaks when it lands).
  createEffect(
    () => dafRootEl(),
    (root) => {
      if (!root) return;
      const dafRootDiv = root.querySelector<HTMLElement>('.daf-root') ?? root;
      let rafId = 0;
      const schedule = () => {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          applyHighlights();
        });
      };
      const ro = new ResizeObserver(schedule);
      ro.observe(dafRootDiv);
      const fonts = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
      let cancelled = false;
      fonts?.ready?.then(() => {
        if (!cancelled) schedule();
      });
      return () => {
        cancelled = true;
        ro.disconnect();
        if (rafId) cancelAnimationFrame(rafId);
      };
    },
  );

  const printedDaf = createMemo(() => {
    // createResource keeps the previous resolved value during a refetch (default
    // behavior). Without gating on loading, switching pages shows stale tokens
    // until the new HTTP request returns — visible as "old daf sticks around".
    // An errored daf throws when read. The fallback below shows daf.error.
    if (daf.loading || daf.error) return null;
    const d = daf();
    if (!d) return null;
    const prepared = prepareDafTexts(d, page() === firstPage(tractate()));
    const align = prepared.align;
    if (align) {
      const { stats } = align;
      recordStage('sefaria-align', 'Sefaria align', align.ms, {
        detail: `${stats.alignedSegments}/${stats.totalSegments} segs · ${stats.alignedWords}/${stats.totalWords} words${
          stats.unalignedSegments.length
            ? ` · not placed: ${stats.unalignedSegments.join(',')}`
            : ''
        }`,
      });
      if (stats.unalignedSegments.length > 0) {
        console.warn(
          `[align] ${tractate()} ${page()}: segments not placed on the page: ${stats.unalignedSegments.join(', ')}`,
        );
      }
    }
    return prepared;
  });

  const tokenized = createMemo<DafTexts | null>((previous = null) => {
    const printed = printedDaf();
    if (!printed) return null;
    const { mainSegs } = printed;
    let { main, inner, outer } = printed;

    // Rabbi underlining: legacy path (createResource → generations()) only
    // when the new registry-driven 'rabbi' mark isn't enabled. When the
    // user toggles the new rabbi mark on, the renderer dispatcher below
    // owns the painting; otherwise fall through to the legacy injection so
    // existing flows keep working.
    const newSystemRabbi = enabledMarkDefs().some((m) => m.id === 'rabbi');
    if (!newSystemRabbi) {
      const rabbis = generations();
      if (rabbis) {
        main = injectRabbiUnderlines(main, rabbis, mainSegs);
        if (inner) inner = injectRabbiUnderlines(inner, rabbis);
        if (outer) outer = injectRabbiUnderlines(outer, rabbis);
      }
    }

    // Apply registry-driven renderers (the new system). For each currently
    // enabled mark with parsed run output, dispatch to the renderer keyed
    // by (anchor, render.kind). Today only phrase+inline (rabbi) is
    // implemented; more shapes land as we port more built-ins.
    {
      const defs = enabledMarkDefs();
      const runs = markRunsByMarkId();
      if (defs.length > 0) {
        main = applyMarkRenderers(main, defs, runs, mainSegs);
        if (inner) inner = applyMarkRenderers(inner, defs, runs);
        if (outer) outer = applyMarkRenderers(outer, defs, runs);
      }
    }

    if (!checkedGraph.loading && checkedGraph())
      main = injectCheckedNames(main, checkedGraph()!.occurrences);

    const initial = initialNames();
    if (
      (newSystemRabbi || showGenMarkers()) &&
      !initialNames.loading &&
      initial &&
      initial.ref === `${tractate()} ${page()}` &&
      initial.revision === checkedGraph()?.revision
    )
      main = injectInitialNames(main, initial.placement).html;

    // City-marker wraps + the per-daf places list come from the `places`
    // worker mark via applyMarkRenderers above; the geography mark's compute
    // fn reads the same places run server-side to build its model.

    const ctx = { tractate: tractate(), page: page() };

    // Argument-section anchors: one per section that has a Hebrew excerpt.
    const a = analysis();
    if (a && showArguments()) {
      const anchors = a.sections
        .map((s, i) => ({ excerpt: s.excerpt ?? '', index: i, startSegIdx: s.startSegIdx }))
        .filter((x) => x.excerpt.length > 0 || x.startSegIdx != null);
      if (anchors.length > 0) main = injectAnchorMarkers(main, anchors, 'daf-argument-anchor', ctx);
      // Per-rabbi opinion anchors so the highlight can narrow to one rabbi's
      // statement (rather than the whole section) when the sidebar surfaces
      // a specific rabbi.
      main = injectOpinionMarkers(main, a.sections, ctx);
    }

    // Halacha anchors: one per topic with an excerpt.
    const h = halacha();
    if (h && showHalachot()) {
      const anchors = h.topics
        .map((t, i) => ({ excerpt: t.excerpt ?? '', index: i, startSegIdx: t.startSegIdx }))
        .filter((x) => x.excerpt.length > 0 || x.startSegIdx != null);
      if (anchors.length > 0) main = injectAnchorMarkers(main, anchors, 'daf-halacha-anchor', ctx);
    }

    // Chart anchors (experimental): one per chart at its region's start.
    const ch = chart();
    if (ch && showChart()) {
      const anchors = ch.charts
        .map((c, i) => ({ excerpt: c.excerpt ?? '', index: i, startSegIdx: c.startSegIdx }))
        .filter((x) => x.excerpt.length > 0 || x.startSegIdx != null);
      if (anchors.length > 0) main = injectAnchorMarkers(main, anchors, 'daf-chart-anchor', ctx);
    }

    // Aggadata anchors: one start + one end per story so the highlight spans
    // from the opening phrase to the closing phrase, rather than bleeding
    // into the next topic.
    const ag = aggadata();
    if (ag && showAggadatot()) {
      const anchors = ag.stories
        .map((s, i) => ({
          excerpt: s.excerpt ?? '',
          endExcerpt: s.endExcerpt,
          index: i,
          startSegIdx: s.startSegIdx,
          endSegIdx: s.endSegIdx,
        }))
        .filter((x) => x.excerpt.length > 0 || x.startSegIdx != null);
      if (anchors.length > 0) main = injectAggadataAnchors(main, anchors, ctx);
    }

    // Pesukim anchors: start + end per Tanach citation so the highlight covers
    // the whole quoted verse rather than only the citation marker.
    const pe = pesukim();
    if (pe && showPesukim()) {
      const anchors = pe.pesukim
        .map((p, i) => ({
          excerpt: p.excerpt ?? '',
          endExcerpt: p.endExcerpt,
          index: i,
          startSegIdx: p.startSegIdx,
          endSegIdx: p.endSegIdx,
        }))
        .filter((x) => x.excerpt.length > 0 || x.startSegIdx != null);
      if (anchors.length > 0) main = injectPesukimAnchors(main, anchors, ctx);
    }

    // Yerushalmi anchors: one start anchor per parallel, where the gutter icon
    // sits. The parallel's extent lives in the sidebar, so no end anchor.
    const ye = yerushalmi();
    if (ye && showYerushalmi()) {
      const anchors = ye.parallels
        .map((y, i) => ({
          excerpt: y.excerpt ?? '',
          index: i,
          startSegIdx: y.startSegIdx,
          endSegIdx: y.endSegIdx,
        }))
        .filter((x) => x.excerpt.length > 0 || x.startSegIdx != null);
      if (anchors.length > 0) main = injectYerushalmiAnchors(main, anchors, ctx);
    }

    // A note can finish without changing any printed column.
    if (previous?.main === main && previous.inner === inner && previous.outer === outer)
      return previous;
    return { main, inner, outer };
  });

  // Repaint the highlights when the text or a selection changes. This effect
  // sits below `tokenized` because its compute runs as soon as it is created.
  createEffect(
    () => {
      // Re-run when any of these change.
      void tokenized();
      void sidebar();
      void activeRabbi();
      void activeLocationRabbis();
      void hoveredRabbi();
      void activeCommentaryWork();
      void activeCommentarySegIdx();
      void activePlace();
      void argumentMoveHighlight();
      void commAnchorActive();
      void userHighlights();
    },
    () => {
      // Defer one frame so layout is settled before we measure client rects.
      queueMicrotask(() => queueMicrotask(applyHighlights));
    },
  );

  // Mutual exclusion: opening anything in the argument/rabbi/aggadata sidebar
  // should close the commentary card, and picking a commentary should close
  // the argument sidebar. These helpers make the clearing explicit so
  // intent is visible at every entry point.
  const clearCommentarySelection = () => {
    setActiveCommentaryWork(null);
    setActiveCommentarySegIdx(null);
  };
  const clearArgumentSidebar = () => {
    setSidebar(null);
    setActiveRabbi(null);
  };

  const openArgument = (index: number) => {
    const a = analysis();
    if (!a?.sections[index]) return;
    clearCommentarySelection();
    setActiveRabbi(null);
    setSidebar({ kind: 'argument-map', focus: index });
    setLastInteractedCard('argument');
  };

  const openHalacha = (index: number, topicTitle?: string) => {
    const h = halacha();
    if (!h?.topics.length) return;
    const resolved = topicTitle
      ? h.topics.findIndex((tp) => tp.topic.toLowerCase() === topicTitle.toLowerCase())
      : -1;
    const idx = resolved >= 0 ? resolved : index;
    if (!h.topics[idx]) return;
    clearCommentarySelection();
    setActiveRabbi(null);
    setSidebar({ kind: 'halacha', topic: h.topics[idx], index: idx });
    setLastInteractedCard('argument');
  };

  const openChart = (index: number) => {
    const ch = chart();
    if (!ch?.charts[index]) return;
    clearCommentarySelection();
    setActiveRabbi(null);
    setSidebar({ kind: 'chart', chart: ch.charts[index], index });
    setLastInteractedCard('argument');
  };

  const openStory = (index: number, storyTitle?: string) => {
    const ag = aggadata();
    if (!ag?.stories.length) return;
    const resolved = storyTitle
      ? ag.stories.findIndex((st) => st.title.toLowerCase() === storyTitle.toLowerCase())
      : -1;
    const idx = resolved >= 0 ? resolved : index;
    if (!ag.stories[idx]) return;
    const current = sidebar();
    if (current?.kind === 'aggadata' && current.index === idx) {
      setSidebar(null);
      if (activeCommentarySegIdx() === null) setLastInteractedCard(null);
      return;
    }
    clearCommentarySelection();
    setActiveRabbi(null);
    setSidebar({ kind: 'aggadata', story: ag.stories[idx], index: idx });
    setLastInteractedCard('argument');
  };

  const shownStudyPoints = new Set<string>();
  createEffect(
    () => {
      const point = props.studyPoint;
      if (!point || point.page !== page() || daf.loading || shownStudyPoints.has(point.key))
        return null;
      const stories = aggadata()?.stories;
      if (!stories?.length) return null;
      const busy = !!sidebar() || (isMobile() && !point.explicit);
      return { point, stories, busy };
    },
    (v) => {
      if (!v) return;
      const { point, stories, busy } = v;
      if (busy) {
        shownStudyPoints.add(point.key);
        props.onStudyPoint?.(point.key, false);
        return;
      }
      const index = stories.findIndex(
        (story) =>
          typeof story.startSegIdx === 'number' &&
          typeof story.endSegIdx === 'number' &&
          point.segment >= story.startSegIdx &&
          point.segment <= story.endSegIdx,
      );
      if (index < 0) return;
      shownStudyPoints.add(point.key);
      openStory(index);
      requestAnimationFrame(() => {
        const panel = document.querySelector<HTMLElement>('.daf-aside');
        if (panel) {
          panel.scrollTop = 0;
        }
      });
      props.onStudyPoint?.(point.key, true);
    },
  );

  const openPasuk = (index: number) => {
    const list = pesukim()?.pesukim;
    if (!list?.[index]) return;
    clearCommentarySelection();
    setActiveRabbi(null);
    setSidebar({ kind: 'pesuk', pasuk: list[index], index });
    setLastInteractedCard('argument');
  };

  const openYerushalmi = (index: number) => {
    const list = yerushalmi()?.parallels;
    if (!list?.[index]) return;
    clearCommentarySelection();
    setActiveRabbi(null);
    setSidebar({ kind: 'yerushalmi', parallel: list[index], index });
    setLastInteractedCard('argument');
  };

  const onGutterClick = (kind: GutterKind, index: number) => {
    // Toggle: clicking the already-active gutter icon closes the sidebar and
    // clears the span highlight. An Argument icon opens the map-first Overview,
    // so it is active while that view is focused on its section.
    const current = sidebar();
    const sameArgument =
      kind === 'argument' &&
      ((current?.kind === 'argument-map' && current.focus === index) ||
        (current?.kind === 'argument-overview' && !!current.mapFirst && current.focus === index));
    const sameCard =
      !!current && current.kind === kind && 'index' in current && current.index === index;
    if (sameArgument || sameCard) {
      // Toggle off. If this card was pushed onto something (e.g. the Overview),
      // pop back to it rather than closing the whole panel.
      if (sidebarStack().length > 1) {
        popSidebar();
        return;
      }
      setSidebar(null);
      setActiveRabbi(null);
      if (activeCommentarySegIdx() === null) setLastInteractedCard(null);
      return;
    }
    if (kind === 'argument') openArgument(index);
    else if (kind === 'halacha') openHalacha(index);
    else if (kind === 'chart') openChart(index);
    else if (kind === 'aggadata') openStory(index);
    else if (kind === 'yerushalmi') openYerushalmi(index);
    else if (kind === 'pesuk') openPasuk(index);
    else if (kind === 'rishonim') openRishonim(index);
  };

  // Open the per-segment rishonim sidebar. `index` is the segIdx; we look up
  // the matching instance in the rishonim mark's run output, then push a
  // 'rishonim' SidebarContent so the existing right-aside renders it.
  const openRishonim = (segIdx: number) => {
    const run = markRunsByMarkId().rishonim;
    const inst = (
      run?.parsed?.instances as Array<{ segIdx: number; fields: unknown }> | undefined
    )?.find((i) => i.segIdx === segIdx);
    if (!inst) return;
    clearArgumentSidebar();
    setActiveRabbi(null);
    setActivePlace(null);
    setSidebar({
      kind: 'rishonim',
      instance: inst as Extract<SidebarContent, { kind: 'rishonim' }>['instance'],
      index: segIdx,
    });
    setLastInteractedCard('argument');
  };

  const sidebarActiveKey = createMemo(() => {
    const s = sidebar();
    if (!s) return null;
    if (s.kind === 'source-person') return `source-person:${s.id}`;
    if (s.kind === 'rabbi') return `rabbi:${s.rabbi.name}`;
    if (s.kind === 'place') return `place:${s.place.fields.name}`;
    if (s.kind === 'voice-group') return `voice-group:${s.group.name}`;
    if (s.kind === 'argument-overview')
      return s.mapFirst && s.focus != null ? `argument:${s.focus}` : 'argument-overview';
    if (s.kind === 'argument-map') return s.focus != null ? `argument:${s.focus}` : 'argument-map';
    if (s.kind === 'daf-background') return 'daf-background';
    if (s.kind === 'tidbit') return 'tidbit';
    if (s.kind === 'questions') return 'questions';
    if (s.kind === 'biyun') return 'biyun';
    if (s.kind === 'geography') return 'geography';
    return `${s.kind}:${s.index}`;
  });
  // A click in the map-first Overview moves its focus to another section. Keep
  // the open card in step (so that section's margin icon wears the active ring
  // and a second click on it closes the panel) without clearing the highlight
  // the map just painted.
  const focusOverviewSection = (index: number) =>
    setSidebarStack((stack) => {
      const top = stack[stack.length - 1];
      if (!top) return stack;
      if (top.kind === 'argument-map') {
        if (top.focus === index) return stack;
        return [...stack.slice(0, -1), { ...top, focus: index }];
      }
      if (top.kind !== 'argument-overview' || !top.mapFirst || top.focus === index) return stack;
      return [...stack.slice(0, -1), { ...top, focus: index }];
    });

  const onHighlightLocation = (cityName: string | null, rabbiNames: string[]) => {
    setActiveRabbi(null);
    setSidebar(null);
    setActivePlace(null);
    clearCommentarySelection();
    setActiveLocation(cityName);
    setActiveLocationRabbis(cityName ? rabbiNames : []);
  };

  // Timeline-driven rabbi highlight. Encodes generation id as the activeLocation
  // string with a `gen:` prefix so the map + timeline can each tell when the
  // other is driving the highlight. If the generation contains exactly one
  // rabbi, also open their bio card.
  const _onHighlightGeneration = (gen: GenerationId | null, rabbiNames: string[]) => {
    if (gen && rabbiNames.length === 1) {
      openRabbi(rabbiNames[0]);
      return;
    }
    setActiveRabbi(null);
    setSidebar(null);
    setActivePlace(null);
    clearCommentarySelection();
    setActiveLocation(gen ? `gen:${gen}` : null);
    setActiveLocationRabbis(gen ? rabbiNames : []);
  };
  const _activeGenerationId = createMemo<GenerationId | null>(() => {
    const loc = activeLocation();
    if (!loc?.startsWith('gen:')) return null;
    return loc.slice(4) as GenerationId;
  });

  // sidePercent = (1 - mainWidth) / 2 * 100. With mainWidth 0.48, that's 26%.
  // The actual visible gap between the commentary text column and the main
  // text is the `.daf-main .daf-inner-mid` spacer's 8px margin-right (and the
  // mirror on the outer side). Shift icons inward by half of that (+4px) so
  // they center in the whitespace rather than on the float boundary.
  //
  // EDGE_X is used when an anchor falls inside the double-extend region
  // (top start spacer or bottom end spacer) where main text runs
  // edge-to-edge — the icon moves out past the text to sit at the daf
  // margin instead of overlapping the words.
  const SIDE_PCT = ((1 - 0.48) / 2) * 100;
  const ARG_X = `calc(${SIDE_PCT}% + 8px)`;
  const HALACHA_X = `calc(${100 - SIDE_PCT}% - 8px)`;
  const ARG_EDGE_X = '-10px';
  const HALACHA_EDGE_X = 'calc(100% + 10px)';
  // Aggadata icons share the right-hand gutter column with halacha gavels.
  const _AGG_X = HALACHA_X;
  const _AGG_EDGE_X = HALACHA_EDGE_X;
  // Pesuk badges sit on the left (argument) gutter — Tanach citations are
  // foundational to the gemara's argumentative weave, so they belong on the
  // same side as the argument-section icons.
  const _PESUK_X = ARG_X;
  const _PESUK_EDGE_X = ARG_EDGE_X;
  // Rishonim icons go on the right gutter, but inset further than halacha
  // so they don't collide with halacha gavels when both are enabled.
  const _RISHONIM_X = `calc(${100 - SIDE_PCT}% - 22px)`;
  const _RISHONIM_EDGE_X = 'calc(100% + 22px)';

  // Puts the daf in the address, as a new history entry, so Back returns to
  // the previous daf. Takes the new daf as arguments: a signal read right
  // after its write still returns the old value until Solid flushes.
  const syncUrl = (t: string, p: string, options: { replace?: boolean } = {}) => {
    // Embedded (tutorial) reader never touches the address — it's pinned to a
    // fixed daf and the real reader keeps its own place.
    if (props.embedded) return;
    if (t === untrack(() => props.routeTractate) && p === untrack(() => props.routePage)) return;
    // The router's query, not window.location: the browser address changes
    // only after a page has finished building, so it can still show the last page.
    const search = untrack(() => props.routeSearch) ?? '';
    goTo(`${dafHref(t, p)}${search}`, { ...options, scroll: false });
  };

  // The reader follows the address: back, forward and links change it, and
  // turning a page goes through it too (syncUrl). A page past the tractate's
  // end corrects the address.
  createEffect(
    () => [props.routeTractate, props.routePage] as const,
    ([t, p]) => {
      if (props.embedded || !t) return;
      const nextTractate = t;
      const nextPage = clampAmud(nextTractate, p ?? firstPage(nextTractate));
      if (nextTractate !== untrack(tractate) || nextPage !== untrack(page)) {
        clearActive();
        setTractate(nextTractate);
        setPage(nextPage);
      }
      if (nextTractate !== t || nextPage !== p) syncUrl(nextTractate, nextPage, { replace: true });
    },
  );

  // Clamp navigation to the tractate's real extent — "next" from Megillah 32a
  // must not land on 32b (no such page; generating it bills a full daf of LLM
  // calls that all fail on permanent Sefaria ref errors). Covers the arrow
  // keys, the ‹/› buttons, the free daf-number input, and the amud toggle.
  const go = (p: string) => {
    props.onNavigate?.();
    clearActive();
    const next = clampAmud(tractate(), p);
    setPage(next);
    syncUrl(tractate(), next);
  };

  const goNext = () => {
    const target = clampAmud(tractate(), nextPage(page()));
    if (target === page()) return;
    nextTarget = target;
    go(target);
  };

  const setTractateAndSync = (t: string) => {
    props.onNavigate?.();
    clearActive();
    setTractate(t);
    // Open the new tractate at its first page.
    setPage(firstPage(t));
    syncUrl(t, firstPage(t));
  };

  // First-visit banner offering the tour. Computed once at mount; the banner
  // manages its own dismissal afterwards.
  const showBanner = !props.embedded && !hasCompletedTutorial() && !hasDismissedBanner();

  // "Today's Daf" — fetches the daily Daf Yomi from Sefaria's public
  // calendar API (same source the yomi-cron pre-warm uses) and jumps to
  // the "a" amud of that daf.
  const [yomiLoading, setYomiLoading] = createSignal(false);
  const [yomiError, setYomiError] = createSignal<string | null>(null);
  const goToYomi = async (options: { replace?: boolean } = {}) => {
    if (yomiLoading()) return;
    setYomiError(null);
    setYomiLoading(true);
    try {
      const { tractate: t, page: p } = await fetchYomi();
      clearActive();
      setTractate(t);
      setPage(p);
      syncUrl(t, p, options);
    } catch (err) {
      setYomiError(err instanceof Error ? err.message : String(err));
    } finally {
      setYomiPending(false);
      setYomiLoading(false);
    }
  };

  // First visit of the day with no daf in the URL: jump to today's daf. A
  // failure leaves the default daf on screen without an error message.
  // A bare visit that opened a saved Daf Yomi names it in the address.
  onSettled(() => {
    if (wantsYomi && !savedYomi) {
      void goToYomi({ replace: true }).finally(() => setYomiError(null));
    } else if (wantsYomi) {
      syncUrl(untrack(tractate), untrack(page), { replace: true });
    }
  });

  const [perekOpen, setPerekOpen] = createSignal(false);
  const perakim = () => perakimOf(tractate());
  const currentPerek = () => perekAt(perakim(), page());

  const pageNum = () => parsePage(page()).num;
  const pageAmud = () => parsePage(page()).amud;

  const setPageNum = (n: number) => {
    if (Number.isFinite(n) && n >= (isYerushalmiTractate(tractate()) ? 1 : 2))
      go(formatPage(Math.floor(n), pageAmud()));
  };
  const toggleAmud = () => {
    go(formatPage(pageNum(), pageAmud() === 'a' ? 'b' : 'a'));
  };

  // The tutorial coach's "Show me" opens a real note — a section's argument or
  // the whole-daf Overview (a side panel on desktop, a drawer on mobile) — and
  // the coach closes it again when the step changes or the tour ends.
  onSettled(() => {
    const onOpen = (e: Event) => {
      const note = (e as CustomEvent<{ note?: string }>).detail?.note ?? 'overview';
      if (note === 'argument') openArgument(0);
      else openChip('argument-overview');
    };
    const onClose = () => {
      setSidebar(null);
      setActiveRabbi(null);
    };
    const onHeader = (e: Event) => {
      if (!isMobile()) return;
      setHeaderOpen(!!(e as CustomEvent<{ open: boolean }>).detail?.open);
    };
    // Act as if the reader had tapped the tour's suggested word or name, so
    // the genuine popup (or, for a name on a computer, the card) appears.
    const onTap = (e: Event) => {
      const kind = (e as CustomEvent<{ kind?: string }>).detail?.kind ?? 'word';
      if (kind === 'clear') {
        clearActive();
        // The popup's words stay selected after it closes; drop that too, so
        // the next step starts from a clean page.
        window.getSelection()?.removeAllRanges();
        return;
      }
      if (kind === 'name') {
        const nameEl = tutorialDemoName();
        const name = nameEl?.getAttribute('data-rabbi');
        if (!nameEl || !name) return;
        const slug = nameEl.getAttribute('data-rabbi-slug');
        if (isMobile()) {
          const els = Array.from(nameEl.querySelectorAll<HTMLElement>('.daf-word'));
          if (els.length)
            setActiveFromWordEls(els, undefined, { kind: 'rabbi', name, slug: slug ?? undefined });
        } else if (slug) void openRabbiSlug(slug);
        else openRabbi(name);
        return;
      }
      const word = tutorialDemoWord();
      if (word) setActiveFromWordEls([word]);
    };
    window.addEventListener(TUTORIAL_OPEN_NOTE_EVENT, onOpen);
    window.addEventListener(TUTORIAL_CLOSE_NOTE_EVENT, onClose);
    window.addEventListener(TUTORIAL_HEADER_EVENT, onHeader);
    window.addEventListener(TUTORIAL_TAP_EVENT, onTap);
    return () => {
      window.removeEventListener(TUTORIAL_OPEN_NOTE_EVENT, onOpen);
      window.removeEventListener(TUTORIAL_CLOSE_NOTE_EVENT, onClose);
      window.removeEventListener(TUTORIAL_HEADER_EVENT, onHeader);
      window.removeEventListener(TUTORIAL_TAP_EVENT, onTap);
    };
  });

  // Tutorial only: tell the coach what the reader has open, so it can tell
  // when they have done what a step asks.
  createEffect(
    (): TourSeen | null => {
      if (!props.embedded) return null;
      const a = active();
      return { popup: a ? (a.entity?.kind ?? 'word') : null, note: sidebar()?.kind ?? null };
    },
    (seen) => {
      if (seen) setTutorialSeen(seen);
    },
  );
  onSettled(() => () => {
    if (props.embedded) setTutorialSeen({ popup: null, note: null });
  });

  // Tutorial only: as soon as the daf renders, pre-warm the word the tour
  // suggests (same pick + context), so /api/translate is server-cached by the
  // time the reader taps it and the popup resolves fast instead of generating
  // live.
  onSettled(() => {
    if (!props.embedded) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prewarm = () => {
      const demo = tutorialDemoWord();
      if (!demo) {
        if (tries++ < 40) timer = setTimeout(prewarm, 300);
        return;
      }
      const els = [demo];
      const word = (demo.textContent ?? '').trim();
      const { before, after } = collectSurroundingHebrew(els);
      const segAttr = demo.getAttribute('data-seg');
      const segIdx = segAttr !== null ? Number(segAttr) : undefined;
      void fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word,
          tractate: tractate(),
          page: page(),
          hebrewBefore: before,
          hebrewAfter: after,
          segIdx,
          lang: lang(),
        }),
      }).catch(() => {});
      // The word also gets its language and shoresh line ready.
      void fetch('/api/word-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word,
          tractate: tractate(),
          page: page(),
          hebrewBefore: before,
          hebrewAfter: after,
          segIdx,
        }),
      }).catch(() => {});
    };
    timer = setTimeout(prewarm, 1500);
    // Leaving the tour swaps this reader for the ordinary one; a late run would
    // pick its word from that page instead.
    return () => clearTimeout(timer);
  });

  const clearActive = () => {
    const current = active();
    if (current)
      current.els.forEach((el) => {
        el.classList.remove('daf-word-active');
      });
    setActive(null);
  };

  const setActiveFromWordEls = (
    els: HTMLElement[],
    e?: MouseEvent,
    entity?: ActiveWord['entity'],
    phrase?: TappedPhrase,
    selectionOrigin = els[0],
    scope: TranslationScope = els.length > 1 ? 'phrase' : 'word',
  ) => {
    const prev = active();
    if (prev)
      prev.els.forEach((el) => {
        el.classList.remove('daf-word-active');
      });
    els.forEach((el) => {
      el.classList.add('daf-word-active');
    });
    // Snap the visible browser selection to the word boundaries so the user
    // sees exactly what will be translated.
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.setStartBefore(els[0]);
      range.setEndAfter(els[els.length - 1]);
      sel.removeAllRanges();
      sel.addRange(range);
      const r = range.getBoundingClientRect();
      const word = els
        .map((el) => (el.textContent ?? '').trim())
        .filter(Boolean)
        .join(' ');
      const { before, after } = collectSurroundingHebrew(els);
      const segAttr = els[0].getAttribute('data-seg');
      const segIdx = segAttr !== null ? Number(segAttr) : undefined;
      const column = els[0].closest('.daf-main, .daf-inner, .daf-outer');
      const columnClass = ['daf-main', 'daf-inner', 'daf-outer'].find((name) =>
        column?.classList.contains(name),
      );
      const firstIndex = column
        ? Array.from(column.querySelectorAll('.daf-word')).indexOf(els[0])
        : -1;
      const ranges = entity ? {} : readingRanges(selectionOrigin);
      setActive({
        printPosition: columnClass && firstIndex >= 0 ? { columnClass, firstIndex } : undefined,
        word,
        anchor: { top: r.top, left: r.left, bottom: r.bottom, right: r.right },
        els,
        scope,
        sentence: ranges.sentence,
        phrase:
          phrase ??
          (!entity && scope === 'phrase' && els.length > 1
            ? { tapped: selectionOrigin, words: els, autoExpand: false }
            : ranges.phrase),
        selectionOrigin,
        hebrewBefore: before,
        hebrewAfter: after,
        segIdx: Number.isFinite(segIdx) ? segIdx : undefined,
        entity,
      });
    }
    if (e) e.stopPropagation();
  };

  // A note in another column can move the selected line without replacing
  // its words. Read its new position once the renderer has placed the columns.
  let anchorFrame = 0;
  const followSelectedLine = () => {
    if (anchorFrame || !untrack(active)) return;
    anchorFrame = requestAnimationFrame(() => {
      anchorFrame = 0;
      const current = active();
      if (!current) return;
      const rect = unionRectOf(current.els);
      const old = current.anchor;
      if (
        rect &&
        (rect.top !== old.top ||
          rect.bottom !== old.bottom ||
          rect.left !== old.left ||
          rect.right !== old.right)
      )
        setActive({ ...current, anchor: rect });
    });
  };
  onCleanup(() => cancelAnimationFrame(anchorFrame));

  // Notes can replace the column's HTML while the popup is open. Keep the
  // selection attached to the same printed words through that replacement.
  createEffect(
    () => ({ current: active(), root: dafRootEl() }),
    ({ current, root }) => {
      if (!current?.printPosition || !root) return;
      const first = current.els[0];
      const { columnClass, firstIndex } = current.printPosition;
      const originOffset = current.els.indexOf(current.selectionOrigin ?? first);
      const restore = () => {
        if (active() !== current || root !== dafRootEl() || !root.isConnected || first.isConnected)
          return;
        const words = root.querySelectorAll<HTMLElement>(`.${columnClass} .daf-text .daf-word`);
        const next = Array.from(words).slice(firstIndex, firstIndex + current.els.length);
        if (
          next.length !== current.els.length ||
          next.some(
            (el, i) =>
              el.textContent !== current.els[i].textContent ||
              el.dataset.wordIndex !== current.els[i].dataset.wordIndex,
          )
        ) {
          clearActive();
          return;
        }
        const origin = next[originOffset] ?? next[0];
        // Restore a reader-picked phrase as well as a dictionary match, even
        // when only its original word is currently displayed.
        const saved = current.phrase;
        let phrase: TappedPhrase | undefined;
        if (saved) {
          const start = firstIndex + originOffset - saved.words.indexOf(saved.tapped);
          const span = Array.from(words).slice(start, start + saved.words.length);
          if (
            span.length === saved.words.length &&
            span.every(
              (el, i) =>
                el.textContent === saved.words[i].textContent &&
                el.dataset.wordIndex === saved.words[i].dataset.wordIndex,
            )
          )
            phrase = { ...saved, tapped: origin, words: span };
        }
        setActiveFromWordEls(next, undefined, current.entity, phrase, origin, current.scope);
      };
      const observer = new MutationObserver(restore);
      queueMicrotask(restore);
      observer.observe(root, { childList: true, subtree: true });
      return () => observer.disconnect();
    },
  );

  const selectTappedWord = (word: HTMLElement, e: MouseEvent) => {
    const phrase = findTappedPhrase(word);
    setActiveFromWordEls(phrase?.autoExpand ? phrase.words : [word], e, undefined, phrase, word);
  };

  const selectTranslationScope = (scope: TranslationScope) => {
    const current = active();
    if (!current || current.entity) return;
    if (scope === current.scope) return;
    const origin = current.selectionOrigin ?? current.els[0];
    const els =
      scope === 'word' ? [origin] : scope === 'phrase' ? current.phrase?.words : current.sentence;
    if (els) setActiveFromWordEls(els, undefined, undefined, current.phrase, origin, scope);
  };

  const extendSelection = (current: ActiveWord, word: HTMLElement, e: MouseEvent) => {
    const origin = current.selectionOrigin ?? current.els[0];
    const column = origin.closest('.daf-text');
    if (!column || column !== word.closest('.daf-text')) return false;
    const words = Array.from(column.querySelectorAll<HTMLElement>('.daf-word'));
    const end = words.indexOf(word);
    const first = words.indexOf(current.els[0]);
    const last = words.indexOf(current.els[current.els.length - 1]);
    if (first < 0 || last < 0 || end < 0) return false;
    const start = end < first ? last : first;
    const length = Math.abs(end - start) + 1;
    if (length < 2 || length > MAX_PHRASE_WORDS) return false;
    const selected = words.slice(Math.min(start, end), Math.max(start, end) + 1);
    setActiveFromWordEls(selected, e, undefined, undefined, origin);
    return true;
  };

  // Click handler shared by text / map / timeline / sidebar — opens the rabbi
  // card AND highlights every mention of that rabbi across the daf.
  // Source: dafRabbis() (the rabbi mark; name/nameHe/generation). The
  // per-rabbi enrichment cards in the sidebar fill in places/bio/region/slug
  // contextually via the rabbi.identity + rabbi.* enrichments.
  const openRabbi = (name: string) => {
    let r: IdentifiedRabbi | null = dafRabbis().find((x) => x.name === name) ?? null;
    if (!r) {
      const argRun = markRunsByMarkId().rabbi;
      const inst = (
        argRun?.parsed as
          | { instances?: Array<{ excerpt?: string; fields: Record<string, unknown> }> }
          | undefined
      )?.instances?.find((i) => i.fields?.name === name);
      if (inst) {
        r = {
          slug: typeof inst.fields.slug === 'string' ? inst.fields.slug : null,
          name,
          nameHe: String(inst.fields.nameHe ?? inst.excerpt ?? ''),
          generation: (inst.fields.generation ?? 'unknown') as GenerationId,
          region: null,
          places: [],
          moved: null,
          bio: null,
          image: null,
          wiki: null,
          genSource: typeof inst.fields.genSource === 'string' ? inst.fields.genSource : undefined,
          homonyms: typeof inst.fields.homonyms === 'number' ? inst.fields.homonyms : undefined,
        };
      }
    }
    setActivePlace(null);
    clearCommentarySelection();
    if (!r) {
      setActiveRabbi(name);
      setLastInteractedCard('argument');
      return;
    }
    setActiveRabbi(r.name);
    setSidebar({ kind: 'rabbi', rabbi: r });
    setLastInteractedCard('argument');
  };

  // City-marker click → highlight every mention of the place AND open the
  // place card. The card needs the full mark instance (nameHe/kind/region) so
  // it can fire places.synthesis with the same shape the prefetcher warmed;
  // `data-city` only carries the canonical English name, so we look the
  // instance back up in the places mark run. Falls back to a minimal instance
  // (still opens the card; the synthesis re-derives from the name) if the run
  // hasn't landed or the name isn't found.
  const openPlace = (name: string) => {
    const run = markRunsByMarkId().places;
    const instances = (run?.parsed as { instances?: PlaceInstance[] } | undefined)?.instances;
    const found = instances?.find((i) => i.fields?.name === name) ?? null;
    const place: PlaceInstance = found ?? {
      fields: { name, nameHe: '', kind: '', region: '', knownAs: [] },
    };
    setActiveRabbi(null);
    setActiveLocation(null);
    setActiveLocationRabbis([]);
    clearCommentarySelection();
    setActivePlace(name);
    setSidebar({ kind: 'place', place });
    setLastInteractedCard('argument');
  };

  // Cross-enrichment rabbi click (chip / voice node / prose mention inside
  // an open sidebar). Resolves a display name to an IdentifiedRabbi
  // through a layered chain so common phrasing mismatches still land on a
  // useful sidebar entry. Push (not replace) so the back chip can pop.
  //
  // Resolution chain:
  //   0. Slug match in dafContext, when the caller knows the slug (an
  //      openRabbiSlug hand-off). Same-name homonyms can coexist in the
  //      list with different slugs — a name lookup could open the WRONG one.
  //   1. Exact name match in dafContext.
  //   2. Normalized (strip Rabbi/Rav/R. prefix, lowercase) match in dafContext.
  //   3. Substring match: dafContext name contains the query, or vice
  //      versa. Only when EXACTLY one candidate matches — multiple matches
  //      mean ambiguity (e.g. two Rabbi Yochanans), and we'd rather fall
  //      through than route to the wrong one.
  //   4. Rabbi mark (registry-driven, generation only).
  //   5. Collective voice (Sages, Tanna Kamma, Stam, etc.) — synthesizes a
  //      stub with a static descriptive bio.
  //   6. Stub fallback: open the sidebar with just the name + 'unknown'
  //      generation so the user at least sees what they clicked.
  const pushRabbi = (name: string, slug?: string) => {
    const ctx = dafRabbis();
    let r: IdentifiedRabbi | null = null;

    // 0. slug (strongest identity — survives same-name homonym pairs)
    if (slug) r = ctx.find((x) => x.slug === slug) ?? null;

    // 1. exact
    if (!r) r = ctx.find((x) => x.name === name) ?? null;

    // 2. normalized
    if (!r) {
      const norm = normalizeRabbiName(name);
      if (norm) r = ctx.find((x) => normalizeRabbiName(x.name) === norm) ?? null;
    }

    // 3. substring (single-match guard)
    if (!r) {
      const norm = normalizeRabbiName(name);
      if (norm) {
        const candidates = ctx.filter((x) => {
          const cnorm = normalizeRabbiName(x.name);
          return cnorm.includes(norm) || norm.includes(cnorm);
        });
        if (candidates.length === 1) r = candidates[0];
      }
    }

    // 4. rabbi mark
    if (!r) {
      const argRun = markRunsByMarkId().rabbi;
      const inst = (
        argRun?.parsed as
          | { instances?: Array<{ excerpt?: string; fields: Record<string, unknown> }> }
          | undefined
      )?.instances?.find((i) => i.fields?.name === name);
      if (inst) {
        r = {
          slug: typeof inst.fields.slug === 'string' ? inst.fields.slug : null,
          name,
          nameHe: String(inst.fields.nameHe ?? inst.excerpt ?? ''),
          generation: (inst.fields.generation ?? 'unknown') as GenerationId,
          region: null,
          places: [],
          moved: null,
          bio: null,
          image: null,
          wiki: null,
          genSource: typeof inst.fields.genSource === 'string' ? inst.fields.genSource : undefined,
          homonyms: typeof inst.fields.homonyms === 'number' ? inst.fields.homonyms : undefined,
        };
      }
    }

    // 5. collective voice — push a dedicated voice-group sidebar entry
    // rather than masquerading as a rabbi. Returns early because
    // voice-groups render through their own panel, not the rabbi recipe card.
    if (!r) {
      const g = resolveVoiceGroup(name);
      if (g) {
        setActiveRabbi(g.name);
        setActivePlace(null);
        pushSidebar({ kind: 'voice-group', group: g });
        setLastInteractedCard('argument');
        return;
      }
    }

    // 6. last-resort stub — push something so the click isn't a dead end.
    if (!r) {
      r = {
        slug: null,
        name,
        nameHe: '',
        generation: 'unknown' as GenerationId,
        region: null,
        places: [],
        moved: null,
        bio: null,
        image: null,
        wiki: null,
      };
    }

    setActiveRabbi(r.name);
    setActivePlace(null);
    pushSidebar({ kind: 'rabbi', rabbi: r });
    setLastInteractedCard('argument');
  };

  // The geography card's extras bundle: the computed model (from the geography
  // mark run) + the daf's highlight/navigation callbacks. Forwarded to the
  // sidebar's geography-map block (desktop + mobile).
  // The geography model is COMPUTED server-side from the rabbi + places mark
  // caches. On a cold daf the run loop fires every enabled mark concurrently,
  // so geography can read those caches before they warm and return an empty
  // model. Treat the model as not-yet-trustworthy while a dependency is still
  // resolving: rabbi must reach 'ok' (it always runs on a real daf, so 'idle'
  // = hasn't started = still not ready), geography itself mustn't be mid-run,
  // and places only counts when it's ACTIVELY loading (it may be disabled and
  // sit 'idle' forever — gating on places-ok would never clear). The block
  // shows a loading line instead of the terminal "no rabbis" copy until this
  // settles. (Re-running geography once its deps land is handled in the marks
  // run loop via the server's `transient` flag.)
  const geographyLoading = (): boolean => {
    const statuses = markStatuses();
    const rabbiStatus = statuses.find((s) => s.id === 'rabbi')?.kind;
    const geographyStatus = statuses.find((s) => s.id === 'geography')?.kind;
    const placesStatus = statuses.find((s) => s.id === 'places')?.kind;
    return (
      rabbiStatus === 'loading' ||
      rabbiStatus === 'idle' ||
      geographyStatus === 'loading' ||
      placesStatus === 'loading'
    );
  };

  const geographyExtras = (): GeographyExtras => ({
    model: dafGeoModel(),
    loading: geographyLoading(),
    activeLocation: activeLocation(),
    activePlace: activePlace(),
    generationByName: generationByName(),
    onHighlightLocation,
    onHighlightSingleRabbi: pushRabbi,
    onHoverRabbi: setHoveredRabbi,
    onHighlightPlace: (name) => (name ? openPlace(name) : setActivePlace(null)),
  });

  // Bio-text link → open that rabbi's bio. Prefer the in-context entry (so
  // we also light up daf highlights); otherwise pull the standalone entry
  // from the dataset via /api/rabbi/:slug. ALWAYS pushes so chains of
  // rabbi → cited-rabbi → ... can be unwound by the back chip.
  /** The revisions this page shows: its graph revision, and the names' store revisions while they match it. */
  const pagePins = createMemo((): ReadingPins | undefined => {
    const graph = checkedGraph.loading ? undefined : checkedGraph();
    if (!graph?.revision) return undefined;
    const initial = initialNames.loading ? undefined : initialNames();
    return initial?.ref === `${tractate()} ${page()}` &&
      initial.revision === graph.revision &&
      initial.pins
      ? initial.pins
      : graphPins(graph.revision);
  });
  // Both the desktop sidebar and the phone shelf read the page's revisions through this.
  const pageRevisions = {
    required: true,
    pins: pagePins,
    loading: () => checkedGraph.loading,
    retry: () => void retryCheckedGraph(),
  };
  const openRabbiSlug = async (slug: string) => {
    const navigation = ++sidebarNavigation;
    clearCommentarySelection();
    if (/^(local|reading|proposal):/.test(slug)) {
      setActiveRabbi(null);
      setActivePlace(null);
      // The card reads the page's revisions from PagePins, and nothing until the page has them.
      pushSidebar({ kind: 'source-person', id: slug });
      setLastInteractedCard('argument');
      return;
    }
    try {
      const res = await fetch(`/api/rabbi/${encodeURIComponent(slug)}`);
      if (!res.ok) throw new Error('Person lookup failed');
      const body = (await res.json()) as { rabbi?: IdentifiedRabbi };
      if (navigation !== sidebarNavigation) return;
      if (!body.rabbi) throw new Error('Person lookup missing');
      setActiveRabbi(dafRabbis().find((x) => x.slug === slug)?.name ?? null);
      setActivePlace(null);
      pushSidebar({ kind: 'rabbi', rabbi: { ...body.rabbi, registryIdentity: true } });
      setLastInteractedCard('argument');
    } catch {
      if (navigation !== sidebarNavigation) return;
      const inCtx = dafRabbis().find((x) => x.slug === slug);
      if (inCtx) pushRabbi(inCtx.name, slug);
    }
  };

  // Active commentary → Map<segIdx, Comment[]> for fast click lookup
  // and a flat Set of segment indices for CSS highlighting.
  const activeCommentaryWorkObj = createMemo<CommentaryWork | null>(() => {
    const title = activeCommentaryWork();
    if (!title) return null;
    return (commentaryWorks() ?? []).find((w) => w.title === title) ?? null;
  });
  const commentaryBySegIdx = createMemo<Map<number, CommentaryComment[]>>(() => {
    const m = new Map<number, CommentaryComment[]>();
    const work = activeCommentaryWorkObj();
    if (!work) return m;
    for (const c of work.comments) {
      const arr = m.get(c.anchorSegIdx) ?? [];
      arr.push(c);
      m.set(c.anchorSegIdx, arr);
    }
    return m;
  });
  // Comments to show in the picker card's expanded slot. Empty when no
  // segment is active or the active work changes underneath.
  const activeCommentaryComments = createMemo<CommentaryComment[]>(() => {
    const idx = activeCommentarySegIdx();
    if (idx === null) return [];
    return commentaryBySegIdx().get(idx) ?? [];
  });

  const openCommentaryAtSeg = (segIdx: number) => {
    const work = activeCommentaryWorkObj();
    if (!work) return;
    const comments = commentaryBySegIdx().get(segIdx);
    if (!comments || comments.length === 0) return;
    // Close anything in the argument sidebar + per-word highlights so the
    // commentary card is the sole "open" dynamic surface.
    clearArgumentSidebar();
    setActivePlace(null);
    setActiveLocation(null);
    setActiveLocationRabbis([]);
    setActiveCommentarySegIdx(segIdx);
    setLastInteractedCard('commentary');
    // Legacy mobile commentary drawer tab was removed when the per-segment
    // commentary mark + CommentaryInspectorShelf became the primary surface.
    // This codepath is dormant — kept to avoid a wide rewrite while the
    // legacy picker state is still in place.
  };

  // Wrapped picker-select: collapses any open segment so a new work doesn't
  // inherit a stale segment, and floats the picker card to the top.
  const _selectCommentaryWork = (title: string | null) => {
    setActiveCommentarySegIdx(null);
    setActiveCommentaryWork(title);
    if (title) {
      clearArgumentSidebar();
      setActivePlace(null);
      setActiveLocation(null);
      setActiveLocationRabbis([]);
      setLastInteractedCard('commentary');
    }
  };

  /** Bidirectional daf↔commentary anchor click. When the user clicks a
   *  word, look up which side of the bridge they're on (main column = look
   *  forward to which Rashi/Tosafot pieces gloss this seg; inner/outer
   *  column = look back to which daf seg(s) the piece anchors to) and
   *  set commAnchorActive accordingly. The paint effect below applies
   *  the highlight class to the matching DOM nodes. Clicking the same
   *  word twice clears the active state. Returns true when the click
   *  produced an anchor highlight (so the caller can suppress fallback
   *  click behaviour like the translate popup). */
  const handleCommentaryAnchorClick = (e: MouseEvent): boolean => {
    const idx = commentaryAnchorIndex();
    if (!idx) return false;
    const target = e.target as HTMLElement | null;
    if (!target) return false;
    const wordEl = target.closest?.('.daf-word') as HTMLElement | null;
    // Clicked something that isn't a daf-word inside the daf surface (a
    // gutter icon, between words, the column background, etc.) — clear
    // any active anchor highlight so the user can move on without the
    // stale highlight following them around.
    if (!wordEl) {
      if (commAnchorActive()) setCommAnchorActive(null);
      return false;
    }

    // Walk up to determine which column we're in. main has no .daf-comm-piece
    // ancestor; inner/outer DO.
    const pieceEl = wordEl.closest('.daf-comm-piece') as HTMLElement | null;

    if (pieceEl) {
      // Reverse direction: piece → segs. Highlight is on the daf (range
      // overlay) so the user sees what the piece is commenting on.
      const pieceKey = pieceEl.getAttribute('data-piece-key');
      const comm = pieceEl.getAttribute('data-comm') as 'rashi' | 'tosafot' | null;
      if (!comm || !pieceKey) {
        // No piece-key on this span means the renderer fell back to the
        // pieceless path (no Sefaria piece array available) — there's
        // nothing to anchor against. Clear any prior highlight so the
        // click reads as a dismissal.
        if (commAnchorActive()) setCommAnchorActive(null);
        return false;
      }
      const segs = idx.pieceToSegs.get(`${comm}:${pieceKey}`) ?? [];
      if (segs.length === 0) {
        // The piece exists but has no daf segs mapped — clear anything
        // active so a click on an unmapped piece reads as "dismiss",
        // not "leave the previous highlight".
        if (commAnchorActive()) setCommAnchorActive(null);
        return false;
      }
      const cur = commAnchorActive();
      const sameClick =
        cur &&
        cur.direction === 'from-piece' &&
        cur.pieces.length === 1 &&
        cur.pieces[0].comm === comm &&
        cur.pieces[0].key === pieceKey;
      setCommAnchorActive(
        sameClick
          ? null
          : {
              direction: 'from-piece',
              segs,
              pieces: [{ comm, key: pieceKey }],
            },
      );
      return true;
    }

    // Forward direction: seg → pieces. Highlight is on the Rashi/Tosafot
    // pieces only — the daf word the user clicked stays untouched (it's
    // already the reference; lighting it up just adds noise).
    const segAttr = wordEl.getAttribute('data-seg');
    if (segAttr === null) {
      if (commAnchorActive()) setCommAnchorActive(null);
      return false;
    }
    const seg = Number(segAttr);
    if (!Number.isFinite(seg)) {
      if (commAnchorActive()) setCommAnchorActive(null);
      return false;
    }
    const bucket = idx.segToPieces.get(seg);
    if (!bucket || (bucket.rashi.length === 0 && bucket.tosafot.length === 0)) {
      // Clicked a main-column word that has no commentary attached.
      // Treat as "dismiss the existing highlight" so the user can clear
      // by clicking any unrelated word.
      if (commAnchorActive()) setCommAnchorActive(null);
      return false;
    }
    const pieces: Array<{ comm: 'rashi' | 'tosafot'; key: string }> = [
      ...bucket.rashi.map((k) => ({ comm: 'rashi' as const, key: k })),
      ...bucket.tosafot.map((k) => ({ comm: 'tosafot' as const, key: k })),
    ];
    const cur = commAnchorActive();
    const sameClick =
      cur && cur.direction === 'from-main' && cur.segs.length === 1 && cur.segs[0] === seg;
    setCommAnchorActive(
      sameClick
        ? null
        : {
            direction: 'from-main',
            segs: [seg],
            pieces,
          },
    );
    return true;
  };

  // Esc clears the anchor highlight — same key already closes sidebars
  // elsewhere, so the behaviour reads consistently. AND any click that
  // lands outside the daf surface (sidebar, top nav, page background)
  // clears as well: once the user's focus has left the daf, the stale
  // anchor highlight is just noise. Inside-daf clicks are handled by
  // handleCommentaryAnchorClick via onMouseUpRoot — this document-level
  // listener only fires when the surface handler didn't apply.
  if (typeof window !== 'undefined') {
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && commAnchorActive()) setCommAnchorActive(null);
    };
    const onDocMouseUp = (ev: MouseEvent) => {
      if (!commAnchorActive()) return;
      const target = ev.target as HTMLElement | null;
      // Inside the daf surface: handleCommentaryAnchorClick owns the
      // clear-vs-swap decision. Document-level clear only applies when
      // the click is genuinely outside.
      if (target?.closest?.('.daf-surface')) return;
      setCommAnchorActive(null);
    };
    window.addEventListener('keydown', onEsc);
    document.addEventListener('mouseup', onDocMouseUp);
    onCleanup(() => {
      window.removeEventListener('keydown', onEsc);
      document.removeEventListener('mouseup', onDocMouseUp);
    });
  }

  // Note: when direction === 'from-main' (user clicked a daf word), the
  // Rashi/Tosafot pieces that gloss it are painted as range overlays in the
  // main paint effect above — same continuous-band treatment as everything
  // else — rather than via a CSS outline on the wrapping .daf-comm-piece span.

  // On mouseup (desktop): prefer a text selection snapped to word boundaries
  // over a plain word click. Any .daf-word element intersecting the selection
  // range counts as "selected", so starting a drag mid-word includes the whole
  // word. On mobile we DON'T read native selection — Android's long-press
  // handles are unreliable inside the CSS-scaled daf (the transform breaks the
  // native selection UI), so multi-word translate there uses explicit
  // tap-to-extend instead (see the mobile branch below). Native long-press
  // still works for plain copy/paste at the browser level.
  const onMouseUpRoot = (e: MouseEvent) => {
    // Any tap on the daf counts as "starting to study" — fold the mobile top
    // drawer away so the daf gets full height.
    collapseHeader();
    // Commentary anchor highlight fires alongside any other click behaviour
    // (translate popup, commentary-on-tap, etc). Runs first so it lights
    // up the cross-references even when the click also triggers something
    // else.
    const target = e.target as HTMLElement | null;
    handleCommentaryAnchorClick(e);

    const sel = window.getSelection();

    if (!isMobile() && sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const snapped = collectSnappedWords(sel.getRangeAt(0));
      if (snapped.length >= 2 && snapped.length <= MAX_PHRASE_WORDS) {
        const anchor = sel.anchorNode;
        const start = (
          anchor instanceof Element ? anchor : anchor?.parentElement
        )?.closest<HTMLElement>('.daf-word');
        // A browser can anchor a drag between two nodes instead of in a word.
        const fallback =
          sel.anchorNode === sel.getRangeAt(0).endContainer &&
          sel.anchorOffset === sel.getRangeAt(0).endOffset
            ? snapped[snapped.length - 1]
            : snapped[0];
        setActiveFromWordEls(
          snapped,
          e,
          undefined,
          undefined,
          start && snapped.includes(start) ? start : fallback,
        );
        return;
      }
      if (snapped.length > MAX_PHRASE_WORDS) {
        // Too long — ignore
        return;
      }
      // snapped.length is 0 or 1 → fall through to single-click handling
    }

    if (!target) return;

    if (isMobile()) {
      const wordEl = target.closest('.daf-word') as HTMLElement | null;
      // Commentary-on-tap takes precedence when a work is open.
      if (activeCommentaryWork() && wordEl) {
        const segAttr = wordEl.getAttribute('data-seg');
        if (segAttr !== null) {
          const s = Number(segAttr);
          if (Number.isFinite(s) && commentaryBySegIdx().has(s)) {
            openCommentaryAtSeg(s);
            return;
          }
        }
      }
      // One tap mode: a tap on a word translates it, and a second tap within
      // reach extends the selection to a phrase (tap-to-extend). This replaces
      // native long-press selection, which is unreliable on Android inside the
      // scaled daf. A tap on a rabbi's name or a place shows a small popup with
      // the name and a link to its card, instead of opening the card at once.
      if (!wordEl) return;
      if (tryOpenUserHighlight(wordEl, e)) return;
      const cur = active();
      if (cur?.els.includes(wordEl)) {
        // Tapped a word already inside the selection → dismiss.
        clearActive();
        return;
      }
      // Extend only a plain word selection. With nothing selected, or a name
      // popup open, a tap on a name opens that name's popup.
      if (!cur || cur.entity) {
        const rabbiEl = target.closest('.rabbi-underline') as HTMLElement | null;
        const rabbiName = rabbiEl?.getAttribute('data-rabbi');
        if (rabbiEl && rabbiName) {
          const els = Array.from(rabbiEl.querySelectorAll<HTMLElement>('.daf-word'));
          setActiveFromWordEls(els.length ? els : [wordEl], e, {
            kind: 'rabbi',
            name: rabbiName,
            slug: rabbiEl.getAttribute('data-rabbi-slug') ?? undefined,
          });
          return;
        }
        const cityEl = target.closest('.city-marker') as HTMLElement | null;
        const cityName = cityEl?.getAttribute('data-city');
        if (cityEl && cityName) {
          const els = Array.from(cityEl.querySelectorAll<HTMLElement>('.daf-word'));
          setActiveFromWordEls(els.length ? els : [wordEl], e, { kind: 'place', name: cityName });
          return;
        }
      }
      if (cur && !cur.entity && extendSelection(cur, wordEl, e)) return;
      selectTappedWord(wordEl, e);
      return;
    }

    // Desktop single-click flow.
    // Click on a rabbi name → open the bio card + highlight, skip translation.
    const rabbiEl = target.closest('.rabbi-underline') as HTMLElement | null;
    if (rabbiEl) {
      const rabbiName = rabbiEl.getAttribute('data-rabbi');
      if (rabbiName) {
        const slug = rabbiEl.getAttribute('data-rabbi-slug');
        if (slug) void openRabbiSlug(slug);
        else openRabbi(rabbiName);
        return;
      }
    }
    // Click on a city marker → highlight every mention of that city across
    // the daf AND open the place card (profile/significance/figures synthesis).
    const cityEl = target.closest('.city-marker') as HTMLElement | null;
    if (cityEl) {
      const cityName = cityEl.getAttribute('data-city');
      if (cityName) {
        openPlace(cityName);
        return;
      }
    }
    const wordEl = target.closest('.daf-word') as HTMLElement | null;
    if (!wordEl) return;
    // When a commentary work is active, clicking a word inside one of its
    // anchored segments opens that work's comments for the segment instead of
    // triggering a translation. This takes precedence over the highlight
    // popover so the commentary-on-click path is preserved.
    if (activeCommentaryWork()) {
      const segAttr = wordEl.getAttribute('data-seg');
      if (segAttr !== null) {
        const s = Number(segAttr);
        if (Number.isFinite(s) && commentaryBySegIdx().has(s)) {
          openCommentaryAtSeg(s);
          return;
        }
      }
    }
    // A click on an existing personal highlight opens its note popover.
    if (tryOpenUserHighlight(wordEl, e)) return;
    selectTappedWord(wordEl, e);
  };

  // Keyboard nav — arrow keys go to prev/next page when not typing into an input.
  // +/-/0 change the desktop text size. Ctrl/cmd + plus stays browser zoom.
  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'SELECT' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!isMobile()) {
        const zoom = textZoomKeyAction(e);
        if (zoom === 'in') {
          e.preventDefault();
          zoomIn();
          return;
        }
        if (zoom === 'out') {
          e.preventDefault();
          zoomOut();
          return;
        }
        if (zoom === 'reset') {
          e.preventDefault();
          resetTextZoom();
          return;
        }
      }
      // Hebrew reads right to left, so "forward" is the left arrow there.
      const forward = lang() === 'he' ? 'ArrowLeft' : 'ArrowRight';
      const back = lang() === 'he' ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === back) {
        e.preventDefault();
        go(pageBefore(tractate(), page()));
      } else if (e.key === forward) {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <main
      class={['daf-page', { 'daf-no-rabbi-underlines': !showGenMarkers() }]}
      data-reader-page={daf.loading ? '' : page()}
    >
      {/* Mobile-only top-drawer handle. Always pinned at the top so the daf
          picker / nav is one tap away; the drawer itself (the shared header
          below) starts collapsed and folds back once you start studying. */}
      <Show when={isMobile()}>
        <button
          type="button"
          class="daf-header-handle"
          aria-expanded={headerOpen() ? 'true' : 'false'}
          onClick={() => setHeaderOpen((v) => !v)}
        >
          <span class="daf-header-handle-ref">
            {lang() === 'he' ? dafRefHe(tractate(), page()) : `${tractate()} ${page()}`}
          </span>
          <span class="daf-header-handle-chev" aria-hidden="true">
            {headerOpen() ? t('header.drawer.collapse') : t('header.drawer.expand')}
          </span>
        </button>
      </Show>
      <ReaderHeader
        title={t('app.title')}
        collapsed={isMobile() && !headerOpen()}
        utilities={
          <>
            <ToolbarMenu label={t('header.more')}>
              <Button
                type="button"
                onClick={() => {
                  goTo(pageHref('tutorial'));
                }}
                title={t('tutorial.help.title')}
                aria-label={t('tutorial.help.title')}
              >
                {t('tutorial.help')}
              </Button>
              {/* The Yerushalmi opens everywhere by link; the menu lists it on
                  staging only for now. Back to Bavli shows wherever it is open. */}
              <Show
                when={isYerushalmiTractate(tractate())}
                fallback={
                  <Show when={yerushalmiInMenuOnHost(window.location.hostname)}>
                    <a class="ui-button" href={dafHref(YERUSHALMI_BERAKHOT, '1a')}>
                      {t('yerushalmi.title')}
                    </a>
                  </Show>
                }
              >
                <a class="ui-button" href={dafHref('Berakhot', '2a')}>
                  {t('yerushalmi.bavli')}
                </a>
              </Show>
              <a class="ui-button" href={pageHref('about')}>
                {t('header.about')}
              </a>
              <a class="ui-button" href={pageHref('usage')}>
                {t('header.usage')}
              </a>
              <a class="ui-button" href={pageHref('connect')}>
                {t('header.connect')}
              </a>
              <a class="ui-button" href={pageWithDafHref('data', tractate(), page())}>
                {t('header.data')}
              </a>
              <label>
                <input
                  type="checkbox"
                  checked={countsEnabled()}
                  onChange={(e) => {
                    setCountsEnabled(e.currentTarget.checked);
                    e.currentTarget.checked = countsEnabled();
                  }}
                />{' '}
                {t('study.allow')}
              </label>
            </ToolbarMenu>
            {/* Dev tooling is desktop-only — the panels assume a wide viewport
              and aren't useful on a phone, so the button is hidden on mobile. */}
            <Show when={!isMobile()}>
              <Button
                type="button"
                active={devOpen()}
                onClick={() => {
                  const v = !devOpen();
                  setDevOpen(v);
                  setDevModeActive(v);
                }}
                title={t('header.dev.title')}
              >
                {t('header.dev')}
              </Button>
            </Show>
            {/* Mobile-only "Layers" entry point. The mark toggles live in the
              desktop dev shelf (hidden on phones), so this opens a dedicated
              sheet with just the annotation layers. */}
            <Show when={isMobile()}>
              <Button
                type="button"
                active={layersOpen()}
                onClick={() => setLayersOpen((v) => !v)}
                title={t('mobile.layers.title')}
              >
                {t('mobile.layers')}
              </Button>
            </Show>
            <LangToggle lang={uiLang()} languages={UI_LANGS} onChange={setLang} data-tour="lang" />
          </>
        }
        hint={
          <>
            {lang() === 'he' ? dafRefHe(tractate(), page()) : `${tractate()} ${page()}`}
            {currentPerek()
              ? ` · ${t('header.perek')} ${currentPerek()?.n}${
                  lang() === 'he' ? ` ${currentPerek()?.he}` : ''
                }`
              : ''}{' '}
            · {t('header.nav.hint')}
          </>
        }
      >
        <Select
          aria-label={t('header.tractate')}
          value={tractate()}
          onChange={(e) => setTractateAndSync(e.currentTarget.value)}
        >
          <For
            each={isYerushalmiTractate(tractate()) ? YERUSHALMI_TRACTATE_OPTIONS : TRACTATE_OPTIONS}
          >
            {(opt) => (
              <option value={opt.value}>
                {lang() === 'he' ? opt.label : `${opt.value} · ${opt.label}`}
              </option>
            )}
          </For>
        </Select>

        <PageNavigation
          label={t('header.pages')}
          previousLabel={t('header.previous')}
          nextLabel={t('header.next')}
          onPrevious={() => go(pageBefore(tractate(), page()))}
          onNext={goNext}
          data-tour="daf-nav"
          onFocusOut={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPerekOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPerekOpen(false);
          }}
        >
          <input
            class="ui-page-number"
            aria-label={t('header.page')}
            type="number"
            min={isYerushalmiTractate(tractate()) ? 1 : 2}
            value={pageNum()}
            onInput={(e) => setPageNum(Number(e.currentTarget.value))}
            onFocus={(e) => {
              setPerekOpen(true);
              // Select the number so typing replaces it. Otherwise "55" typed
              // after the "2" left by a tractate change reads as 255 and jumps
              // to the tractate's last page.
              e.currentTarget.select();
            }}
            onClick={(e) => {
              setPerekOpen(true);
              e.currentTarget.select();
            }}
          />
          <Show when={perekOpen() && perakim().length > 0}>
            {/* Second way to a page: pick a chapter. Mousedown is held so the
                number box keeps focus until the click lands. */}
            <div
              class="perek-menu"
              role="listbox"
              aria-label={t('header.perek.title')}
              dir={lang() === 'he' ? 'rtl' : 'ltr'}
              onMouseDown={(e) => e.preventDefault()}
            >
              <For each={perakim()}>
                {(pk) => (
                  <button
                    type="button"
                    role="option"
                    class={['perek-item', { 'is-current': currentPerek()?.n === pk.n }]}
                    aria-selected={currentPerek()?.n === pk.n ? 'true' : 'false'}
                    onClick={() => {
                      setPerekOpen(false);
                      go(pk.start);
                    }}
                  >
                    <span class="perek-n">{pk.n}</span>
                    <span class="perek-name">{lang() === 'he' ? pk.he : pk.en || pk.he}</span>
                    <span class="perek-start" dir="ltr">
                      {pk.start}
                    </span>
                  </button>
                )}
              </For>
            </div>
          </Show>
          <button
            type="button"
            class="ui-page-side"
            onClick={toggleAmud}
            title={t('header.amud.title')}
          >
            {pageAmud()}
          </button>
        </PageNavigation>

        <Show when={!isMobile()}>
          <TextZoomControl />
        </Show>

        <Button
          type="button"
          variant="primary"
          class={yomiError() ? 'is-error' : undefined}
          onClick={() => goToYomi()}
          disabled={yomiLoading()}
          title={yomiError() ?? t('header.todaysDaf.title')}
        >
          {yomiLoading() ? t('header.todaysDaf.finding') : t('header.todaysDaf')}
        </Button>
      </ReaderHeader>
      <Show when={!checkedGraph.loading && checkedGraph() === null}>
        <StatusMessage
          tone="error"
          onRetry={() => void retryCheckedGraph()}
          retryLabel={t('sages.connections.retry')}
        >
          {t('checked.namesError')}
        </StatusMessage>
      </Show>

      {/* No raw error strip here: pause/outage states are the AiStatusBanner's
          job, and genuine mark failures fold into the load bar's localized
          notice (DafLoadProgress) — raw sentinel/provider strings ("Rabbis:
          BUDGET_PAUSED") must never render in the reader. */}

      <div class="daf-layout">
        <div class="daf-cluster">
          <section class="daf-body-col">
            {/* First-visit nudge offering the guided tour (#tutorial). */}
            <Show when={showBanner}>
              <TutorialBanner />
            </Show>

            {/* Unified load bar — one progress indicator + status line for the whole
          daf (anchor extraction + section prefetch). On desktop it lives here
          inside the daf body column, pinned (sticky) directly above the daf.
          On mobile it moves into the bottom shelf (above Read/Translate) so it
          never sits on top of the daf — see MobileShelf. */}
            <Show when={!isMobile() && notesHere()}>
              <DafLoadProgress />
            </Show>

            {/* Whole-daf chip marks (the Overview) — shown to all readers now that the
          per-daf overview is promoted and its flow is warmed globally. */}
            <Show when={!notesHere()}>
              <p
                class="daf-notes-later"
                style={{
                  'text-align': 'center',
                  color: '#666',
                  'font-size': '0.9rem',
                  margin: '0 0 0.6rem',
                }}
              >
                {t('yerushalmi.notesLater')}
              </p>
            </Show>
            <Show when={chipMarks().length > 0 && notesHere()}>
              <div
                class="daf-chip-bar"
                data-tour="chips"
                style={{
                  display: 'flex',
                  'justify-content': 'center',
                  gap: '0.4rem',
                  'flex-wrap': 'wrap',
                  margin: '0 0 0.6rem',
                }}
              >
                <For each={chipMarks()}>
                  {(m) => {
                    // The reader's palette, not the definition's color: changing a
                    // definition's render block would change its recipe hash.
                    const color =
                      (ACCENTS as Record<string, string>)[m.id] ??
                      (m.render as { color?: string }).color ??
                      'var(--accent)';
                    // Chip mark id == sidebar kind, so the label + active state are
                    // generic over the registry (no per-mark branching here). label() is
                    // an accessor (not a captured const) so it re-evaluates t() when the
                    // language flips — otherwise the chip keeps the label of whichever
                    // language it first rendered in.
                    const label = () =>
                      m.id === 'argument-overview'
                        ? t('overview.chip')
                        : m.id === 'daf-background'
                          ? t('background.chip')
                          : m.id === 'tidbit'
                            ? t('tidbit.chip')
                            : m.id === 'questions'
                              ? t('questions.chip')
                              : m.id === 'biyun'
                                ? t('biyun.chip')
                                : m.id === 'geography'
                                  ? t('geography.chip')
                                  : m.id;
                    const active = () => sidebar()?.kind === m.id;
                    return (
                      <>
                        <button
                          type="button"
                          data-tour={m.id === 'argument-overview' ? 'chip-overview' : undefined}
                          onClick={() => openChip(m.id)}
                          title={label()}
                          style={{
                            'font-size': '0.75rem',
                            'font-weight': 600,
                            padding: '0.25rem 0.7rem',
                            'border-radius': '999px',
                            border: `1px solid ${color}`,
                            color: active() ? '#fff' : color,
                            background: active() ? color : '#fff',
                            cursor: 'pointer',
                            'font-family': 'system-ui, -apple-system, sans-serif',
                          }}
                        >
                          {label()}
                        </button>
                        <Show when={m.id === 'argument-overview'}>
                          <button
                            type="button"
                            onClick={() => openChip('argument-map')}
                            title={t('argmap.chip')}
                            style={{
                              'font-size': '0.75rem',
                              'font-weight': 600,
                              padding: '0.25rem 0.7rem',
                              'border-radius': '999px',
                              border: `1px solid ${ACCENTS['argument-map']}`,
                              color:
                                sidebar()?.kind === 'argument-map'
                                  ? '#fff'
                                  : ACCENTS['argument-map'],
                              background:
                                sidebar()?.kind === 'argument-map'
                                  ? ACCENTS['argument-map']
                                  : '#fff',
                              cursor: 'pointer',
                              'font-family': 'system-ui, -apple-system, sans-serif',
                            }}
                          >
                            {t('argmap.chip')}
                          </button>
                        </Show>
                      </>
                    );
                  }}
                </For>
              </div>
            </Show>

            {/* biome-ignore lint/a11y/noStaticElementInteractions: mouseup here delegates pointer text-selection + tap handling for the daf words, not a click action of its own; keyboard access lives on the focusable controls inside */}
            <div
              ref={surfaceEl}
              class="daf-surface"
              onMouseUp={onMouseUpRoot}
              style={{ display: 'flex', 'justify-content': 'center' }}
            >
              <Show
                when={!daf.loading && !dafLayout.loading && tokenized()}
                fallback={
                  <p style={{ color: '#888', 'font-style': 'italic' }}>
                    {daf.error ? `Error: ${String(daf.error)}` : t('daf.opening')}
                  </p>
                }
              >
                {(t) => (
                  <div class="daf-scale-wrap" style={scaleFrame().wrap}>
                    <div
                      ref={setDafRootEl as (el: HTMLDivElement) => void}
                      style={scaleFrame().inner}
                    >
                      <DafRenderer
                        main={t().main}
                        inner={t().inner}
                        outer={t().outer}
                        amud={pageAmud()}
                        options={{ contentWidth: dafWidth(), mainWidth: 0.48 }}
                        printed={printPlan()}
                        onLayout={(r) => {
                          setDrawnFromPrint(r.spacers.mainStart !== undefined);
                          // The reader's own daf is drawn: it replaces the
                          // one the server sent, if any.
                          revealReader();
                          followSelectedLine();
                          // Surface layout/spacer computation timing in the dev
                          // renderer panel. The layout case + exception come from
                          // the spacer engine; useful for debugging the rare
                          // pages that hit a non-default layout case.
                          recordStage(
                            'layout-spacers',
                            'Layout / spacers',
                            Math.round(r.computeMs),
                            {
                              detail: `case=${r.spacers.layoutCase} · exc=${r.spacers.exception} · h=${Math.round(r.totalHeight)}px`,
                            },
                          );
                        }}
                      />
                      <Show when={drawnFromPrint() && printPlan()}>
                        {(plan) => (
                          <p class="daf-credit">
                            {layoutCreditLabel()}{' '}
                            <a
                              class="daf-credit-link"
                              href={plan().credit.link}
                              target="_blank"
                              rel="noopener"
                            >
                              Made by {plan().credit.name}
                            </a>
                          </p>
                        )}
                      </Show>
                      {/* Per-kind measurement instances — each publishes its anchor
                  positions to the shared gutterStack. The single
                  GutterOverlay below renders all clusters with collision-
                  aware stacking + hover-expand. */}
                      <Show when={showArguments()}>
                        <GutterIcons
                          containerRef={dafRootEl}
                          texts={t()}
                          onClick={onGutterClick}
                          kind="argument"
                          activeKey={sidebarActiveKey()}
                        />
                      </Show>
                      <Show when={showHalachot()}>
                        <GutterIcons
                          containerRef={dafRootEl}
                          texts={t()}
                          onClick={onGutterClick}
                          kind="halacha"
                          activeKey={sidebarActiveKey()}
                        />
                      </Show>
                      <Show when={showChart()}>
                        <GutterIcons
                          containerRef={dafRootEl}
                          texts={t()}
                          onClick={onGutterClick}
                          kind="chart"
                          activeKey={sidebarActiveKey()}
                        />
                      </Show>
                      <Show when={showAggadatot()}>
                        <GutterIcons
                          containerRef={dafRootEl}
                          texts={t()}
                          onClick={onGutterClick}
                          kind="aggadata"
                          activeKey={sidebarActiveKey()}
                        />
                      </Show>
                      <Show when={showYerushalmi()}>
                        <GutterIcons
                          containerRef={dafRootEl}
                          texts={t()}
                          onClick={onGutterClick}
                          kind="yerushalmi"
                          activeKey={sidebarActiveKey()}
                        />
                      </Show>
                      <Show when={showPesukim()}>
                        <GutterIcons
                          containerRef={dafRootEl}
                          texts={t()}
                          onClick={onGutterClick}
                          kind="pesuk"
                          activeKey={sidebarActiveKey()}
                        />
                      </Show>
                      <Show when={enabledMarkDefs().some((m) => m.id === 'rishonim')}>
                        <GutterIcons
                          containerRef={dafRootEl}
                          texts={t()}
                          onClick={onGutterClick}
                          kind="rishonim"
                          activeKey={sidebarActiveKey()}
                        />
                      </Show>
                      <GutterOverlay />
                      <Show when={notesHere() && physicalSummary().regions.length > 0}>
                        <DafMarginSpine
                          containerRef={dafRootEl}
                          texts={t()}
                          regions={physicalSummary().regions}
                          weightLens={weightLens()}
                          hideTooltip={isMobile()}
                          activeIndex={
                            sidebar()?.kind === 'argument-map'
                              ? ((sidebar() as Extract<SidebarContent, { kind: 'argument-map' }>)
                                  .focus ?? 0)
                              : sidebar()?.kind === 'argument-overview'
                                ? ((
                                    sidebar() as Extract<
                                      SidebarContent,
                                      { kind: 'argument-overview' }
                                    >
                                  ).focus ?? null)
                                : null
                          }
                          onSelect={(index) => setSidebar({ kind: 'argument-map', focus: index })}
                          onHover={(reg) => {
                            if (reg) {
                              setArgumentMoveHighlight({
                                start: reg.startSeg,
                                end: reg.endSeg,
                                key: `spine-hover-${reg.index}`,
                              });
                            } else {
                              setArgumentMoveHighlight((cur) =>
                                cur?.key.startsWith('spine-hover-') ? null : cur,
                              );
                            }
                          }}
                        />
                      </Show>
                    </div>
                  </div>
                )}
              </Show>
            </div>

            <Show when={active()}>
              {(a) => (
                <TranslationPopup
                  word={a().word}
                  tractate={tractate()}
                  page={page()}
                  anchor={a().anchor}
                  hebrewBefore={a().hebrewBefore}
                  hebrewAfter={a().hebrewAfter}
                  segIdx={a().segIdx}
                  onClose={clearActive}
                  mobile={isMobile()}
                  getAnchorRect={() => unionRectOf(a().els)}
                  maxWords={MAX_PHRASE_WORDS}
                  scope={a().scope}
                  hasPhrase={!!a().phrase}
                  hasSentence={!!a().sentence}
                  onScopeChange={selectTranslationScope}
                  entity={a().entity}
                  onOpenEntity={(ent) => {
                    const slug = a().entity?.slug;
                    clearActive();
                    if (ent.kind === 'rabbi') {
                      if (slug) void openRabbiSlug(slug);
                      else openRabbi(ent.name);
                    } else openPlace(ent.name);
                  }}
                />
              )}
            </Show>

            <Show when={openHighlight()}>
              {(oh) => {
                const hl = () => userHighlights().find((h) => h.id === oh().id);
                return (
                  <Show when={hl()}>
                    {(h) => (
                      <HighlightNotePopover
                        highlight={h()}
                        anchor={oh().rect}
                        onSave={(note) => updateHighlightNote(h().id, note)}
                        onDelete={() => {
                          deleteHighlight(h().id);
                          setOpenHighlight(null);
                        }}
                        onClose={() => setOpenHighlight(null)}
                      />
                    )}
                  </Show>
                );
              }}
            </Show>

            <Show when={!isMobile() && userHighlights().length > 0}>
              <button
                type="button"
                onClick={() => setShowNotesList((v) => !v)}
                title={t('highlight.notesTitle')}
                style={{
                  position: 'fixed',
                  right: '1rem',
                  bottom: '1rem',
                  'z-index': '1000',
                  padding: '0.4rem 0.8rem',
                  'border-radius': '999px',
                  border: '1px solid #d0d0d0',
                  background: '#fff',
                  'box-shadow': '0 2px 8px rgba(0,0,0,0.12)',
                  cursor: 'pointer',
                  'font-size': '0.8rem',
                  'font-weight': 600,
                  'font-family': 'system-ui, -apple-system, sans-serif',
                  color: '#444',
                }}
              >
                {t('highlight.notesToggle')} ({userHighlights().length})
              </button>
            </Show>

            <Show when={!isMobile() && showNotesList()}>
              <NotesPanel
                highlights={userHighlights()}
                onJump={jumpToHighlight}
                onDelete={deleteHighlight}
                onClose={() => setShowNotesList(false)}
              />
            </Show>

            <BugReport tractate={tractate()} page={page()} />

            <footer
              style={{
                'margin-top': '0.5rem',
                'text-align': 'center',
                'font-size': '0.7rem',
                color: '#aaa',
              }}
            >
              <a
                href={pageHref('about')}
                style={{
                  color: 'inherit',
                  'text-decoration': 'none',
                  'border-bottom': '1px dotted #bbb',
                }}
              >
                {t('dev.about')}
              </a>
              {' · '}
              <a
                href={pageHref('changelog')}
                style={{
                  color: 'inherit',
                  'text-decoration': 'none',
                  'border-bottom': '1px dotted #bbb',
                }}
              >
                {t('dev.changelog')}
              </a>
              {' · '}
              <a
                href={pageHref('usage')}
                style={{
                  color: 'inherit',
                  'text-decoration': 'none',
                  'border-bottom': '1px dotted #bbb',
                }}
              >
                {t('dev.usageReports')}
              </a>
              {' · '}
              <a
                href={pageWithDafHref('data', tractate(), page())}
                style={{
                  color: 'inherit',
                  'text-decoration': 'none',
                  'border-bottom': '1px dotted #bbb',
                }}
              >
                {t('header.data')}
              </a>
              {' · '}
              <a
                href={pageHref('connect')}
                style={{
                  color: 'inherit',
                  'text-decoration': 'none',
                  'border-bottom': '1px dotted #bbb',
                }}
              >
                {t('dev.mcpGuide')}
              </a>
              {' · '}
              <a
                href="https://github.com/Shaun-Regenbaum/talmud"
                target="_blank"
                rel="noreferrer"
                style={{
                  color: 'inherit',
                  'text-decoration': 'none',
                  'border-bottom': '1px dotted #bbb',
                }}
              >
                {t('dev.github')}
              </a>
              {' · '}
              <a
                href="https://tanach.dev"
                target="_blank"
                rel="noreferrer"
                style={{
                  color: 'inherit',
                  'text-decoration': 'none',
                  'border-bottom': '1px dotted #bbb',
                }}
              >
                {t('dev.tanach')}
              </a>
            </footer>
          </section>

          {/* Geography is no longer a hand-mounted right-flank strip — it's a
            first-class whole-daf chip mark (the `geography` mark def): the chip
            appears from the registry and opens the sidebar's geography card,
            like the Overview / Tidbit / Background. */}
        </div>

        {/* Right-side aside — the on-demand ArgumentSidebar. */}
        <Show when={!isMobile() && sidebar() !== null}>
          <aside
            class="daf-aside read-prose"
            data-tour="note-panel"
            style={{
              position: 'sticky',
              top: props.studyPoint ? '100px' : '1rem',
              'align-self': 'flex-start',
              'max-height': props.studyPoint
                ? 'calc(100vh - 100px - var(--shiur-player-height, 120px) - 30px)'
                : 'calc(100vh - 2rem)',
              width: '420px',
              'flex-shrink': 0,
              display: 'flex',
              'flex-direction': 'column',
              gap: '0.4rem',
              overflow: 'auto',
              // During a tutorial note step, lift above the coach's click-shield
              // (z 5999) so the panel stays scrollable; normal stacking otherwise.
              'z-index': tutorialNoteInteractive() ? 6001 : undefined,
            }}
          >
            <Show when={sidebar() !== null}>
              <PagePins value={pageRevisions}>
                <ArgumentSidebar
                  content={sidebar()}
                  tractate={tractate()}
                  page={page()}
                  activeRabbi={activeRabbi()}
                  onClose={() => {
                    setSidebar(null);
                    setActiveRabbi(null);
                    setArgumentMoveHighlight(null);
                    if (activeCommentarySegIdx() === null) setLastInteractedCard(null);
                  }}
                  onHighlightRabbi={(name) => (name ? openRabbi(name) : setActiveRabbi(null))}
                  onPushRabbi={pushRabbi}
                  previousLabel={
                    sidebarStack().length > 1
                      ? sidebarLabel(sidebarStack()[sidebarStack().length - 2])
                      : null
                  }
                  onBack={popSidebar}
                  dafRabbis={dafRabbis()}
                  dafRabbiNames={dafRabbiNames()}
                  glossaryTerms={glossaryTerms()}
                  onHighlightRange={setArgumentMoveHighlight}
                  onOpenRabbiSlug={openRabbiSlug}
                  generationByName={generationByName()}
                  dafSections={analysis()?.sections ?? []}
                  onOpenMap={(focus) => setSidebar({ kind: 'argument-map', focus })}
                  physicalSummary={physicalSummary()}
                  weightLens={weightLens()}
                  onWeightLensChange={setWeightLens}
                  onOpenBackground={() => setSidebar({ kind: 'daf-background' })}
                  onOpenTidbit={() => setSidebar({ kind: 'tidbit' })}
                  onOpenHalacha={openHalacha}
                  onOpenStory={openStory}
                  onOpenArgument={openArgument}
                  onFocusSection={focusOverviewSection}
                  geography={geographyExtras()}
                />
              </PagePins>
            </Show>
          </aside>
        </Show>
      </div>

      <Show when={isMobile()}>
        <PagePins value={pageRevisions}>
          <MobileShelf
            sidebar={sidebar()}
            onCloseExpansion={() => {
              setSidebar(null);
              setActiveRabbi(null);
              setArgumentMoveHighlight(null);
              if (activeCommentarySegIdx() === null) setLastInteractedCard(null);
            }}
            tractate={tractate()}
            page={page()}
            activeRabbi={activeRabbi()}
            onHighlightRabbi={(name) => (name ? openRabbi(name) : setActiveRabbi(null))}
            onPushRabbi={pushRabbi}
            previousLabel={
              sidebarStack().length > 1
                ? sidebarLabel(sidebarStack()[sidebarStack().length - 2])
                : null
            }
            onBack={popSidebar}
            dafRabbis={dafRabbis()}
            dafRabbiNames={dafRabbiNames()}
            glossaryTerms={glossaryTerms()}
            onHighlightRange={setArgumentMoveHighlight}
            onOpenRabbiSlug={openRabbiSlug}
            generationByName={generationByName()}
            dafSections={analysis()?.sections ?? []}
            onOpenArgument={openArgument}
            onFocusSection={focusOverviewSection}
            onOpenMap={(focus) => setSidebar({ kind: 'argument-map', focus })}
            physicalSummary={physicalSummary()}
            weightLens={weightLens()}
            onWeightLensChange={setWeightLens}
            onOpenBackground={() => setSidebar({ kind: 'daf-background' })}
            onOpenTidbit={() => setSidebar({ kind: 'tidbit' })}
            onOpenHalacha={openHalacha}
            onOpenStory={openStory}
            geography={geographyExtras()}
          />
        </PagePins>
      </Show>

      {/* Mobile "Layers" sheet. MarksRegistryPanel must stay MOUNTED for its
          extraction effects to drive the gutter (same reason DevModeShelf keeps
          it mounted on desktop), so visibility is a CSS `display` toggle here,
          NOT a <Show> around the panel. The backdrop is the only part gated by
          <Show>. */}
      <Show when={isMobile()}>
        <Show when={layersOpen()}>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-close; the sheet's ✕ close button is the keyboard path */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click-to-close; the sheet's ✕ close button is the keyboard path */}
          <div
            onClick={() => setLayersOpen(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.25)', 'z-index': 200 }}
          />
        </Show>
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            'z-index': 201,
            'max-height': '75vh',
            background: '#fff',
            'border-top': '1px solid #d6d3d1',
            'border-top-left-radius': '12px',
            'border-top-right-radius': '12px',
            'box-shadow': '0 -6px 20px rgba(0, 0, 0, 0.14)',
            display: layersOpen() ? 'flex' : 'none',
            'flex-direction': 'column',
          }}
        >
          <div
            style={{
              display: 'flex',
              'align-items': 'center',
              'justify-content': 'space-between',
              padding: '0.6rem 0.85rem',
              'border-bottom': '1px solid #eee',
              'flex-shrink': 0,
            }}
          >
            <span
              style={{
                'font-size': '0.8rem',
                color: '#666',
                'text-transform': 'uppercase',
                'letter-spacing': '0.05em',
              }}
            >
              {t('mobile.layers.title')}
            </span>
            <button
              type="button"
              onClick={() => setLayersOpen(false)}
              aria-label={t('mobile.layers.close')}
              style={{
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                'font-size': '1.1rem',
                padding: '0.25rem 0.5rem',
                color: '#666',
              }}
            >
              ✕
            </button>
          </div>
          <div style={{ flex: 1, 'min-height': 0, overflow: 'auto', padding: '0.5rem 0.75rem' }}>
            <MarksRegistryPanel
              tractate={tractate()}
              page={page()}
              seedMarks={buildSeedMarks({
                showGenMarkers,
                setShowGenMarkers,
                showArguments,
                setShowArguments,
                showHalachot,
                setShowHalachot,
                showAggadatot,
                setShowAggadatot,
                showPesukim,
                setShowPesukim,
              })}
            />
          </div>
        </div>
      </Show>

      <Show when={!isMobile()}>
        <RunTreeDock
          tractate={tractate()}
          page={page()}
          open={devOpen()}
          onClose={() => {
            setDevOpen(false);
            setDevModeActive(false);
          }}
          checks={<ChecksPanel tractate={tractate()} page={page()} />}
          sections={
            <TypeProfilePanel
              tractate={tractate()}
              page={page()}
              active={(() => {
                const h = argumentMoveHighlight();
                return h?.key.startsWith('typeprofile') ? { start: h.start, end: h.end } : null;
              })()}
              onHighlight={(r) =>
                setArgumentMoveHighlight(
                  r ? { start: r.start, end: r.end, key: `typeprofile-${r.start}-${r.end}` } : null,
                )
              }
            />
          }
          marks={
            <MarksRegistryPanel
              tractate={tractate()}
              page={page()}
              seedMarks={buildSeedMarks({
                showGenMarkers,
                setShowGenMarkers,
                showArguments,
                setShowArguments,
                showHalachot,
                setShowHalachot,
                showAggadatot,
                setShowAggadatot,
                showPesukim,
                setShowPesukim,
              })}
            />
          }
        />
      </Show>
    </main>
  );
}
