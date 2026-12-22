/**
 * Shareable Twitter-ready showcase for `https://sample.talmud.dev`.
 *
 * Designed so someone clicking a link on Twitter understands the vision in 3 seconds:
 *   - One clean headline + three one-click curated demos (Vilna Gemara, Chumash + Rashi,
 *     and Auto-Found Source Sheet)
 *   - Full interactive playback in Pre-Processed (Async), Live Stream (~0.96s), or My Voice (Mic)
 *   - Plain-English Chavruta study notes with verified Sefaria excerpts
 *   - Clean 3-pillar summary of Async vs. Realtime + link to the full 20-shiur workbench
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
  tabLabel: string;
  tag: string;
  blurb: string;
  startHighlightSec?: number;
}

const FEATURED_SAMPLES: FeaturedSample[] = [
  {
    slug: 'bava-batra-174-daf-hachaim',
    tabLabel: 'Talmud · Vilna Page',
    tag: '99% match · Auto page flip',
    blurb:
      'Highlights the exact Hebrew words on the printed Vilna daf and flips automatically from 173b to 174a as the speaker moves on.',
    startHighlightSec: 58,
  },
  {
    slug: 'chumash-rashi-shemini-chamishi',
    tabLabel: 'Chumash + Rashi',
    tag: '100% match · Mikraot Gedolot',
    blurb:
      'Tracks Parashat Shemini (Leviticus 10:16–20) with Rashi wrapping beside the verses in a clean Mikraot Gedolot spread.',
    startHighlightSec: 12,
  },
  {
    slug: 'tzedaka-and-challa-schreiber',
    tabLabel: 'Auto-Found Source Sheet',
    tag: '95% match · Zero sources given',
    blurb:
      'Audio in with no source sheet provided — automatically finds Kitzur Shulchan Arukh and Gemara on Sefaria and stacks them on one page.',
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
  const [activeDafPage, setActiveDafPage] = createSignal('173b');
  const [activeAnchor, setActiveAnchor] = createSignal<DemoContextualAnchor | null>(null);
  const [dismissedIds, setDismissedIds] = createSignal<Set<string>>(new Set());

  const [liveRunning, setLiveRunning] = createSignal(false);
  const [liveStatus, setLiveStatus] = createSignal('Press Start Mic or Play Live');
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
      // Preview an immediate highlight on load so visitors see the page lit up right away
      const previewAt = start + (activeSampleMeta().startHighlightSec ?? 12);
      setCurTime(previewAt);
      if (audioEl && audioEl.readyState >= 1) {
        audioEl.currentTime = start;
      }
      if (it.layoutStyle === 'tzurat-hadaf') {
        const firstMatchRef = it.clauses.find((c) => c.match)?.match?.ref;
        const pg = pageFromRef(firstMatchRef) ?? it.pages?.[0];
        if (pg) setActiveDafPage(pg);
      }
      const firstNote = filterAnchorsBySensitivity(it.anchors, 'balanced')[0] ?? null;
      setActiveAnchor(firstNote);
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
        (a) => t >= a.audioStart - 0.5 && t <= a.audioStart + 14 && !dismissed.has(a.id),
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
        ? 'Click Start Live Mic and read any line on the page aloud'
        : next === 'realtime'
          ? 'Press Play — tracks the audio live with zero pre-calculated timestamps'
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
      const previewT = clipStart() + (activeSampleMeta().startHighlightSec ?? 12);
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
      <header class="fa-topbar">
        <div class="fa-topbar-inner">
          <a
            href="https://sample.talmud.dev"
            class="fa-brand"
            style={{ 'text-decoration': 'none' }}
          >
            <img src="/logo.png" alt="" class="fa-brand-logo" width="34" height="34" />
            <div>
              <strong>Follow-Along</strong>
              <span class="fa-brand-sub">by talmud.dev</span>
            </div>
          </a>

          <div class="fa-top-right">
            <a
              href="https://demo.talmud.dev"
              class="fa-btn primary"
              style={{ 'text-decoration': 'none' }}
            >
              <span>All 20 Demos &amp; Upload</span>
              <IconArrowRight size={13} />
            </a>
          </div>
        </div>
      </header>

      <main class="fa-sample-main">
        {/* Crisp Twitter-ready Hero */}
        <section class="fa-sample-hero">
          <h1>Press play. The exact words light up on the page.</h1>
          <p>
            Audio-to-text tracking for Talmud, Chumash, and Torah classes — pre-processed with
            plain-English study notes, or running live under 1 second with your own voice.
          </p>

          <div class="fa-sample-tabs" role="tablist" aria-label="Featured demos">
            <For each={FEATURED_SAMPLES}>
              {(sample) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedSlug() === sample.slug ? 'true' : 'false'}
                  class={{
                    'fa-sample-tab': true,
                    active: selectedSlug() === sample.slug,
                  }}
                  onClick={() => selectSample(sample.slug)}
                >
                  <strong>{sample.tabLabel}</strong>
                  <span>{sample.tag}</span>
                </button>
              )}
            </For>
          </div>
        </section>

        {/* Interactive Player Stage */}
        <section class="fa-sample-stage">
          <div class="fa-sample-stage-bar">
            <p class="fa-sample-blurb">{activeSampleMeta().blurb}</p>

            <div class="fa-sample-mode-row">
              <fieldset class="fa-segmented" aria-label="Playback mode">
                <button
                  type="button"
                  class={{ active: playMode() === 'async' }}
                  onClick={() => switchMode('async')}
                >
                  <IconPlay size={11} />
                  <span>Async</span>
                </button>
                <button
                  type="button"
                  class={{ active: playMode() === 'realtime' }}
                  onClick={() => switchMode('realtime')}
                >
                  <IconRadio size={13} />
                  <span>Live (~0.96s)</span>
                </button>
                <button
                  type="button"
                  class={{ active: playMode() === 'mic' }}
                  onClick={() => switchMode('mic')}
                >
                  <IconMic size={13} />
                  <span>My Voice</span>
                </button>
              </fieldset>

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
          </div>

          <Show when={playMode() !== 'async'}>
            <div class="fa-live-strip" style={{ 'margin-bottom': '16px' }}>
              <div class="fa-live-strip-top">
                <span>
                  <Show when={liveRunning()}>
                    <span class="fa-live-dot" />
                  </Show>
                  {liveStatus()}
                </span>
                <span class="fa-mono">
                  {liveLatencyMs() ? `Match: ${liveLatencyMs()}ms` : 'Soniox v4 + CF Clef-2'}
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

          <Show
            when={item()}
            fallback={<div class="fa-daf-loading">Loading interactive page...</div>}
          >
            {(it) => (
              <div class="fa-sample-reader-grid">
                <div class="fa-sample-page-col">
                  <Show
                    when={
                      it().layoutStyle === 'tzurat-hadaf' && it().tractate && it().pages?.length
                    }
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

                {/* Inline Side Study Note Card (so nothing overlaps the text on desktop!) */}
                <Show when={activeAnchor()}>
                  {(anc) => (
                    <aside class="fa-sample-note-card" aria-label="Study note">
                      <div class="fa-anchor-toast-head">
                        <span class="fa-anchor-kind">{anchorKindLabel(anc().kind)}</span>
                        <span class="fa-mono">Study Note</span>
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
                                {cleanNoteText(src().he!)}
                              </div>
                            </Show>
                            <Show when={src().en}>
                              <div class="fa-anchor-source-en">{cleanNoteText(src().en!)}</div>
                            </Show>
                          </div>
                        )}
                      </Show>

                      <div class="fa-sample-note-pills">
                        <span class="fa-anchor-sec-lbl">Jump to another note</span>
                        <div class="fa-sample-note-list">
                          <For each={visibleAnchors().slice(0, 5)}>
                            {(note) => (
                              <button
                                type="button"
                                class={{
                                  'fa-anchor-chip': true,
                                  active: activeAnchor()?.id === note.id,
                                }}
                                onClick={() => {
                                  setActiveAnchor(note);
                                  if (playMode() === 'async') seekTo(note.audioStart);
                                }}
                              >
                                <IconNote size={11} />
                                <span>{cleanNoteText(note.title)}</span>
                              </button>
                            )}
                          </For>
                        </div>
                      </div>
                    </aside>
                  )}
                </Show>
              </div>
            )}
          </Show>
        </section>

        {/* Clean 3-Card Vision Strip */}
        <section class="fa-vision-grid" aria-label="How Follow-Along works">
          <div class="fa-vision-card">
            <span class="fa-vision-kicker">ASYNC · OFFLINE</span>
            <h2>95–100% accuracy + researched notes</h2>
            <p>
              Trims long intros automatically, finds sources on Sefaria even when none are given,
              and attaches plain-English study notes with verified quotes.
            </p>
          </div>
          <div class="fa-vision-card">
            <span class="fa-vision-kicker">REALTIME · UNDER 1 SECOND</span>
            <h2>964 ms Hebrew · 487 ms English</h2>
            <p>
              Streams voice over Cloudflare's nearest edge (auto-routed US/EU), highlights words as
              they are spoken, and flips pages on its own.
            </p>
          </div>
          <div class="fa-vision-card">
            <span class="fa-vision-kicker">OPEN PACKAGE</span>
            <h2>Any Torah text or English upload</h2>
            <p>
              Works on printed Vilna Talmud pages, Chumash with Rashi, Mishnah with Bartenura,
              topical source sheets, or your own uploaded text and mic.
            </p>
          </div>
        </section>

        <div class="fa-sample-cta">
          <a
            href="https://demo.talmud.dev"
            class="fa-btn primary lg"
            style={{ 'text-decoration': 'none' }}
          >
            <span>Open all 20 recordings &amp; custom upload</span>
            <IconArrowRight size={14} />
          </a>
        </div>
      </main>

      {/* Bottom Docked Audio Player */}
      <Show when={playMode() !== 'mic' && item()?.audioUrl}>
        <div class="fa-dock">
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
                        title={cleanNoteText(anc.title)}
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
          </div>

          <div class="fa-dock-sub">
            <span class="fa-dock-caption" dir="auto">
              {playMode() === 'async'
                ? (currentAsyncClause()?.raw ?? 'Press Play to watch the text follow the speaker.')
                : liveCaption() || 'Press Play to track the audio live with zero pre-calculation.'}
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
