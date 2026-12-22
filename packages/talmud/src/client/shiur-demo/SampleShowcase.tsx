/**
 * Clean, distraction-free showcase for `https://sample.talmud.dev`.
 *
 * One quiet top bar (sample picker + Async / Live / Mic toggle + link to all 20 demos),
 * the centered printed page taking almost the whole screen, a compact on-demand study note
 * drawer (never overlapping the player), and a slim bottom audio bar.
 */

import {
  type BrowserLiveEngine,
  createLiveFollowAlong,
  edgeAudioProxyUrl,
} from '@corpus/follow-along/browser';
import { createResource } from '@corpus/ui/resource';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import {
  anchorKindLabel,
  type DemoClause,
  type DemoContextualAnchor,
  type DemoItemPayload,
  filterAnchorsBySensitivity,
  type HighlightState,
  type PlayMode,
} from './catalogTypes';
import {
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
} from './icons';
import { TanachPageView } from './TanachPageView';
import { TzuratHaDafView } from './TzuratHaDafView';

interface FeaturedSample {
  slug: string;
  label: string;
  startHighlightSec: number;
}

const FEATURED_SAMPLES: FeaturedSample[] = [
  {
    slug: 'bava-batra-174-daf-hachaim',
    label: 'Talmud',
    startHighlightSec: 58,
  },
  {
    slug: 'chumash-rashi-shemini-chamishi',
    label: 'Chumash + Rashi',
    startHighlightSec: 12,
  },
  {
    slug: 'tzedaka-and-challa-schreiber',
    label: 'Source Sheet',
    startHighlightSec: 8,
  },
];

const EDGE_URL = 'https://follow-along-edge.402.workers.dev';

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function cleanNoteText(text: string): string {
  return text
    .replace(/&thinsp;/gi, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\*+([^*]+)\*+/g, '$1');
}

function pageFromRef(ref: string | undefined): string | null {
  if (!ref) return null;
  const m = /(\d+[ab])(?::|\b)/.exec(ref);
  return m ? m[1] : null;
}

function findClauseAt(clauses: DemoClause[], t: number): DemoClause | null {
  let hit: DemoClause | null = null;
  for (const c of clauses) {
    if (c.audioStart <= t + 0.15) hit = c;
    else break;
  }
  return hit;
}

async function fetchSampleItem(slug: string): Promise<DemoItemPayload> {
  const r = await fetch(`/data/items/${encodeURIComponent(slug)}.json`);
  if (!r.ok) throw new Error(`Failed to load sample ${slug}`);
  return (await r.json()) as DemoItemPayload;
}

export function SampleShowcase() {
  const [selectedSlug, setSelectedSlug] = createSignal(FEATURED_SAMPLES[0].slug);
  const [item] = createResource(selectedSlug, fetchSampleItem);

  const [playMode, setPlayMode] = createSignal<PlayMode>('async');
  const [playing, setPlaying] = createSignal(false);
  const [curTime, setCurTime] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [audioErr, setAudioErr] = createSignal('');
  const [activeDafPage, setActiveDafPage] = createSignal('174a');
  const [activeAnchor, setActiveAnchor] = createSignal<DemoContextualAnchor | null>(null);
  const [dismissedIds, setDismissedIds] = createSignal<Set<string>>(new Set());

  const [liveRunning, setLiveRunning] = createSignal(false);
  const [liveStatus, setLiveStatus] = createSignal('');
  const [liveCaption, setLiveCaption] = createSignal('');
  const [liveHighlight, setLiveHighlight] = createSignal<HighlightState | null>(null);
  const [liveLatencyMs, setLiveLatencyMs] = createSignal(0);
  const [liveError, setLiveError] = createSignal('');

  let audioEl: HTMLAudioElement | undefined;
  let liveController: BrowserLiveEngine | null = null;
  let realtimeAudioBound = false;

  const stopLive = () => {
    if (liveController) {
      liveController.close();
      liveController = null;
    }
    realtimeAudioBound = false;
    setLiveRunning(false);
  };

  onCleanup(() => {
    stopLive();
    audioEl?.pause();
  });

  const activeSampleMeta = createMemo(
    () => FEATURED_SAMPLES.find((s) => s.slug === selectedSlug()) ?? FEATURED_SAMPLES[0],
  );

  const clipStart = createMemo(() => item()?.clipStartSec ?? 0);
  const clipEnd = createMemo(() => {
    const it = item();
    const start = clipStart();
    if (it?.clipEndSec && it.clipEndSec > start) return it.clipEndSec;
    const d = duration();
    if (d > start) return d;
    return start + Math.max(1, it?.trackedDurationSec ?? it?.fullDurationSec ?? 1);
  });

  createEffect(
    () => item(),
    (it) => {
      if (!it) return;
      const start = it.clipStartSec ?? 0;
      const end = it.clipEndSec ?? (it.trackedDurationSec || it.fullDurationSec || 0);
      setDuration(end);
      const previewAt = start + activeSampleMeta().startHighlightSec;
      setCurTime(previewAt);
      if (audioEl && audioEl.readyState >= 1) {
        audioEl.currentTime = start;
      }
      if (it.layoutStyle === 'tzurat-hadaf') {
        const previewClause = findClauseAt(it.clauses, previewAt);
        const pg =
          pageFromRef(previewClause?.highlight?.focus?.ref ?? previewClause?.match?.ref) ??
          it.pages?.[0];
        if (pg) setActiveDafPage(pg);
      }
      // Keep the page clean on load — open notes on click or as the speaker reaches them
      setActiveAnchor(null);
      setDismissedIds(new Set<string>());
    },
  );

  const visibleAnchors = createMemo<DemoContextualAnchor[]>(() => {
    const it = item();
    if (!it) return [];
    return filterAnchorsBySensitivity(it.anchors, 'balanced');
  });

  const currentAsyncClause = createMemo<DemoClause | null>(() => {
    const it = item();
    if (!it || playMode() !== 'async') return null;
    return findClauseAt(it.clauses, curTime());
  });

  const activeHighlight = createMemo<HighlightState | null>(() => {
    if (playMode() === 'async') return currentAsyncClause()?.highlight ?? null;
    return liveHighlight();
  });

  const nearbyAnchor = createMemo<DemoContextualAnchor | null>(() => {
    const anchors = visibleAnchors();
    if (!anchors.length) return null;
    const t = curTime();
    return (
      anchors.find((a) => t >= a.audioStart - 1 && t <= a.audioStart + 18) ?? anchors[0] ?? null
    );
  });

  createEffect(
    () => [activeHighlight(), item()] as const,
    ([hl, it]) => {
      if (!hl || !it || it.layoutStyle !== 'tzurat-hadaf') return;
      const pg = pageFromRef(hl.focus?.ref ?? hl.region?.ref);
      if (pg && it.pages?.includes(pg) && pg !== activeDafPage()) {
        setActiveDafPage(pg);
      }
    },
  );

  createEffect(
    () => [playMode(), playing(), curTime(), visibleAnchors(), dismissedIds()] as const,
    ([mode, isPlaying, t, anchors, dismissed]) => {
      if (mode !== 'async' || !isPlaying) return;
      const hit = anchors.find(
        (a) => t >= a.audioStart - 0.5 && t <= a.audioStart + 12 && !dismissed.has(a.id),
      );
      if (hit && activeAnchor()?.id !== hit.id) {
        setActiveAnchor(hit);
      }
    },
  );

  const selectSample = (slug: string) => {
    if (slug === selectedSlug()) return;
    stopLive();
    audioEl?.pause();
    setPlaying(false);
    setAudioErr('');
    setLiveError('');
    setLiveHighlight(null);
    setLiveCaption('');
    setPlayMode('async');
    setSelectedSlug(slug);
  };

  const switchMode = (next: PlayMode) => {
    if (next === playMode()) return;
    stopLive();
    audioEl?.pause();
    setPlaying(false);
    setAudioErr('');
    setLiveError('');
    setLiveHighlight(null);
    setLiveCaption('');
    setPlayMode(next);
    setLiveStatus(
      next === 'mic'
        ? 'Click Start Mic and read any line on the page aloud.'
        : next === 'realtime'
          ? 'Press Play to track the recording live (no pre-computed timestamps).'
          : '',
    );
  };

  const startLiveSession = async (source: 'audio' | 'mic') => {
    const it = item();
    if (!it) return;
    stopLive();
    setLiveError('');
    setLiveCaption('');
    setLiveLatencyMs(0);
    setLiveRunning(true);

    const initialPageHint =
      it.layoutStyle === 'tzurat-hadaf' && it.tractate
        ? `${it.tractate} ${activeDafPage()}`
        : undefined;

    const ctrl = createLiveFollowAlong({
      edgeUrl: EDGE_URL,
      engine: 'auto',
      documents: it.documents,
      title: it.title,
      initialPageHint,
      anchorSensitivity: 'balanced',
      getAudioSec: () => (source === 'audio' ? (audioEl?.currentTime ?? 0) : curTime()),
      onStatus: (s) => setLiveStatus(s),
      onCaption: (c) => setLiveCaption(c),
      onMatch: (ev) => {
        setLiveHighlight(ev.highlight);
        setLiveLatencyMs(ev.latencyMs);
      },
      onAnchor: (anc) => setActiveAnchor(anc),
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
      stopLive();
    }
  };

  const togglePlay = async () => {
    if (!audioEl) return;
    if (playMode() === 'realtime') {
      if (liveRunning() && !audioEl.paused) {
        audioEl.pause();
        stopLive();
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
      const previewT = clipStart() + activeSampleMeta().startHighlightSec;
      if (
        audioEl.currentTime < clipStart() - 0.5 ||
        audioEl.currentTime >= clipEnd() - 0.5 ||
        Math.abs(curTime() - previewT) < 0.2
      ) {
        audioEl.currentTime = clipStart();
        setCurTime(clipStart());
      }
      await audioEl.play();
    } catch {
      setAudioErr('Audio playback was blocked — press Play again.');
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
    const it = item();
    if (!it?.audioUrl) return '';
    if (playMode() === 'realtime') return edgeAudioProxyUrl(EDGE_URL, it.audioUrl);
    return it.audioUrl;
  });

  return (
    <div class="fa-shell fa-sample-shell">
      {/* One quiet top bar — everything else is the page */}
      <header class="fa-topbar">
        <div class="fa-topbar-inner fa-sample-topbar">
          <a
            href="https://sample.talmud.dev"
            class="fa-brand"
            style={{ 'text-decoration': 'none' }}
          >
            <img src="/logo.png" alt="" class="fa-brand-logo" width="30" height="30" />
            <strong>Follow-Along</strong>
          </a>

          <div class="fa-sample-pills" role="tablist" aria-label="Choose a sample">
            <For each={FEATURED_SAMPLES}>
              {(sample) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedSlug() === sample.slug ? 'true' : 'false'}
                  class={{
                    'fa-sample-pill': true,
                    active: selectedSlug() === sample.slug,
                  }}
                  onClick={() => selectSample(sample.slug)}
                >
                  {sample.label}
                </button>
              )}
            </For>
          </div>

          <div class="fa-sample-right">
            <fieldset class="fa-segmented" aria-label="Mode">
              <button
                type="button"
                class={{ active: playMode() === 'async' }}
                onClick={() => switchMode('async')}
              >
                <IconPlay size={10} />
                <span>Async</span>
              </button>
              <button
                type="button"
                class={{ active: playMode() === 'realtime' }}
                onClick={() => switchMode('realtime')}
              >
                <IconRadio size={12} />
                <span>Live</span>
              </button>
              <button
                type="button"
                class={{ active: playMode() === 'mic' }}
                onClick={() => switchMode('mic')}
              >
                <IconMic size={12} />
                <span>Mic</span>
              </button>
            </fieldset>

            <a href="https://demo.talmud.dev" class="fa-sample-all-link">
              <span>All 20</span>
              <IconArrowRight size={12} />
            </a>
          </div>
        </div>
      </header>

      <main class="fa-sample-canvas">
        <Show when={playMode() !== 'async'}>
          <div class="fa-sample-live-bar">
            <div class="fa-sample-live-left">
              <Show when={liveRunning()}>
                <span class="fa-live-dot" />
              </Show>
              <span>{liveCaption() || liveStatus()}</span>
            </div>
            <div class="fa-sample-live-actions">
              <Show when={liveLatencyMs() > 0}>
                <span class="fa-mono">{liveLatencyMs()}ms</span>
              </Show>
              <Show when={playMode() === 'mic'}>
                <button
                  type="button"
                  class={{ 'fa-btn': true, primary: !liveRunning(), danger: liveRunning() }}
                  onClick={() => {
                    if (liveRunning()) stopLive();
                    else void startLiveSession('mic');
                  }}
                >
                  <Show
                    when={liveRunning()}
                    fallback={
                      <>
                        <IconMic size={13} />
                        <span>Start Mic</span>
                      </>
                    }
                  >
                    <IconStop size={12} />
                    <span>Stop</span>
                  </Show>
                </button>
              </Show>
            </div>
          </div>
          <Show when={liveError()}>
            <div class="fa-error-banner" style={{ 'margin-bottom': '12px' }}>
              {liveError()}
            </div>
          </Show>
        </Show>

        <Show when={item()} fallback={<div class="fa-daf-loading">Loading page...</div>}>
          {(it) => (
            <div class="fa-sample-page-wrap">
              <Show
                when={it().layoutStyle === 'tzurat-hadaf' && it().tractate && it().pages?.length}
                fallback={
                  <TanachPageView
                    layoutStyle={it().layoutStyle}
                    documents={it().documents}
                    highlight={activeHighlight()}
                    anchors={visibleAnchors()}
                    activeAnchorId={activeAnchor()?.id ?? null}
                    onClickAnchor={(a) => setActiveAnchor(a)}
                    autoScroll={playing() || liveRunning()}
                    onClickSegment={(segId) => {
                      if (playMode() !== 'async') return;
                      const hit = it().clauses.find((c) => c.match?.segmentId === segId);
                      if (hit) seekTo(hit.audioStart + 0.05);
                    }}
                  />
                }
              >
                <TzuratHaDafView
                  tractate={it().tractate!}
                  pages={it().pages!}
                  activePage={activeDafPage()}
                  onSelectPage={(pg) => {
                    setActiveDafPage(pg);
                    if (liveController && it().tractate) {
                      liveController.setActivePage(`${it().tractate} ${pg}`);
                    }
                  }}
                  highlight={activeHighlight()}
                  anchors={visibleAnchors()}
                  activeAnchorId={activeAnchor()?.id ?? null}
                  onClickAnchor={(a) => setActiveAnchor(a)}
                  autoScroll={playing() || liveRunning()}
                />
              </Show>
            </div>
          )}
        </Show>

        <footer class="fa-sample-footer">
          <a href="https://demo.talmud.dev">Explore all 20 recordings &amp; custom upload →</a>
        </footer>
      </main>

      {/* Compact on-demand Study Note popover (sits cleanly above the audio dock, never overlaps) */}
      <Show when={activeAnchor()}>
        {(anc) => (
          <aside class="fa-sample-popover" aria-label="Study note">
            <div class="fa-anchor-toast-head">
              <span class="fa-anchor-kind">{anchorKindLabel(anc().kind)}</span>
              <button
                type="button"
                class="fa-toast-close"
                aria-label="Close note"
                onClick={() => {
                  setDismissedIds((prev) => new Set([...prev, anc().id]));
                  setActiveAnchor(null);
                }}
              >
                <IconClose size={14} />
              </button>
            </div>
            <h3>{cleanNoteText(anc().title)}</h3>
            <p class="fa-anchor-body">{cleanNoteText(anc().body)}</p>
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
                      {cleanNoteText(src().he!)}
                    </div>
                  </Show>
                </div>
              )}
            </Show>
          </aside>
        )}
      </Show>

      {/* Slim bottom audio player */}
      <Show when={playMode() !== 'mic' && item()?.audioUrl}>
        <div class="fa-dock fa-sample-dock">
          <audio
            ref={audioEl}
            src={resolvedAudioSrc()}
            crossorigin={playMode() === 'realtime' ? 'anonymous' : undefined}
            preload="metadata"
            onLoadedMetadata={() => {
              const it = item();
              if (audioEl?.duration && Number.isFinite(audioEl.duration) && it) {
                const end =
                  it.clipEndSec && it.clipEndSec > clipStart()
                    ? Math.min(audioEl.duration, it.clipEndSec)
                    : audioEl.duration;
                setDuration(end);
              }
            }}
            onTimeUpdate={() => {
              const t = audioEl?.currentTime ?? 0;
              setCurTime(t);
              if (audioEl && !audioEl.paused && clipEnd() > clipStart() && t >= clipEnd()) {
                audioEl.pause();
                if (playMode() === 'realtime') stopLive();
              }
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setAudioErr('Audio stream could not load in this browser.')}
          >
            <track kind="captions" srclang="en" label="Captions" />
          </audio>

          <div class="fa-dock-row">
            <button
              type="button"
              class="fa-play-btn"
              aria-label={playing() ? 'Pause' : 'Play'}
              onClick={() => void togglePlay()}
            >
              <Show when={playing()} fallback={<IconPlay size={15} />}>
                <IconPause size={15} />
              </Show>
            </button>

            <div class="fa-scrubber-wrap">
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

            <Show when={nearbyAnchor()}>
              {(note) => (
                <button
                  type="button"
                  class={{
                    'fa-sample-note-btn': true,
                    active: Boolean(activeAnchor()),
                  }}
                  title={cleanNoteText(note().title)}
                  onClick={() => setActiveAnchor((cur) => (cur ? null : note()))}
                >
                  <IconNote size={12} />
                  <span>Note</span>
                </button>
              )}
            </Show>
          </div>

          <div class="fa-dock-sub">
            <span class="fa-dock-caption" dir="auto">
              {playMode() === 'async'
                ? (currentAsyncClause()?.raw ?? 'Press Play to follow along.')
                : liveCaption() || 'Press Play for live tracking.'}
            </span>
            <Show when={activeHighlight()?.focus?.ref ?? activeHighlight()?.region?.ref}>
              {(ref) => <span class="fa-pill active-ref">{ref()}</span>}
            </Show>
          </div>
          <Show when={audioErr()}>
            <div class="fa-error-banner">{audioErr()}</div>
          </Show>
        </div>
      </Show>
    </div>
  );
}
