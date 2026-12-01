/**
 * The "On the daf" tab of #data. It draws the real printed page for the daf
 * the reader is on (the same renderer and the same word alignment the reader
 * uses), marks the exact words each of our notes is tied to, and puts the notes
 * in the margins with a line to their words. A switch shows the plain page.
 * Every note comes from /api/daf-view for that daf. Nothing is sample data.
 */
import {
  createMemo,
  createResource,
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { DafRenderer } from '../lib/daf-render';
import { normalizeHebrew } from '../lib/sefref/alignment';
import { ensureMasechetIncipit } from './ensureMasechetIncipit';
import { buildTokenRange } from './highlightRange';
import { t } from './i18n';
import { injectHadran } from './injectHadran';
import { injectSegmentMarkers } from './injectSegmentMarkers';
import { tokenizeHebrewHtml } from './tokenize';

interface Instance {
  startSegIdx?: number;
  endSegIdx?: number;
  segIdx?: number;
  excerpt?: string;
  fields?: Record<string, unknown>;
}
interface DafView {
  pieces: Record<string, { kind: string; parsed?: { instances?: Instance[] } }>;
}
interface DafText {
  mainText?: { hebrew?: string };
  rashi?: { hebrew?: string };
  tosafot?: { hebrew?: string };
  mainSegmentsHe?: string[];
}

export const NOTE_KINDS = ['pesukim', 'rabbi', 'halacha', 'aggadata', 'yerushalmi'] as const;
type Kind = (typeof NOTE_KINDS)[number];
export const KIND_COLOR: Record<Kind, string> = {
  pesukim: '#2f7d4f',
  rabbi: '#b0457a',
  halacha: '#1f6f8b',
  aggadata: '#a8651d',
  yerushalmi: '#6b4fa0',
};
const LEFT: Kind[] = ['pesukim', 'rabbi'];

interface Note {
  id: string;
  kind: Kind;
  title: string;
  summary: string;
  s?: number;
  e?: number;
  tokS?: number;
  tokE?: number;
  ex?: string;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : undefined);

function notesFrom(view: DafView | null): Note[] {
  const out: Note[] = [];
  const seen = new Set<string>();
  for (const kind of NOTE_KINDS) {
    (view?.pieces[kind]?.parsed?.instances ?? []).forEach((i, n) => {
      const f = i.fields ?? {};
      if (kind === 'rabbi') {
        const slug = str(f.slug) || str(f.name);
        if (!slug || seen.has(slug)) return;
        seen.add(slug);
      }
      const title =
        str(f.title) || str(f.topic) || str(f.verseRef) || str(f.yerushalmiRef) || str(f.name);
      if (!title) return;
      out.push({
        id: `${kind}-${n}`,
        kind,
        title,
        summary: str(f.summary),
        s: num(i.startSegIdx) ?? num(i.segIdx),
        e: num(i.endSegIdx) ?? num(i.startSegIdx) ?? num(i.segIdx),
        tokS: num(f.tokenStart),
        tokE: num(f.tokenEnd),
        ex: str(i.excerpt) || str(f.excerpt) || undefined,
      });
    });
  }
  return out;
}

const norm = (w: string) => normalizeHebrew(w.replace(/[֑-ׇ]/g, '')).replace(/[^א-ת]/g, '');

/** Find an excerpt as a run of printed words, ignoring vowels and punctuation.
 *  "ר'" on the page counts as "רבי" in the excerpt and the other way round. */
function findWords(words: HTMLElement[], excerpt: string): Range | null {
  const want = excerpt.split(/\s+/).map(norm).filter(Boolean);
  if (!want.length) return null;
  const have = words.map((w) => norm(w.textContent ?? ''));
  const eq = (a: string, b: string) =>
    a === b || (a === 'ר' && b === 'רבי') || (a === 'רבי' && b === 'ר');
  for (let i = 0; i + want.length <= have.length; i++) {
    let ok = true;
    for (let k = 0; k < want.length && ok; k++) ok = eq(have[i + k], want[k]);
    if (ok) {
      const r = document.createRange();
      r.setStartBefore(words[i]);
      r.setEndAfter(words[i + want.length - 1]);
      return r;
    }
  }
  return null;
}

interface Placed {
  note: Note;
  rects: DOMRect[];
  exact: boolean;
}

function locate(mainCol: HTMLElement, note: Note): Placed | null {
  let range: Range | null = null;
  let exact = false;
  if (note.s !== undefined && note.tokS !== undefined) {
    range = buildTokenRange(mainCol, note.s, note.e ?? note.s, note.tokS, note.tokE);
    exact = !!range;
  }
  if (!range && note.ex) {
    const all = Array.from(mainCol.querySelectorAll<HTMLElement>('.daf-word'));
    const inSeg =
      note.s === undefined
        ? all
        : all.filter((w) => {
            const s = Number(w.dataset.seg);
            return s >= (note.s ?? 0) && s <= (note.e ?? note.s ?? 0);
          });
    range = findWords(inSeg, note.ex) ?? findWords(all, note.ex);
    exact = !!range;
  }
  if (!range && note.s !== undefined) range = buildTokenRange(mainCol, note.s, note.e ?? note.s);
  if (!range) return null;
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1);
  return rects.length ? { note, rects, exact } : null;
}

async function load(ref: { tractate: string; page: string }) {
  const q = `${encodeURIComponent(ref.tractate)}/${encodeURIComponent(ref.page)}`;
  const [view, text] = await Promise.all([
    fetch(`/api/daf-view/${q}`).then((r) => (r.ok ? (r.json() as Promise<DafView>) : null)),
    fetch(`/api/daf/${q}`).then((r) => (r.ok ? (r.json() as Promise<DafText>) : null)),
  ]);
  return { view, text };
}

const CALLOUT_W = 210;
const DAF_W = 600;
const GAP = 36;

export function DataStart(): JSX.Element {
  const params = new URLSearchParams(window.location.search);
  const [ref, setRef] = createSignal({
    tractate: params.get('tractate') ?? 'Berakhot',
    page: params.get('page') ?? '2a',
  });
  const [draft, setDraft] = createSignal(`${ref().tractate} ${ref().page}`);
  const [data] = createResource(ref, load);
  const [hot, setHot] = createSignal<string | null>(null);
  const [off, setOff] = createSignal<Set<Kind>>(new Set());
  const [placed, setPlaced] = createSignal<Placed[]>([]);
  const [tops, setTops] = createSignal<Record<string, number>>({});
  const [stageH, setStageH] = createSignal(0);
  const [origin, setOrigin] = createSignal({ x: 0, y: 0 });
  let stage: HTMLDivElement | undefined;
  let pageBox: HTMLDivElement | undefined;
  const calloutEls: Record<string, HTMLDivElement> = {};

  const amud = () => (ref().page.endsWith('b') ? 'b' : 'a');
  const html = createMemo(() => {
    const d = data()?.text;
    if (!d?.mainText?.hebrew) return null;
    let main = tokenizeHebrewHtml(d.mainText.hebrew);
    if (/^2a$/i.test(ref().page)) main = ensureMasechetIncipit(main);
    if (d.mainSegmentsHe?.length) main = injectSegmentMarkers(main, d.mainSegmentsHe).html;
    return {
      main: injectHadran(main),
      inner: d.rashi?.hebrew ? injectHadran(tokenizeHebrewHtml(d.rashi.hebrew)) : '',
      outer: d.tosafot?.hebrew ? injectHadran(tokenizeHebrewHtml(d.tosafot.hebrew)) : '',
    };
  });
  const notes = createMemo(() => notesFrom(data()?.view ?? null));
  const kindsHere = () => NOTE_KINDS.filter((k) => notes().some((n) => n.kind === k));
  const shown = () => placed().filter((p) => !off().has(p.note.kind));

  // Positions are kept relative to the stage, so they survive scrolling.
  const rel = (r: DOMRect) => ({
    x: r.left - origin().x,
    y: r.top - origin().y,
    w: r.width,
    h: r.height,
  });

  // Measure where each note's words sit, then stack the margin notes beside them.
  let raf = 0;
  const measure = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const main = pageBox?.querySelector<HTMLElement>('.daf-main');
      if (!main || !stage) return;
      const st = stage.getBoundingClientRect();
      setOrigin({ x: st.left, y: st.top });
      setPlaced(
        notes()
          .map((n) => locate(main, n))
          .filter((p): p is Placed => !!p),
      );
      requestAnimationFrame(stack);
    });
  };
  const stack = () => {
    const next: Record<string, number> = {};
    let bottom = pageBox?.offsetHeight ?? 0;
    for (const left of [true, false]) {
      const side = shown()
        .filter((p) => LEFT.includes(p.note.kind) === left)
        .map((p) => {
          const r = rel(p.rects[0]);
          return { p, y: r.y + r.h / 2 };
        })
        .sort((a, b) => a.y - b.y);
      let floor = 0;
      for (const { p, y } of side) {
        const h = calloutEls[p.note.id]?.offsetHeight ?? 90;
        const top = Math.max(y - Math.min(22, h / 2), floor);
        next[p.note.id] = top;
        floor = top + h + 10;
      }
      bottom = Math.max(bottom, floor);
    }
    setTops(next);
    setStageH(bottom);
  };
  onMount(() => {
    window.addEventListener('resize', measure);
    onCleanup(() => window.removeEventListener('resize', measure));
  });

  const pageLeft = CALLOUT_W + GAP;
  const pageRight = pageLeft + DAF_W;
  const go = (e: Event) => {
    e.preventDefault();
    const m = draft()
      .trim()
      .match(/^(.+?)\s+(\d+[ab])$/i);
    if (m) setRef({ tractate: m[1], page: m[2].toLowerCase() });
  };
  const toggleKind = (k: Kind) => {
    setOff((o) => {
      const c = new Set(o);
      if (c.has(k)) c.delete(k);
      else c.add(k);
      return c;
    });
    requestAnimationFrame(stack);
  };

  // Each line leaves its words along their underline and runs straight out past the
  // page in the gap between two lines of text. In the margin it drops straight down to
  // its note and turns in. Notes are stacked in the order of their words, and each drop
  // gets its own track: the first note on a side takes the outermost one, so no two
  // lines cross. Two notes on the same line of text are nudged apart as well.
  const anchorY = (p: Placed) => {
    const first = rel(p.rects[0]);
    return p.exact ? first.y + first.h + 1 : (first.y + rel(p.rects[p.rects.length - 1]).y) / 2;
  };
  const lanes = createMemo(() => {
    const nudge: Record<string, number> = {};
    const track: Record<string, number> = {};
    for (const left of [true, false]) {
      const side = shown()
        .filter((x) => LEFT.includes(x.note.kind) === left)
        .sort((a, b) => anchorY(a) - anchorY(b));
      const seen: number[] = [];
      side.forEach((p, i) => {
        const y = Math.round(anchorY(p));
        nudge[p.note.id] = p.exact ? seen.filter((v) => Math.abs(v - y) < 4).length : 0;
        seen.push(y);
        track[p.note.id] = side.length - 1 - i;
      });
    }
    return { nudge, track };
  });
  const leader = (p: Placed): string => {
    const top = tops()[p.note.id];
    if (top === undefined) return '';
    const left = LEFT.includes(p.note.kind);
    const ey = top + 18;
    const ex = left ? CALLOUT_W : pageRight + GAP;
    const room = GAP - 14;
    const n = shown().filter((x) => LEFT.includes(x.note.kind) === left).length;
    const step = Math.min(4, room / Math.max(n - 1, 1));
    const off = 6 + (lanes().track[p.note.id] ?? 0) * step;
    const lane = left ? pageLeft - off : pageRight + off;
    const first = rel(p.rects[0]);
    const last = rel(p.rects[p.rects.length - 1]);
    if (!p.exact) {
      // Tied to whole lines: a bracket just outside the page, beside those lines.
      const bx = left ? pageLeft - 3 : pageRight + 3;
      const tick = left ? 3 : -3;
      const y0 = first.y;
      const y1 = last.y + last.h;
      const my = (y0 + y1) / 2;
      return `M${bx + tick} ${y0} H${bx} V${y1} H${bx + tick} M${bx} ${my} H${lane} V${ey} H${ex}`;
    }
    // Hebrew runs right to left: a line going left leaves from the words' left end.
    const ax = left ? first.x : first.x + first.w;
    const ay = anchorY(p) + (lanes().nudge[p.note.id] ?? 0) * 2.5;
    return `M${ax} ${ay} H${lane} V${ey} H${ex}`;
  };

  return (
    <div>
      <p class="data-lede">{t('data.daf.lede')}</p>
      <div class="data-controls">
        <For each={kindsHere()}>
          {(k) => (
            <button
              type="button"
              class="data-kind"
              classList={{ off: off().has(k) }}
              style={{ '--c': KIND_COLOR[k] }}
              onClick={() => toggleKind(k)}
            >
              {t(`data.daf.kind.${k}`)}
            </button>
          )}
        </For>
        <form onSubmit={go} class="data-pick">
          <input
            value={draft()}
            onInput={(e) => setDraft(e.currentTarget.value)}
            aria-label={t('data.daf.pick')}
          />
          <button type="submit">{t('data.daf.go')}</button>
        </form>
      </div>

      <Show when={!data.loading} fallback={<p class="data-muted">{t('data.daf.loading')}</p>}>
        <Show when={html()} fallback={<p class="data-muted">{t('data.daf.missing')}</p>}>
          {(h) => (
            <div class="data-stage-scroll">
              <div
                ref={stage}
                class="data-stage"
                style={{
                  width: `${pageRight + GAP + CALLOUT_W}px`,
                  height: `${stageH()}px`,
                }}
              >
                <div
                  ref={pageBox}
                  class="data-page"
                  style={{ left: `${pageLeft}px`, width: `${DAF_W}px` }}
                >
                  <DafRenderer
                    main={h().main}
                    inner={h().inner}
                    outer={h().outer}
                    amud={amud()}
                    options={{ contentWidth: DAF_W, mainWidth: 0.48 }}
                    onLayout={() => setTimeout(measure, 30)}
                  />
                </div>

                <div class="data-overlay">
                  <For each={shown().filter((p) => p.exact)}>
                    {(p) => (
                      <For each={p.rects}>
                        {(r) => {
                          const b = rel(r);
                          return (
                            <div
                              class="data-hl"
                              classList={{
                                hot: hot() === p.note.id,
                                dim: !!hot() && hot() !== p.note.id,
                              }}
                              style={{
                                left: `${b.x}px`,
                                top: `${b.y}px`,
                                width: `${b.w}px`,
                                height: `${b.h}px`,
                                '--c': KIND_COLOR[p.note.kind],
                              }}
                            />
                          );
                        }}
                      </For>
                    )}
                  </For>
                </div>

                <svg class="data-leaders" aria-hidden="true">
                  <For each={shown()}>
                    {(p) => (
                      <path
                        d={leader(p)}
                        fill="none"
                        stroke={KIND_COLOR[p.note.kind]}
                        stroke-width={hot() === p.note.id ? 2 : 1.1}
                        stroke-linejoin="round"
                        opacity={hot() ? (hot() === p.note.id ? 1 : 0.1) : 0.65}
                      />
                    )}
                  </For>
                </svg>

                <For each={shown()}>
                  {(p) => {
                    const n = p.note;
                    const left = LEFT.includes(n.kind);
                    const sum =
                      n.summary.length > 170
                        ? `${n.summary.slice(0, 168).replace(/\s\S*$/, '')}…`
                        : n.summary;
                    return (
                      // biome-ignore lint/a11y/noStaticElementInteractions: hover only links a margin note to its words; all the note text is visible without it
                      <div
                        ref={(el) => {
                          calloutEls[n.id] = el;
                        }}
                        role="presentation"
                        class="data-callout"
                        classList={{ hot: hot() === n.id, dim: !!hot() && hot() !== n.id }}
                        style={{
                          '--c': KIND_COLOR[n.kind],
                          left: left ? '0px' : `${pageRight + GAP}px`,
                          top: `${tops()[n.id] ?? 0}px`,
                          width: `${CALLOUT_W}px`,
                          visibility: tops()[n.id] === undefined ? 'hidden' : 'visible',
                        }}
                        onMouseEnter={() => setHot(n.id)}
                        onMouseLeave={() => setHot(null)}
                      >
                        <div class="k">{t(`data.daf.kind.${n.kind}`)}</div>
                        <b>{n.title}</b>
                        <Show when={n.kind !== 'rabbi' && sum}>
                          <span>{sum}</span>
                        </Show>
                        <div class="how">
                          {p.exact
                            ? t('data.daf.tiedWords')
                            : t('data.daf.tiedLines', {
                                a: String((n.s ?? 0) + 1),
                                b: String((n.e ?? n.s ?? 0) + 1),
                              })}
                        </div>
                      </div>
                    );
                  }}
                </For>
              </div>
            </div>
          )}
        </Show>
      </Show>
      <Show when={!data.loading && html() && notes().length === 0}>
        <p class="data-muted">{t('data.daf.noNotes')}</p>
      </Show>
    </div>
  );
}
