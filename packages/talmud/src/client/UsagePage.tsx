import { CONTENT_LANGS, type ContentLang } from '@corpus/core/cache/lang';
import { Button } from '@corpus/ui/Button';
import { DetailSection } from '@corpus/ui/MetricSummary';
import { FilterChip, StatCard as SharedStatCard, StatusMessage } from '@corpus/ui/Study';
import './debug-controls.css';
import type { StudyApp, StudyCount, StudyLangCount } from '@corpus/core/telemetry/study';
import type { UsageSummary as GenerationSummary, UsageEntry } from '@corpus/core/telemetry/types';
import { ChartCard, type LinePoint, LineChart as SharedLineChart } from '@corpus/ui/Charts';
import { createResource } from '@corpus/ui/resource';
import { SegmentedSwitch } from '@corpus/ui/SegmentedSwitch';
import { orderedReaders, StudyUsage } from '@corpus/ui/StudyUsage';
import { WorldBubbleMap } from '@corpus/ui/WorldBubbleMap';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { callerProfile, logoUrl, shortNetworks } from '../lib/callerProfile';
import { routeNameKey } from '../lib/routeNames';
import { pageHref } from '../lib/routes';
import { estimateShasCost, mergeLedgerCostBuckets, type ProducerCost } from '../lib/shasCost';
import type { CallerGroup } from '../worker/caller-labels';
import type {
  AppSurfaceUsage,
  McpRunRow,
  SurfaceLangRow,
  SurfaceUsage,
} from '../worker/surface-analytics';
import { LedgerFacts, type LedgerSummary } from './BillingLedger';
import { type Column, DataTable, HitChip, Meter, RankedBars, type RankedItem } from './DataTable';
import { useDashboardRequest } from './dashboardRequest';
import { lang, t } from './i18n';
import { goTo, readerHref } from './navigate';
import { TABS, tabFromRest } from './usageTabs';

interface PerEndpoint {
  count: number;
  cacheHits: number;
  cacheHitRate: number;
  p50Ms: number;
  p95Ms: number;
  errorCount: number;
  errorsByKind: Record<string, number>;
}

interface RecentError {
  ts: number;
  endpoint: string;
  tractate?: string;
  page?: string;
  error_kind?: string;
  model?: string;
  mark_id?: string;
  enrichment_id?: string;
}

interface JobError {
  ts: number;
  runId: string;
  kind: string;
  id?: string;
  tractate: string;
  page: string;
  error: string;
  totalMs: number;
  queueWaitMs?: number;
}

interface LintFailure {
  at: number;
  enrichmentId: string;
  tractate: string;
  page: string;
  lang: ContentLang;
  attempts: number;
  issues: string[];
}

interface LintFailuresSummary {
  recent: LintFailure[];
  counts: Record<string, number>;
}

interface UsageBucket {
  calls: number;
  tokensIn: number;
  tokensOut: number;
  /** Prompt-cache hits (subset of tokensIn); optional — absent on aggregates
   *  computed before the field existed. */
  tokensCached?: number;
  costUsd: number;
  costInUsd?: number;
  costOutUsd?: number;
  pricedCalls: number;
  unpricedCalls: number;
}

/** A daily rollup as the client charts it. `dafsWarmed` (distinct dapim with a
 *  fresh LLM call that day) is present only on docs written since that field
 *  landed — `undefined` on older days means "not measured, estimate it". */
type DailySeries = { date: string; dafsWarmed?: number } & UsageBucket & {
    errors: number;
    cacheHits: number;
    /** Per-mark split for the day. Used to ESTIMATE dapim warmed on days before
     *  `dafsWarmed` was measured (a mark fires ~once per amud, so the busiest
     *  mark's call count is a floor on distinct amudim touched that day). */
    byMark?: Record<string, UsageBucket>;
  };

interface UsageSummary {
  totals: UsageBucket & { errors: number; cacheHits: number };
  series: DailySeries[];
  byModel: Record<string, UsageBucket>;
  byMark: Record<string, UsageBucket>;
  byEnrichment: Record<string, UsageBucket>;
  fromDate: string | null;
  toDate: string | null;
}

interface AigwModelRow {
  model: string;
  provider?: string;
  requests: number;
  costUsd: number;
  tokensIn: number;
  tokensOut: number;
}

interface AigwCost {
  configured: boolean;
  ok: boolean;
  error?: string;
  windowStart?: string;
  windowEnd?: string;
  requests?: number;
  costUsd?: number;
  tokensIn?: number;
  tokensOut?: number;
  byModel?: AigwModelRow[];
}

interface ZoneWindow {
  requests: number;
  visits: number;
}

interface ZoneActivity {
  /** Which site the numbers are for. Older servers leave it out. */
  site?: StudyApp;
  configured: boolean;
  ok: boolean;
  error?: string;
  windowStart?: string;
  windowEnd?: string;
  byDay?: Array<{ date: string; requests: number; visits: number }>;
  byCountry?: Array<{ country: string; requests: number }>;
  totals?: { day: ZoneWindow; week: ZoneWindow; month: ZoneWindow };
}

interface UnknownRabbi {
  name: string;
  nameHe: string;
  generation?: string;
  firstSeen: number;
  lastSeen: number;
  count: number;
  dafs: string[];
}

interface ObservedPlace {
  name: string;
  nameHe: string;
  kind?: string;
  region?: string;
  firstSeen: number;
  lastSeen: number;
  count: number;
  dafs: string[];
}

interface ObservedConcept {
  term: string;
  termHe: string;
  gloss: string;
  category?: string;
  firstSeen: number;
  lastSeen: number;
  count: number;
  dafs: string[];
}

interface UnknownSummary<T> {
  total: number;
  sightings: number;
  sample: T[];
}

interface AlignedSample {
  sampled: number;
  aligned: number;
  pct: number;
}
interface CacheBucket {
  count: number;
  percent: number;
  // Sampled "% of cached dapim that actually aligned" (see cache-stats.ts).
  // Optional so a stale cached payload predating the field still parses.
  aligned?: AlignedSample | null;
  // Denominator count/percent are measured against (DafYomi is per-daf, not
  // per-amud). Absent on older payloads → caller falls back to the daf total.
  denom?: number;
}

interface MarkRow {
  id: string;
  label: string;
  source: 'code' | 'kv';
  cache_version: string;
  count: number;
  heCount: number;
  langCounts?: Partial<Record<ContentLang, number>>;
  percent: number;
  versions: Record<string, number>;
  staleCount: number;
  dependsOn?: string[]; // other marks this one depends on (v8+)
  dependsOnSources?: string[]; // Content-In sources this one reads (v8+)
}

interface EnrichmentRow {
  id: string;
  label: string;
  target_mark: string;
  scope: 'global' | 'local';
  source: 'code' | 'kv';
  cache_version: string;
  count: number;
  heCount: number;
  langCounts?: Partial<Record<ContentLang, number>>;
  versions: Record<string, number>;
  staleCount: number;
}

type SourceOrigin = 'HB' | 'Sefaria' | 'DY' | 'Wikipedia' | 'Custom';
interface SourceRow {
  id: string;
  origin: SourceOrigin;
  count: number;
  denom: number;
  percent: number;
  aligned?: AlignedSample | null;
  /** 'entity' rows are keyed per rabbi/verse: count-only, no daf percentage. */
  scope?: 'daf' | 'entity';
  unit?: string;
}

export interface CacheStats {
  generatedAt: string;
  total: number;
  source: {
    hebrewbooks: CacheBucket;
    gemara: CacheBucket;
    commentaries: CacheBucket;
    dafyomi?: CacheBucket; // added later; may be absent on a stale cached payload
  };
  // Per-content-piece breakdown (v8+); absent on a stale cached payload.
  sources?: SourceRow[];
  marks: MarkRow[];
  enrichments: EnrichmentRow[];
  rabbis: {
    totalRabbis: number;
    withBio: number;
    withSefariaBio: number | null;
    withWiki: number;
    withGeneration: number;
    withRegion: number;
    withPlaces: number;
    withHierarchyEdges: number;
    withFamily: number;
    withOrientation: number;
    unknownRabbis: number | null;
  };
  hierarchy: {
    totalNodes: number;
    processedNodes: number;
    nodesWithEdges: number;
    totalEdges: number;
    generatedAt: string | null;
  };
}

// ---- Per-section data loading -------------------------------------------
// Each dashboard section loads from its OWN endpoint so a slow one never blocks
// the rest, and we paint the last value from localStorage instantly then
// revalidate in the background — the page is useful on the first frame.

interface TelemetrySection {
  /** Which site the numbers are for. Older servers leave it out. */
  site?: StudyApp;
  perEndpoint: Record<string, PerEndpoint>;
  perMark: Record<string, PerEndpoint>;
  perEnrichment: Record<string, PerEndpoint>;
  recentErrors: RecentError[];
  totalCount: number;
}
interface OrModelRow {
  model: string;
  requests: number;
  costUsd: number;
  tokensIn: number;
  tokensOut: number;
}
interface OrCost {
  configured: boolean;
  ok: boolean;
  error?: string;
  windowStart?: string;
  windowEnd?: string;
  days?: number;
  requests?: number;
  costUsd?: number;
  lifetimeUsd?: number;
  scope?: 'application-key';
  byModel?: OrModelRow[];
  byDay?: Array<{ date: string; costUsd: number }>;
}
interface CostSectionData {
  selfTracked: UsageSummary | null;
  aiGateway: AigwCost;
  openRouter?: OrCost;
  costAvoided?: { recentUsd: number; recentCalls: number };
}
export interface BacklogSectionData {
  rabbis: UnknownSummary<UnknownRabbi>;
  places: UnknownSummary<ObservedPlace>;
  concepts: UnknownSummary<ObservedConcept>;
}
interface HealthSectionData {
  jobErrors: JobError[];
  lintFailures: LintFailuresSummary;
}
interface DafLedgerBucket {
  calls: number;
  cost: number;
  costInEst: number;
  costOutEst: number;
}
interface LlmCostData {
  totalCostUsd: number;
  estInputCostUsd?: number;
  estOutputCostUsd?: number;
  /** Prompt-cache hit volume over the 7-day ledger window (subset of prompt
   *  tokens billed at cache-read rates); absent on pre-field cached reports. */
  cachedTokens?: number;
  byDaf?: Record<string, DafLedgerBucket>;
  byKind?: Record<string, { calls: number; cost: number }>;
}
interface DafVersionCost {
  version: string;
  lang: ContentLang;
  billedUsd: number | null;
  estimatedUsd: number | null;
  costInUsd: number | null;
  costOutUsd: number | null;
  tokensIn: number;
  tokensOut: number;
}
interface DafMarkCost {
  id: string;
  label: string;
  current: DafVersionCost[];
  superseded: DafVersionCost[];
  totalUsd: number;
}
interface DafCostData {
  tractate: string;
  page: string;
  marks: DafMarkCost[];
  totals: { currentUsd: number; supersededUsd: number; totalUsd: number };
}

function readStored<T>(key: string): T | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const v = window.localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : undefined;
  } catch {
    return undefined;
  }
}
function writeStored(key: string, v: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* quota / disabled */
  }
}

interface Section<T> {
  value: () => T | undefined; // freshest network value, else the last stored snapshot
  loading: () => boolean;
  error: () => unknown;
  refetch: () => void;
}
interface SectionOptions<T> {
  /** What of a value may be kept in the localStorage snapshot. Applied when
   *  the snapshot is written and again when it is read back. */
  keep?: (data: T) => T;
  /** Says whether an answer really is for the address that asked. An answer
   *  that fails is an error: it is not shown and not saved. */
  accept?: (data: T, address: string) => boolean;
}
/** The server answered, but for the other site. It happens when the server is
 *  a release behind this page, which on staging means production is. It is not
 *  a failure, so the page says what is going on in place of an error. */
class OtherSiteAnswer extends Error {
  constructor() {
    super('answer for the other site');
    this.name = 'OtherSiteAnswer';
  }
}

/** An answer to a `site=tanach` request must say it is Tanach's. Talmud's may
 *  leave the site out: every server before the site switch did. */
function answeredFor(data: { site?: StudyApp }, address: string): boolean {
  return !address.includes('site=tanach') || data.site === 'tanach';
}

// A section's data: fetched from `url`, snapshotted to localStorage under
// `storeKey` for instant first paint on the next visit. Pass functions for a
// section that follows the site switch: it reloads when its address changes.
export function sectionResource<T>(
  url: string | (() => string),
  storeKey: string | (() => string) | null,
  opts: SectionOptions<T> = {},
): Section<T> {
  const request = useDashboardRequest();
  const keep = opts.keep ?? ((data: T) => data);
  const address = typeof url === 'function' ? url : () => url;
  const snapshotKey = (): string | null => (typeof storeKey === 'function' ? storeKey() : storeKey);
  const stored = (key: string | null): T | undefined => {
    if (!key) return undefined;
    const v = readStored<T>(key);
    return v === undefined ? undefined : keep(v);
  };
  // Clean what is already saved now, not on the next good fetch: an offline
  // visit or a failed fetch would otherwise leave an older build's snapshot,
  // with whatever `keep` removes, on disk.
  const firstKey = snapshotKey();
  if (firstKey && opts.keep) {
    const saved = stored(firstKey);
    if (saved !== undefined) writeStored(firstKey, saved);
  }
  // The newest request for each saved copy. A slow answer that arrives after
  // a newer one for the same copy must not replace it on disk.
  const newest = new Map<string, number>();
  let asked = 0;
  const [res, { refetch }] = createResource(address, async (from) => {
    const key = snapshotKey();
    const turn = ++asked;
    if (key) newest.set(key, turn);
    const r = await request(from);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = (await r.json()) as T;
    if (opts.accept && !opts.accept(data, from)) throw new OtherSiteAnswer();
    if (key && newest.get(key) === turn) writeStored(key, keep(data));
    return { from, data };
  });
  // While a new address loads, the resource still holds the answer from the
  // old one. Showing it would put one site's numbers under the other's name.
  const loaded = (): T | undefined => {
    if (res.state !== 'ready' && res.state !== 'refreshing') return undefined;
    const latest = res.latest;
    return latest && latest.from === address() ? latest.data : undefined;
  };
  return {
    // res() throws while pending/errored — guard on state and fall back to the
    // stored snapshot so a slow/failed refresh still shows the last good value.
    value: () => loaded() ?? stored(snapshotKey()),
    loading: () => res.loading,
    error: () => (res.state === 'errored' ? res.error : undefined),
    refetch: () => {
      void refetch();
    },
  };
}

// Shimmer placeholder shown while a section has no value yet (reuses the
// daf-pulse keyframe from styles.css).
function SkeletonBlock(props: { rows?: number }): JSX.Element {
  return (
    <div style={{ padding: '0.4rem 0' }} aria-hidden="true">
      <For each={Array.from({ length: props.rows ?? 3 })}>
        {(_, i) => (
          <div
            style={{
              height: '1.1rem',
              'border-radius': '4px',
              'margin-bottom': '0.55rem',
              width: i() % 3 === 2 ? '60%' : i() % 2 ? '85%' : '100%',
              background: 'var(--line)',
              animation: 'daf-pulse 1.3s ease-in-out infinite',
            }}
          />
        )}
      </For>
    </div>
  );
}

// Renders a section's content once loaded; shows a skeleton while it first
// loads and an error line only when there's no value to fall back to.
export function SectionShell<T>(props: {
  section: Section<T>;
  skeletonRows?: number;
  children: (value: () => T) => JSX.Element;
}): JSX.Element {
  return (
    <Show
      when={props.section.value()}
      fallback={
        <Show when={props.section.error()} fallback={<SkeletonBlock rows={props.skeletonRows} />}>
          <Show
            when={!(props.section.error() instanceof OtherSiteAnswer)}
            fallback={<StatusMessage>{t('usage.notLiveYet')}</StatusMessage>}
          >
            <StatusMessage tone="error">
              {t('usage.loadFailed', { error: String(props.section.error()) })}
            </StatusMessage>
          </Show>
        </Show>
      }
    >
      {(value) => props.children(value)}
    </Show>
  );
}

function fmtMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleString();
}

export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString();
}

function fmtUsd(n: number | null | undefined): string {
  if (n == null) return '—';
  if (n === 0) return '$0';
  if (n < 1) return `$${n.toFixed(4)}`;
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtTokens(n: number | null | undefined): string {
  if (n == null) return '—';
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}K`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

// Small inline spinner reusing the global `daf-spin` keyframe (styles.css).
function Spinner(props: { size?: string }): JSX.Element {
  const s = () => props.size ?? '0.8rem';
  return (
    <span
      style={{
        display: 'inline-block',
        width: s(),
        height: s(),
        'border-radius': '50%',
        border: '2px solid var(--line)',
        'border-top-color': 'var(--accent)',
        animation: 'daf-spin 0.8s linear infinite',
        'flex-shrink': 0,
      }}
    />
  );
}

interface SectionHeadingProps {
  title: string;
  hint?: string;
}
export function SectionHeading(props: SectionHeadingProps): JSX.Element {
  return (
    <h2
      style={{
        'font-size': '0.95rem',
        'text-transform': 'uppercase',
        'letter-spacing': '0.05em',
        color: 'var(--muted)',
        'margin-bottom': '0.5rem',
      }}
    >
      {props.title}
      <Show when={props.hint}>
        <span
          style={{
            'font-size': '0.75rem',
            color: 'var(--muted)',
            'margin-left': '0.5rem',
            'text-transform': 'none',
            'letter-spacing': 'normal',
          }}
        >
          {props.hint}
        </span>
      </Show>
    </h2>
  );
}

// A detail table that's collapsed by default behind a clickable header (the
// long per-model / per-mark / per-daf tables push the summary cards off-screen
// otherwise). Open/closed is remembered per id in localStorage.
function Collapsible(props: {
  id: string;
  title: string;
  sub?: string;
  defaultOpen?: boolean;
  children: JSX.Element;
}): JSX.Element {
  const storageKey = `usage.collapse.${props.id}`;
  const initial = (() => {
    if (typeof window === 'undefined') return props.defaultOpen ?? false;
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(storageKey);
    } catch {
      /* storage disabled */
    }
    if (saved === '1') return true;
    if (saved === '0') return false;
    return props.defaultOpen ?? false;
  })();
  const [open, setOpen] = createSignal(initial);
  const toggle = (next: boolean) => {
    setOpen(next);
    try {
      window.localStorage.setItem(storageKey, next ? '1' : '0');
    } catch {
      /* storage disabled */
    }
  };
  return (
    <DetailSection title={props.title} description={props.sub} open={open()} onToggle={toggle}>
      <Show when={open()}>{props.children}</Show>
    </DetailSection>
  );
}

const tableStyle = {
  width: '100%',
  'border-collapse': 'collapse',
  'font-size': '0.85rem',
} as const;
const thStyle = { padding: '0.4rem 0.5rem' } as const;

function ProgressBar(props: { percent: number }): JSX.Element {
  const complete = () => props.percent >= 100;
  return (
    <div
      style={{
        height: '8px',
        background: 'var(--surface-sunk)',
        'border-radius': '3px',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${Math.min(100, props.percent)}%`,
          height: '100%',
          background: complete() ? '#2a8a42' : '#4b7bec',
          transition: 'width 0.3s ease',
        }}
      />
    </div>
  );
}

// Current-version count for a mark/enrichment in language L (`:he`, `:fr`, …
// suffix in the `versions` map).
function langCount(versions: Record<string, number>, cv: string, l: ContentLang): number {
  return versions[l === 'en' ? cv : `${cv}:${l}`] ?? 0;
}

const LANG_META: Record<ContentLang, { short: string; name: string; color: string }> = {
  en: { short: 'EN', name: 'English', color: '#4b7bec' },
  he: { short: 'HE', name: 'עברית', color: '#1d4ed8' },
  fr: { short: 'FR', name: 'Français', color: '#0f766e' },
  es: { short: 'ES', name: 'Español', color: '#b45309' },
  ru: { short: 'RU', name: 'Русский', color: '#6d28d9' },
  it: { short: 'IT', name: 'Italiano', color: '#4c6b48' },
};

function langDisplayName(code: string): string {
  const m = LANG_META[code as ContentLang];
  return m ? `${m.name} (${m.short})` : code.toUpperCase();
}

// ---- Content-In: the daf's source material, by piece ---------------------
// Each row is a named content piece (the cache key never shown), tagged with
// where it comes from: HB (HebrewBooks page), Sefaria, or DY (DafYomi). "Has
// content" is the sampled fraction of cached dapim that actually carried it.
const ORIGIN_STYLE: Record<SourceOrigin, { fg: string; bg: string }> = {
  HB: { fg: '#6b7280', bg: '#f3f4f6' },
  Sefaria: { fg: '#1d4ed8', bg: '#eef2ff' },
  DY: { fg: '#7c3aed', bg: '#f3e8ff' },
  Wikipedia: { fg: '#111827', bg: '#f3f4f6' },
  Custom: { fg: '#9333ea', bg: '#f5f3ff' },
};
function OriginBadge(props: { origin: SourceOrigin }): JSX.Element {
  const s = () => ORIGIN_STYLE[props.origin];
  return (
    <span
      style={{
        'font-size': '0.65rem',
        'font-weight': 600,
        color: s().fg,
        background: s().bg,
        padding: '0.05rem 0.4rem',
        'border-radius': '3px',
        'margin-left': '0.4rem',
        'vertical-align': 'middle',
      }}
    >
      {props.origin}
    </span>
  );
}

function SourceRowView(props: { row: SourceRow }): JSX.Element {
  const r = () => props.row;
  const entity = () => r().scope === 'entity';
  const complete = () => !entity() && r().percent >= 100;
  const aligned = () => r().aligned ?? null;
  const num = {
    padding: '0.45rem 0.5rem',
    'text-align': 'right' as const,
    'font-variant-numeric': 'tabular-nums',
  };
  return (
    <tr data-src={r().id} style={{ 'border-bottom': '1px solid var(--line)' }}>
      <td style={{ padding: '0.45rem 0.5rem' }}>
        <span style={{ color: 'var(--fg)' }}>{t(`usage.src.${r().id}`)}</span>
        <OriginBadge origin={r().origin} />
      </td>
      <td style={num}>
        <Show
          when={entity()}
          fallback={
            <>
              {fmtInt(r().count)} / {fmtInt(r().denom)}
            </>
          }
        >
          {fmtInt(r().count)}
          <span style={{ color: 'var(--muted)' }}> {r().unit}</span>
        </Show>
      </td>
      <td style={{ padding: '0.45rem 0.5rem', width: '26%' }}>
        {/* Per-entity sources have no per-daf denominator, so no coverage bar. */}
        <Show when={!entity()}>
          <ProgressBar percent={r().percent} />
        </Show>
      </td>
      <td style={{ ...num, color: complete() ? '#2a8a42' : '#333', 'white-space': 'nowrap' }}>
        <Show when={!entity()} fallback={<span style={{ color: 'var(--muted)' }}>—</span>}>
          {r().percent.toFixed(1)}%
          <Show when={complete()}>
            <span style={{ 'margin-left': '0.3rem' }}>✓</span>
          </Show>
        </Show>
      </td>
      <td style={{ ...num, color: 'var(--fg)', 'white-space': 'nowrap' }}>
        <Show when={aligned()} fallback={<span style={{ color: 'var(--muted)' }}>—</span>}>
          {(a) => (
            <span
              title={t('usage.sources.alignedTitle', {
                aligned: fmtInt(a().aligned),
                sampled: fmtInt(a().sampled),
              })}
            >
              {a().pct.toFixed(0)}%
            </span>
          )}
        </Show>
      </td>
    </tr>
  );
}

export function SourcesSection(props: { stats: CacheStats }): JSX.Element {
  // Prefer the v8 per-piece breakdown; fall back to the legacy 4-bucket shape
  // if a stale cached payload predates it.
  const rows = (): SourceRow[] => {
    // Drop the DafYomi aggregate row — each content type is shown as its own
    // primary DY row instead.
    if (props.stats.sources && props.stats.sources.length > 0)
      return props.stats.sources.filter((s) => s.id !== 'dy');
    const s = props.stats.source;
    const total = props.stats.total;
    const mk = (id: string, b: CacheBucket | undefined, origin: SourceOrigin): SourceRow => ({
      id,
      origin,
      count: b?.count ?? 0,
      denom: b?.denom ?? total,
      percent: b?.percent ?? 0,
      aligned: b?.aligned ?? null,
    });
    return [
      mk('hb', s.hebrewbooks, 'HB'),
      mk('gemara', s.gemara, 'Sefaria'),
      mk('commentaries', s.commentaries, 'Sefaria'),
      ...(s.dafyomi ? [mk('dy', s.dafyomi, 'DY')] : []),
    ];
  };
  return (
    <div class="usage-table-scroll">
      <table style={tableStyle}>
        <thead>
          <tr
            style={{
              'text-align': 'left',
              'border-bottom': '1px solid var(--line)',
              color: 'var(--muted)',
            }}
          >
            <th style={thStyle}>{t('usage.col.source')}</th>
            <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.cached')}</th>
            <th style={thStyle} />
            <th style={{ ...thStyle, 'text-align': 'right' }}>%</th>
            <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.hasContent')}</th>
          </tr>
        </thead>
        <tbody>
          <For each={rows()}>{(row) => <SourceRowView row={row} />}</For>
        </tbody>
      </table>
    </div>
  );
}

// ---- Content-Out: mark-first tree ----------------------------------------
// Each MARK is a row; expand it to see the enrichments built on top of it —
// local ones plus global ones (🌐), and which other marks it depends on.
function GlobeBadge(): JSX.Element {
  return (
    <span
      title={t('usage.global.title')}
      style={{ 'margin-left': '0.35rem', 'font-size': '0.8rem' }}
    >
      🌐
    </span>
  );
}

// Friendly label for a Content-In source-dependency string. Reuses the
// Content-In source labels where they line up; the context aggregates get their
// own wording.
function sourceDepLabel(id: string): string {
  const map: Record<string, string> = {
    gemara: 'usage.src.gemara',
    commentaries: 'usage.src.commentaries',
    mishna: 'usage.src.mishna',
    'halacha-refs': 'usage.src.halacha-refs',
    'yerushalmi-text': 'usage.src.yerushalmi',
    context: 'usage.srcdep.context',
    'context-light': 'usage.srcdep.contextLight',
  };
  return map[id] ? t(map[id]) : id;
}

// One coverage bar (a language slice): count · bar · %.
function CoverageBar(props: {
  label: string;
  count: number;
  percent: number;
  he?: boolean;
  color?: string;
}): JSX.Element {
  const complete = () => props.percent >= 100;
  return (
    <div style={{ display: 'flex', 'align-items': 'center', gap: '0.5rem', margin: '0.12rem 0' }}>
      <span
        style={{
          'font-size': '0.66rem',
          color: props.color ?? (props.he ? '#1d4ed8' : 'var(--muted)'),
          width: '1.3rem',
          'flex-shrink': 0,
        }}
      >
        {props.label}
      </span>
      <span
        style={{
          'font-variant-numeric': 'tabular-nums',
          'font-size': '0.8rem',
          color: 'var(--fg)',
          width: '3.4rem',
          'text-align': 'right',
          'flex-shrink': 0,
        }}
      >
        {fmtInt(props.count)}
      </span>
      <div style={{ flex: 1 }}>
        <ProgressBar percent={props.percent} />
      </div>
      <span
        style={{
          'font-variant-numeric': 'tabular-nums',
          'font-size': '0.78rem',
          color: complete() ? '#2a8a42' : 'var(--muted)',
          width: '3rem',
          'text-align': 'right',
          'flex-shrink': 0,
        }}
      >
        {props.percent.toFixed(1)}%
      </span>
    </div>
  );
}

function MarkTreeRow(props: {
  mark: MarkRow;
  total: number;
  enrichments: EnrichmentRow[];
  labelOf: (id: string) => string;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  const m = () => props.mark;
  const percent = () => (props.total > 0 ? (m().count / props.total) * 100 : 0);
  const extraMarkLangs = createMemo(() =>
    CONTENT_LANGS.filter((l) => l !== 'en')
      .map((l) => ({
        lang: l,
        count: m().langCounts?.[l] ?? langCount(m().versions, m().cache_version, l),
      }))
      .filter((x) => x.count > 0),
  );
  // This mark's enrichments (local + global), local first then global, each
  // alpha by label.
  const enr = () =>
    props.enrichments
      .filter((e) => e.target_mark === m().id)
      .sort((a, b) =>
        a.scope === b.scope ? a.label.localeCompare(b.label) : a.scope === 'local' ? -1 : 1,
      );
  const enrLangs = createMemo<ContentLang[]>(() => {
    const list = enr();
    const out: ContentLang[] = ['en', 'he'];
    for (const l of CONTENT_LANGS) {
      if (l === 'en' || l === 'he') continue;
      if (list.some((e) => (e.langCounts?.[l] ?? langCount(e.versions, e.cache_version, l)) > 0)) {
        out.push(l);
      }
    }
    return out;
  });
  const deps = () => m().dependsOn ?? [];
  const srcDeps = () => m().dependsOnSources ?? [];
  const num = {
    padding: '0.4rem 0.5rem',
    'text-align': 'right' as const,
    'font-variant-numeric': 'tabular-nums',
  };
  return (
    <>
      <tr
        data-mark={m().id}
        style={{ 'border-bottom': '1px solid var(--line)', cursor: 'pointer' }}
        onClick={() => setOpen(!open())}
      >
        <td style={{ padding: '0.4rem 0.5rem', 'vertical-align': 'top' }}>
          <span
            style={{
              color: 'var(--muted)',
              'margin-right': '0.4rem',
              display: 'inline-block',
              width: '0.7rem',
            }}
          >
            {open() ? '▾' : '▸'}
          </span>
          <b>{m().label}</b>
          <Show when={m().staleCount > 0}>
            <span style={{ 'font-size': '0.72rem', color: '#b58100', 'margin-left': '0.5rem' }}>
              {t('usage.staleBadge', { count: fmtInt(m().staleCount) })}
            </span>
          </Show>
        </td>
        <td style={{ padding: '0.3rem 0.5rem', width: '52%' }}>
          <CoverageBar label="EN" count={m().count} percent={percent()} />
          <For each={extraMarkLangs()}>
            {(item) => (
              <CoverageBar
                label={LANG_META[item.lang].short}
                count={item.count}
                percent={props.total > 0 ? (item.count / props.total) * 100 : 0}
                color={LANG_META[item.lang].color}
              />
            )}
          </For>
        </td>
      </tr>
      <Show when={open()}>
        <tr style={{ background: 'var(--bg)' }}>
          <td colspan={2} style={{ padding: '0.2rem 0.5rem 0.7rem 1.7rem' }}>
            <Show when={deps().length > 0}>
              <div style={{ 'font-size': '0.75rem', color: '#7c3aed', 'margin-bottom': '0.35rem' }}>
                {t('usage.tree.dependsOn')}:{' '}
                {deps()
                  .map((d) => props.labelOf(d))
                  .join(' · ')}
              </div>
            </Show>
            <Show when={srcDeps().length > 0}>
              <div style={{ 'font-size': '0.75rem', color: '#1d4ed8', 'margin-bottom': '0.35rem' }}>
                {t('usage.tree.dependsOnSources')}:{' '}
                {srcDeps()
                  .map((s) => sourceDepLabel(s))
                  .join(' · ')}
              </div>
            </Show>
            <Show
              when={enr().length > 0}
              fallback={
                <p style={{ color: 'var(--muted)', 'font-size': '0.8rem' }}>
                  {t('usage.tree.noEnrich')}
                </p>
              }
            >
              <table style={tableStyle}>
                <thead>
                  <tr
                    style={{
                      'text-align': 'left',
                      'border-bottom': '1px solid var(--line)',
                      color: 'var(--muted)',
                      'font-size': '0.78rem',
                    }}
                  >
                    <th style={thStyle}>{t('usage.col.enrichment')}</th>
                    <For each={enrLangs()}>
                      {(l) => (
                        <th style={{ ...thStyle, 'text-align': 'right' }}>{LANG_META[l].short}</th>
                      )}
                    </For>
                    <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.stale')}</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={enr()}>
                    {(e) => (
                      <tr style={{ 'border-bottom': '1px solid var(--line)' }}>
                        <td style={{ padding: '0.35rem 0.5rem' }}>
                          {e.label}
                          <Show when={e.scope === 'global'}>
                            <GlobeBadge />
                          </Show>
                        </td>
                        <For each={enrLangs()}>
                          {(l) => {
                            const n = () =>
                              e.langCounts?.[l] ?? langCount(e.versions, e.cache_version, l);
                            return (
                              <td
                                style={{
                                  ...num,
                                  color:
                                    l === 'en'
                                      ? undefined
                                      : n() > 0
                                        ? LANG_META[l].color
                                        : 'var(--muted)',
                                }}
                              >
                                {l === 'en' || n() > 0 ? fmtInt(n()) : '—'}
                              </td>
                            );
                          }}
                        </For>
                        <td style={{ ...num, color: e.staleCount ? '#b58100' : 'var(--muted)' }}>
                          {e.staleCount ? fmtInt(e.staleCount) : '—'}
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </Show>
          </td>
        </tr>
      </Show>
    </>
  );
}

export function NotesSection(props: {
  stats: CacheStats;
  title?: string;
  hint?: string;
}): JSX.Element {
  const total = () => props.stats.total;
  const marks = () => [...props.stats.marks].sort((a, b) => a.label.localeCompare(b.label));
  const enrichments = () => props.stats.enrichments;
  const labelOf = (id: string): string => props.stats.marks.find((m) => m.id === id)?.label ?? id;
  return (
    <>
      <SectionHeading
        title={props.title ?? t('usage.anchors.title')}
        hint={props.hint ?? t('usage.tree.hint')}
      />
      <Show
        when={marks().length > 0}
        fallback={<p style={{ color: 'var(--muted)' }}>{t('usage.anchors.empty')}</p>}
      >
        <table style={tableStyle}>
          <thead>
            <tr
              style={{
                'text-align': 'left',
                'border-bottom': '1px solid var(--line)',
                color: 'var(--muted)',
              }}
            >
              <th style={thStyle}>{t('usage.col.anchor')}</th>
              <th style={thStyle}>{t('usage.col.coverage')}</th>
            </tr>
          </thead>
          <tbody>
            <For each={marks()}>
              {(mk) => (
                <MarkTreeRow
                  mark={mk}
                  total={total()}
                  enrichments={enrichments()}
                  labelOf={labelOf}
                />
              )}
            </For>
          </tbody>
        </table>
      </Show>
    </>
  );
}

// ---- Entities we have seen but hold no record for (shown on the Data page) -------------------------------------------
export function EntityGapsSection(props: {
  rabbis: UnknownSummary<UnknownRabbi>;
  places: UnknownSummary<ObservedPlace>;
  concepts: UnknownSummary<ObservedConcept>;
}): JSX.Element {
  const combinedTotal = () => props.rabbis.total + props.places.total + props.concepts.total;
  return (
    <>
      <p style={{ 'font-size': '0.82rem', color: 'var(--fg)', margin: '0 0 0.7rem' }}>
        {t('usage.backlog.combined', { count: fmtInt(combinedTotal()) })}
      </p>
      <Collapsible
        id="backlog.rabbis"
        title={t('usage.backlog.rabbis.title')}
        sub={t('usage.backlog.distinct', { count: fmtInt(props.rabbis.total) })}
      >
        <Show
          when={props.rabbis.sample.length > 0}
          fallback={
            <p style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>
              {t('usage.backlog.rabbis.empty')}
            </p>
          }
        >
          <table style={tableStyle}>
            <thead>
              <tr
                style={{
                  'text-align': 'left',
                  'border-bottom': '1px solid var(--line)',
                  color: 'var(--muted)',
                }}
              >
                <th style={thStyle}>{t('usage.col.name')}</th>
                <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.seen')}</th>
                <th style={thStyle}>{t('usage.col.dafim')}</th>
              </tr>
            </thead>
            <tbody>
              <For each={props.rabbis.sample}>
                {(u) => (
                  <tr style={{ 'border-bottom': '1px solid var(--line)' }}>
                    <td style={{ padding: '0.35rem 0.5rem' }}>
                      {u.nameHe || u.name}
                      <Show when={u.nameHe && u.name}>
                        <span
                          style={{
                            color: 'var(--muted)',
                            'font-size': '0.75rem',
                            'margin-left': '0.4rem',
                          }}
                        >
                          {u.name}
                        </span>
                      </Show>
                    </td>
                    <td
                      style={{
                        padding: '0.35rem 0.5rem',
                        'text-align': 'right',
                        'font-variant-numeric': 'tabular-nums',
                      }}
                    >
                      {u.count}
                    </td>
                    <td
                      style={{
                        padding: '0.35rem 0.5rem',
                        'font-size': '0.75rem',
                        color: 'var(--muted)',
                      }}
                    >
                      {u.dafs.slice(0, 3).join(', ')}
                      {u.dafs.length > 3 ? '…' : ''}
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </Show>
      </Collapsible>

      <Collapsible
        id="backlog.places"
        title={t('usage.backlog.places.title')}
        sub={t('usage.backlog.places.distinct', { count: fmtInt(props.places.total) })}
      >
        <Show
          when={props.places.sample.length > 0}
          fallback={
            <p style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>
              {t('usage.backlog.places.empty')}
            </p>
          }
        >
          <table style={tableStyle}>
            <thead>
              <tr
                style={{
                  'text-align': 'left',
                  'border-bottom': '1px solid var(--line)',
                  color: 'var(--muted)',
                }}
              >
                <th style={thStyle}>{t('usage.col.place')}</th>
                <th style={thStyle}>{t('usage.col.kind')}</th>
                <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.seen')}</th>
              </tr>
            </thead>
            <tbody>
              <For each={props.places.sample}>
                {(p) => (
                  <tr style={{ 'border-bottom': '1px solid var(--line)' }}>
                    <td style={{ padding: '0.35rem 0.5rem' }}>
                      {p.nameHe || p.name}
                      <Show when={p.nameHe && p.name}>
                        <span
                          style={{
                            color: 'var(--muted)',
                            'font-size': '0.75rem',
                            'margin-left': '0.4rem',
                          }}
                        >
                          {p.name}
                        </span>
                      </Show>
                    </td>
                    <td
                      style={{
                        padding: '0.35rem 0.5rem',
                        'font-size': '0.78rem',
                        color: 'var(--muted)',
                      }}
                    >
                      {p.kind ?? '—'}
                      {p.region ? ` · ${p.region}` : ''}
                    </td>
                    <td
                      style={{
                        padding: '0.35rem 0.5rem',
                        'text-align': 'right',
                        'font-variant-numeric': 'tabular-nums',
                      }}
                    >
                      {p.count}
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </Show>
      </Collapsible>

      <Collapsible
        id="backlog.concepts"
        title={t('usage.backlog.concepts.title')}
        sub={t('usage.backlog.concepts.distinct', { count: fmtInt(props.concepts.total) })}
      >
        <Show
          when={props.concepts.sample.length > 0}
          fallback={
            <p style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>
              {t('usage.backlog.concepts.empty')}
            </p>
          }
        >
          <table style={tableStyle}>
            <thead>
              <tr
                style={{
                  'text-align': 'left',
                  'border-bottom': '1px solid var(--line)',
                  color: 'var(--muted)',
                }}
              >
                <th style={thStyle}>{t('usage.col.term')}</th>
                <th style={thStyle}>{t('usage.col.category')}</th>
                <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.seen')}</th>
              </tr>
            </thead>
            <tbody>
              <For each={props.concepts.sample}>
                {(c) => (
                  <tr style={{ 'border-bottom': '1px solid var(--line)' }}>
                    <td style={{ padding: '0.35rem 0.5rem' }}>
                      {c.termHe || c.term}
                      <Show when={c.termHe && c.term}>
                        <span
                          style={{
                            color: 'var(--muted)',
                            'font-size': '0.75rem',
                            'margin-left': '0.4rem',
                          }}
                        >
                          {c.term}
                        </span>
                      </Show>
                    </td>
                    <td
                      style={{
                        padding: '0.35rem 0.5rem',
                        'font-size': '0.78rem',
                        color: 'var(--muted)',
                      }}
                    >
                      {c.category ?? '—'}
                    </td>
                    <td
                      style={{
                        padding: '0.35rem 0.5rem',
                        'text-align': 'right',
                        'font-variant-numeric': 'tabular-nums',
                      }}
                    >
                      {c.count}
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </Show>
      </Collapsible>
    </>
  );
}

// ---- Cost ----------------------------------------------------------------
function StatCard(props: {
  label: string;
  value: string;
  sub?: string;
  color?: string;
}): JSX.Element {
  return (
    <div class="usage-stat">
      <SharedStatCard
        label={props.label}
        value={<span style={{ color: props.color ?? 'var(--fg)' }}>{props.value}</span>}
        detail={props.sub}
      />
    </div>
  );
}

// ---- Activity (CF zone analytics) ----------------------------------------
function ActivitySection(props: { activity: ZoneActivity }): JSX.Element {
  const a = () => props.activity;
  const totals = () => a().totals;
  const byDay = () => a().byDay ?? [];
  const maxDay = () => Math.max(1, ...byDay().map((d) => d.requests));
  const byCountry = () => a().byCountry ?? [];
  return (
    <Show
      when={a().ok}
      fallback={
        <p
          style={{
            color: a().configured ? '#c33' : 'var(--muted)',
            'font-size': '0.82rem',
            background: 'var(--bg)',
            padding: '0.5rem 0.7rem',
            'border-radius': '4px',
            border: '1px solid var(--line)',
          }}
        >
          <Show
            when={!a().configured}
            fallback={t('usage.activity.queryFailed', { error: a().error ?? '' })}
          >
            {t('usage.activity.notConfigured.before')}
            <code>wrangler secret put CF_ZONE_ANALYTICS_TOKEN</code>
            {t('usage.activity.notConfigured.after', { error: a().error ?? '' })}
          </Show>
        </p>
      }
    >
      {/* Lead with visitors (the human signal); requests + avg-per-visitor are
          the secondary detail in the sub-line. */}
      <div
        style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.8rem' }}
      >
        <For
          each={[
            {
              label: t('usage.activity.today'),
              w: totals()?.day,
              color: undefined as string | undefined,
            },
            { label: t('usage.activity.week'), w: totals()?.week, color: undefined },
            { label: t('usage.activity.month'), w: totals()?.month, color: 'var(--accent)' },
          ]}
        >
          {(card) => {
            const reqs = card.w?.requests ?? 0;
            const vis = card.w?.visits ?? 0;
            const avg = vis > 0 ? reqs / vis : 0;
            return (
              <StatCard
                label={card.label}
                value={fmtInt(vis)}
                color={card.color}
                sub={t('usage.activity.reqPerVisitor', {
                  requests: fmtInt(reqs),
                  avg: avg.toFixed(1),
                })}
              />
            );
          }}
        </For>
      </div>

      <Show when={byDay().length > 0}>
        <div style={{ 'margin-bottom': '0.9rem' }}>
          <div
            style={{
              'font-size': '0.75rem',
              color: 'var(--muted)',
              'text-transform': 'uppercase',
              'letter-spacing': '0.04em',
              'margin-bottom': '0.3rem',
            }}
          >
            {t('usage.activity.trend')}
          </div>
          <div style={{ display: 'flex', 'align-items': 'flex-end', gap: '2px', height: '60px' }}>
            <For each={byDay()}>
              {(d) => (
                <div
                  title={`${d.date}: ${fmtInt(d.requests)}`}
                  style={{
                    flex: '1 1 0',
                    background: 'var(--accent)',
                    'border-radius': '2px 2px 0 0',
                    height: `${Math.max(2, (d.requests / maxDay()) * 100)}%`,
                    'min-width': '3px',
                  }}
                />
              )}
            </For>
          </div>
        </div>
      </Show>

      <Show when={byCountry().length > 0}>
        <div
          style={{
            'font-size': '0.75rem',
            color: 'var(--muted)',
            'text-transform': 'uppercase',
            'letter-spacing': '0.04em',
            'margin-bottom': '0.4rem',
          }}
        >
          {t('usage.activity.fromWhere')}
          <span
            style={{ 'text-transform': 'none', 'letter-spacing': 'normal', color: 'var(--muted)' }}
          >
            {'  ·  '}
            {t('usage.activity.countryCount', { count: fmtInt(byCountry().length) })}
          </span>
        </div>
        <WorldBubbleMap
          data={byCountry().map((c) => ({ code: c.country, requests: c.requests }))}
          lang={lang() === 'he' ? 'he' : 'en'}
        />
      </Show>
    </Show>
  );
}

// ---- Cost: charts + headline --------------------------------------------

// Short axis-label date ("Jul 20") from a YYYY-MM-DD key.
function fmtDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// Distinct amudim warmed on a day: the measured count when present, else an
// estimate from the busiest mark (a mark fires ~once per amud). `measured`
// flags which so the cost/daf chart can mark where the line stops estimating.
function dafDenomForDay(day: DailySeries): { n: number; measured: boolean } {
  if (typeof day.dafsWarmed === 'number') return { n: day.dafsWarmed, measured: true };
  let mx = 0;
  for (const b of Object.values(day.byMark ?? {})) mx = Math.max(mx, b.calls);
  return { n: mx, measured: false };
}

interface DafCostPoint {
  date: string;
  cost: number;
  amudim: number;
  perDaf: number;
  measured: boolean;
}
// Per-day cost-per-daf, dropping days with no attributable warming (so the line
// isn't dragged to infinity / zero by idle days).
function buildDafCostSeries(series: DailySeries[]): DafCostPoint[] {
  const out: DafCostPoint[] = [];
  for (const d of series) {
    const { n, measured } = dafDenomForDay(d);
    if (n <= 0 || d.costUsd <= 0) continue;
    out.push({ date: d.date, cost: d.costUsd, amudim: n, perDaf: d.costUsd / n, measured });
  }
  return out;
}

// Rolling window (last `days`) blended cost-per-daf: total window spend over
// total window amudim (measured where known, estimated otherwise).
function rollingCostPerDaf(series: DailySeries[], days: number): number | null {
  const w = series.slice(-days);
  let cost = 0;
  let amudim = 0;
  for (const d of w) {
    const { n } = dafDenomForDay(d);
    if (n <= 0 || d.costUsd <= 0) continue;
    cost += d.costUsd;
    amudim += n;
  }
  return amudim > 0 ? cost / amudim : null;
}

type ChartRange = '30' | '90' | 'all';
// Keep only the trailing `days` days of a daily series (labels are YYYY-MM-DD,
// so string comparison is chronological). Anchored to the newest point rather
// than today, so a series that stopped updating still shows its own tail.
function clipRecent(points: LinePoint[], days: number): LinePoint[] {
  const last = points[points.length - 1];
  if (!last) return points;
  const end = new Date(`${last.label}T00:00:00Z`);
  if (Number.isNaN(end.getTime())) return points;
  end.setUTCDate(end.getUTCDate() - (days - 1));
  const cutoff = end.toISOString().slice(0, 10);
  return points.filter((p) => p.label >= cutoff);
}
// A compact SVG line chart with a light area fill, a couple of gridlines, an
// optional estimated-prefix (dashed) / measured-suffix (solid) split, and a
// hover readout. Scales uniformly to the container width (viewBox + meet), so
// markers stay circular.
// Small pill group selecting how far back the time charts look.
function RangeToggle(props: { value: ChartRange; onChange: (r: ChartRange) => void }): JSX.Element {
  const opts: ChartRange[] = ['30', '90', 'all'];
  return (
    <div
      style={{
        display: 'inline-flex',
        gap: '2px',
        background: 'var(--surface-sunk)',
        border: '1px solid var(--line)',
        'border-radius': '6px',
        padding: '2px',
      }}
    >
      <For each={opts}>
        {(o) => (
          <Button type="button" active={props.value === o} onClick={() => props.onChange(o)}>
            {t(`usage.chart.range.${o}`)}
          </Button>
        )}
      </For>
    </div>
  );
}

// Categorical palette for the per-producer stacked bar (distinct, colour-blind
// friendly-ish, muted enough to read as a set).
const PRODUCER_PALETTE = [
  '#8a2a2b',
  '#b3541e',
  '#c99a2e',
  '#5a7d4f',
  '#2f6f7a',
  '#4f46e5',
  '#9333ea',
  '#db2777',
  '#65a30d',
  '#0891b2',
  '#a04030',
  '#6b7280',
];

function ByLangSpendSection(props: {
  rows: NonNullable<LedgerSummary['byLang']>;
  id?: string;
}): JSX.Element {
  type Row = { code: string; name: string; calls: number; cost: number; color: string };
  const rows = createMemo<Row[]>(() =>
    props.rows
      .map((r) => ({
        code: r.lang,
        name: langDisplayName(r.lang),
        calls: r.attempts,
        cost: r.billedNanos / 1e9,
        color: LANG_META[r.lang as ContentLang]?.color ?? '#64748b',
      }))
      .filter((r) => r.cost > 0 || r.calls > 0)
      .sort((x, y) => y.cost - x.cost || y.calls - x.calls),
  );
  const total = () => rows().reduce((sum, r) => sum + r.cost, 0);
  const maxCost = () => Math.max(...rows().map((r) => r.cost), 1e-9);
  const cols: Column<Row>[] = [
    {
      key: 'lang',
      header: t('usage.col.language'),
      sortValue: (r) => r.name,
      cell: (r) => (
        <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '0.45rem' }}>
          <span
            style={{
              width: '8px',
              height: '8px',
              'border-radius': '2px',
              background: r.color,
              display: 'inline-block',
            }}
          />
          {r.name}
        </span>
      ),
    },
    {
      key: 'calls',
      header: t('usage.col.calls'),
      align: 'right',
      muted: true,
      sortValue: (r) => r.calls,
      cell: (r) => fmtInt(r.calls),
    },
    {
      key: 'cost',
      header: t('usage.col.cost'),
      align: 'right',
      width: '11rem',
      sortValue: (r) => r.cost,
      cell: (r) => <Meter value={r.cost} max={maxCost()} text={fmtUsd(r.cost)} />,
    },
  ];

  return (
    <Collapsible
      id={props.id ?? 'byLang'}
      title={t('usage.byLang.title')}
      sub={t('usage.byLang.sub30', { count: fmtInt(rows().length) })}
    >
      <Show
        when={rows().length > 0}
        fallback={
          <p style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>{t('usage.byDaf.empty')}</p>
        }
      >
        <Show when={total() > 0}>
          <div
            style={{
              display: 'flex',
              height: '20px',
              'border-radius': '5px',
              overflow: 'hidden',
              background: 'var(--line)',
              'margin-bottom': '0.5rem',
            }}
          >
            <For each={rows()}>
              {(r) => {
                const pct = () => (r.cost / Math.max(total(), 1e-9)) * 100;
                return (
                  <Show when={pct() > 0}>
                    <div
                      title={`${r.name}: ${fmtUsd(r.cost)} (${pct().toFixed(1)}%)`}
                      style={{ width: `${pct()}%`, background: r.color }}
                    />
                  </Show>
                );
              }}
            </For>
          </div>
        </Show>
        <DataTable columns={cols} rows={rows()} initialSort={{ key: 'cost', dir: 'desc' }} />
      </Show>
    </Collapsible>
  );
}

function LanguagesUsedSection(props: {
  site: StudyApp;
  studyLangs: StudyLangCount[] | null | undefined;
  surfaceLangs: SurfaceLangRow[] | undefined;
}): JSX.Element {
  type Row = {
    code: string;
    name: string;
    color: string;
    opens: number;
    actions: number;
    apiHits: number;
  };
  const rows = createMemo<Row[]>(() => {
    const map = new Map<string, Row>();
    const ensure = (code: string): Row => {
      let r = map.get(code);
      if (!r) {
        r = {
          code,
          name: langDisplayName(code),
          color: LANG_META[code as ContentLang]?.color ?? '#64748b',
          opens: 0,
          actions: 0,
          apiHits: 0,
        };
        map.set(code, r);
      }
      return r;
    };
    for (const row of props.studyLangs ?? []) {
      if (row.app !== props.site) continue;
      const target = ensure(row.lang);
      target.opens += row.opens;
      target.actions += row.actions;
    }
    for (const row of props.surfaceLangs ?? []) {
      const target = ensure(row.lang);
      target.apiHits += row.total;
    }
    return [...map.values()]
      .filter((r) => r.opens > 0 || r.actions > 0 || r.apiHits > 0)
      .sort((a, b) => b.actions - a.actions || b.opens - a.opens || b.apiHits - a.apiHits);
  });
  const maxActions = () => Math.max(...rows().map((r) => r.actions), 1);
  const cols: Column<Row>[] = [
    {
      key: 'lang',
      header: t('usage.col.language'),
      sortValue: (r) => r.name,
      cell: (r) => (
        <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '0.45rem' }}>
          <span
            style={{
              width: '8px',
              height: '8px',
              'border-radius': '2px',
              background: r.color,
              display: 'inline-block',
            }}
          />
          {r.name}
        </span>
      ),
    },
    {
      key: 'opens',
      header: t('usage.studyLangs.opens'),
      align: 'right',
      sortValue: (r) => r.opens,
      cell: (r) => fmtInt(r.opens),
    },
    {
      key: 'actions',
      header: t('usage.studyLangs.actions'),
      align: 'right',
      width: '10rem',
      sortValue: (r) => r.actions,
      cell: (r) => <Meter value={r.actions} max={maxActions()} text={fmtInt(r.actions)} />,
    },
    {
      key: 'apiHits',
      header: t('usage.studyLangs.apiHits'),
      align: 'right',
      muted: true,
      sortValue: (r) => r.apiHits,
      cell: (r) => (r.apiHits > 0 ? fmtInt(r.apiHits) : '—'),
    },
  ];

  return (
    <section style={{ 'margin-top': '1.25rem' }}>
      <SectionHeading title={t('usage.studyLangs.title')} />
      <p style={{ color: 'var(--muted)', 'font-size': '0.82rem', margin: '0 0 0.6rem' }}>
        {t('usage.studyLangs.sub')}
      </p>
      <Show
        when={rows().length > 0}
        fallback={
          <p style={{ color: 'var(--muted)', 'font-size': '0.84rem' }}>
            {t('usage.studyLangs.empty')}
          </p>
        }
      >
        <DataTable columns={cols} rows={rows()} initialSort={{ key: 'actions', dir: 'desc' }} />
      </Show>
    </section>
  );
}

// Spend by producer over the same 30 days as the headline, so the rows add up
// to it: a stacked share bar (top producers + an "other" remainder) over the
// full table. Both sites use it.
function ByProducerSection(props: {
  rows: LedgerSummary['byProducer'];
  /** Keeps a second site's open/closed choice apart from the first's. */
  id?: string;
}): JSX.Element {
  type Row = { name: string; calls: number; cost: number };
  const rows = createMemo<Row[]>(() =>
    props.rows
      .map((r) => ({ name: r.producer, calls: r.attempts, cost: r.billedNanos / 1e9 }))
      .filter((r) => r.cost > 0 || r.calls > 0)
      .sort((x, y) => y.cost - x.cost || y.calls - x.calls),
  );
  const total = () => rows().reduce((sum, r) => sum + r.cost, 0);
  const maxCost = () => Math.max(...rows().map((r) => r.cost), 1e-9);
  const TOP = 12;
  const segments = createMemo(() => {
    const rs = rows();
    const top = rs.slice(0, TOP).map((r, i) => ({
      id: r.name,
      cost: r.cost,
      color: PRODUCER_PALETTE[i % PRODUCER_PALETTE.length],
    }));
    const rest = rs.slice(TOP).reduce((sum, r) => sum + r.cost, 0);
    if (rest > 0) top.push({ id: t('usage.byProducer.other'), cost: rest, color: '#cbd5e1' });
    return top;
  });
  const cols: Column<Row>[] = [
    {
      key: 'id',
      header: t('usage.shas.col.producer'),
      mono: true,
      sortValue: (r) => r.name,
      cell: (r) => r.name,
    },
    {
      key: 'calls',
      header: t('usage.col.calls'),
      align: 'right',
      muted: true,
      sortValue: (r) => r.calls,
      cell: (r) => fmtInt(r.calls),
    },
    {
      key: 'cost',
      header: t('usage.col.cost'),
      align: 'right',
      width: '11rem',
      sortValue: (r) => r.cost,
      cell: (r) => <Meter value={r.cost} max={maxCost()} text={fmtUsd(r.cost)} />,
    },
  ];

  return (
    <Collapsible
      id={props.id ?? 'byProducer'}
      title={t('usage.byProducer.title')}
      sub={t('usage.byProducer.sub30', { count: fmtInt(rows().length) })}
    >
      <Show
        when={total() > 0}
        fallback={
          <p style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>{t('usage.byDaf.empty')}</p>
        }
      >
        {/* Stacked share bar */}
        <div
          style={{
            display: 'flex',
            height: '22px',
            'border-radius': '5px',
            overflow: 'hidden',
            border: '1px solid var(--line)',
            'margin-bottom': '0.5rem',
          }}
        >
          <For each={segments()}>
            {(seg) => (
              <div
                title={`${seg.id} — ${fmtUsd(seg.cost)} (${((seg.cost / total()) * 100).toFixed(1)}%)`}
                style={{
                  width: `${(seg.cost / total()) * 100}%`,
                  background: seg.color,
                  'min-width': seg.cost > 0 ? '2px' : '0',
                }}
              />
            )}
          </For>
        </div>
        {/* Legend */}
        <div
          style={{
            display: 'flex',
            'flex-wrap': 'wrap',
            gap: '0.3rem 0.9rem',
            'margin-bottom': '0.7rem',
            'font-size': '0.74rem',
            color: 'var(--muted)',
          }}
        >
          <For each={segments()}>
            {(seg) => (
              <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '0.3rem' }}>
                <span
                  style={{
                    width: '9px',
                    height: '9px',
                    'border-radius': '2px',
                    background: seg.color,
                    'flex-shrink': 0,
                  }}
                />
                <span style={{ 'font-family': 'monospace' }}>{seg.id}</span>
                <span style={{ color: 'var(--muted)' }}>
                  {((seg.cost / total()) * 100).toFixed(0)}%
                </span>
              </span>
            )}
          </For>
        </div>
        <DataTable
          columns={cols}
          rows={rows()}
          initialSort={{ key: 'cost', dir: 'desc' }}
          maxRows={20}
        />
      </Show>
    </Collapsible>
  );
}

// Columns for the per-producer cost table (shared shape: [id, UsageBucket]).
function producerCols(
  maxCost: () => number,
  nameHeader = t('usage.shas.col.producer'),
): Column<[string, UsageBucket]>[] {
  return [
    {
      key: 'id',
      header: nameHeader,
      mono: true,
      sortValue: ([id]) => id,
      cell: ([id]) => id,
    },
    {
      key: 'calls',
      header: t('usage.col.calls'),
      align: 'right',
      muted: true,
      sortValue: ([, b]) => b.calls,
      cell: ([, b]) => fmtInt(b.calls),
    },
    {
      key: 'tokens',
      header: t('usage.col.tokens'),
      align: 'right',
      muted: true,
      sortValue: ([, b]) => b.tokensIn + b.tokensOut,
      cell: ([, b]) => fmtTokens(b.tokensIn + b.tokensOut),
    },
    {
      key: 'cost',
      header: t('usage.col.cost'),
      align: 'right',
      width: '11rem',
      sortValue: ([, b]) => b.costUsd,
      cell: ([, b]) =>
        b.pricedCalls ? (
          <Meter value={b.costUsd} max={maxCost()} text={fmtUsd(b.costUsd)} />
        ) : (
          <span style={{ color: 'var(--muted)' }}>{t('usage.unpriced')}</span>
        ),
    },
  ];
}

// The first Cost card on both sites: what the calls to the AI model cost over
// the last 30 days, from the record both sites keep of each call's charge. The
// same card, the same meaning and the same source on Talmud and on Tanach.
function SpentCard(props: { ledger: Section<LedgerSummary> }): JSX.Element {
  const data = () => props.ledger.value();
  const value = () => {
    const d = data();
    if (d) return fmtUsd(d.totals.billedNanos / 1e9);
    return props.ledger.error() ? '—' : '…';
  };
  const sub = () => {
    const d = data();
    if (!d) return props.ledger.error() ? t('usage.ledger.unavailable') : undefined;
    const range = `${fmtDay(d.from)} – ${fmtDay(d.through)}`;
    // A saved copy from an earlier visit shows when the read fails. Say so,
    // or an old figure would pass for today's.
    return props.ledger.error() ? `${range} · ${t('usage.cost.notRefreshed')}` : range;
  };
  return <StatCard label={t('usage.cost.spent')} value={value()} color="#2a8a42" sub={sub()} />;
}

// The redesigned Cost tab: one authoritative total + a remaining-to-finish
// estimate, two time-series charts (spend, and cost-per-daf), then the
// per-producer and (below, via ByDafCostTable) per-daf breakdowns, and the full
// billing detail tucked into a collapsible.
function CostSection(props: {
  cost: CostSectionData;
  stats: CacheStats | undefined;
  ledger: Section<LedgerSummary>;
}): JSX.Element {
  const self = () => props.cost.selfTracked;
  const aigw = () => props.cost.aiGateway;
  const ledger = () => props.ledger.value();
  const series = () => self()?.series ?? [];

  // Prefer authoritative D1 billed daily rows when present; fall back to the
  // older KV rollup only when the ledger has not loaded or lacks daily pages.
  const ledgerDailySeries = createMemo((): DailySeries[] => {
    const byDay = ledger()?.byDay;
    if (!byDay || byDay.length === 0) return [];
    const selfByDate = new Map(series().map((d) => [d.date, d]));
    return byDay.map((d) => {
      const legacy = selfByDate.get(d.day);
      return {
        date: d.day,
        calls: d.attempts,
        tokensIn: legacy?.tokensIn ?? 0,
        tokensOut: legacy?.tokensOut ?? 0,
        costUsd: d.billedNanos / 1e9,
        pricedCalls: legacy?.pricedCalls ?? d.attempts,
        unpricedCalls: legacy?.unpricedCalls ?? 0,
        errors: legacy?.errors ?? 0,
        cacheHits: legacy?.cacheHits ?? 0,
        dafsWarmed: typeof d.pages === 'number' ? d.pages : legacy?.dafsWarmed,
        byMark: legacy?.byMark,
      };
    });
  });

  // Merge D1's recent billed days over any earlier self-tracked history so the
  // 90d / All range toggle keeps older days while recent days show exact billed
  // spend rather than the lossy KV counter.
  const chartSeries = createMemo((): DailySeries[] => {
    const led = ledgerDailySeries();
    if (led.length === 0) return series();
    const firstLedgerDay = led[0].date;
    const older = series().filter((d) => d.date < firstLedgerDay);
    return [...older, ...led];
  });

  // Rolling 30-day cost per daf (the recent unit rate).
  const perDaf30 = () => rollingCostPerDaf(chartSeries(), 30);

  // Cost to FINISH shas at full depth. Uses the per-producer projection (not
  // "busiest-mark coverage"): every daf already has its anchor marks (~100%),
  // but the deep enrichments — essays, syntheses — are far from complete, so
  // "warmed" is really the fraction of the full-depth generation cost incurred,
  // NOT the fraction of dapim that have anchors. This is exactly what
  // estimateShasCost was written to capture (see src/lib/shasCost.ts).
  const shasEst = createMemo(() => {
    const s = self();
    const l = ledger();
    const st = props.stats;
    if (!st) return null;
    const hasLedger = (l?.totals.billedNanos ?? 0) > 0;
    const hasSelf = (s?.totals.costUsd ?? 0) > 0;
    if (!hasLedger && !hasSelf) return null;
    const { byMark, byEnrichment } = mergeLedgerCostBuckets({
      ledgerProducers: l?.byProducer,
      fallbackByMark: s?.byMark,
      fallbackByEnrichment: s?.byEnrichment,
      marks: st.marks,
      enrichments: st.enrichments,
    });
    const est = estimateShasCost({
      amudim: st.total,
      byMark,
      byEnrichment,
      marks: st.marks,
      enrichments: st.enrichments,
      gatewayByModel: aigw().byModel,
    });
    return est.available ? est : null;
  });
  const ready = () => shasEst() != null;
  const remainingUsd = () => shasEst()?.grossed.remainingUsd ?? null;
  const fullShasUsd = () => shasEst()?.grossed.fullShasUsd ?? null;
  // Full-depth completion by estimated generation cost (incurred / full).
  const pctComplete = () => {
    const e = shasEst();
    if (!e || e.grossed.fullShasUsd <= 0) return null;
    return Math.round((e.grossed.incurredUsd / e.grossed.fullShasUsd) * 100);
  };

  // Chart series. Default to the recent window: early one-off spikes (bulk
  // warming runs) otherwise pin the y-axis and flatten the recent data.
  const [chartRange, setChartRange] = createSignal<ChartRange>('30');
  const clip = (pts: LinePoint[]): LinePoint[] => {
    const r = chartRange();
    // A window with too few points falls through to the chart's own
    // "not enough data" fallback rather than silently widening the range.
    return r === 'all' ? pts : clipRecent(pts, Number(r));
  };
  const spendPoints = (): LinePoint[] =>
    chartSeries()
      .filter((d) => d.costUsd > 0)
      .map((d) => ({ label: d.date, value: d.costUsd }));
  const dafCostPoints = (): LinePoint[] =>
    buildDafCostSeries(chartSeries()).map((p) => ({
      label: p.date,
      value: p.perDaf,
      estimated: !p.measured,
    }));
  // Only offer the toggle when there is history beyond the smallest window.
  const rangeUseful = (): boolean =>
    clipRecent(spendPoints(), 30).length < spendPoints().length ||
    clipRecent(dafCostPoints(), 30).length < dafCostPoints().length;

  return (
    <>
      {/* Headline */}
      <div
        style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.8rem' }}
      >
        <SpentCard ledger={props.ledger} />
        <StatCard
          label={t('usage.cost.remaining')}
          value={remainingUsd() != null ? fmtUsd(remainingUsd()) : '—'}
          color="#b3541e"
          sub={
            ready()
              ? t('usage.cost.remaining.sub', { full: fmtUsd(fullShasUsd()) })
              : t('usage.cost.remaining.pending')
          }
        />
        <StatCard
          label={t('usage.cost.perDaf30')}
          value={perDaf30() != null ? fmtUsd(perDaf30()) : '—'}
          sub={t('usage.cost.perDaf30.sub')}
        />
        <StatCard
          label={t('usage.cost.warmed')}
          value={pctComplete() != null ? `${pctComplete()}%` : '—'}
          color="var(--accent)"
          sub={ready() ? t('usage.cost.warmed.sub') : t('usage.cost.warmed.pending')}
        />
      </div>
      <Show when={props.ledger.value()}>{(ledger) => <LedgerFacts ledger={ledger()} />}</Show>

      {/* Charts */}
      <Show when={rangeUseful()}>
        <div style={{ display: 'flex', 'justify-content': 'flex-end', 'margin-bottom': '0.3rem' }}>
          <RangeToggle value={chartRange()} onChange={setChartRange} />
        </div>
      </Show>
      <div style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '1rem' }}>
        <ChartCard title={t('usage.chart.spend.title')} sub={t('usage.chart.spend.sub')}>
          <LineChart points={clip(spendPoints())} color="#2a8a42" fmtValue={fmtUsd} />
        </ChartCard>
        <ChartCard title={t('usage.chart.perDaf.title')} sub={t('usage.chart.perDaf.sub')}>
          <LineChart points={clip(dafCostPoints())} color="#b3541e" fmtValue={fmtUsd} />
        </ChartCard>
      </div>

      {/* Per-producer and per-language breakdowns (collapsed) */}
      <Show when={props.ledger.value()}>
        {(ledger) => (
          <>
            <ByProducerSection rows={ledger().byProducer} />
            <Show when={(ledger().byLang?.length ?? 0) > 0}>
              <ByLangSpendSection id="talmud.byLang" rows={ledger().byLang!} />
            </Show>
          </>
        )}
      </Show>

      {/* Per-daf table is rendered by ByDafCostTable (below CostSection). */}

      {/* Full billing + projection detail (collapsed) */}
      <Collapsible
        id="cost.details"
        title={t('usage.cost.detail.title')}
        sub={t('usage.cost.detail.sub')}
      >
        <CostDetails cost={props.cost} stats={props.stats} ledger={ledger()} />
      </Collapsible>
    </>
  );
}

/** Per-model cost table shared by the OpenRouter (billed) and AI Gateway
 *  (gateway-estimated) breakdowns — both carry the same row shape. */
type ModelRow = {
  model: string;
  requests: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
};
function ModelCostTable(props: { rows: ModelRow[] }): JSX.Element {
  const maxCost = () => Math.max(...props.rows.map((m) => m.costUsd), 1e-9);
  const cols: Column<ModelRow>[] = [
    {
      key: 'model',
      header: t('usage.col.model'),
      mono: true,
      sortValue: (m) => m.model,
      cell: (m) => m.model,
    },
    {
      key: 'requests',
      header: t('usage.col.requests'),
      align: 'right',
      muted: true,
      sortValue: (m) => m.requests,
      cell: (m) => fmtInt(m.requests),
    },
    {
      key: 'tokens',
      header: t('usage.col.tokens'),
      align: 'right',
      muted: true,
      sortValue: (m) => m.tokensIn + m.tokensOut,
      cell: (m) => fmtTokens(m.tokensIn + m.tokensOut),
    },
    {
      key: 'cost',
      header: t('usage.col.cost'),
      align: 'right',
      width: '11rem',
      sortValue: (m) => m.costUsd,
      cell: (m) => <Meter value={m.costUsd} max={maxCost()} text={fmtUsd(m.costUsd)} />,
    },
  ];
  return <DataTable columns={cols} rows={props.rows} initialSort={{ key: 'cost', dir: 'desc' }} />;
}

// The full billing detail — provider-billed vs gateway-estimated vs our own
// per-window tracking, plus the per-producer shas projection. Demoted below the
// new headline + charts into a collapsible ("all over the place" is fine when
// it's tucked away for whoever wants the receipts).
function CostDetails(props: {
  cost: CostSectionData;
  stats: CacheStats | undefined;
  ledger?: LedgerSummary;
}): JSX.Element {
  const aigw = () => props.cost.aiGateway;
  const or = () => props.cost.openRouter;
  const self = () => props.cost.selfTracked;
  const avoided = () => props.cost.costAvoided;
  // Per-producer estimate of the cost to warm ALL of shas at full depth. Each
  // producer's unit cost ($/priced call) is projected across its own fire-rate
  // over every amud, so the lightly-warmed long tail is counted honestly
  // (rather than the old "divide recent spend by the most-covered mark", which
  // reported ~$0 once any mark passed 100%). See src/lib/shasCost.ts.
  const shas = () => {
    const s = self();
    const l = props.ledger;
    const st = props.stats;
    if (!st) return null;
    const hasLedger = (l?.totals.billedNanos ?? 0) > 0;
    const hasSelf = (s?.totals.costUsd ?? 0) > 0;
    if (!hasLedger && !hasSelf) return null;
    const { byMark, byEnrichment } = mergeLedgerCostBuckets({
      ledgerProducers: l?.byProducer,
      fallbackByMark: s?.byMark,
      fallbackByEnrichment: s?.byEnrichment,
      marks: st.marks,
      enrichments: st.enrichments,
    });
    const est = estimateShasCost({
      amudim: st.total,
      byMark,
      byEnrichment,
      marks: st.marks,
      enrichments: st.enrichments,
      gatewayByModel: aigw().byModel,
    });
    return est.available ? est : null;
  };

  // Our daily rollups sliced into recent windows, so "what did we spend lately"
  // is answerable next to the provider's billed total. The provider number is
  // authoritative; our tracking adds per-producer attribution and should
  // converge with it as model coverage grows.
  const sumWindow = (n: number) => {
    const series = self()?.series ?? [];
    const w = series.slice(-n);
    return w.reduce((a, d) => ({ costUsd: a.costUsd + d.costUsd, calls: a.calls + d.calls }), {
      costUsd: 0,
      calls: 0,
    });
  };
  const last7 = () => sumWindow(7);
  const last30 = () => sumWindow(30);
  return (
    <>
      {/* Total spent — authoritative, OpenRouter's own billed ledger. */}
      <h3 style={{ 'font-size': '0.8rem', color: 'var(--muted)', margin: '0.2rem 0 0.4rem' }}>
        {or()?.ok && or()?.scope === 'application-key'
          ? t('usage.cost.billed.title')
          : t('usage.cost.gatewayApprox')}{' '}
        <span style={{ color: 'var(--muted)', 'font-weight': 'normal' }}>
          {or()?.ok && or()?.scope === 'application-key'
            ? t('usage.cost.billed.sub')
            : `${aigw().windowStart ?? ''} – ${aigw().windowEnd ?? ''}`}
        </span>
      </h3>
      <Show
        when={or()?.ok && or()?.scope === 'application-key'}
        fallback={
          <>
            {/* No provisioning key (or query failed): fall back to the AI Gateway
                figure, but flag that it under-prices routed models. */}
            <Show
              when={or() && !or()?.configured}
              fallback={
                <Show when={or()?.error}>
                  <p style={{ color: '#c33', 'font-size': '0.8rem', margin: '0 0 0.4rem' }}>
                    {t('usage.or.queryFailed', { error: or()?.error ?? '' })}
                  </p>
                </Show>
              }
            >
              <p
                style={{
                  color: '#8a6d00',
                  'font-size': '0.8rem',
                  background: '#fffdf2',
                  padding: '0.5rem 0.7rem',
                  'border-radius': '4px',
                  border: '1px solid #f0e6c0',
                  margin: '0 0 0.5rem',
                }}
              >
                {t('usage.or.notConfigured.before')}
                <code>wrangler secret put OPENROUTER_PROVISIONING_KEY</code>
                {t('usage.or.notConfigured.after')}
              </p>
            </Show>
            <Show
              when={aigw().ok}
              fallback={
                <p
                  style={{
                    color: aigw().configured ? '#c33' : 'var(--muted)',
                    'font-size': '0.82rem',
                    background: 'var(--bg)',
                    padding: '0.5rem 0.7rem',
                    'border-radius': '4px',
                    border: '1px solid var(--line)',
                  }}
                >
                  <Show
                    when={!aigw().configured}
                    fallback={t('usage.aigw.queryFailed', { error: aigw().error ?? '' })}
                  >
                    {t('usage.aigw.notConfigured.before')}
                    <code>wrangler secret put CF_ANALYTICS_TOKEN</code>
                    {t('usage.aigw.notConfigured.after', { error: aigw().error ?? '' })}
                  </Show>
                </p>
              }
            >
              <div
                style={{
                  display: 'flex',
                  gap: '0.6rem',
                  'flex-wrap': 'wrap',
                  'margin-bottom': '0.3rem',
                }}
              >
                <StatCard
                  label={t('usage.stat.totalCost')}
                  value={fmtUsd(aigw().costUsd)}
                  color="#2a8a42"
                  sub={t('usage.cost.gatewayApprox')}
                />
                <StatCard label={t('usage.stat.requests')} value={fmtInt(aigw().requests ?? 0)} />
                <StatCard label={t('usage.stat.tokensIn')} value={fmtTokens(aigw().tokensIn)} />
                <StatCard label={t('usage.stat.tokensOut')} value={fmtTokens(aigw().tokensOut)} />
              </div>
              <Show when={(aigw().byModel?.length ?? 0) > 0}>
                <Collapsible
                  id="aigwByModel"
                  title={t('usage.byModel')}
                  sub={t('usage.byModel.sub', { count: fmtInt(aigw().byModel?.length ?? 0) })}
                >
                  <ModelCostTable rows={aigw().byModel ?? []} />
                </Collapsible>
              </Show>
            </Show>
          </>
        }
      >
        <div
          style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.6rem' }}
        >
          <StatCard
            label={t('usage.cost.applicationKey')}
            sub={`${or()?.windowStart} – ${or()?.windowEnd}`}
            value={fmtUsd(or()?.costUsd)}
            color="#2a8a42"
          />
          <Show when={typeof or()?.lifetimeUsd === 'number'}>
            <StatCard
              label={t('usage.stat.lifetime')}
              value={fmtUsd(or()?.lifetimeUsd)}
              sub={t('usage.cost.lifetimeSub')}
            />
          </Show>
          <StatCard label={t('usage.stat.requests')} value={fmtInt(or()?.requests ?? 0)} />
        </div>
        <Show when={(or()?.byModel?.length ?? 0) > 0}>
          <Collapsible
            id="orByModel"
            title={t('usage.byModel')}
            sub={t('usage.byModel.sub', { count: fmtInt(or()?.byModel?.length ?? 0) })}
          >
            <ModelCostTable rows={or()?.byModel ?? []} />
          </Collapsible>
        </Show>
        {/* Demoted: the gateway figure, for comparison only — it under-prices
            price-routed DeepSeek, so it reads low against the billed total above. */}
        <Show when={aigw().ok}>
          <Collapsible
            id="aigwByModel"
            title={t('usage.cost.gatewayCompare.title', { cost: fmtUsd(aigw().costUsd) })}
            sub={t('usage.cost.gatewayCompare.sub')}
          >
            <ModelCostTable rows={aigw().byModel ?? []} />
          </Collapsible>
        </Show>
      </Show>

      {/* Our own tracking — per-producer attribution, sliced into windows. */}
      <h3 style={{ 'font-size': '0.8rem', color: 'var(--muted)', margin: '1.1rem 0 0.4rem' }}>
        {t('usage.cost.tracked.title')}{' '}
        <span style={{ color: 'var(--muted)', 'font-weight': 'normal' }}>
          {self()?.fromDate
            ? t('usage.cost.tracked.subSince', { date: self()!.fromDate ?? '' })
            : t('usage.cost.tracked.sub')}
        </span>
      </h3>
      <Show
        when={self()}
        fallback={
          <p style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>
            {t('usage.selfTracked.empty')}
          </p>
        }
      >
        {(s) => (
          <>
            {/* Spend by recent window — these should track the billed total above. */}
            <div
              style={{
                display: 'flex',
                gap: '0.6rem',
                'flex-wrap': 'wrap',
                'margin-bottom': '0.6rem',
              }}
            >
              <StatCard
                label={t('usage.cost.win7')}
                value={fmtUsd(last7().costUsd)}
                color="#2a8a42"
                sub={t('usage.cost.winCalls', { count: fmtInt(last7().calls) })}
              />
              <StatCard
                label={t('usage.cost.win30')}
                value={fmtUsd(last30().costUsd)}
                color="#2a8a42"
                sub={t('usage.cost.winCalls', { count: fmtInt(last30().calls) })}
              />
              <StatCard
                label={t('usage.cost.winAll')}
                value={fmtUsd(s().totals.costUsd)}
                color="#2a8a42"
                sub={t('usage.stat.pricedCalls', { count: fmtInt(s().totals.pricedCalls) })}
              />
              <Show when={(s().totals.costInUsd ?? 0) + (s().totals.costOutUsd ?? 0) > 0}>
                <StatCard
                  label={t('usage.stat.inOut')}
                  value={`${fmtUsd(s().totals.costInUsd ?? 0)} / ${fmtUsd(s().totals.costOutUsd ?? 0)}`}
                  sub={t('usage.stat.inOut.sub')}
                />
              </Show>
              <Show when={avoided() && avoided()!.recentCalls > 0}>
                <StatCard
                  label={t('usage.stat.costAvoided')}
                  value={fmtUsd(avoided()!.recentUsd)}
                  color="var(--accent)"
                  sub={t('usage.stat.costAvoided.sub', { count: fmtInt(avoided()!.recentCalls) })}
                />
              </Show>
            </div>
            <div
              style={{
                display: 'flex',
                gap: '0.6rem',
                'flex-wrap': 'wrap',
                'margin-bottom': '0.6rem',
              }}
            >
              <StatCard
                label={t('usage.stat.llmCalls')}
                value={fmtInt(s().totals.calls)}
                sub={t('usage.stat.errored', { count: fmtInt(s().totals.errors) })}
              />
              <StatCard
                label={t('usage.stat.tokens')}
                value={fmtTokens(s().totals.tokensIn + s().totals.tokensOut)}
                sub={t('usage.stat.tokensInOut', {
                  in: fmtTokens(s().totals.tokensIn),
                  out: fmtTokens(s().totals.tokensOut),
                })}
              />
              <StatCard
                label={t('usage.stat.unpricedCalls')}
                value={fmtInt(s().totals.unpricedCalls)}
                sub={t('usage.stat.unpricedCalls.sub')}
              />
            </div>
            <p style={{ 'font-size': '0.8rem' }}>{t('usage.cost.historicalTracking')}</p>
          </>
        )}
      </Show>

      {/* Cost to warm all of shas (per-producer estimate) */}
      <Show when={shas()}>{(est) => <ShasEstimate est={est()} />}</Show>
    </>
  );
}

function ShasEstimate(props: { est: ReturnType<typeof estimateShasCost> }): JSX.Element {
  const e = () => props.est;
  const gross = () => `${e().workersAiGrossUp.toFixed(2)}`;
  const amudim = () => fmtInt(e().amudim);
  // Show the cost drivers; the long tail past ~16 rows is individually tiny.
  const TOP = 16;
  const top = (): ProducerCost[] => e().byProducer.slice(0, TOP);
  const more = () => Math.max(0, e().byProducer.length - TOP);
  const numCell = {
    padding: '0.3rem 0.5rem',
    'text-align': 'right' as const,
    'font-variant-numeric': 'tabular-nums',
  };
  return (
    <>
      <h3 style={{ 'font-size': '0.8rem', color: 'var(--muted)', margin: '1.1rem 0 0.4rem' }}>
        {t('usage.shas.title')}{' '}
        <span style={{ color: 'var(--muted)', 'font-weight': 'normal' }}>
          {t('usage.shas.sub', { amudim: amudim() })}
        </span>
      </h3>
      <div
        style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.6rem' }}
      >
        <StatCard
          label={t('usage.shas.full')}
          value={fmtUsd(e().grossed.fullShasUsd)}
          color="#b3541e"
        />
        <StatCard
          label={t('usage.shas.perAmud')}
          value={fmtUsd(e().grossed.perAmudUsd)}
          color="#b3541e"
        />
        <StatCard
          label={t('usage.shas.spent')}
          value={fmtUsd(e().grossed.incurredUsd)}
          color="#2a8a42"
        />
        <StatCard label={t('usage.shas.remaining')} value={fmtUsd(e().grossed.remainingUsd)} />
      </div>
      <p
        style={{
          'font-size': '0.78rem',
          color: 'var(--muted)',
          background: '#fafaf8',
          padding: '0.5rem 0.7rem',
          'border-radius': '4px',
          border: '1px solid var(--line)',
          'margin-bottom': '0.6rem',
        }}
      >
        {t('usage.shas.note', { amudim: amudim(), gross: gross() })}
      </p>
      <Collapsible
        id="shasByProducer"
        title={t('usage.shas.breakdown')}
        sub={t('usage.byModel.sub', { count: fmtInt(e().byProducer.length) })}
      >
        <table style={tableStyle}>
          <thead>
            <tr
              style={{
                'text-align': 'left',
                'border-bottom': '1px solid var(--line)',
                color: 'var(--muted)',
              }}
            >
              <th style={thStyle}>{t('usage.shas.col.producer')}</th>
              <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.shas.col.perCall')}</th>
              <th style={{ ...thStyle, 'text-align': 'right' }}>
                {t('usage.shas.col.firesPerAmud')}
              </th>
              <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.shas.col.spent')}</th>
              <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.shas.col.remaining')}</th>
              <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.shas.col.full')}</th>
            </tr>
          </thead>
          <tbody>
            <For each={top()}>
              {(p) => (
                <tr style={{ 'border-bottom': '1px solid var(--line)' }}>
                  <td
                    style={{
                      padding: '0.3rem 0.5rem',
                      'font-family': 'monospace',
                      'font-size': '0.78rem',
                    }}
                  >
                    {p.id}
                  </td>
                  <td style={numCell}>{fmtUsd(p.unitUsd)}</td>
                  <td style={{ ...numCell, color: 'var(--muted)' }}>
                    {/* Demand-driven (.qa) producers are keyed per user question,
                        not per amud, so a per-amud rate is meaningless and they
                        are not projected across shas. */}
                    {p.demandDriven
                      ? '—'
                      : p.instancesPerAmud > 1.05
                        ? `${p.instancesPerAmud.toFixed(1)}×`
                        : '1×'}
                  </td>
                  <td style={{ ...numCell, color: '#2a8a42' }}>{fmtUsd(p.incurredUsd)}</td>
                  <td style={numCell}>{fmtUsd(p.remainingUsd)}</td>
                  <td style={{ ...numCell, 'font-weight': 600 }}>{fmtUsd(p.fullShasUsd)}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
        <Show when={more() > 0}>
          <div style={{ 'font-size': '0.75rem', color: 'var(--muted)', 'margin-top': '0.3rem' }}>
            {t('usage.shas.more', { count: fmtInt(more()) })}
          </div>
        </Show>
      </Collapsible>
    </>
  );
}

// ---- Latency -------------------------------------------------------------
type LatRow = { name: string; r: PerEndpoint };
function LatencyTable(props: {
  title: string;
  hint?: string;
  rows: Array<[string, PerEndpoint]>;
  /** Leave out the cache-hit column, for rows that are calls to the model. */
  noCacheHit?: boolean;
}): JSX.Element {
  const rows = () => props.rows.filter(([, r]) => r.count > 0).map(([name, r]) => ({ name, r }));
  const maxP95 = () => Math.max(1, ...rows().map((x) => x.r.p95Ms));
  const cols: Column<LatRow>[] = [
    {
      key: 'name',
      header: t('usage.col.name'),
      mono: true,
      sortValue: (x) => x.name,
      cell: (x) => x.name,
    },
    {
      key: 'calls',
      header: t('usage.col.calls'),
      align: 'right',
      muted: true,
      sortValue: (x) => x.r.count,
      cell: (x) => fmtInt(x.r.count),
    },
    {
      key: 'hit',
      header: t('usage.col.cacheHit'),
      align: 'right',
      sortValue: (x) => x.r.cacheHitRate,
      cell: (x) => <HitChip rate={x.r.cacheHitRate} />,
    },
    {
      key: 'p50',
      header: 'p50',
      align: 'right',
      muted: true,
      sortValue: (x) => x.r.p50Ms,
      cell: (x) => fmtMs(x.r.p50Ms),
    },
    {
      key: 'p95',
      header: 'p95',
      align: 'right',
      width: '12rem',
      sortValue: (x) => x.r.p95Ms,
      cell: (x) => (
        <Meter
          value={x.r.p95Ms}
          max={maxP95()}
          text={fmtMs(x.r.p95Ms)}
          color={latColor(x.r.p95Ms)}
        />
      ),
    },
    {
      key: 'err',
      header: t('usage.col.errors'),
      align: 'right',
      sortValue: (x) => x.r.errorCount,
      cell: (x) =>
        x.r.errorCount ? (
          <span style={{ color: '#9a3b30' }}>{x.r.errorCount}</span>
        ) : (
          <span style={{ color: 'var(--line)' }}>0</span>
        ),
    },
  ];
  const shown = () => (props.noCacheHit ? cols.filter((col) => col.key !== 'hit') : cols);
  return (
    <section style={{ 'margin-bottom': '1.4rem' }}>
      <SectionHeading title={props.title} hint={props.hint} />
      <DataTable columns={shown()} rows={rows()} initialSort={{ key: 'p95', dir: 'desc' }} />
    </section>
  );
}

// ---- Per-daf cost drill-down ---------------------------------------------
function bestVersionUsd(v: { billedUsd: number | null; estimatedUsd: number | null }): number {
  return v.billedUsd ?? v.estimatedUsd ?? 0;
}
function sumVersions(vs: DafVersionCost[]): number {
  return vs.reduce((s, v) => s + bestVersionUsd(v), 0);
}

// One expandable row of the by-daf cost table. The byDaf ledger row gives the
// RECENT spend (last 7 days, all kinds incl. source alignment); expanding fetches
// /api/usage/daf/:t/:p for the PERMANENT per-mark current-vs-superseded stamps.
function ByDafRow(props: { daf: string; bucket: DafLedgerBucket; maxCost: number }): JSX.Element {
  const [open, setOpen] = createSignal(false);
  const parts = () => {
    const i = props.daf.indexOf(':');
    return { t: props.daf.slice(0, i), p: props.daf.slice(i + 1) };
  };
  const request = useDashboardRequest();
  const [drill] = createResource(
    () => (open() ? parts() : null),
    async (pp): Promise<DafCostData> => {
      const r = await request(
        `/api/usage/daf/${encodeURIComponent(pp.t)}/${encodeURIComponent(pp.p)}`,
      );
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
  );
  const numCell = {
    padding: '0.35rem 0.5rem',
    'text-align': 'right' as const,
    'font-variant-numeric': 'tabular-nums',
  };
  return (
    <>
      <tr
        style={{ 'border-bottom': '1px solid var(--line)', cursor: 'pointer' }}
        onClick={() => setOpen(!open())}
      >
        <td style={{ padding: '0.35rem 0.5rem' }}>
          <span
            style={{
              color: 'var(--muted)',
              'margin-right': '0.4rem',
              display: 'inline-block',
              width: '0.7rem',
            }}
          >
            {open() ? '▾' : '▸'}
          </span>
          {parts().t} {parts().p}
        </td>
        <td style={{ ...numCell, color: 'var(--muted)' }}>{fmtInt(props.bucket.calls)}</td>
        <td style={{ ...numCell, color: 'var(--muted)' }}>
          {fmtUsd(props.bucket.costInEst)} / {fmtUsd(props.bucket.costOutEst)}
        </td>
        <td style={{ padding: '0.35rem 0.5rem', width: '30%' }}>
          <div style={{ display: 'flex', 'align-items': 'center', gap: '0.5rem' }}>
            <div
              style={{
                flex: 1,
                height: '7px',
                background: 'var(--surface-sunk)',
                'border-radius': '3px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${props.maxCost > 0 ? Math.min(100, (props.bucket.cost / props.maxCost) * 100) : 0}%`,
                  height: '100%',
                  background: '#b3541e',
                }}
              />
            </div>
            <span
              style={{
                'font-variant-numeric': 'tabular-nums',
                'font-weight': 600,
                'min-width': '3.5rem',
                'text-align': 'right',
              }}
            >
              {fmtUsd(props.bucket.cost)}
            </span>
          </div>
        </td>
      </tr>
      <Show when={open()}>
        <tr style={{ background: 'var(--bg)' }}>
          <td colspan={4} style={{ padding: '0.3rem 0.5rem 0.7rem 1.6rem' }}>
            <div
              style={{
                'font-size': '0.75rem',
                color: 'var(--muted)',
                'text-transform': 'uppercase',
                'letter-spacing': '0.04em',
                'margin-bottom': '0.3rem',
              }}
            >
              {t('usage.daf.permanentTitle')}
            </div>
            {/* Guard on resource state: reading drill() while it's errored throws,
                so branch on state instead of accessing the value unconditionally. */}
            <Show
              when={drill.state !== 'errored'}
              fallback={
                <p style={{ color: '#c33', 'font-size': '0.8rem' }}>
                  {t('usage.loadFailed', { error: String(drill.error) })}
                </p>
              }
            >
              <Show
                when={drill.state === 'ready' ? drill() : undefined}
                fallback={<SkeletonBlock rows={2} />}
              >
                {(rep) => (
                  <Show
                    when={rep().marks.length > 0}
                    fallback={
                      <p style={{ color: 'var(--muted)', 'font-size': '0.8rem' }}>
                        {t('usage.daf.empty')}
                      </p>
                    }
                  >
                    <table style={tableStyle}>
                      <thead>
                        <tr
                          style={{
                            'text-align': 'left',
                            'border-bottom': '1px solid var(--line)',
                            color: 'var(--muted)',
                          }}
                        >
                          <th style={thStyle}>{t('usage.daf.col.mark')}</th>
                          <th style={{ ...thStyle, 'text-align': 'right' }}>
                            {t('usage.daf.col.current')}
                          </th>
                          <th style={{ ...thStyle, 'text-align': 'right' }}>
                            {t('usage.daf.col.superseded')}
                          </th>
                          <th style={{ ...thStyle, 'text-align': 'right' }}>
                            {t('usage.col.cost')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={rep().marks}>
                          {(m) => (
                            <tr style={{ 'border-bottom': '1px solid var(--line)' }}>
                              <td
                                style={{
                                  padding: '0.3rem 0.5rem',
                                  'font-family': 'monospace',
                                  'font-size': '0.78rem',
                                }}
                              >
                                {m.id}
                              </td>
                              <td
                                style={{
                                  padding: '0.3rem 0.5rem',
                                  'text-align': 'right',
                                  'font-variant-numeric': 'tabular-nums',
                                  color: '#2a8a42',
                                }}
                              >
                                {fmtUsd(sumVersions(m.current))}
                              </td>
                              <td
                                style={{
                                  padding: '0.3rem 0.5rem',
                                  'text-align': 'right',
                                  'font-variant-numeric': 'tabular-nums',
                                  color: m.superseded.length ? '#b58100' : 'var(--muted)',
                                }}
                              >
                                {m.superseded.length ? fmtUsd(sumVersions(m.superseded)) : '—'}
                              </td>
                              <td
                                style={{
                                  padding: '0.3rem 0.5rem',
                                  'text-align': 'right',
                                  'font-variant-numeric': 'tabular-nums',
                                  'font-weight': 600,
                                }}
                              >
                                {fmtUsd(m.totalUsd)}
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                      <tfoot>
                        <tr style={{ 'border-top': '1px solid var(--line)', color: 'var(--fg)' }}>
                          <td style={{ padding: '0.3rem 0.5rem' }}>{t('usage.daf.total')}</td>
                          <td
                            style={{
                              padding: '0.3rem 0.5rem',
                              'text-align': 'right',
                              'font-variant-numeric': 'tabular-nums',
                            }}
                          >
                            {fmtUsd(rep().totals.currentUsd)}
                          </td>
                          <td
                            style={{
                              padding: '0.3rem 0.5rem',
                              'text-align': 'right',
                              'font-variant-numeric': 'tabular-nums',
                            }}
                          >
                            {fmtUsd(rep().totals.supersededUsd)}
                          </td>
                          <td
                            style={{
                              padding: '0.3rem 0.5rem',
                              'text-align': 'right',
                              'font-variant-numeric': 'tabular-nums',
                              'font-weight': 600,
                            }}
                          >
                            {fmtUsd(rep().totals.totalUsd)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </Show>
                )}
              </Show>
            </Show>
          </td>
        </tr>
      </Show>
    </>
  );
}

function ByDafCostTable(props: { llmCost: LlmCostData | undefined }): JSX.Element {
  const TOP = 40;
  const rows = () => {
    const byDaf = props.llmCost?.byDaf ?? {};
    return Object.entries(byDaf)
      .sort(([, a], [, b]) => b.cost - a.cost || b.calls - a.calls)
      .slice(0, TOP);
  };
  const maxCost = () => rows().reduce((m, [, b]) => Math.max(m, b.cost), 0);
  return (
    <Collapsible id="byDaf" title={t('usage.byDaf.title')} sub={t('usage.byDaf.sub')}>
      <Show
        when={rows().length > 0}
        fallback={
          <p style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>{t('usage.byDaf.empty')}</p>
        }
      >
        <table style={tableStyle}>
          <thead>
            <tr
              style={{
                'text-align': 'left',
                'border-bottom': '1px solid var(--line)',
                color: 'var(--muted)',
              }}
            >
              <th style={thStyle}>{t('usage.col.daf')}</th>
              <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.calls')}</th>
              <th style={{ ...thStyle, 'text-align': 'right' }}>{t('usage.col.inOut')}</th>
              <th style={thStyle}>{t('usage.col.cost')}</th>
            </tr>
          </thead>
          <tbody>
            <For each={rows()}>
              {([daf, bucket]) => <ByDafRow daf={daf} bucket={bucket} maxCost={maxCost()} />}
            </For>
          </tbody>
        </table>
      </Show>
    </Collapsible>
  );
}

// ---- Grouped Health sections (telemetry + operational errors) ------------
// "studio-*" telemetry endpoints are legacy stored labels; show plain names.
function displayEndpoint(name: string): string {
  if (name === 'studio-mark') return t('usage.run.mark');
  if (name === 'studio-enrichment') return t('usage.run.enrichment');
  if (name === 'studio-adhoc') return t('usage.run.adhoc');
  if (name === 'translate') return t('usage.run.translate');
  if (name === 'word-info') return t('usage.run.wordInfo');
  return name;
}

// ---- Health: Speed -------------------------------------------------------
// p95-latency severity colours (warm, on-brand): fast / slow / very slow.
function latColor(p95Ms: number): string {
  if (p95Ms < 1000) return '#5a7d4f';
  if (p95Ms < 10000) return '#c99a2e';
  return '#a04030';
}

function SpeedSection(props: {
  telemetry: TelemetrySection;
  /** The rows are calls to the model, not requests, so they carry no cache rate. */
  modelCalls?: boolean;
}): JSX.Element {
  const d = () => props.telemetry;
  const endpointRows = () =>
    Object.entries(d().perEndpoint)
      .map(([k, v]) => [displayEndpoint(k), v] as [string, PerEndpoint])
      .sort(([a], [b]) => a.localeCompare(b));
  const producerRows = () => [...Object.entries(d().perMark), ...Object.entries(d().perEnrichment)];
  // Slowest producers as a ranked p95 bar chart (p50 tick, hit%·calls sub).
  const latencyItems = (): RankedItem[] =>
    producerRows()
      .filter(([, r]) => r.count > 0)
      .map(([name, r]) => ({
        label: name,
        value: r.p95Ms,
        tick: r.p50Ms,
        color: latColor(r.p95Ms),
        sub: props.modelCalls
          ? fmtInt(r.count)
          : `${Math.round(r.cacheHitRate * 100)}% · ${fmtInt(r.count)}`,
      }));
  return (
    <Collapsible id="health.speed" title={t('usage.health.speed')} defaultOpen>
      <section style={{ 'margin-bottom': '1.1rem' }}>
        <SectionHeading
          title={t('usage.latency.slowest')}
          hint={t(props.modelCalls ? 'usage.latency.barsHint.calls' : 'usage.latency.barsHint')}
        />
        <RankedBars items={latencyItems()} fmt={fmtMs} top={15} />
      </section>
      <LatencyTable
        title={t('usage.latency.byEndpoint', { count: d().totalCount })}
        rows={endpointRows()}
        noCacheHit={props.modelCalls}
      />
      <LatencyTable
        title={t('usage.latency.byMark')}
        hint={t('usage.latency.byMark.hint')}
        rows={Object.entries(d().perMark).sort(([a], [b]) => a.localeCompare(b))}
        noCacheHit={props.modelCalls}
      />
      <LatencyTable
        title={t('usage.latency.byEnrichment')}
        hint={t('usage.latency.byEnrichment.hint')}
        rows={Object.entries(d().perEnrichment).sort(([a], [b]) => a.localeCompare(b))}
        noCacheHit={props.modelCalls}
      />
    </Collapsible>
  );
}

// ---- Health: Cache efficiency --------------------------------------------
// Is the cache doing its job — how often we serve a hit, and how much cached
// content is stale (old cache_version, needs re-warming).
function CacheSection(props: {
  telemetry: TelemetrySection;
  stats: CacheStats | undefined;
}): JSX.Element {
  const d = () => props.telemetry;
  const overall = () => {
    let calls = 0,
      hits = 0;
    for (const r of Object.values(d().perEndpoint)) {
      calls += r.count;
      hits += r.cacheHits;
    }
    return { calls, hits, rate: calls > 0 ? hits / calls : 0 };
  };
  const staleTotal = () => {
    const st = props.stats;
    if (!st) return null;
    let n = 0;
    for (const m of st.marks) n += m.staleCount;
    for (const e of st.enrichments) n += e.staleCount;
    return n;
  };
  // Per-producer hit rate (marks + enrichments), busiest first.
  const producerRows = () =>
    [...Object.entries(d().perMark), ...Object.entries(d().perEnrichment)]
      .filter(([, r]) => r.count > 0)
      .sort(([, a], [, b]) => b.count - a.count);
  return (
    <Collapsible id="health.cache" title={t('usage.health.cache')}>
      <div
        style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.6rem' }}
      >
        <StatCard
          label={t('usage.cacheStat.hitRate')}
          value={`${Math.round(overall().rate * 100)}%`}
          color="var(--accent)"
          sub={t('usage.cacheStat.hitRate.sub', {
            hits: fmtInt(overall().hits),
            calls: fmtInt(overall().calls),
          })}
        />
        <Show when={staleTotal() != null}>
          <StatCard
            label={t('usage.cacheStat.stale')}
            value={fmtInt(staleTotal()!)}
            color={staleTotal()! > 0 ? '#b58100' : '#2a8a42'}
            sub={t('usage.cacheStat.stale.sub')}
          />
        </Show>
      </div>
      <Show when={producerRows().length > 0}>
        <DataTable
          columns={[
            {
              key: 'name',
              header: t('usage.col.name'),
              mono: true,
              sortValue: ([name]) => name,
              cell: ([name]) => name,
            },
            {
              key: 'calls',
              header: t('usage.col.calls'),
              align: 'right',
              muted: true,
              sortValue: ([, r]) => r.count,
              cell: ([, r]) => fmtInt(r.count),
            },
            {
              key: 'hit',
              header: t('usage.col.cacheHit'),
              align: 'right',
              sortValue: ([, r]) => r.cacheHitRate,
              cell: ([, r]) => <HitChip rate={r.cacheHitRate} />,
            },
          ]}
          rows={producerRows()}
          initialSort={{ key: 'calls', dir: 'desc' }}
          maxRows={15}
        />
      </Show>
    </Collapsible>
  );
}

// ---- Health: Errors (recent telemetry + queue failures + lint) -----------
// Bucket a raw provider/pipeline error into a short reason, so 30 near-identical
// failures collapse into a handful of tallies (the "by reason" chart).
function normalizeErrorReason(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('402') || m.includes('credits')) return 'OpenRouter credits (402)';
  if (m.includes('non-array')) return 'Sefaria non-array response';
  if (m.includes('hard timeout') || m.includes('body read aborted')) return 'Hard timeout';
  if (m.includes('429') || m.includes('rate-limit')) return 'Rate-limited (429)';
  if (m.includes('parse') || m.includes('json')) return 'Parse / JSON error';
  const first = msg.split('\n')[0];
  return first.length > 48 ? `${first.slice(0, 48)}…` : first;
}

const NO_HEALTH: HealthSectionData = {
  jobErrors: [],
  lintFailures: { counts: {}, recent: [] },
};

function ErrorsSection(props: {
  recentErrors: RecentError[];
  /** Queue errors and lint failures. Left out for a site that has neither,
   *  and then only the recent errors are shown. */
  health?: HealthSectionData;
  /** The errors are failed calls to the model, and the place is a passage, not a daf. */
  modelCalls?: boolean;
}): JSX.Element {
  const d = () => props.health ?? NO_HEALTH;
  const recentErrors = () => props.recentErrors;

  const recentCols: Column<RecentError>[] = [
    {
      key: 'when',
      header: t('usage.errors.col.when'),
      muted: true,
      sortValue: (e) => e.ts,
      cell: (e) => fmtTime(e.ts),
    },
    {
      key: 'where',
      header: t('usage.errors.col.where'),
      mono: true,
      sortValue: (e) => displayEndpoint(e.endpoint),
      cell: (e) => (
        <>
          {displayEndpoint(e.endpoint)}
          <Show when={e.mark_id || e.enrichment_id}>
            <span style={{ color: 'var(--muted)' }}> · {e.mark_id ?? e.enrichment_id}</span>
          </Show>
        </>
      ),
    },
    {
      key: 'daf',
      header: t(props.modelCalls ? 'usage.col.passage' : 'usage.col.daf'),
      muted: true,
      cell: (e) => `${e.tractate ?? ''} ${e.page ?? ''}`.trim() || '—',
    },
    {
      key: 'kind',
      header: t('usage.errors.col.kind'),
      sortValue: (e) => e.error_kind ?? '',
      cell: (e) => (
        <>
          <span style={{ color: '#a04030' }}>{e.error_kind ?? t('usage.errorKind.other')}</span>
          <Show when={e.model}>
            <span style={{ color: 'var(--muted)', 'font-size': '0.72rem' }}> ({e.model})</span>
          </Show>
        </>
      ),
    },
  ];

  const jobReasons = (): RankedItem[] => {
    const tally = new Map<string, number>();
    for (const e of d().jobErrors) {
      const r = normalizeErrorReason(e.error);
      tally.set(r, (tally.get(r) ?? 0) + 1);
    }
    return [...tally.entries()].map(([label, value]) => ({ label, value, color: '#a04030' }));
  };
  const jobCols: Column<JobError>[] = [
    {
      key: 'when',
      header: t('usage.errors.col.when'),
      muted: true,
      sortValue: (e) => e.ts,
      cell: (e) => fmtTime(e.ts),
    },
    {
      key: 'job',
      header: t('usage.errors.col.job'),
      mono: true,
      muted: true,
      sortValue: (e) => e.kind,
      cell: (e) => `${e.kind}${e.id ? `=${e.id}` : ''}`,
    },
    {
      key: 'daf',
      header: t('usage.col.daf'),
      muted: true,
      cell: (e) => `${e.tractate} ${e.page}`,
    },
    {
      key: 'error',
      header: t('usage.errors.col.error'),
      sortValue: (e) => normalizeErrorReason(e.error),
      cell: (e) => (
        <div
          style={{
            color: '#a04030',
            'font-family': 'monospace',
            'font-size': '0.72rem',
            'white-space': 'pre-wrap',
            'word-break': 'break-word',
          }}
        >
          {e.error}
        </div>
      ),
    },
  ];

  const lintCountItems = (): RankedItem[] =>
    Object.entries(d().lintFailures.counts).map(([label, value]) => ({
      label,
      value,
      color: '#c99a2e',
    }));
  const lintCols: Column<LintFailure>[] = [
    {
      key: 'when',
      header: t('usage.errors.col.when'),
      muted: true,
      sortValue: (f) => f.at,
      cell: (f) => fmtTime(f.at),
    },
    {
      key: 'producer',
      header: t('usage.lint.col.producer'),
      mono: true,
      muted: true,
      sortValue: (f) => f.enrichmentId,
      cell: (f) => `${f.enrichmentId}${f.lang !== 'en' ? ` · ${f.lang}` : ''}`,
    },
    {
      key: 'daf',
      header: t('usage.col.daf'),
      muted: true,
      cell: (f) => `${f.tractate} ${f.page}`,
    },
    {
      key: 'issues',
      header: t('usage.lint.col.issues'),
      cell: (f) => <span style={{ color: '#a16207' }}>{f.issues.join(' · ')}</span>,
    },
  ];

  return (
    <Collapsible id="health.errors" title={t('usage.health.errors')} defaultOpen>
      <section style={{ 'margin-bottom': '1.4rem' }}>
        <SectionHeading
          title={t('usage.recentErrors.title')}
          hint={t(props.modelCalls ? 'usage.recentErrors.hint.calls' : 'usage.recentErrors.hint')}
        />
        <Show
          when={recentErrors().length > 0}
          fallback={<p style={{ color: 'var(--muted)' }}>{t('usage.none')}</p>}
        >
          <DataTable
            columns={recentCols}
            rows={recentErrors()}
            initialSort={{ key: 'when', dir: 'desc' }}
            maxRows={12}
          />
        </Show>
      </section>

      <Show when={props.health}>
        <section style={{ 'margin-bottom': '1.6rem' }}>
          <SectionHeading
            title={t('usage.jobErrors.title', { count: d().jobErrors.length })}
            hint={t('usage.jobErrors.hint')}
          />
          <Show
            when={d().jobErrors.length > 0}
            fallback={<p style={{ color: 'var(--muted)' }}>{t('usage.none')}</p>}
          >
            <div style={{ 'margin-bottom': '0.8rem' }}>
              <SectionHeading title={t('usage.errors.byReason')} />
              <RankedBars items={jobReasons()} fmt={(n) => String(n)} labelWidth="16rem" />
            </div>
            <DataTable
              columns={jobCols}
              rows={d().jobErrors}
              initialSort={{ key: 'when', dir: 'desc' }}
              maxRows={10}
            />
          </Show>
        </section>

        <section style={{ 'margin-bottom': '1.6rem' }}>
          <SectionHeading
            title={t('usage.lintFailures.title', { count: d().lintFailures.recent.length })}
            hint={t('usage.lintFailures.hint')}
          />
          <Show when={Object.keys(d().lintFailures.counts).length > 0}>
            <div style={{ 'margin-bottom': '0.8rem' }}>
              <SectionHeading title={t('usage.lint.byProducer')} />
              <RankedBars items={lintCountItems()} fmt={(n) => String(n)} labelWidth="14rem" />
            </div>
          </Show>
          <Show
            when={d().lintFailures.recent.length > 0}
            fallback={<p style={{ color: 'var(--muted)' }}>{t('usage.none')}</p>}
          >
            <DataTable
              columns={lintCols}
              rows={d().lintFailures.recent}
              initialSort={{ key: 'when', dir: 'desc' }}
              maxRows={12}
            />
          </Show>
        </section>
      </Show>
    </Collapsible>
  );
}

// ---- Tabbed dashboard ----------------------------------------------------

// ---------------------------------------------------------------------------
// API tab: everything that reaches the site other than a reader in a browser.
// That is scripts and other websites calling the API, and AI assistants using
// the MCP, which is the same API reached another way. One site at a time, the
// one the header switch is on. Data: /api/usage/surfaces (Analytics Engine).
// ---------------------------------------------------------------------------

const dayOnly = (ts: string): string => ts.slice(0, 10);
/** A stored time (UTC, "2026-12-22 14:02:09") as day and minute. */
const runTime = (ts: string): string => `${ts.slice(5, 10)} ${ts.slice(11, 16)}`;

/** A caller's logo, or an empty slot of the same size so the names line up.
 *  The image is its home site's own icon; a missing one just leaves the slot. */
function CallerLogo(props: { domain?: string }): JSX.Element {
  const [failed, setFailed] = createSignal(false);
  return (
    <span
      aria-hidden="true"
      style={{ display: 'inline-block', width: '16px', height: '16px', 'flex-shrink': 0 }}
    >
      <Show when={props.domain && !failed() ? props.domain : undefined}>
        {(domain) => (
          <img
            src={logoUrl(domain())}
            width="16"
            height="16"
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            style={{ display: 'block', 'border-radius': '3px' }}
            onError={() => setFailed(true)}
          />
        )}
      </Show>
    </span>
  );
}

/** The companies whose networks a caller came from, by their everyday names. */
const callerNetworks = (caller: CallerGroup): string =>
  shortNetworks((caller.networks ?? []).map((n) => n.name)).join(', ');

/** One caller on one line: its logo and its name in plain words. */
function CallerCell(props: { caller: CallerGroup }): JSX.Element {
  const profile = createMemo(() => callerProfile(props.caller));
  const networks = () => callerNetworks(props.caller);
  return (
    <div class="usage-caller">
      <CallerLogo domain={profile().domain} />
      <span>
        {profile().title ?? t(`usage.api.title.${profile().what}`)}
        {/* A phone has no room for the From column. The networks are often
            the only clue to who an unnamed caller is, so they go here. */}
        <Show when={networks()}>
          <span class="usage-narrow-only usage-caller-from">{networks()}</span>
        </Show>
      </span>
    </div>
  );
}

/** What kind of caller it is, in two or three words. The full sentence is the
 *  tooltip, for anyone who wants it. */
function CallerKind(props: { caller: CallerGroup }): JSX.Element {
  const what = () => callerProfile(props.caller).what;
  return (
    <span class="usage-caller-kind" title={t(`usage.api.what.${what()}`)}>
      {t(`usage.api.kind.${what()}`)}
    </span>
  );
}

/** An API route on one line: its plain name, then its path in small type. A
 *  route that has no name is shown by its path alone. */
function RouteCell(props: { route: string }): JSX.Element {
  const name = () => routeNameKey(props.route);
  return (
    <Show when={name()} fallback={<code>{props.route}</code>}>
      {(key) => (
        <span class="usage-route">
          {t(key())}
          <Show when={props.route.startsWith('/')}>
            <code>{props.route}</code>
          </Show>
        </span>
      )}
    </Show>
  );
}

/** One of the MCP's two tools, in plain words. A name the MCP does not have
 *  is shown as the caller wrote it. */
function ToolCell(props: { tool: string }): JSX.Element {
  const known = () => props.tool === 'search' || props.tool === 'execute';
  return (
    <Show when={known()} fallback={<code>{props.tool || '—'}</code>}>
      <span title={props.tool}>{t(`usage.api.tool.${props.tool}`)}</span>
    </Show>
  );
}

/** What one run's code asked the API for, busiest route first. */
function AskedFor(props: { run: McpRunRow }): JSX.Element {
  const name = (route: string) => {
    const key = routeNameKey(route);
    return key ? t(key) : route;
  };
  // Why a run has no list. Only code can reach the API: a search reads the
  // route list, and a tool the MCP does not have never runs at all.
  const noList = () =>
    props.run.tool === 'search' ? 'search' : props.run.tool === 'execute' ? 'unknown' : 'none';
  return (
    <Show
      when={props.run.calls}
      fallback={
        <span style={{ color: 'var(--muted)' }}>{t(`usage.api.mcp.asked.${noList()}`)}</span>
      }
    >
      {(calls) => (
        <Show
          when={calls().length > 0}
          fallback={<span style={{ color: 'var(--muted)' }}>{t('usage.api.mcp.asked.none')}</span>}
        >
          <ul class="usage-asked">
            <For each={calls()}>
              {(call) => (
                <li>
                  {name(call.route)}{' '}
                  <span style={{ color: 'var(--muted)' }}>×{fmtInt(call.requests)}</span>
                  <Show when={call.failed > 0}>
                    {' '}
                    <span style={{ color: '#c33' }}>
                      {t('usage.api.mcp.asked.failed', { n: fmtInt(call.failed) })}
                    </span>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      )}
    </Show>
  );
}

function ApiTab(props: { usage: SurfaceUsage; site: StudyApp }): JSX.Element {
  const a = () => props.usage.apps[props.site];
  const m = () => a().mcp;
  const api = () => a().api;
  const callers = () => api()?.callers ?? [];
  // The server counts an address once however many rows it appears under. An
  // answer kept from before it did falls back to the rows' own counts.
  const addresses = () => api()?.addresses ?? callers().reduce((sum, c) => sum + c.clients, 0);
  const mcpFailed = () => m().errors.month + m().timeouts.month;
  const mcpFailedPct = () => (m().calls.month > 0 ? (mcpFailed() / m().calls.month) * 100 : 0);
  const perDay = (pick: (d: AppSurfaceUsage['byDay'][number]) => number): LinePoint[] =>
    a().byDay.map((d) => ({ label: d.date, value: pick(d) }));
  const recent = (w: { day: number; week: number }) =>
    `${t('usage.activity.today')} ${fmtInt(w.day)} · ${t('usage.activity.week')} ${fmtInt(w.week)}`;

  const maxCalls = () => Math.max(...callers().map((c) => c.calls), 1);
  // The kinds of caller in the table, each once, busiest first.
  const kinds = createMemo(() => [
    ...new Set([...callers()].sort((x, y) => y.calls - x.calls).map((c) => callerProfile(c).what)),
  ]);
  const callerCols: Column<CallerGroup>[] = [
    {
      key: 'label',
      header: t('usage.api.col.caller'),
      sortValue: (r) => r.label,
      cell: (r) => <CallerCell caller={r} />,
    },
    {
      key: 'kind',
      header: t('usage.api.col.kind'),
      muted: true,
      sortValue: (r) => t(`usage.api.kind.${callerProfile(r).what}`),
      cell: (r) => <CallerKind caller={r} />,
    },
    {
      key: 'from',
      header: t('usage.api.col.from'),
      muted: true,
      class: 'usage-wide-only',
      sortValue: callerNetworks,
      cell: callerNetworks,
    },
    {
      key: 'calls',
      header: t('usage.api.col.calls'),
      align: 'right',
      class: 'usage-calls',
      sortValue: (r) => r.calls,
      cell: (r) => <Meter value={r.calls} max={maxCalls()} text={fmtInt(r.calls)} />,
    },
    {
      key: 'clients',
      header: t('usage.api.col.addresses'),
      align: 'right',
      muted: true,
      class: 'usage-wide-only',
      sortValue: (r) => r.clients,
      cell: (r) => fmtInt(r.clients),
    },
    {
      key: 'last',
      header: t('usage.api.col.last'),
      align: 'right',
      muted: true,
      class: 'usage-wide-only',
      sortValue: (r) => r.last,
      cell: (r) => <span style={{ 'white-space': 'nowrap' }}>{fmtDay(dayOnly(r.last))}</span>,
    },
  ];
  const toolCols: Column<AppSurfaceUsage['mcp']['byTool'][number]>[] = [
    {
      key: 'tool',
      header: t('usage.surfaces.col.tool'),
      cell: (r) => <ToolCell tool={r.tool} />,
    },
    {
      key: 'calls',
      header: t('usage.col.calls'),
      align: 'right',
      sortValue: (r) => r.calls,
      cell: (r) => fmtInt(r.calls),
    },
    {
      // A call that ran out of time failed too: one number, not two columns.
      key: 'failed',
      header: t('usage.surfaces.col.errors'),
      align: 'right',
      sortValue: (r) => r.errors + r.timeouts,
      cell: (r) => (
        <span style={{ color: r.errors + r.timeouts ? '#c33' : 'var(--muted)' }}>
          {fmtInt(r.errors + r.timeouts)}
        </span>
      ),
    },
    {
      key: 'time',
      header: t('usage.api.mcp.col.time'),
      align: 'right',
      class: 'usage-wide-only',
      sortValue: (r) => (r.ok > 0 ? r.p95Ms : -1),
      cell: (r) => (
        // The times come from calls that worked. With none, there is no time.
        <Show when={r.ok > 0} fallback={<span style={{ color: 'var(--muted)' }}>—</span>}>
          <span style={{ 'white-space': 'nowrap' }}>
            <span style={{ color: 'var(--muted)' }}>{fmtMs(r.p50Ms)} · </span>
            <span style={{ color: latColor(r.p95Ms) }}>{fmtMs(r.p95Ms)}</span>
          </span>
        </Show>
      ),
    },
  ];
  const routeCols: Column<AppSurfaceUsage['mcp']['topRoutes'][number]>[] = [
    {
      key: 'route',
      header: t('usage.surfaces.col.route'),
      cell: (r) => <RouteCell route={r.route} />,
    },
    {
      key: 'hits',
      header: t('usage.surfaces.col.hits'),
      align: 'right',
      sortValue: (r) => r.hits,
      cell: (r) => fmtInt(r.hits),
    },
    {
      key: 'errors',
      header: t('usage.surfaces.col.errors'),
      align: 'right',
      sortValue: (r) => r.errors,
      cell: (r) => (
        <span style={{ color: r.errors ? '#c33' : 'var(--muted)' }}>{fmtInt(r.errors)}</span>
      ),
    },
    {
      key: 'p95',
      header: t('usage.surfaces.col.p95'),
      align: 'right',
      class: 'usage-wide-only',
      sortValue: (r) => r.p95Ms,
      cell: (r) => <span style={{ color: latColor(r.p95Ms) }}>{fmtMs(r.p95Ms)}</span>,
    },
  ];
  const runs = () => m().recentRuns ?? [];
  const runCols: Column<McpRunRow>[] = [
    {
      key: 'when',
      header: t('usage.api.mcp.col.when'),
      muted: true,
      sortValue: (r) => r.ts,
      cell: (r) => <span class="usage-when">{runTime(r.ts)}</span>,
    },
    {
      // Tool, time taken and result in one cell, so the list of what was
      // asked for still fits beside it on a phone.
      key: 'run',
      header: t('usage.api.mcp.col.run'),
      sortValue: (r) => r.ms,
      cell: (r) => (
        <div>
          <div>
            <Show
              when={r.tool === 'search' || r.tool === 'execute'}
              fallback={<code>{r.tool || '—'}</code>}
            >
              {t(`usage.api.tool.${r.tool}.short`)}
            </Show>
          </div>
          <div style={{ color: 'var(--muted)', 'font-size': '0.76rem', 'white-space': 'nowrap' }}>
            {fmtMs(r.ms)} ·{' '}
            <span style={{ color: r.outcome === 'ok' ? 'inherit' : '#c33' }}>
              {t(
                `usage.api.mcp.result.${r.outcome === 'ok' || r.outcome === 'timeout' ? r.outcome : 'error'}`,
              )}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'asked',
      header: t('usage.api.mcp.col.asked'),
      sortValue: (r) => r.requests,
      cell: (r) => <AskedFor run={r} />,
    },
  ];
  const [mcpView, setMcpView] = createSignal<'asked' | 'runs' | 'failures'>('asked');
  // Every request made through the MCP over the table's own days, not just
  // the routes it lists. An answer from before the server counted them adds
  // up the rows it has.
  const codeRequests = () =>
    m().routeRequests ?? m().topRoutes.reduce((sum, row) => sum + row.hits, 0);
  type Reported = NonNullable<AppSurfaceUsage['api']>['reported'][number];
  const reportedCols: Column<Reported>[] = [
    { key: 'app', header: t('usage.api.col.app'), cell: (r) => r.app },
    {
      key: 'calls',
      header: t('usage.api.col.reportedCalls'),
      align: 'right',
      sortValue: (r) => r.calls,
      cell: (r) => fmtInt(r.calls),
    },
    {
      key: 'routes',
      header: t('usage.api.col.routes'),
      align: 'right',
      muted: true,
      sortValue: (r) => r.routes,
      cell: (r) => fmtInt(r.routes),
    },
    {
      key: 'last',
      header: t('usage.api.col.lastReport'),
      align: 'right',
      muted: true,
      sortValue: (r) => r.last,
      cell: (r) => dayOnly(r.last),
    },
  ];
  const muted = { color: 'var(--muted)', 'font-size': '0.82rem' } as const;

  return (
    <Show
      when={props.usage.configured}
      fallback={<p style={muted}>{t('usage.surfaces.notConfigured')}</p>}
    >
      <Show
        when={a().ok}
        fallback={<p style={muted}>{t('usage.surfaces.noData', { error: a().error ?? '' })}</p>}
      >
        <p style={{ ...muted, 'margin-bottom': '0.8rem' }}>{t('usage.api.intro')}</p>

        {/* Headline */}
        <div
          style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.8rem' }}
        >
          <StatCard
            label={t('usage.api.card.calls')}
            value={fmtInt(a().hits.api.month)}
            color="var(--accent)"
            sub={recent(a().hits.api)}
          />
          <StatCard
            label={t('usage.api.card.callers')}
            value={fmtInt(addresses())}
            sub={t('usage.api.card.callers.sub', { count: fmtInt(callers().length) })}
          />
          <StatCard
            label={t('usage.api.card.mcp')}
            value={fmtInt(m().calls.month)}
            sub={t('usage.api.card.mcp.sub', {
              connects: fmtInt(m().connects.month),
              callers: fmtInt(m().clients.month),
            })}
          />
          <StatCard
            label={t('usage.api.card.mcpFailed')}
            value={`${mcpFailedPct().toFixed(1)}%`}
            color={mcpFailedPct() > 5 ? '#c33' : undefined}
            sub={t('usage.surfaces.ofCalls', {
              n: fmtInt(mcpFailed()),
              calls: fmtInt(m().calls.month),
            })}
          />
        </div>

        {/* Requests per day: one small chart each, on its own scale. Readers
            on the site outnumber the other two a thousand to one, so a shared
            scale would flatten both to nothing. */}
        <div
          style={{
            display: 'grid',
            'grid-template-columns': 'repeat(auto-fit, minmax(230px, 1fr))',
            gap: '0.6rem',
            'margin-bottom': '1rem',
          }}
        >
          <ChartCard title={t('usage.api.chart.api')} sub={t('usage.api.chart.perDay')}>
            <LineChart
              points={perDay((d) => d.api)}
              height={120}
              color="#7a9cc0"
              fmtValue={fmtInt}
            />
          </ChartCard>
          <ChartCard title={t('usage.api.chart.mcp')} sub={t('usage.api.chart.perDay')}>
            <LineChart
              points={perDay((d) => d.mcp)}
              height={120}
              color="var(--accent)"
              fmtValue={fmtInt}
            />
          </ChartCard>
          <ChartCard title={t('usage.api.chart.app')} sub={t('usage.api.chart.app.sub')}>
            <LineChart
              points={perDay((d) => d.app)}
              height={120}
              color="#6c8d64"
              fmtValue={fmtInt}
            />
          </ChartCard>
        </div>

        <SectionHeading title={t('usage.api.callers')} hint={t('usage.api.callersHint')} />
        <DataTable
          columns={callerCols}
          rows={callers()}
          initialSort={{ key: 'calls', dir: 'desc' }}
          maxRows={15}
          emptyText={t('usage.api.none')}
        />
        <Show when={kinds().length > 0}>
          <details class="usage-kinds">
            <summary>{t('usage.api.kinds')}</summary>
            <dl>
              <For each={kinds()}>
                {(what) => (
                  <>
                    <dt>{t(`usage.api.kind.${what}`)}</dt>
                    <dd>{t(`usage.api.what.${what}`)}</dd>
                  </>
                )}
              </For>
            </dl>
          </details>
        </Show>

        <div style={{ 'margin-top': '1rem' }}>
          <Collapsible
            id="api.mcp"
            title={t('usage.surfaces.tools')}
            sub={t('usage.api.mcp.toolsHint')}
            defaultOpen
          >
            <DataTable
              columns={toolCols}
              rows={m().byTool}
              initialSort={{ key: 'calls', dir: 'desc' }}
              emptyText={t('usage.surfaces.none')}
            />
            <div class="usage-mcp-view">
              <SegmentedSwitch
                label={t('usage.api.mcp.view')}
                value={mcpView()}
                options={[
                  { value: 'asked', label: t('usage.api.mcp.view.asked') },
                  { value: 'runs', label: t('usage.api.mcp.view.runs') },
                  { value: 'failures', label: t('usage.api.mcp.view.failures') },
                ]}
                onChange={setMcpView}
              />
              <p>
                {mcpView() === 'asked'
                  ? t('usage.api.mcp.sub.asked', { requests: fmtInt(codeRequests()) })
                  : t(`usage.api.mcp.sub.${mcpView()}`)}
              </p>
            </div>
            <Show when={mcpView() === 'asked'}>
              <DataTable
                columns={routeCols}
                rows={m().topRoutes}
                initialSort={{ key: 'hits', dir: 'desc' }}
                maxRows={10}
                emptyText={t('usage.surfaces.none')}
              />
            </Show>
            <Show when={mcpView() === 'runs'}>
              <DataTable
                columns={runCols}
                rows={runs()}
                initialSort={{ key: 'when', dir: 'desc' }}
                maxRows={10}
                emptyText={t('usage.surfaces.none')}
              />
            </Show>
            <Show when={mcpView() === 'failures'}>
              <Show
                when={m().recentErrors.length > 0}
                fallback={<p style={muted}>{t('usage.surfaces.none')}</p>}
              >
                <ul style={{ margin: 0, 'padding-left': '1rem', 'font-size': '0.8rem' }}>
                  <For each={m().recentErrors}>
                    {(e) => (
                      <li style={{ 'margin-bottom': '0.2rem' }}>
                        <span style={{ color: 'var(--muted)', 'font-family': 'monospace' }}>
                          {e.ts.slice(0, 16)}
                        </span>{' '}
                        <code>{e.tool || e.method || '—'}</code>{' '}
                        <Show when={e.status > 0}>
                          <code>HTTP {e.status}</code>{' '}
                        </Show>
                        <span style={{ color: '#c33' }}>{e.outcome}</span>{' '}
                        <span style={{ color: 'var(--muted)' }}>{e.error}</span>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </Show>
          </Collapsible>
          <Collapsible
            id="api.reported"
            title={t('usage.api.reported')}
            sub={t('usage.api.reportedHint')}
          >
            <DataTable
              columns={reportedCols}
              rows={api()?.reported ?? []}
              initialSort={{ key: 'calls', dir: 'desc' }}
              maxRows={15}
              emptyText={t('usage.api.none')}
            />
          </Collapsible>
          <Collapsible
            id="api.overLimit"
            title={t('usage.api.overLimit')}
            sub={t('usage.api.overLimitHint')}
          >
            <Show
              when={(api()?.overLimit.length ?? 0) > 0}
              fallback={<p style={muted}>{t('usage.api.none')}</p>}
            >
              <ul style={{ margin: 0, 'padding-left': '1rem', 'font-size': '0.82rem' }}>
                <For each={api()?.overLimit ?? []}>
                  {(o) => (
                    <li>
                      <strong>{o.app}</strong> · {o.bucket} · {fmtInt(o.count)}
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </Collapsible>
        </div>
      </Show>
    </Show>
  );
}

/** What tanach.dev's cost read returns: its running ledger. */
interface TanachCostData {
  summary: GenerationSummary;
  recent: UsageEntry[];
}

/** Tanach's ledger rows carry no priced and unpriced counts. A row with any
 *  recorded cost counts as priced, so the shared tables show its cost. */
function asUsageBuckets(rows: GenerationSummary['byProducer']): Record<string, UsageBucket> {
  const out: Record<string, UsageBucket> = {};
  for (const [name, b] of Object.entries(rows)) {
    const priced = b.costUsd > 0 ? b.calls : 0;
    out[name] = { ...b, pricedCalls: priced, unpricedCalls: b.calls - priced };
  }
  return out;
}

/** A ledger row for one chapter ("Genesis 12"), as opposed to a weekly
 *  portion's verse range or the word-lookups row. */
const CHAPTER_ROW = /^.+ \d+$/;

// Tanach's Cost tab. It is built from the pieces Talmud's Cost tab uses, in
// the same order: headline cards, the line of facts, spend charts, spend by
// producer, then the breakdowns. Two of Talmud's cards have no Tanach twin
// ("left to finish" and "done"): tanach.dev does not count which chapters
// have which notes.
function TanachCost(props: { revision: number; ledger: Section<LedgerSummary> }): JSX.Element {
  const request = useDashboardRequest();
  const [ledger] = createResource(
    () => props.revision,
    async () => {
      const response = await request('/api/usage/tanach-cost');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as TanachCostData;
    },
  );
  return (
    <Show
      when={!ledger.error}
      fallback={
        // The 30-day spend comes from another place, so it still shows.
        <>
          <div style={{ display: 'flex', 'margin-bottom': '0.8rem' }}>
            <SpentCard ledger={props.ledger} />
          </div>
          <StatusMessage tone="error">
            {t('usage.loadFailed', { error: String(ledger.error) })}
          </StatusMessage>
        </>
      }
    >
      <Show when={ledger.latest} fallback={<SkeletonBlock rows={6} />}>
        {(data) => <TanachCostSection data={data()} ledger={props.ledger} />}
      </Show>
    </Show>
  );
}

function TanachCostSection(props: {
  data: TanachCostData;
  ledger: Section<LedgerSummary>;
}): JSX.Element {
  const summary = () => props.data.summary;
  const chapters = createMemo(() =>
    Object.entries(summary().byRef).filter(([ref]) => CHAPTER_ROW.test(ref)),
  );
  const perChapter = (): number | null => {
    const rows = chapters();
    if (rows.length === 0) return null;
    return rows.reduce((sum, [, b]) => sum + b.costUsd, 0) / rows.length;
  };
  // The card, the line of facts and both charts read one record: the 30-day
  // spend. So they agree with each other, and staging shows the live site's.
  const days = () => props.ledger.value()?.byDay ?? [];
  const perCall = (): number | null => {
    const totals = props.ledger.value()?.totals;
    return totals && totals.attempts > 0 ? totals.billedNanos / 1e9 / totals.attempts : null;
  };
  // Every day is drawn, the quiet ones at zero. Leaving them out would turn a
  // month with one paid day into "not enough data".
  const spendPoints = (): LinePoint[] =>
    days().map((d) => ({ label: d.day, value: d.billedNanos / 1e9 }));
  const perCallPoints = (): LinePoint[] =>
    days()
      .filter((d) => d.attempts > 0)
      .map((d) => ({ label: d.day, value: d.billedNanos / 1e9 / d.attempts }));

  const modelRows = (): ModelRow[] =>
    Object.entries(summary().byModel).map(([model, b]) => ({
      model: model.replace(/^openrouter\//, ''),
      requests: b.calls,
      tokensIn: b.tokensIn,
      tokensOut: b.tokensOut,
      costUsd: b.costUsd,
    }));
  const refRows = createMemo(() => Object.entries(asUsageBuckets(summary().byRef)));
  const recentCols: Column<UsageEntry>[] = [
    {
      key: 'when',
      header: t('usage.errors.col.when'),
      muted: true,
      sortValue: (e) => e.ts,
      cell: (e) => fmtTime(e.ts),
    },
    { key: 'ref', header: t('usage.col.passage'), cell: (e) => e.ref },
    {
      key: 'producer',
      header: t('usage.shas.col.producer'),
      mono: true,
      sortValue: (e) => e.producer,
      cell: (e) => e.producer,
    },
    {
      key: 'model',
      header: t('usage.col.model'),
      mono: true,
      muted: true,
      sortValue: (e) => e.model,
      cell: (e) => e.model.replace(/^openrouter\//, ''),
    },
    {
      key: 'tokens',
      header: t('usage.col.tokens'),
      align: 'right',
      muted: true,
      sortValue: (e) => e.tokensIn + e.tokensOut,
      cell: (e) => fmtTokens(e.tokensIn + e.tokensOut),
    },
    {
      key: 'cost',
      header: t('usage.col.cost'),
      align: 'right',
      sortValue: (e) => e.costUsd ?? -1,
      cell: (e) =>
        e.costUsd == null ? (
          <span style={{ color: 'var(--muted)' }}>{t('usage.unpriced')}</span>
        ) : (
          fmtUsd(e.costUsd)
        ),
    },
  ];

  return (
    <>
      {/* Headline */}
      <div
        style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.8rem' }}
      >
        <SpentCard ledger={props.ledger} />
        <StatCard
          label={t('usage.tanach.perChapter')}
          value={fmtUsd(perChapter())}
          sub={t('usage.tanach.perChapter.sub', { count: fmtInt(chapters().length) })}
        />
        <StatCard
          label={t('usage.tanach.perCall')}
          value={fmtUsd(perCall())}
          sub={t('usage.tanach.perCall.sub')}
        />
      </div>
      <Show when={props.ledger.value()}>{(ledger) => <LedgerFacts ledger={ledger()} />}</Show>

      {/* Charts: the same 30 days as the card. */}
      <div style={{ display: 'flex', gap: '0.6rem', 'flex-wrap': 'wrap', 'margin-bottom': '1rem' }}>
        <ChartCard title={t('usage.chart.spend.title')} sub={t('usage.chart.spend.sub')}>
          <LineChart points={spendPoints()} color="#2a8a42" fmtValue={fmtUsd} />
        </ChartCard>
        <ChartCard title={t('usage.chart.perCall.title')} sub={t('usage.chart.perDaf.sub')}>
          <LineChart points={perCallPoints()} color="#b3541e" fmtValue={fmtUsd} />
        </ChartCard>
      </div>

      <Show when={props.ledger.value()}>
        {(ledger) => (
          <>
            <ByProducerSection id="tanach.byProducer" rows={ledger().byProducer} />
            <Show when={(ledger().byLang?.length ?? 0) > 0}>
              <ByLangSpendSection id="tanach.byLang" rows={ledger().byLang!} />
            </Show>
          </>
        )}
      </Show>

      <Collapsible
        id="tanach.byModel"
        title={t('usage.byModel')}
        sub={t('usage.byModel.sub', { count: fmtInt(modelRows().length) })}
      >
        <ModelCostTable rows={modelRows()} />
      </Collapsible>

      <Collapsible
        id="tanach.byChapter"
        title={t('usage.byChapter.title')}
        sub={t('usage.byChapter.sub', { count: fmtInt(chapters().length) })}
      >
        <DataTable
          columns={producerCols(
            () => Math.max(...refRows().map(([, b]) => b.costUsd), 1e-9),
            t('usage.col.chapter'),
          )}
          rows={refRows()}
          initialSort={{ key: 'cost', dir: 'desc' }}
          maxRows={20}
        />
      </Collapsible>

      <Collapsible
        id="tanach.recent"
        title={t('usage.recentCalls.title')}
        sub={t('usage.recentCalls.sub', { count: fmtInt(props.data.recent.length) })}
      >
        <DataTable
          columns={recentCols}
          rows={props.data.recent}
          initialSort={{ key: 'when', dir: 'desc' }}
          maxRows={20}
        />
      </Collapsible>
    </>
  );
}

export function UsagePage(props: {
  backHref?: string;
  backLabel?: string;
  reader?: StudyApp;
  /** From the router: everything after /usage/, which names the tab. */
  params?: { rest?: string };
  /** Whether this is the staging site. Read from the address when left out. */
  staging?: boolean;
}): JSX.Element {
  const readers = () => orderedReaders(props.reader);
  // Which site every tab reports on. It starts on the site this page is on.
  const [site, setSite] = createSignal<StudyApp>(readers()[0]);
  const [costRevision, refreshTanach] = createSignal(0);
  // One resource per section, each loading from its own endpoint and snapshotted
  // to localStorage for an instant first paint on the next visit.
  const cost = sectionResource<CostSectionData>('/api/usage/cost', null);
  // The 30-day spend behind the first Cost card, for the chosen site. Both
  // sites record each call's charge in one database, so it is one read.
  const ledger = sectionResource<LedgerSummary>(
    () => (site() === 'tanach' ? '/api/billing?site=tanach' : '/api/billing'),
    () => (site() === 'tanach' ? 'usage.snap.spend.tanach' : 'usage.snap.spend'),
    { accept: (data, address) => !address.includes('site=tanach') || data.app === 'tanach' },
  );
  const activity = sectionResource<ZoneActivity>(
    () => (site() === 'tanach' ? '/api/usage/activity?site=tanach' : '/api/usage/activity'),
    () => (site() === 'tanach' ? 'usage.snap.activity.tanach' : 'usage.snap.activity'),
    // A server from before the site switch ignores `site` and answers with
    // Talmud's numbers. Staging reads production, so it meets one whenever
    // production is a release behind. Never show that as Tanach's.
    { accept: answeredFor },
  );
  // Staging shows the live site's study counts, like its other numbers. Its
  // own are a click away there, for checking a new counter before release.
  // Only staging has two sets of counts. A local server has one.
  const onStaging =
    props.staging ??
    (typeof window !== 'undefined' && window.location.hostname.startsWith('staging.'));
  const [ownCounts, setOwnCounts] = createSignal(false);
  const study = sectionResource<StudyCount[]>(
    () => (ownCounts() ? '/api/usage/study?own=1' : '/api/usage/study'),
    null,
  );
  const studyLangs = sectionResource<StudyLangCount[]>(
    () => (ownCounts() ? '/api/usage/study-langs?own=1' : '/api/usage/study-langs'),
    null,
  );
  const surfaces = sectionResource<SurfaceUsage>('/api/usage/surfaces', 'usage.snap.surfaces');
  const telemetry = sectionResource<TelemetrySection>(
    () => (site() === 'tanach' ? '/api/usage/telemetry?site=tanach' : '/api/usage/telemetry'),
    () => (site() === 'tanach' ? 'usage.snap.telemetry.tanach' : 'usage.snap.telemetry'),
    { accept: answeredFor },
  );
  const health = sectionResource<HealthSectionData>('/api/usage/health', 'usage.snap.health');
  const cacheStats = sectionResource<CacheStats>('/api/admin/cache-stats', 'usage.snap.cacheStats');
  const llmCost = sectionResource<LlmCostData>('/api/admin/llm-cost', 'usage.snap.llmcost');

  // Which resources back each tab — drives both the manual refresh button and
  // the auto-refresh timer (only the visible tab revalidates).
  const tabRefetch: Record<string, () => void> = {
    traffic: () => {
      activity.refetch();
    },
    study: () => {
      study.refetch();
      studyLangs.refetch();
      surfaces.refetch();
    },
    api: surfaces.refetch,
    cost: () => {
      ledger.refetch();
      if (site() === 'tanach') {
        refreshTanach((revision) => revision + 1);
        return;
      }
      cost.refetch();
      cacheStats.refetch();
      llmCost.refetch();
    },
    health: () => {
      telemetry.refetch();
      // Queue errors, lint failures and cache coverage are Talmud's alone.
      if (site() === 'tanach') return;
      health.refetch();
      cacheStats.refetch();
    },
  };

  // The open tab is part of the address (/usage/cost), so Back steps through
  // tabs and a copied link opens the same one. A host that passes no params
  // (a page outside the router, a test) keeps the tab here instead.
  const [tab, setTab] = createSignal(() => tabFromRest(props.params?.rest) ?? 'traffic');
  const selectTab = (id: string) => {
    if (props.params) goTo(`${pageHref('usage', id)}${window.location.search}`, { scroll: false });
    else setTab(id);
  };

  const interval = setInterval(() => tabRefetch[tab()]?.(), 30000);
  onCleanup(() => clearInterval(interval));

  const busy = () =>
    cost.loading() ||
    activity.loading() ||
    telemetry.loading() ||
    health.loading() ||
    cacheStats.loading() ||
    llmCost.loading();

  return (
    <main
      class="page-shell usage-page"
      style={{
        '--page-max': '960px',
        'font-family': 'system-ui, -apple-system, sans-serif',
        color: 'var(--fg)',
      }}
    >
      <header class="responsive-row" style={{ 'margin-bottom': '1rem' }}>
        <h1
          style={{
            margin: 0,
            'font-size': '1.4rem',
            display: 'flex',
            'align-items': 'center',
            gap: '0.5rem',
          }}
        >
          {t('usage.title')}
          <Show when={busy()}>
            <Spinner />
          </Show>
        </h1>
        <a
          href={props.backHref ?? readerHref()}
          style={{ color: 'var(--muted)', 'font-size': '0.85rem', 'text-decoration': 'none' }}
        >
          {props.backLabel ?? t('usage.backToDaf')}
        </a>
        <SegmentedSwitch
          class="usage-site"
          label={t('usage.site')}
          value={site()}
          options={readers().map((reader) => ({ value: reader, label: `${reader}.dev` }))}
          onChange={setSite}
        />
        <Button type="button" onClick={() => tabRefetch[tab()]?.()} disabled={busy()}>
          {busy() ? t('usage.refreshing') : t('usage.refresh')}
        </Button>
      </header>

      {/* Tab bar */}
      <div class="usage-tabs">
        <For each={TABS}>
          {(tb) => {
            const active = () => tab() === tb.id;
            return (
              <FilterChip active={active()} onClick={() => selectTab(tb.id)}>
                {t(tb.labelKey)}
              </FilterChip>
            );
          }}
        </For>
      </div>

      <Show when={tab() === 'traffic'}>
        <SectionShell section={activity} skeletonRows={4}>
          {(a) => <ActivitySection activity={a()} />}
        </SectionShell>
      </Show>

      <Show when={tab() === 'study'}>
        {/* Outside the report: if staging's own counts fail to load, the way
            back to the live ones must still be on the page. */}
        <Show when={onStaging}>
          <p class="usage-own-counts">
            {t(ownCounts() ? 'usage.study.ownCounts' : 'usage.study.liveCounts')}{' '}
            <button type="button" onClick={() => setOwnCounts((own) => !own)}>
              {t(ownCounts() ? 'usage.study.showLive' : 'usage.study.showOwn')}
            </button>
          </p>
        </Show>
        <SectionShell section={study}>
          {(rows) => (
            <>
              <StudyUsage
                lang={lang()}
                rows={rows()}
                reader={props.reader}
                site={site()}
                openMcp={() => selectTab('api')}
              />
              <LanguagesUsedSection
                site={site()}
                studyLangs={studyLangs.value()}
                surfaceLangs={surfaces.value()?.apps[site()]?.byLang}
              />
            </>
          )}
        </SectionShell>
      </Show>
      <Show when={tab() === 'api'}>
        <SectionShell section={surfaces} skeletonRows={5}>
          {(u) => <ApiTab usage={u()} site={site()} />}
        </SectionShell>
      </Show>

      <Show when={tab() === 'cost'}>
        <Show
          when={site() === 'talmud'}
          fallback={<TanachCost revision={costRevision()} ledger={ledger} />}
        >
          <SectionShell section={cost} skeletonRows={6}>
            {(c) => <CostSection cost={c()} stats={cacheStats.value()} ledger={ledger} />}
          </SectionShell>
          <ByDafCostTable llmCost={llmCost.value()} />
        </Show>
      </Show>

      <Show when={tab() === 'health'}>
        {/* Both sites use the same Speed and Errors sections. Tanach's numbers
            are its calls to the model from the billing record, so the page says that,
            and leaves out what only Talmud records: cache use, queue errors
            and lint failures. */}
        <Show when={site() === 'tanach' && telemetry.value()}>
          <p style={{ color: 'var(--muted)', 'font-size': '0.82rem', 'margin-bottom': '1rem' }}>
            {t('usage.health.tanachSource')}
          </p>
        </Show>
        <SectionShell section={telemetry} skeletonRows={5}>
          {(tel) => (
            <>
              <SpeedSection telemetry={tel()} modelCalls={site() === 'tanach'} />
              <Show
                when={site() === 'talmud'}
                fallback={<ErrorsSection recentErrors={tel().recentErrors} modelCalls />}
              >
                <CacheSection telemetry={tel()} stats={cacheStats.value()} />
              </Show>
            </>
          )}
        </SectionShell>
        <Show when={site() === 'talmud'}>
          <SectionShell section={health} skeletonRows={4}>
            {(h) => (
              <ErrorsSection recentErrors={telemetry.value()?.recentErrors ?? []} health={h()} />
            )}
          </SectionShell>
        </Show>
      </Show>
    </main>
  );
}

function LineChart(props: {
  points: LinePoint[];
  height?: number;
  color?: string;
  fmtValue: (n: number) => string;
}): JSX.Element {
  return (
    <SharedLineChart
      {...props}
      fmtLabel={fmtDay}
      labels={{
        get empty() {
          return t('usage.chart.needData');
        },
        get estimated() {
          return t('usage.chart.estimated');
        },
        get measured() {
          return t('usage.chart.measured');
        },
        get est() {
          return t('usage.chart.est');
        },
        get title() {
          return t('usage.chart.timeSeries');
        },
      }}
    />
  );
}
