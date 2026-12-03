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
import { DafRenderer } from '../../lib/daf-render/solid/DafRenderer';
import { t, uiLang } from '../i18n';
import {
  currentClause,
  type DafData,
  exactQuoteRange,
  normalize,
  type Shiur,
  safeHtml,
  sourcePage,
  stamp,
} from './model';

async function loadShiur(): Promise<Shiur> {
  const response = await fetch('/data/shiur.json');
  if (!response.ok) throw Error('shiur');
  return response.json();
}
async function loadDaf(page: string): Promise<DafData> {
  const response = await fetch(`/data/${page}.json`);
  if (!response.ok) throw Error('daf');
  const data: DafData = await response.json();
  if (data._source !== 'sefaria' || !data.mainSegmentsHe.length) throw Error('edition');
  return data;
}
export function ShiurDemo() {
  const [shiur] = createResource(loadShiur);
  const [time, setTime] = createSignal(0),
    [playing, setPlaying] = createSignal(false);
  const [page, setPage] = createSignal('32b'),
    [follow, setFollow] = createSignal(true);
  const [daf] = createResource(page, loadDaf);
  const [scale, setScale] = createSignal(1),
    [height, setHeight] = createSignal(900);
  const [zoom, setZoom] = createSignal(false),
    [audioError, setAudioError] = createSignal(false);
  let audio: HTMLAudioElement | undefined,
    viewport: HTMLDivElement | undefined,
    sheet: HTMLDivElement | undefined;
  let frame = 0;
  const clause = createMemo(() => currentClause(shiur()?.clauses || [], time()));
  const candidate = createMemo(() => clause()?.candidate);
  const chapter = createMemo(() =>
    (shiur()?.chapters || []).filter((c) => c.start <= time()).at(-1),
  );
  const note = createMemo(() =>
    (shiur()?.clauses || [])
      .filter((c) => c.audio_start <= time() && c.note && time() - c.audio_start < 50)
      .at(-1),
  );
  const marks = createMemo(() => {
    const selected: { start: number; label: string; kind: string }[] = [];
    let previous = '';
    for (const c of shiur()?.clauses || []) {
      if (!c.candidate || c.candidate.ref === previous) continue;
      previous = c.candidate.ref;
      if (selected.length && c.audio_start - selected[selected.length - 1].start < 55) continue;
      selected.push({ start: c.audio_start, label: c.candidate.ref, kind: c.kind });
    }
    return selected;
  });
  const main = createMemo(
    () =>
      daf()
        ?.mainSegmentsHe.map(
          (html, i) =>
            `<span class="shiur-segment" data-segment="${i + 1}">${safeHtml(html, i + 1)}</span>`,
        )
        .join(' ') || '',
  );
  function fitPage() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!viewport || !sheet) return;
      const h = Math.max(
        sheet.offsetHeight,
        ...Array.from(
          sheet.querySelectorAll('.daf-root > div'),
          (e) => (e as HTMLElement).offsetHeight,
        ),
      );
      if (!h) return;
      setHeight(h);
      setScale(
        zoom()
          ? Math.min(1.4, (viewport.clientWidth / 720) * 1.7)
          : Math.min(viewport.clientWidth / 720, viewport.clientHeight / h),
      );
    });
  }
  function highlight() {
    if (!sheet || !follow()) return;
    for (const e of sheet.querySelectorAll('.shiur-active')) e.classList.remove('shiur-active');
    const c = candidate();
    if (!c || sourcePage(c) !== page()) return;
    const segment = /:(\d+)$/.exec(c.ref)?.[1];
    const target = sheet.querySelector(`.shiur-segment[data-segment="${segment}"]`);
    if (!target) return;
    const range = exactQuoteRange(target.textContent || '', c.source_quote);
    if (!range) return;
    let offset = 0;
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode,
        end = offset + normalize(node.textContent || '').length;
      if (end > range[0] && offset < range[1])
        node.parentElement?.closest('.shiur-word')?.classList.add('shiur-active');
      offset = end;
    }
  }
  function seek(value: number) {
    if (!audio || !shiur()) return;
    const next = Math.max(0, Math.min(shiur()!.duration, value));
    audio.currentTime = next;
    setTime(next);
    setFollow(true);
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
    const previous = (shiur()?.clauses || [])
      .filter((c) => c.audio_start <= time() && c.candidate)
      .at(-1);
    const p = sourcePage(candidate()) || sourcePage(previous?.candidate) || '32b';
    if (follow()) setPage(p);
    candidate();
    daf();
    follow();
    queueMicrotask(highlight);
  });
  createEffect(() => {
    zoom();
    fitPage();
  });
  onMount(() => {
    window.addEventListener('resize', fitPage);
    onCleanup(() => {
      window.removeEventListener('resize', fitPage);
      cancelAnimationFrame(frame);
      audio?.pause();
    });
  });
  return (
    <main class="shiur-demo">
      <header class="demo-header">
        <a href="https://talmud.dev">Talmud</a>
        <div>
          <h1>{t('shiur.title')}</h1>
          <p>{t('shiur.subtitle')}</p>
        </div>
        <a
          href="https://rabbisilber.com/content/amud-yomi-berachos-33a-part1"
          target="_blank"
          rel="noreferrer"
        >
          {t('shiur.source')}
        </a>
      </header>
      <Show when={shiur.error || daf.error}>
        <p role="alert">{t('shiur.error')}</p>
      </Show>
      <Show when={shiur()} fallback={<p role="status">{t('shiur.loading')}</p>}>
        {(data) => (
          <>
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
            <section class="player" aria-label={t('shiur.title')}>
              <div class="play-row">
                <button type="button" class="play-button" onClick={() => void toggle()}>
                  {playing() ? t('shiur.pause') : t('shiur.play')}
                </button>
                <output>
                  {stamp(time())} / {stamp(data().duration)}
                </output>
                <span class="chapter-now">
                  {uiLang() === 'he' ? chapter()?.he : chapter()?.title}
                </span>
                <label class="speed">
                  {t('shiur.speed')}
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
                </label>
              </div>
              <div class="seek">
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
                <div class="source-markers">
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
              <nav class="chapters" aria-label={t('shiur.chapters')}>
                <For each={data().chapters}>
                  {(c) => (
                    <button
                      type="button"
                      classList={{ selected: chapter()?.start === c.start }}
                      title={`${stamp(c.start)} · ${uiLang() === 'he' ? c.he : c.title}`}
                      onClick={() => seek(c.start)}
                    >
                      <small>{stamp(c.start)}</small>
                      {uiLang() === 'he' ? c.he : c.title}
                    </button>
                  )}
                </For>
              </nav>
              <Show when={audioError()}>
                <p role="alert">{t('shiur.audioError')}</p>
              </Show>
            </section>
            <section class="reading">
              <div class="daf-panel">
                <div class="daf-toolbar">
                  <h2>Berakhot {page()}</h2>
                  <span class="match-status">{candidate()?.ref || t('shiur.noMatch')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFollow(!follow());
                      if (!follow()) return;
                      highlight();
                    }}
                  >
                    {follow() ? t('shiur.following') : t('shiur.follow')}
                  </button>
                  <button type="button" onClick={() => setZoom(!zoom())}>
                    {zoom() ? t('shiur.fit') : t('shiur.zoom')}
                  </button>
                  <a
                    href={`https://talmud.dev/?tractate=Berakhot&page=${page()}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('shiur.daf')}
                  </a>
                </div>
                <div class="daf-viewport" classList={{ zoomed: zoom() }} ref={viewport}>
                  <div
                    style={{
                      width: `${720 * scale()}px`,
                      height: `${height() * scale()}px`,
                      position: 'relative',
                    }}
                  >
                    <div class="daf-sheet" ref={sheet} style={{ transform: `scale(${scale()})` }}>
                      <Show
                        when={!daf.loading && daf()}
                        fallback={<p role="status">{t('shiur.loading')}</p>}
                      >
                        {(d) => (
                          <DafRenderer
                            main={main()}
                            inner={safeHtml(d().rashi?.hebrew || '')}
                            outer={safeHtml(d().tosafot?.hebrew || '')}
                            amud={page().endsWith('a') ? 'a' : 'b'}
                            options={{ contentWidth: 720, mainWidth: 0.48 }}
                            onLayout={() => {
                              fitPage();
                              queueMicrotask(highlight);
                            }}
                          />
                        )}
                      </Show>
                    </div>
                  </div>
                </div>
              </div>
              <aside>
                <Show
                  when={note()}
                  fallback={
                    <p class="quiet-note">{uiLang() === 'he' ? chapter()?.he : chapter()?.title}</p>
                  }
                >
                  {(n) => (
                    <>
                      <span class="eyebrow">{t('shiur.meaning')}</span>
                      <h3>{n().title}</h3>
                      <p>{n().note}</p>
                    </>
                  )}
                </Show>
                <details>
                  <summary>{t('shiur.transcript')}</summary>
                  <p dir="auto">{clause()?.raw}</p>
                </details>
              </aside>
            </section>
            <footer>
              <span>
                {t('shiur.disclosure')} {t('shiur.chapterNote')}
              </span>
              <details>
                <summary>Sefaria</summary>
                <p>{t('shiur.credit')}</p>
              </details>
            </footer>
          </>
        )}
      </Show>
    </main>
  );
}
