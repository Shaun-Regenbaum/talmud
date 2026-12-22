/**
 * Unified Follow-Along Demo Studio for demo.talmud.dev.
 *
 * Features:
 *   - Full 20-shiur catalog (+ original Berakhot 33a baseline) with filter & search
 *   - Async (pre-calculated), Realtime (live audio streaming), and My Voice (live mic)
 *     modes available for EVERY recording
 *   - Clear Contextual Anchors on all 20 recordings with interactive Aggressiveness selector
 *     (Off · Quiet · Balanced · Aggressive)
 *   - Authentic Vilna Tzurat HaDaf (via talmud.dev's DafRenderer + Mekorot fonts) for Gemara
 *     and Tanach.dev Mikraot Gedolot / Scroll styling for Chumash, Mishnah, Topical, and Custom
 *   - Custom Source Sheet / Text & Audio Upload to test live right in the browser
 */

import { createResource } from '@corpus/ui/resource';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { CustomUploadView } from './CustomUploadView';
import {
  type AnchorSensitivity,
  anchorKindLabel,
  type CorpusBucket,
  type DemoCatalog,
  type DemoCatalogSummary,
  type DemoClause,
  type DemoContextualAnchor,
  type DemoItemPayload,
  filterAnchorsBySensitivity,
  type HighlightState,
  type LiveEngineId,
  layoutStyleLabel,
  type PlayMode,
} from './catalogTypes';
import {
  IconArrowLeft,
  IconArrowRight,
  IconBookOpen,
  IconClose,
  IconExternalLink,
  IconMic,
  IconNote,
  IconPause,
  IconPlay,
  IconRadio,
  IconStop,
  IconUpload,
} from './icons';
import { BrowserLiveEngine, edgeAudioProxyUrl, resolveLiveEngine } from './liveEngine';
import { ShiurDemo } from './ShiurDemo';
import { TanachPageView } from './TanachPageView';
import { TzuratHaDafView } from './TzuratHaDafView';

function cleanNoteText(text: string): string {
  return text.replace(/\*+([^*]+)\*+/g, '$1');
}

const BASELINE_BERAKHOT: DemoCatalogSummary = {
  slug: 'berakhot-33a-silber',
  title: 'Amud Yomi: Berachos 33a-part1 (Full Reader Baseline)',
  speaker: 'Rabbi Shmuel Silber',
  bucket: 'gemara-daf',
  layoutStyle: 'tzurat-hadaf',
  tractate: 'Berakhot',
  pages: ['32b', '33a', '33b'],
  sourceMode: 'given',
  audioUrl: 'https://media.rabbisilber.com/audio/16235.mp3',
  fullDurationSec: 1027,
  trackedDurationSec: 1027,
  matchedRate: 0.88,
  clauseCount: 279,
  anchorCounts: { quiet: 2, balanced: 2, aggressive: 2 },
  refs: ['Berakhot 32b', 'Berakhot 33a'],
  isBaselineBerakhot: true,
};

async function fetchCatalog(): Promise<DemoCatalog> {
  const r = await fetch('/data/catalog.json');
  if (!r.ok) throw new Error(`Catalog unavailable (HTTP ${r.status})`);
  return (await r.json()) as DemoCatalog;
}

async function fetchItem(slug: string): Promise<DemoItemPayload> {
  const r = await fetch(`/data/items/${encodeURIComponent(slug)}.json`);
  if (!r.ok) throw new Error(`Could not load ${slug} (HTTP ${r.status})`);
  return (await r.json()) as DemoItemPayload;
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function findClauseAt(clauses: DemoClause[], t: number): DemoClause | null {
  if (!clauses.length) return null;
  let lo = 0;
  let hi = clauses.length - 1;
  let hit: DemoClause | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (clauses[mid].audioStart <= t) {
      hit = clauses[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return hit;
}

function pageFromRef(ref: string | undefined): string | null {
  if (!ref) return null;
  const m = /(\d+[ab])(?::|\b)/.exec(ref);
  return m ? m[1] : null;
}

export function FollowAlongHub() {
  const [catalog] = createResource(fetchCatalog);
  const [view, setView] = createSignal<'catalog' | 'item' | 'custom' | 'baseline'>('catalog');
  const [filter, setFilter] = createSignal<'all' | CorpusBucket>('all');
  const [search, setSearch] = createSignal('');

  const [selectedSlug, setSelectedSlug] = createSignal<string | null>(null);
  const [customItem, setCustomItem] = createSignal<DemoItemPayload | null>(null);
  const [loadedItem] = createResource(selectedSlug, fetchItem);

  const activeItem = createMemo<DemoItemPayload | null>(() => {
    if (customItem()) return customItem();
    return loadedItem() ?? null;
  });

  // Mode & anchor controls
  const [playMode, setPlayMode] = createSignal<PlayMode>('async');
  const [sensitivity, setSensitivity] = createSignal<AnchorSensitivity>('balanced');
  const [liveEngineId, setLiveEngineId] = createSignal<LiveEngineId>('auto');
  const [showEnglish, setShowEnglish] = createSignal(false);
  const [anchorDrawerOpen, setAnchorDrawerOpen] = createSignal(false);
  const [activeAnchor, setActiveAnchor] = createSignal<DemoContextualAnchor | null>(null);
  const [dismissedAnchorIds, setDismissedAnchorIds] = createSignal<Set<string>>(new Set());

  // Audio playback state (Async + Realtime audio)
  const [playing, setPlaying] = createSignal(false);
  const [curTime, setCurTime] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [speed, setSpeed] = createSignal(1);
  const [audioErr, setAudioErr] = createSignal('');

  // Active daf amud (for Tzurat HaDaf)
  const [activeDafPage, setActiveDafPage] = createSignal('11a');

  // Live streaming state (Realtime + Mic)
  const [liveRunning, setLiveRunning] = createSignal(false);
  const [liveStatus, setLiveStatus] = createSignal('Ready for live tracking');
  const [liveCaption, setLiveCaption] = createSignal('');
  const [liveHighlight, setLiveHighlight] = createSignal<HighlightState | null>(null);
  const [liveMetrics, setLiveMetrics] = createSignal({ updates: 0, lastMs: 0, tier: '' });
  const [liveAnchors, setLiveAnchors] = createSignal<DemoContextualAnchor[]>([]);
  const [liveError, setLiveError] = createSignal('');

  let audioEl: HTMLAudioElement | undefined;
  let liveController: BrowserLiveEngine | null = null;
  let realtimeAudioBound = false;

  const stopLiveEngine = () => {
    if (liveController) {
      liveController.close();
      liveController = null;
    }
    realtimeAudioBound = false;
    setLiveRunning(false);
  };

  onCleanup(() => {
    stopLiveEngine();
    audioEl?.pause();
  });

  const allCatalogItems = createMemo<DemoCatalogSummary[]>(() => {
    const items = catalog()?.items ?? [];
    return [...items, BASELINE_BERAKHOT];
  });

  const filteredItems = createMemo(() => {
    const f = filter();
    const q = search().trim().toLowerCase();
    return allCatalogItems().filter((it) => {
      if (f !== 'all' && it.bucket !== f) return false;
      if (q && !`${it.title} ${it.speaker} ${it.refs.join(' ')}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  });

  const openItem = (summary: DemoCatalogSummary, mode: PlayMode = 'async') => {
    stopLiveEngine();
    audioEl?.pause();
    setPlaying(false);
    setCurTime(0);
    setAudioErr('');
    setLiveError('');
    setLiveHighlight(null);
    setLiveCaption('');
    setLiveAnchors([]);
    setActiveAnchor(null);
    setDismissedAnchorIds(new Set<string>());
    setAnchorDrawerOpen(false);

    if (summary.isBaselineBerakhot && mode === 'async') {
      setView('baseline');
      return;
    }

    setCustomItem(null);
    setSelectedSlug(summary.slug);
    setPlayMode(mode);
    if (summary.pages?.[0]) setActiveDafPage(summary.pages[0]);
    setView('item');
  };

  const openCustomResult = (item: DemoItemPayload, startMode: 'mic' | 'realtime') => {
    stopLiveEngine();
    audioEl?.pause();
    setPlaying(false);
    setCurTime(0);
    setAudioErr('');
    setLiveError('');
    setLiveHighlight(null);
    setLiveCaption('');
    setLiveAnchors([]);
    setActiveAnchor(null);
    setSelectedSlug(null);
    setCustomItem(item);
    setPlayMode(startMode);
    setView('item');
  };

  const backToCatalog = () => {
    stopLiveEngine();
    audioEl?.pause();
    setPlaying(false);
    setView('catalog');
  };

  const clipStart = createMemo(() => activeItem()?.clipStartSec ?? 0);
  const clipEnd = createMemo(() => {
    const it = activeItem();
    const start = clipStart();
    if (it?.clipEndSec && it.clipEndSec > start) return it.clipEndSec;
    const d = duration();
    if (d > start) return d;
    return start + Math.max(1, it?.trackedDurationSec ?? it?.fullDurationSec ?? 1);
  });

  // When item loads, pick the first matched daf page automatically and jump to trimmed shiur start
  createEffect(
    () => activeItem(),
    (it) => {
      if (!it) return;
      const start = it.clipStartSec ?? 0;
      const end = it.clipEndSec ?? (it.trackedDurationSec || it.fullDurationSec || 0);
      setDuration(end);
      setCurTime(start);
      if (audioEl && audioEl.readyState >= 1) {
        audioEl.currentTime = start;
      }
      if (it.layoutStyle === 'tzurat-hadaf') {
        const firstMatchRef = it.clauses.find((c) => c.match)?.match?.ref;
        const pg = pageFromRef(firstMatchRef) ?? it.pages?.[0];
        if (pg) setActiveDafPage(pg);
      }
    },
  );

  // Current async clause & highlight
  const currentAsyncClause = createMemo<DemoClause | null>(() => {
    const it = activeItem();
    if (!it || playMode() !== 'async') return null;
    return findClauseAt(it.clauses, curTime());
  });

  const firstMatchClause = createMemo<DemoClause | null>(() => {
    const it = activeItem();
    if (!it) return null;
    return (
      it.clauses.find((c) => Boolean(c.highlight?.focus || c.highlight?.region || c.match)) ?? null
    );
  });

  const nextMatchClause = createMemo<DemoClause | null>(() => {
    const it = activeItem();
    if (!it || playMode() !== 'async') return null;
    const t = curTime();
    return (
      it.clauses.find(
        (c) =>
          c.audioStart > t + 0.5 && Boolean(c.highlight?.focus || c.highlight?.region || c.match),
      ) ?? null
    );
  });

  const activeHighlight = createMemo<HighlightState | null>(() => {
    if (playMode() === 'async') {
      return currentAsyncClause()?.highlight ?? null;
    }
    return liveHighlight();
  });

  // Auto-switch Tzurat HaDaf page when highlight moves between amudim
  createEffect(
    () => [activeHighlight(), activeItem()] as const,
    ([hl, it]) => {
      if (!hl || !it || it.layoutStyle !== 'tzurat-hadaf') return;
      const pg = pageFromRef(hl.focus?.ref ?? hl.region?.ref);
      if (pg && it.pages?.includes(pg) && pg !== activeDafPage()) {
        setActiveDafPage(pg);
      }
    },
  );

  // Visible anchors filtered by chosen Anchor Sensitivity (Off / Quiet / Balanced / Aggressive)
  const visibleAnchors = createMemo<DemoContextualAnchor[]>(() => {
    const it = activeItem();
    const sens = sensitivity();
    if (sens === 'off') return [];
    const base = it ? filterAnchorsBySensitivity(it.anchors, sens) : [];
    const live = filterAnchorsBySensitivity(liveAnchors(), sens);
    if (playMode() === 'async') return base;
    // In Realtime / Mic mode show both live-detected anchors and item's pre-indexed spots
    return [...live, ...base];
  });

  // In Async mode, auto-surface contextual anchor toast when playback enters an active anchor's window
  createEffect(
    () => [playMode(), curTime(), visibleAnchors(), dismissedAnchorIds()] as const,
    ([mode, t, anchors, dismissed]) => {
      if (mode !== 'async') return;
      const hit = anchors.find(
        (a) => t >= a.audioStart - 0.5 && t <= a.audioStart + 14 && !dismissed.has(a.id),
      );
      if (hit && activeAnchor()?.id !== hit.id) {
        setActiveAnchor(hit);
      }
    },
  );

  // Switch between Async / Realtime / Mic modes cleanly
  const switchMode = (next: PlayMode) => {
    if (next === playMode()) return;
    stopLiveEngine();
    audioEl?.pause();
    setPlaying(false);
    setLiveError('');
    setLiveCaption('');
    setLiveHighlight(null);
    setActiveAnchor(null);
    setPlayMode(next);
    setLiveStatus(
      next === 'mic'
        ? 'Press Start Mic and read or explain any passage aloud'
        : next === 'realtime'
          ? 'Press Play Live — tracks audio in real time with zero pre-calculated highlights'
          : 'Pre-calculated high-accuracy tracking',
    );
  };

  const startLiveSession = async (source: 'audio' | 'mic') => {
    const it = activeItem();
    if (!it) return;
    stopLiveEngine();
    setLiveError('');
    setLiveCaption('');
    setLiveMetrics({ updates: 0, lastMs: 0, tier: '' });
    setLiveRunning(true);

    const edgeUrl = catalog()?.edgeUrl ?? 'https://follow-along-edge.402.workers.dev';
    const initialPageHint =
      it.layoutStyle === 'tzurat-hadaf' && it.tractate
        ? `${it.tractate} ${activeDafPage()}`
        : undefined;
    const ctrl = new BrowserLiveEngine({
      edgeUrl,
      engine: liveEngineId(),
      documents: it.documents,
      title: it.title,
      initialPageHint,
      getSensitivity: () => sensitivity(),
      getAudioSec: () => (source === 'audio' ? (audioEl?.currentTime ?? 0) : curTime()),
      onStatus: (s) => setLiveStatus(s),
      onCaption: (c) => setLiveCaption(c),
      onMatch: (ev) => {
        setLiveHighlight(ev.highlight);
        setLiveMetrics((m) => ({
          updates: m.updates + 1,
          lastMs: ev.latencyMs,
          tier: ev.tier === 'tier0' ? 'Tier 0 instant' : 'CF Clef-2',
        }));
      },
      onAnchor: (anc) => {
        setLiveAnchors((prev) => [anc, ...prev].slice(0, 20));
        setActiveAnchor(anc);
      },
      onError: (msg) => setLiveError(msg),
    });
    liveController = ctrl;

    try {
      if (source === 'mic') {
        await ctrl.startFromMicrophone();
      } else if (audioEl) {
        if (audioEl.currentTime < clipStart() - 0.5 || audioEl.currentTime >= clipEnd() - 0.5) {
          audioEl.currentTime = clipStart();
          setCurTime(clipStart());
        }
        if (!realtimeAudioBound) {
          realtimeAudioBound = true;
          await ctrl.startFromAudioElement(audioEl);
        }
        await audioEl.play();
        setPlaying(true);
      }
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : String(err));
      stopLiveEngine();
    }
  };

  const toggleAudioPlay = async () => {
    if (!audioEl) return;
    if (playMode() === 'realtime') {
      if (liveRunning() && !audioEl.paused) {
        audioEl.pause();
        stopLiveEngine();
        setPlaying(false);
        return;
      }
      await startLiveSession('audio');
      return;
    }
    if (!audioEl.paused) {
      audioEl.pause();
      return;
    }
    try {
      setAudioErr('');
      if (audioEl.currentTime < clipStart() - 0.5 || audioEl.currentTime >= clipEnd() - 0.5) {
        audioEl.currentTime = clipStart();
        setCurTime(clipStart());
      }
      await audioEl.play();
    } catch {
      setAudioErr('Audio playback blocked — click Play again or check connection.');
    }
  };

  const seekTo = (sec: number) => {
    if (!audioEl) return;
    const minT = clipStart();
    const maxT = Math.max(minT + 1, clipEnd());
    const clamped = Math.max(minT, Math.min(maxT, sec));
    audioEl.currentTime = clamped;
    setCurTime(clamped);
  };

  const resolvedAudioSrc = createMemo(() => {
    const it = activeItem();
    if (!it?.audioUrl) return '';
    if (playMode() === 'realtime') {
      const edgeUrl = catalog()?.edgeUrl ?? 'https://follow-along-edge.402.workers.dev';
      return edgeAudioProxyUrl(edgeUrl, it.audioUrl);
    }
    return it.audioUrl;
  });

  return (
    <div class="fa-shell">
      {/* Global Top Bar */}
      <header class="fa-topbar">
        <div class="fa-topbar-inner">
          <button type="button" class="fa-brand" onClick={backToCatalog}>
            <span class="fa-brand-mark">ש</span>
            <div>
              <strong>Follow-Along</strong>
              <span class="fa-brand-sub">demo.talmud.dev</span>
            </div>
          </button>

          <Show
            when={view() === 'item' && activeItem()}
            fallback={
              <div class="fa-top-right">
                <Show when={view() !== 'catalog'}>
                  <button type="button" class="fa-btn" onClick={backToCatalog}>
                    <IconArrowLeft size={13} />
                    <span>All Shiurim</span>
                  </button>
                </Show>
                <button
                  type="button"
                  class={{ 'fa-btn': true, primary: view() !== 'custom' }}
                  onClick={() => {
                    stopLiveEngine();
                    setView('custom');
                  }}
                >
                  <IconUpload size={13} />
                  <span>Custom Text / Upload</span>
                </button>
              </div>
            }
          >
            {(it) => (
              <div class="fa-item-controls">
                <button type="button" class="fa-btn" onClick={backToCatalog}>
                  <IconArrowLeft size={13} />
                  <span>All 20</span>
                </button>

                {/* Async / Realtime / My Voice Switcher */}
                <fieldset class="fa-segmented" aria-label="Playback mode">
                  <Show when={it().clauses.length > 0}>
                    <button
                      type="button"
                      class={{ active: playMode() === 'async' }}
                      onClick={() => switchMode('async')}
                    >
                      <IconPlay size={11} />
                      <span>Async</span>
                    </button>
                  </Show>
                  <Show when={Boolean(it().audioUrl)}>
                    <button
                      type="button"
                      class={{ active: playMode() === 'realtime' }}
                      onClick={() => switchMode('realtime')}
                    >
                      <IconRadio size={13} />
                      <span>Realtime</span>
                    </button>
                  </Show>
                  <button
                    type="button"
                    class={{ active: playMode() === 'mic' }}
                    onClick={() => switchMode('mic')}
                  >
                    <IconMic size={13} />
                    <span>My Voice</span>
                  </button>
                </fieldset>

                {/* Anchor Aggressiveness Selector */}
                <div
                  class="fa-anchor-bar"
                  title="Control how aggressively contextual anchors appear"
                >
                  <span class="fa-anchor-lbl">Anchors:</span>
                  <fieldset class="fa-segmented compact" aria-label="Anchor aggressiveness">
                    {(['off', 'quiet', 'balanced', 'aggressive'] as AnchorSensitivity[]).map(
                      (lvl) => (
                        <button
                          type="button"
                          class={{ active: sensitivity() === lvl }}
                          onClick={() => {
                            setSensitivity(lvl);
                            if (lvl === 'off') setActiveAnchor(null);
                          }}
                        >
                          {lvl === 'off'
                            ? 'Off'
                            : lvl === 'quiet'
                              ? 'Quiet'
                              : lvl === 'balanced'
                                ? 'Balanced'
                                : 'Aggressive'}
                        </button>
                      ),
                    )}
                  </fieldset>
                  <button
                    type="button"
                    class={{ 'fa-btn': true, active: anchorDrawerOpen() }}
                    onClick={() => setAnchorDrawerOpen(!anchorDrawerOpen())}
                  >
                    <IconNote size={13} />
                    <span>{visibleAnchors().length}</span>
                  </button>
                </div>

                <Show when={it().layoutStyle !== 'tzurat-hadaf'}>
                  <button
                    type="button"
                    class={{ 'fa-btn': true, active: showEnglish() }}
                    onClick={() => setShowEnglish(!showEnglish())}
                  >
                    En
                  </button>
                </Show>
              </div>
            )}
          </Show>
        </div>
      </header>

      {/* VIEW 1: Original Berakhot 33a Full DafViewer Baseline */}
      <Show when={view() === 'baseline'}>
        <ShiurDemo />
      </Show>

      {/* VIEW 2: Custom Upload / Sefaria Source Sheet */}
      <Show when={view() === 'custom'}>
        <CustomUploadView onBack={backToCatalog} onLaunch={openCustomResult} />
      </Show>

      {/* VIEW 3: 20-Shiur Catalog Table */}
      <Show when={view() === 'catalog'}>
        <main class="fa-catalog-wrap">
          <div class="fa-hero">
            <div>
              <h1>Live &amp; Async Audio Follow-Along</h1>
              <p>
                Pick any of the 20 Torah recordings to follow in <strong>Async</strong>{' '}
                (pre-calculated),
                <strong> Realtime</strong> (live streaming), or <strong>My Voice</strong> (your own
                microphone). Talmud classes use the printed Vilna <em>Tzurat HaDaf</em>; Chumash,
                Mishnah, and topical talks use
                <em> Tanach.dev</em> styling.
              </p>
            </div>
            <button type="button" class="fa-btn primary lg" onClick={() => setView('custom')}>
              <IconUpload size={14} />
              <span>Upload Source Sheet / Text</span>
            </button>
          </div>

          <div class="fa-filter-bar">
            <div class="fa-filter-pills">
              <button
                type="button"
                class={{ 'fa-btn': true, active: filter() === 'all' }}
                onClick={() => setFilter('all')}
              >
                All ({allCatalogItems().length})
              </button>
              <button
                type="button"
                class={{ 'fa-btn': true, active: filter() === 'gemara-daf' }}
                onClick={() => setFilter('gemara-daf')}
              >
                Gemara · Tzurat HaDaf (
                {allCatalogItems().filter((i) => i.bucket === 'gemara-daf').length})
              </button>
              <button
                type="button"
                class={{ 'fa-btn': true, active: filter() === 'structured-text' }}
                onClick={() => setFilter('structured-text')}
              >
                Mishnah &amp; Chumash · Tanach (
                {allCatalogItems().filter((i) => i.bucket === 'structured-text').length})
              </button>
              <button
                type="button"
                class={{ 'fa-btn': true, active: filter() === 'topical-search' }}
                onClick={() => setFilter('topical-search')}
              >
                Search-First Topical (
                {allCatalogItems().filter((i) => i.bucket === 'topical-search').length})
              </button>
            </div>
            <input
              type="search"
              class="fa-search"
              placeholder="Filter by tractate, topic, or speaker..."
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
            />
          </div>

          <Show
            when={!catalog.loading}
            fallback={<div class="fa-daf-loading">Loading 20-shiur catalog...</div>}
          >
            <div class="fa-table-card">
              <table class="fa-table">
                <thead>
                  <tr>
                    <th>Recording</th>
                    <th>Page Style</th>
                    <th>Anchors (Quiet / Bal / Aggr)</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={filteredItems()}>
                    {(item) => (
                      <tr onClick={() => openItem(item, 'async')}>
                        <td>
                          <div class="fa-row-title">{item.title}</div>
                          <div class="fa-row-sub">
                            {item.speaker ? `${item.speaker} · ` : ''}
                            {item.refs.slice(0, 3).join(', ')}
                            {item.sourceMode === 'search-first' ? ' (auto-found)' : ''}
                          </div>
                        </td>
                        <td>
                          <span class={`fa-pill ${item.layoutStyle}`}>
                            {layoutStyleLabel(item.layoutStyle)}
                          </span>
                        </td>
                        <td class="fa-mono">
                          <span class="fa-anchor-count-cell">
                            <IconNote size={12} />
                            <span>
                              {item.anchorCounts.quiet} / {item.anchorCounts.balanced} /{' '}
                              {item.anchorCounts.aggressive}
                            </span>
                          </span>
                        </td>
                        <td>
                          <div class="fa-row-actions">
                            <button
                              type="button"
                              class="fa-btn sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openItem(item, 'async');
                              }}
                            >
                              <IconPlay size={11} />
                              <span>Async</span>
                            </button>
                            <button
                              type="button"
                              class="fa-btn sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openItem(item, 'realtime');
                              }}
                            >
                              <IconRadio size={13} />
                              <span>Live</span>
                            </button>
                            <button
                              type="button"
                              class="fa-btn sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openItem(item, 'mic');
                              }}
                            >
                              <IconMic size={13} />
                              <span>Mic</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </Show>
        </main>
      </Show>

      {/* VIEW 4: Unified Reader & Live Player for Any Item (20 Shiurim + Custom) */}
      <Show when={view() === 'item'}>
        <Show
          when={activeItem()}
          fallback={<div class="fa-daf-loading">Loading shiur &amp; contextual anchors...</div>}
        >
          {(item) => (
            <main class="fa-reader-main">
              {/* Sub-header with item title & live engine bar when in Realtime/Mic mode */}
              <div class="fa-item-banner">
                <div>
                  <h1>{item().title}</h1>
                  <div class="fa-item-meta">
                    <span class={`fa-pill ${item().layoutStyle}`}>
                      {layoutStyleLabel(item().layoutStyle)}
                    </span>
                    <Show when={item().speaker}>
                      <span>{item().speaker}</span>
                    </Show>
                    <span>
                      Mode:{' '}
                      <strong>
                        {playMode() === 'async'
                          ? 'Async (Pre-calculated)'
                          : playMode() === 'realtime'
                            ? 'Realtime (Zero pre-calc)'
                            : 'Live Microphone (Your Voice)'}
                      </strong>
                    </span>
                    <Show when={(item().clipStartSec ?? 0) > 0}>
                      <span class="fa-pill muted">
                        Trimmed to shiur · starts {fmtSec(item().clipStartSec!)}
                      </span>
                    </Show>
                  </div>
                </div>

                <Show when={playMode() !== 'async'}>
                  <div class="fa-live-toolbar">
                    <select
                      class="fa-select"
                      value={liveEngineId()}
                      onChange={(e) => {
                        setLiveEngineId(e.currentTarget.value as LiveEngineId);
                        if (liveRunning()) {
                          void startLiveSession(playMode() === 'mic' ? 'mic' : 'audio');
                        }
                      }}
                    >
                      <option value="auto">
                        Auto (
                        {resolveLiveEngine('auto', item().documents) === 'cf-flux'
                          ? 'CF Edge Flux · ~0.49s English'
                          : 'Soniox EU v4 · ~0.96s Hebrew'}
                        )
                      </option>
                      <option value="soniox-v4">Soniox EU v4 Hebrew + CF Clef-2 (~0.96s)</option>
                      <option value="cf-flux">CF Edge Flux + Clef-2 (~0.49s · English)</option>
                      <option value="dual-dg-eu">
                        Dual-Stream (CF Flux + Deepgram EU He · ~0.49s)
                      </option>
                    </select>
                    <Show when={playMode() === 'mic'}>
                      <button
                        type="button"
                        class={{ 'fa-btn': true, primary: !liveRunning(), danger: liveRunning() }}
                        onClick={() => {
                          if (liveRunning()) stopLiveEngine();
                          else void startLiveSession('mic');
                        }}
                      >
                        <Show
                          when={liveRunning()}
                          fallback={
                            <>
                              <IconMic size={13} />
                              <span>Start Live Mic</span>
                            </>
                          }
                        >
                          <IconStop size={12} />
                          <span>Stop Mic</span>
                        </Show>
                      </button>
                    </Show>
                  </div>
                </Show>
              </div>

              <Show when={playMode() !== 'async'}>
                <div class="fa-live-strip">
                  <div class="fa-live-strip-top">
                    <span>
                      <Show when={liveRunning()}>
                        <span class="fa-live-dot" />
                      </Show>
                      {liveStatus()}
                    </span>
                    <span class="fa-mono">
                      Updates: {liveMetrics().updates} · Match:{' '}
                      {liveMetrics().lastMs ? `${liveMetrics().lastMs}ms` : '—'} (
                      {liveMetrics().tier || 'idle'})
                    </span>
                  </div>
                  <Show when={liveCaption()}>
                    <div class="fa-live-caption" dir="auto">
                      {liveCaption()}
                    </div>
                  </Show>
                  <Show when={liveError()}>
                    <div class="fa-error-banner">{liveError()}</div>
                  </Show>
                </div>
              </Show>

              {/* Main Page Layout: Tzurat HaDaf (Gemara) OR Tanach.dev Style (Everything Else) */}
              <Show
                when={
                  item().layoutStyle === 'tzurat-hadaf' && item().tractate && item().pages?.length
                }
                fallback={
                  <TanachPageView
                    layoutStyle={item().layoutStyle}
                    documents={item().documents}
                    highlight={activeHighlight()}
                    anchors={visibleAnchors()}
                    activeAnchorId={activeAnchor()?.id ?? null}
                    showEnglish={showEnglish()}
                    onClickAnchor={(a) => setActiveAnchor(a)}
                    onClickSegment={(segId) => {
                      if (playMode() !== 'async') return;
                      const hit = item().clauses.find((c) => c.match?.segmentId === segId);
                      if (hit) seekTo(hit.audioStart + 0.05);
                    }}
                  />
                }
              >
                <TzuratHaDafView
                  tractate={item().tractate!}
                  pages={item().pages!}
                  activePage={activeDafPage()}
                  onSelectPage={(pg) => {
                    setActiveDafPage(pg);
                    if (liveController && item().tractate) {
                      liveController.setActivePage(`${item().tractate} ${pg}`);
                    }
                  }}
                  highlight={activeHighlight()}
                  anchors={visibleAnchors()}
                  activeAnchorId={activeAnchor()?.id ?? null}
                  onClickAnchor={(a) => setActiveAnchor(a)}
                />
              </Show>

              {/* Floating Researched Contextual Note Card */}
              <Show when={activeAnchor()}>
                {(anc) => (
                  <aside class="fa-anchor-toast" role="dialog" aria-label="Contextual note">
                    <div class="fa-anchor-toast-head">
                      <span class="fa-anchor-kind">{anchorKindLabel(anc().kind)}</span>
                      <span class="fa-mono">{Math.round(anc().score * 100)}%</span>
                      <button
                        type="button"
                        class="fa-toast-close"
                        aria-label="Dismiss note"
                        onClick={() => {
                          setDismissedAnchorIds((prev) => new Set([...prev, anc().id]));
                          setActiveAnchor(null);
                        }}
                      >
                        <IconClose size={15} />
                      </button>
                    </div>
                    <h3>{cleanNoteText(anc().title)}</h3>
                    <p class="fa-anchor-body">{cleanNoteText(anc().body)}</p>

                    <Show when={anc().whyHere}>
                      <div class="fa-anchor-section">
                        <span class="fa-anchor-sec-lbl">In this shiur</span>
                        <p>{cleanNoteText(anc().whyHere!)}</p>
                      </div>
                    </Show>

                    <Show when={anc().deeperContext}>
                      <div class="fa-anchor-section">
                        <span class="fa-anchor-sec-lbl">Extra context</span>
                        <p>{cleanNoteText(anc().deeperContext!)}</p>
                      </div>
                    </Show>

                    <Show when={anc().sourceExcerpt}>
                      {(src) => (
                        <div class="fa-anchor-source-box">
                          <div class="fa-anchor-source-head">
                            <span class="fa-anchor-source-ref">
                              <IconBookOpen size={12} />
                              <span>{src().ref}</span>
                            </span>
                            <a
                              href={src().url}
                              target="_blank"
                              rel="noopener noreferrer"
                              class="fa-anchor-source-link"
                            >
                              <span>Sefaria</span>
                              <IconExternalLink size={11} />
                            </a>
                          </div>
                          <Show when={src().he}>
                            <div class="fa-anchor-source-he" dir="rtl">
                              {src().he}
                            </div>
                          </Show>
                          <Show when={src().en}>
                            <div class="fa-anchor-source-en">{src().en}</div>
                          </Show>
                        </div>
                      )}
                    </Show>

                    <Show when={anc().quote && !anc().sourceExcerpt}>
                      <div class="fa-anchor-quote" dir="auto">
                        {anc().quote}
                      </div>
                    </Show>

                    <div class="fa-anchor-foot">
                      <span>{anc().ref ?? anc().term}</span>
                      <Show when={playMode() === 'async' && !anc().liveDetected}>
                        <button
                          type="button"
                          class="fa-btn sm"
                          onClick={() => seekTo(anc().audioStart)}
                        >
                          Jump to {fmtSec(Math.max(0, anc().audioStart - clipStart()))}
                        </button>
                      </Show>
                    </div>
                  </aside>
                )}
              </Show>

              {/* Slide-over Anchors Drawer */}
              <Show when={anchorDrawerOpen()}>
                <button
                  type="button"
                  class="fa-drawer-backdrop"
                  aria-label="Close contextual notes"
                  onClick={() => setAnchorDrawerOpen(false)}
                />
                <aside class="fa-drawer">
                  <div class="fa-drawer-head">
                    <div>
                      <strong>Contextual Notes ({visibleAnchors().length})</strong>
                      <span>
                        Sensitivity: <b>{sensitivity()}</b> · Change above to see fewer or more
                      </span>
                    </div>
                    <button
                      type="button"
                      class="fa-btn sm"
                      aria-label="Close drawer"
                      onClick={() => setAnchorDrawerOpen(false)}
                    >
                      <IconClose size={14} />
                    </button>
                  </div>
                  <div class="fa-drawer-list">
                    <Show
                      when={visibleAnchors().length > 0}
                      fallback={
                        <p class="fa-drawer-empty">
                          {sensitivity() === 'off'
                            ? 'Anchors are turned off. Pick Quiet, Balanced, or Aggressive above.'
                            : 'No anchors yet at this sensitivity. Try Balanced or Aggressive, or speak in Live mode.'}
                        </p>
                      }
                    >
                      <For each={visibleAnchors()}>
                        {(anc) => (
                          <button
                            type="button"
                            class={{
                              'fa-drawer-item': true,
                              active: activeAnchor()?.id === anc.id,
                            }}
                            onClick={() => {
                              setActiveAnchor(anc);
                              if (playMode() === 'async' && !anc.liveDetected) {
                                seekTo(anc.audioStart);
                              }
                            }}
                          >
                            <div class="fa-drawer-item-top">
                              <span class="fa-anchor-kind">{anchorKindLabel(anc.kind)}</span>
                              <span class="fa-mono">
                                {fmtSec(Math.max(0, anc.audioStart - clipStart()))} ·{' '}
                                {Math.round(anc.score * 100)}%
                              </span>
                            </div>
                            <strong>{cleanNoteText(anc.title)}</strong>
                            <p>{cleanNoteText(anc.body)}</p>
                            <Show when={anc.whyHere}>
                              <p class="fa-drawer-sub">{cleanNoteText(anc.whyHere!)}</p>
                            </Show>
                            <div class="fa-drawer-meta-row">
                              <Show when={anc.ref}>
                                <span class="fa-drawer-ref">{anc.ref}</span>
                              </Show>
                              <Show when={anc.sourceExcerpt}>
                                {(src) => (
                                  <span class="fa-drawer-src-pill">
                                    <IconBookOpen size={11} />
                                    <span>{src().ref}</span>
                                  </span>
                                )}
                              </Show>
                            </div>
                          </button>
                        )}
                      </For>
                    </Show>
                  </div>
                </aside>
              </Show>

              {/* Bottom Audio Player Dock (Async + Realtime Audio modes) */}
              <Show when={playMode() !== 'mic' && Boolean(item().audioUrl)}>
                <div class="fa-dock">
                  <audio
                    ref={audioEl}
                    src={resolvedAudioSrc()}
                    crossorigin={playMode() === 'realtime' ? 'anonymous' : undefined}
                    preload="metadata"
                    onLoadedMetadata={() => {
                      if (audioEl?.duration && Number.isFinite(audioEl.duration)) {
                        const end =
                          item().clipEndSec && item().clipEndSec! > clipStart()
                            ? Math.min(audioEl.duration, item().clipEndSec!)
                            : playMode() === 'async' && item().trackedDurationSec
                              ? Math.min(audioEl.duration, clipStart() + item().trackedDurationSec)
                              : audioEl.duration;
                        setDuration(end);
                        if (clipStart() > 0 && audioEl.currentTime < clipStart() - 0.5) {
                          audioEl.currentTime = clipStart();
                          setCurTime(clipStart());
                        }
                      }
                    }}
                    onTimeUpdate={() => {
                      const t = audioEl?.currentTime ?? 0;
                      setCurTime(t);
                      if (audioEl && !audioEl.paused && clipEnd() > clipStart() && t >= clipEnd()) {
                        audioEl.pause();
                        if (playMode() === 'realtime') stopLiveEngine();
                      }
                    }}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onError={() => setAudioErr('Audio stream could not load in this browser.')}
                  >
                    <track kind="captions" srclang="en" label="Live captions" />
                  </audio>

                  <div class="fa-dock-row">
                    <button
                      type="button"
                      class="fa-play-btn"
                      aria-label={playing() ? 'Pause' : 'Play'}
                      onClick={() => void toggleAudioPlay()}
                    >
                      <Show when={playing()} fallback={<IconPlay size={15} />}>
                        <IconPause size={15} />
                      </Show>
                    </button>

                    <Show when={playMode() === 'async'}>
                      <button
                        type="button"
                        class="fa-btn sm"
                        onClick={() => seekTo(curTime() - 10)}
                      >
                        -10s
                      </button>
                      <button
                        type="button"
                        class="fa-btn sm"
                        onClick={() => seekTo(curTime() + 10)}
                      >
                        +10s
                      </button>
                    </Show>

                    <div class="fa-scrubber-wrap">
                      <div class="fa-anchor-ticks">
                        <For each={visibleAnchors()}>
                          {(anc) => {
                            const span = Math.max(1, clipEnd() - clipStart());
                            const pct = Math.max(
                              0,
                              Math.min(100, ((anc.audioStart - clipStart()) / span) * 100),
                            );
                            return (
                              <span
                                class="fa-anchor-tick"
                                style={{ left: `${pct}%` }}
                                title={`${fmtSec(Math.max(0, anc.audioStart - clipStart()))} · ${anc.title}`}
                              />
                            );
                          }}
                        </For>
                      </div>
                      <input
                        type="range"
                        class="fa-scrubber"
                        min={Math.floor(clipStart())}
                        max={Math.max(Math.floor(clipStart()) + 1, Math.floor(clipEnd()))}
                        step="0.2"
                        value={Math.max(clipStart(), curTime())}
                        onInput={(e) => seekTo(Number(e.currentTarget.value))}
                      />
                    </div>

                    <span class="fa-mono">
                      {fmtSec(Math.max(0, curTime() - clipStart()))} /{' '}
                      {fmtSec(Math.max(1, clipEnd() - clipStart()))}
                    </span>

                    <select
                      class="fa-select sm"
                      value={speed()}
                      onChange={(e) => {
                        const v = Number(e.currentTarget.value);
                        setSpeed(v);
                        if (audioEl) audioEl.playbackRate = v;
                      }}
                    >
                      <option value="1">1×</option>
                      <option value="1.25">1.25×</option>
                      <option value="1.5">1.5×</option>
                      <option value="2">2×</option>
                    </select>
                  </div>

                  <div class="fa-dock-sub">
                    <span class="fa-dock-caption" dir="auto">
                      {playMode() === 'async'
                        ? (currentAsyncClause()?.raw ?? 'Press Play to follow along on the page.')
                        : liveCaption() || 'Press Play to stream live audio to the edge matcher.'}
                    </span>
                    <Show
                      when={activeHighlight()?.focus?.ref ?? activeHighlight()?.region?.ref}
                      fallback={
                        <Show when={playMode() === 'async'}>
                          <div class="fa-intro-hint">
                            <Show
                              when={
                                firstMatchClause() &&
                                (firstMatchClause()?.audioStart ?? 0) - curTime() > 3
                              }
                              fallback={
                                <Show
                                  when={nextMatchClause()}
                                  fallback={
                                    <span class="fa-pill muted">Commentary / off-page</span>
                                  }
                                >
                                  {(nxt) => (
                                    <>
                                      <span class="fa-pill muted">Outside text</span>
                                      <button
                                        type="button"
                                        class="fa-btn sm"
                                        onClick={() => seekTo(nxt().audioStart + 0.1)}
                                      >
                                        <span>
                                          Next match{' '}
                                          {fmtSec(Math.max(0, nxt().audioStart - clipStart()))}
                                        </span>
                                        <IconArrowRight size={12} />
                                      </button>
                                    </>
                                  )}
                                </Show>
                              }
                            >
                              <span class="fa-pill muted">
                                Intro · Text begins at{' '}
                                {fmtSec(Math.max(0, firstMatchClause()!.audioStart - clipStart()))}
                              </span>
                              <button
                                type="button"
                                class="fa-btn sm primary"
                                onClick={() => seekTo(firstMatchClause()!.audioStart + 0.1)}
                              >
                                <span>Skip intro</span>
                                <IconArrowRight size={12} />
                              </button>
                            </Show>
                          </div>
                        </Show>
                      }
                    >
                      {(ref) => <span class="fa-pill active-ref">{ref()}</span>}
                    </Show>
                  </div>

                  <Show when={audioErr()}>
                    <div class="fa-error-banner">{audioErr()}</div>
                  </Show>
                </div>
              </Show>
            </main>
          )}
        </Show>
      </Show>
    </div>
  );
}
