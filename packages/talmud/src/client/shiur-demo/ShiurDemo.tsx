import { Button } from '@corpus/ui/Button';
import { createResource } from '@corpus/ui/resource';
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import DafViewer from '../DafViewer';
import { t, uiLang } from '../i18n';
import { currentClause, readingPosition, type Shiur, sourcePage, stamp } from './model';

async function loadShiur(): Promise<Shiur> {
  const response = await fetch('/data/shiur.json');
  if (!response.ok) throw Error('shiur');
  return response.json();
}

import { printedWordRange } from './printedMatch';
import { shouldReveal, visibleTargetTop } from './scroll';

export function ShiurDemo() {
  const [shiur] = createResource(loadShiur);
  const [seekRevision, setSeekRevision] = createSignal(0);
  const [time, setTime] = createSignal(0),
    [playing, setPlaying] = createSignal(false);
  const [follow, setFollow] = createSignal(true),
    [audioError, setAudioError] = createSignal(false);
  const [highlighted, setHighlighted] = createSignal(false);
  const [paintedRef, setPaintedRef] = createSignal<string | null>(null);
  const [speed, setSpeed] = createSignal(1);
  const [panel, setPanel] = createSignal<'chapters' | 'sources' | 'info' | null>(null);
  const [autoNotes, setAutoNotes] = createSignal(true);
  const [studyPoint, setStudyPoint] = createSignal<{
    key: string;
    page: string;
    segment: number;
    explicit?: boolean;
  }>();
  const [noteInvite, setNoteInvite] = createSignal<{
    key: string;
    page: string;
    segment: number;
  } | null>(null);
  createEffect(
    () => {
      const invite = noteInvite();
      const dropInvite =
        invite &&
        (!follow() ||
          !autoNotes() ||
          (invite.key === 'pious-man'
            ? time() < 185.5 || time() >= 250
            : time() < 793 || time() >= 850));
      const point = studyPoint();
      const dropPoint =
        point &&
        (!follow() ||
          !autoNotes() ||
          (point.key.startsWith('pious-man')
            ? time() < 185.5 || time() >= 250
            : time() < 793 || time() >= 850));
      return { dropInvite, dropPoint };
    },
    ({ dropInvite, dropPoint }) => {
      if (dropInvite) setNoteInvite(null);
      if (dropPoint) setStudyPoint(undefined);
    },
  );
  const offered = new Set<string>();
  createEffect(
    () => {
      if (!playing() || !follow() || !autoNotes()) return undefined;
      const points = [
        { key: 'pious-man', start: 185.5, end: 250, page: '33a', segment: 0 },
        { key: 'hanina', start: 793, end: 850, page: '33a', segment: 7 },
      ];
      return points.find((p) => time() >= p.start && time() < p.end);
    },
    (point) => {
      if (!point || offered.has(point.key)) return;
      offered.add(point.key);
      if (innerWidth <= 767) setNoteInvite(point);
      else setStudyPoint(point);
    },
  );
  let panelButton: HTMLButtonElement | undefined;
  let audio: HTMLAudioElement | undefined, host: HTMLDivElement | undefined;
  let repaint = 0,
    revealFrame = 0;
  let player: HTMLDivElement | undefined;
  const [playerHeight, setPlayerHeight] = createSignal(150);
  const revealState = { revealedPage: null as string | null };
  let revealPage: string | null = null;
  function reveal(words: HTMLElement[], page: string | undefined) {
    if (
      !shouldReveal(revealState, page, words.length > 0, follow(), time() > 0 || playing()) ||
      revealPage === page
    )
      return;
    revealPage = page || null;
    void document.fonts.ready.then(() => {
      revealFrame = requestAnimationFrame(() => {
        revealFrame = requestAnimationFrame(() => {
          revealPage = null;
          const first = host?.querySelector<HTMLElement>('.shiur-speech-active');
          if (
            !first?.isConnected ||
            !follow() ||
            sourcePage(candidate()) !== page ||
            host?.querySelector('.daf-page')?.getAttribute('data-reader-page') !== page
          )
            return;
          const header = [
            ...document.querySelectorAll<HTMLElement>('.ui-reader-header,.daf-header-handle'),
          ].reduce((bottom, e) => {
            const r = e.getBoundingClientRect();
            const style = getComputedStyle(e);
            return (style.position === 'sticky' || style.position === 'fixed') &&
              r.top <= 4 &&
              r.bottom > 0
              ? Math.max(bottom, r.bottom)
              : bottom;
          }, 0);
          const top = visibleTargetTop(
            innerHeight,
            header,
            player?.getBoundingClientRect().top ?? innerHeight,
          );
          const r = first.getBoundingClientRect();
          window.scrollTo({
            top: Math.max(0, scrollY + r.top - top),
            behavior: 'instant',
          });
          revealState.revealedPage = page || null;
        });
      });
    });
  }
  const clause = createMemo(() => currentClause(shiur()?.clauses || [], time()));
  const position = createMemo(() => readingPosition(shiur()?.clauses || [], time()));
  const candidate = createMemo(() => position().clause?.candidate);
  const followedPage = createMemo(() => {
    if (!follow()) return undefined;
    const previous = (shiur()?.clauses || [])
      .filter((c) => c.audio_start <= time() && c.candidate)
      .at(-1);
    return sourcePage(candidate()) || sourcePage(previous?.candidate) || '32b';
  });
  const chapter = createMemo(() =>
    (shiur()?.chapters || []).filter((c) => c.start <= time()).at(-1),
  );
  const marks = createMemo(() => {
    const selected: { start: number; label: string }[] = [];
    let previous = '';
    for (const c of shiur()?.clauses || []) {
      if (!c.candidate || c.candidate.ref === previous) continue;
      previous = c.candidate.ref;
      if (selected.length && c.audio_start - selected[selected.length - 1].start < 55) continue;
      selected.push({ start: c.audio_start, label: c.candidate.ref });
    }
    return selected;
  });
  function highlight() {
    if (!host) return;
    const old = [...host.querySelectorAll<HTMLElement>('.shiur-speech-active')];
    const chosen: HTMLElement[] = [];
    const c = candidate();
    if (
      follow() &&
      c &&
      host.querySelector('.daf-page')?.getAttribute('data-reader-page') === sourcePage(c)
    ) {
      // The printed edition's segment mapping can be partial. Search the
      // actual main-column words, accepting only one exact letter sequence.
      // Never guess a segment index across editions or highlight a fuzzy match.
      const words = [...host.querySelectorAll<HTMLElement>('.daf-main .daf-word')];
      const range = printedWordRange(
        words.map((w) => w.textContent || ''),
        position().clause?.printed_quote || c.source_quote,
      );
      if (range) chosen.push(...words.slice(range[0], range[1]));
    }
    if (!follow()) {
      if (!host.querySelector('.shiur-speech-active')) {
        setPaintedRef(null);
        setHighlighted(false);
      }
      return;
    }
    for (const word of old)
      if (!chosen.includes(word)) {
        word.classList.remove('shiur-speech-active');
        word.classList.remove('shiur-context-held');
      }
    for (const word of chosen)
      if (!word.classList.contains('shiur-speech-active'))
        word.classList.add('shiur-speech-active');
    for (const word of chosen) word.classList.toggle('shiur-context-held', position().held);
    setHighlighted(chosen.length > 0);
    setPaintedRef(chosen.length ? c?.ref || null : null);
    reveal(chosen, sourcePage(c));
  }
  function scheduleHighlight() {
    cancelAnimationFrame(repaint);
    repaint = requestAnimationFrame(highlight);
  }
  function seek(value: number) {
    if (!audio || !shiur()) return;
    const next = Math.max(0, Math.min(shiur()!.duration, value));
    audio.currentTime = next;
    setTime(next);
    setFollow(true);
    setSeekRevision((n) => n + 1);
  }
  async function toggle() {
    if (!audio) return;
    if (!audio.paused) audio.pause();
    else {
      try {
        await audio.play();
        setAudioError(false);
      } catch {
        setAudioError(true);
      }
    }
  }
  createEffect(
    () => [candidate(), position().held, follow(), followedPage()],
    () => {
      scheduleHighlight();
    },
  );
  // The toolbar only renders once the shiur has loaded; track its height from then on.
  createEffect(
    () => !!shiur(),
    (ready) => {
      const el = player;
      if (!ready || !el) return;
      const observer = new ResizeObserver(() => setPlayerHeight(el.getBoundingClientRect().height));
      observer.observe(el);
      setPlayerHeight(el.getBoundingClientRect().height);
      return () => observer.disconnect();
    },
  );
  createEffect(
    () => panel(),
    (open) => {
      if (open)
        requestAnimationFrame(() =>
          player?.querySelector<HTMLElement>('.dock-panel button')?.focus(),
        );
    },
  );
  onSettled(() => {
    const closePanel = (e: PointerEvent) => {
      if (panel() && e.target instanceof Node && !player?.contains(e.target)) setPanel(null);
    };
    document.addEventListener('pointerdown', closePanel);
    const observer = new MutationObserver(scheduleHighlight);
    if (host)
      observer.observe(host, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-reader-page'],
      });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(repaint);
      cancelAnimationFrame(revealFrame);
      audio?.pause();
      document.removeEventListener('pointerdown', closePanel);
    };
  });
  return (
    <div
      class="shiur-reader-demo"
      style={{
        'padding-bottom': `${playerHeight() + 20}px`,
        '--shiur-player-height': `${playerHeight()}px`,
      }}
    >
      <Show when={shiur()} fallback={<p role="status">{t('shiur.loading')}</p>}>
        {(data) => (
          <div
            class="shiur-toolbar"
            ref={(el) => {
              player = el;
            }}
          >
            <audio
              ref={audio}
              src={data().audio}
              preload="metadata"
              onTimeUpdate={() => setTime(audio?.currentTime || 0)}
              onSeeked={() => setTime(audio?.currentTime || 0)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onError={() => setAudioError(true)}
            >
              <track kind="captions" src="/data/shiur.vtt" srclang="en" label="English / Hebrew" />
            </audio>
            <div class="dock-main">
              <Button
                class="dock-play"
                aria-label={playing() ? t('shiur.pause') : t('shiur.play')}
                onClick={() => void toggle()}
              >
                <span
                  class={{ 'play-glyph': !playing(), 'pause-glyph': playing() }}
                  aria-hidden="true"
                />
              </Button>
              <div class="dock-heading">
                <span class="dock-series">{t('shiur.subtitle')}</span>
                <strong>{uiLang() === 'he' ? chapter()?.he : chapter()?.title}</strong>
              </div>
              <div class="dock-actions">
                <Button
                  class="dock-chapters-button"
                  aria-expanded={panel() === 'chapters'}
                  onClick={(e) => {
                    panelButton = e.currentTarget;
                    setPanel(panel() === 'chapters' ? null : 'chapters');
                  }}
                >
                  {t('shiur.chapters')}
                  <span aria-hidden="true">⌃</span>
                </Button>
                <select
                  value={speed()}
                  aria-label={t('shiur.speed')}
                  onChange={(e) => {
                    const next = Number(e.currentTarget.value);
                    setSpeed(next);
                    if (audio) audio.playbackRate = next;
                  }}
                >
                  <option value="1">1×</option>
                  <option value="1.25">1.25×</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                </select>
                <Button
                  class="dock-follow"
                  aria-pressed={follow()}
                  onClick={() => setFollow(!follow())}
                >
                  {follow() ? t('shiur.following') : t('shiur.follow')}
                </Button>
                <Button
                  class="dock-info"
                  aria-label={t('shiur.details')}
                  aria-expanded={panel() === 'info'}
                  onClick={(e) => {
                    panelButton = e.currentTarget;
                    setPanel(panel() === 'info' ? null : 'info');
                  }}
                >
                  ···
                </Button>
              </div>
            </div>
            <div class="dock-progress-row">
              <output>{stamp(time())}</output>
              <div
                class="dock-track"
                style={{ '--progress': `${(time() / data().duration) * 100}%` }}
              >
                <div class="dock-track-paint">
                  <span />
                </div>
                <For each={data().chapters.slice(1)}>
                  {(c) => (
                    <span
                      class="dock-boundary"
                      style={{ left: `${(c.start / data().duration) * 100}%` }}
                      title={`${stamp(c.start)} · ${c.title}`}
                    />
                  )}
                </For>
                <input
                  aria-label={t('shiur.seek')}
                  aria-valuetext={stamp(time())}
                  type="range"
                  min="0"
                  max={data().duration}
                  step="0.1"
                  value={time()}
                  onInput={(e) => seek(Number(e.currentTarget.value))}
                  onKeyDown={(e) => {
                    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                      e.preventDefault();
                      seek(
                        e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? data().duration
                            : time() + (e.key === 'ArrowRight' ? 5 : -5),
                      );
                    }
                  }}
                />
              </div>
              <output>{stamp(data().duration)}</output>
            </div>
            <Show when={noteInvite()}>
              {(point) => (
                <div class="dock-note-invite">
                  <Button
                    onClick={() => {
                      setStudyPoint({ ...point(), key: point().key + '-opened', explicit: true });
                      setNoteInvite(null);
                    }}
                  >
                    {t('shiur.openStudyNote')}
                  </Button>
                  <Button aria-label={t('shiur.close')} onClick={() => setNoteInvite(null)}>
                    ×
                  </Button>
                </div>
              )}
            </Show>
            <Show when={panel()}>
              <section
                class="dock-panel"
                aria-label={
                  panel() === 'chapters'
                    ? t('shiur.chapters')
                    : panel() === 'sources'
                      ? t('shiur.sources')
                      : t('shiur.details')
                }
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setPanel(null);
                    panelButton?.focus();
                  }
                }}
              >
                <div class="dock-panel-heading">
                  <div>
                    <Button active={panel() === 'chapters'} onClick={() => setPanel('chapters')}>
                      {t('shiur.chapters')}
                    </Button>
                    <Button active={panel() === 'sources'} onClick={() => setPanel('sources')}>
                      {t('shiur.sources')}
                    </Button>
                    <Button active={panel() === 'info'} onClick={() => setPanel('info')}>
                      {t('shiur.details')}
                    </Button>
                  </div>
                  <Button
                    aria-label={t('shiur.close')}
                    onClick={() => {
                      setPanel(null);
                      panelButton?.focus();
                    }}
                  >
                    ×
                  </Button>
                </div>
                <Show when={panel() === 'chapters'}>
                  <nav class="dock-chapter-list">
                    <For each={data().chapters}>
                      {(c, i) => (
                        <button
                          type="button"
                          class={{ selected: chapter()?.start === c.start }}
                          onClick={() => {
                            seek(c.start);
                            setPanel(null);
                            panelButton?.focus();
                          }}
                        >
                          <span>{String(i() + 1).padStart(2, '0')}</span>
                          <strong>{uiLang() === 'he' ? c.he : c.title}</strong>
                          <time>{stamp(c.start)}</time>
                        </button>
                      )}
                    </For>
                  </nav>
                </Show>
                <Show when={panel() === 'sources'}>
                  <nav class="dock-chapter-list">
                    <For each={marks()}>
                      {(m) => (
                        <button
                          type="button"
                          onClick={() => {
                            seek(m.start);
                            setPanel(null);
                            panelButton?.focus();
                          }}
                        >
                          <span>↗</span>
                          <strong>{m.label}</strong>
                          <time>{stamp(m.start)}</time>
                        </button>
                      )}
                    </For>
                  </nav>
                </Show>
                <Show when={panel() === 'info'}>
                  <div class="dock-info-body">
                    <div class="dock-mobile-settings">
                      <Button aria-pressed={follow()} onClick={() => setFollow(!follow())}>
                        {follow() ? t('shiur.following') : t('shiur.follow')}
                      </Button>
                      <label>
                        {t('shiur.speed')}
                        <select
                          value={speed()}
                          onChange={(e) => {
                            const next = Number(e.currentTarget.value);
                            setSpeed(next);
                            if (audio) audio.playbackRate = next;
                          }}
                        >
                          <option value="1">1×</option>
                          <option value="1.25">1.25×</option>
                          <option value="1.5">1.5×</option>
                          <option value="2">2×</option>
                        </select>
                      </label>
                    </div>
                    <label class="dock-note-toggle">
                      <input
                        type="checkbox"
                        checked={autoNotes()}
                        onChange={(e) => {
                          setAutoNotes(e.currentTarget.checked);
                          if (!e.currentTarget.checked) setNoteInvite(null);
                        }}
                      />
                      {t('shiur.studyNotes')}
                    </label>
                    <a href={data().source} target="_blank" rel="noreferrer">
                      {t('shiur.source')}
                    </a>
                    <p>{t('shiur.chapterNote')}</p>
                    <p>{t('shiur.savedOnly')}</p>
                    <p>
                      {highlighted() ? paintedRef() : t('shiur.noMatch')}
                      {position().held ? ' · ' + t('shiur.held') : ''}
                    </p>
                    <details>
                      <summary>{t('shiur.transcript')}</summary>
                      <p dir="auto">{clause()?.raw}</p>
                    </details>
                  </div>
                </Show>
              </section>
            </Show>
            <Show when={audioError()}>
              <p role="alert">{t('shiur.audioError')}</p>
            </Show>
          </div>
        )}
      </Show>
      <div ref={host} class="shiur-real-reader">
        <DafViewer
          initialTractate="Berakhot"
          initialPage="32b"
          embedded
          followPage={followedPage()}
          followRevision={seekRevision()}
          onNavigate={() => setFollow(false)}
          studyPoint={follow() && autoNotes() ? studyPoint() : undefined}
        />
      </div>
    </div>
  );
}
