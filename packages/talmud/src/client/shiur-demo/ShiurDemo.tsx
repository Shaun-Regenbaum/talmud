import { Button } from '@corpus/ui/Button';
import { Pill } from '@corpus/ui/Pill';
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import DafViewer from '../DafViewer';
import { t, uiLang } from '../i18n';
import { currentClause, type Shiur, sourcePage, stamp } from './model';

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
  const candidate = createMemo(() => clause()?.candidate);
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
        clause()?.printed_quote || c.source_quote,
      );
      if (range) chosen.push(...words.slice(range[0], range[1]));
    }
    for (const word of old)
      if (!chosen.includes(word)) word.classList.remove('shiur-speech-active');
    for (const word of chosen)
      if (!word.classList.contains('shiur-speech-active'))
        word.classList.add('shiur-speech-active');
    setHighlighted(chosen.length > 0);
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
  createEffect(() => {
    candidate();
    follow();
    followedPage();
    scheduleHighlight();
  });
  onMount(() => {
    const observer = new MutationObserver(scheduleHighlight);
    if (host)
      observer.observe(host, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-reader-page'],
      });
    onCleanup(() => {
      observer.disconnect();
      cancelAnimationFrame(repaint);
      cancelAnimationFrame(revealFrame);
      audio?.pause();
    });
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
              const observer = new ResizeObserver(() =>
                setPlayerHeight(el.getBoundingClientRect().height),
              );
              observer.observe(el);
              setPlayerHeight(el.getBoundingClientRect().height);
              onCleanup(() => observer.disconnect());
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
            <div class="shiur-controls">
              <span class="shiur-title">{t('shiur.subtitle')}</span>
              <Button onClick={() => void toggle()}>
                {playing() ? t('shiur.pause') : t('shiur.play')}
              </Button>
              <output>
                {stamp(time())} / {stamp(data().duration)}
              </output>
              <Button active={follow()} onClick={() => setFollow(!follow())}>
                {follow() ? t('shiur.following') : t('shiur.follow')}
              </Button>
              <select
                aria-label={t('shiur.speed')}
                onChange={(e) => {
                  if (audio) audio.playbackRate = Number(e.currentTarget.value);
                }}
              >
                <option value="1">1×</option>
                <option value="1.25">1.25×</option>
                <option value="1.5">1.5×</option>
                <option value="2">2×</option>
              </select>
              <a href={data().source} target="_blank" rel="noreferrer">
                {t('shiur.source')}
              </a>
            </div>
            <div class="shiur-seek">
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
              <div class="shiur-source-markers">
                <For each={marks()}>
                  {(mark) => (
                    <button
                      type="button"
                      style={{ left: `${(mark.start / data().duration) * 100}%` }}
                      title={`${stamp(mark.start)} · ${mark.label}`}
                      aria-label={`${stamp(mark.start)} · ${mark.label}`}
                      onClick={() => seek(mark.start)}
                    >
                      <span />
                    </button>
                  )}
                </For>
              </div>
            </div>
            <nav class="shiur-chapters" aria-label={t('shiur.chapters')}>
              <For each={data().chapters}>
                {(c) => (
                  <Pill
                    active={chapter()?.start === c.start}
                    title={`${stamp(c.start)} · ${uiLang() === 'he' ? c.he : c.title}`}
                    onClick={() => seek(c.start)}
                  >
                    <small>{stamp(c.start)}</small> {uiLang() === 'he' ? c.he : c.title}
                  </Pill>
                )}
              </For>
            </nav>
            <div class="shiur-caption">
              <span>{highlighted() ? candidate()?.ref : t('shiur.noMatch')}</span>
              <details>
                <summary>{t('shiur.transcript')}</summary>
                <p dir="auto">{clause()?.raw}</p>
              </details>
              <span>
                {t('shiur.chapterNote')} · {t('shiur.savedOnly')}
              </span>
            </div>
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
        />
      </div>
    </div>
  );
}
