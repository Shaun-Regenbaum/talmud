/**
 * The "On the daf" tab of /data. It draws the real printed page for the daf the
 * reader is on (the reader's own renderer and word alignment) and shows it two ways:
 *
 * - Our notes: the exact words each note is tied to are marked, and the note sits
 *   in the margin nearer those words with a line to them. Each note says how it
 *   was placed: by its stored word positions, by finding its quoted words, or
 *   only to whole lines.
 * - What we read: every text gathered for this side of the daf (from
 *   /api/context, the same list the /align workbench shows), grouped by kind.
 *   Pointing at a text shades the lines it belongs to, and each says how it was
 *   tied there: a Sefaria link, its opening words, a term found in the text, or
 *   only the whole page.
 *
 * Notes come from /api/daf-view, the text from /api/daf. Nothing is sample data.
 */

import { createResource } from '@corpus/ui/resource';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, onSettled, Show, untrack } from 'solid-js';
import { DafRenderer } from '../lib/daf-render';
import { pageHref } from '../lib/routes';
import { normalizeHebrew } from '../lib/sefref/alignment';
import { ensureMasechetIncipit } from './ensureMasechetIncipit';
import { buildTokenRange } from './highlightRange';
import { t } from './i18n';
import { injectHadran } from './injectHadran';
import { injectSegmentMarkers } from './injectSegmentMarkers';
import { goTo } from './navigate';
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
interface CtxItem {
  source: string;
  sourceLabel?: string;
  key: string;
  segs?: number[];
  amud?: string;
  via?: string;
  url?: string;
  title?: { en?: string; he?: string };
  body?: { en?: string; he?: string };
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

/** The texts we read, in the order a reader meets them on the printed page. */
const READ_GROUPS = [
  { id: 'mishnah', test: (s: string) => s === 'sefaria-mishnah', color: '#7a5c2e' },
  { id: 'rashi', test: (s: string) => s === 'sefaria-rashi', color: '#2f6db3' },
  { id: 'tosafot', test: (s: string) => s === 'sefaria-tosafot', color: '#6b4fa0' },
  { id: 'rishonim', test: (s: string) => s === 'sefaria-rishonim', color: '#1f7a6d' },
  { id: 'halacha', test: (s: string) => s === 'sefaria-halacha', color: '#1f6f8b' },
  { id: 'aids', test: (s: string) => s.startsWith('dafyomi:'), color: '#a8651d' },
  { id: 'topics', test: (s: string) => s === 'sefaria-topic', color: '#8a8178' },
] as const;
type ReadGroup = (typeof READ_GROUPS)[number]['id'];

/** How a text was tied to its lines, in words a reader can follow. */
function howTied(it: CtxItem): string {
  if (!it.segs?.length) return 'whole';
  if (it.via === 'pieceKeys' || it.via === 'tosfos-dh') return 'opening';
  if (it.via === 'sefaria-link') return 'link';
  if (it.via === 'mishnah') return 'mishnah';
  if (it.via === 'bg-term') return 'term';
  if (it.via === 'yerushalmi-phrase') return 'phrase';
  return 'line';
}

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
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/[֑-ׇ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function notesFrom(view: DafView | null): Note[] {
  const out: Note[] = [];
  const seen = new Set<string>();
  for (const kind of NOTE_KINDS) {
    (view?.pieces[kind]?.parsed?.instances ?? []).forEach((i, n) => {
      const f = i.fields ?? {};
      if (kind === 'rabbi') {
        // One note per sage: the same sage can come back under a second id.
        const keys = [str(f.slug), str(f.name)].filter(Boolean);
        if (!keys.length || keys.some((k) => seen.has(k))) return;
        for (const k of keys) seen.add(k);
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

type How = 'tokens' | 'excerpt' | 'lines';
interface Placed {
  note: Note;
  rects: DOMRect[];
  how: How;
}

function locate(mainCol: HTMLElement, note: Note): Placed | null {
  let range: Range | null = null;
  let how: How = 'lines';
  if (note.s !== undefined && note.tokS !== undefined) {
    range = buildTokenRange(mainCol, note.s, note.e ?? note.s, note.tokS, note.tokE);
    if (range) how = 'tokens';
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
    if (range) how = 'excerpt';
  }
  if (!range && note.s !== undefined) range = buildTokenRange(mainCol, note.s, note.e ?? note.s);
  if (!range) return null;
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1);
  return rects.length ? { note, rects, how } : null;
}

async function load(ref: { tractate: string; page: string }) {
  const q = `${encodeURIComponent(ref.tractate)}/${encodeURIComponent(ref.page)}`;
  const json = <T,>(url: string) =>
    fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
      .catch(() => null);
  const [view, text, ctx] = await Promise.all([
    json<DafView>(`/api/daf-view/${q}`),
    json<DafText>(`/api/daf/${q}`),
    json<{ items?: CtxItem[] }>(`/api/context/${q}`),
  ]);
  return { view, text, ctx: ctx?.items ?? [] };
}

/** The next or previous side of a daf: 2a, 2b, 3a, ... Never before 2a. */
function step(page: string, dir: 1 | -1): string | null {
  const m = page.match(/^(\d+)([ab])$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const b = m[2].toLowerCase() === 'b';
  if (dir > 0) return b ? `${n + 1}a` : `${n}b`;
  if (b) return `${n}a`;
  return n > 2 ? `${n - 1}b` : null;
}

const GAP = 36;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** `search` is the query of the router's address (?tractate=&page=). After an
 *  in-app link the window still shows the previous page while this one is
 *  built, so window.location is only the fallback. */
export function DataStart(props: { search?: string }): JSX.Element {
  const params = new URLSearchParams(untrack(() => props.search) ?? window.location.search);
  const [ref, setRef] = createSignal({
    tractate: params.get('tractate') ?? 'Berakhot',
    page: params.get('page') ?? '2a',
  });
  const [draft, setDraft] = createSignal(`${ref().tractate} ${ref().page}`);
  const [data] = createResource(ref, load);
  const [lens, setLens] = createSignal<'notes' | 'read'>('notes');
  const [hot, setHot] = createSignal<string | null>(null);
  const [off, setOff] = createSignal<Set<Kind>>(new Set());
  const [placed, setPlaced] = createSignal<Placed[]>([]);
  const [tops, setTops] = createSignal<Record<string, number>>({});
  const [sides, setSides] = createSignal<Record<string, 'left' | 'right'>>({});
  const [stageH, setStageH] = createSignal(0);
  const [origin, setOrigin] = createSignal({ x: 0, y: 0 });
  const [width, setWidth] = createSignal(1100);
  const [group, setGroup] = createSignal<ReadGroup | null>(null);
  const [hotSegs, setHotSegs] = createSignal<{ segs: number[]; color: string } | null>(null);
  let stage: HTMLDivElement | undefined;
  let pageBox: HTMLDivElement | undefined;
  const calloutEls: Record<string, HTMLDivElement> = {};

  // The page and the margins share the width the screen gives them.
  const dafW = () => Math.round(clamp(width() * 0.46, 520, 700));
  const noteW = () => Math.floor(clamp((width() - dafW() - 2 * GAP) / 2, 200, 360));
  const pageLeft = () => noteW() + GAP;
  const pageRight = () => pageLeft() + dafW();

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

  // What we read for this side of the daf. Study aids written for the other side
  // of the same daf are left out.
  const read = createMemo(() => (data()?.ctx ?? []).filter((it) => !it.amud || it.amud === amud()));
  const readGroups = createMemo(() =>
    READ_GROUPS.map((g) => {
      const items = read().filter((it) => g.test(it.source));
      return { ...g, items, line: items.filter((it) => it.segs?.length).length };
    }).filter((g) => g.items.length > 0),
  );
  const activeGroup = () => {
    const gs = readGroups();
    return gs.find((g) => g.id === group()) ?? gs[0];
  };
  const tally = createMemo(() => {
    const all = read();
    const line = all.filter((it) => it.segs?.length).length;
    return {
      read: all.length,
      line,
      whole: all.length - line,
      notes: placed().length,
      exact: placed().filter((p) => p.how !== 'lines').length,
    };
  });
  const itemTitle = (it: CtxItem) =>
    it.title?.en ||
    it.title?.he ||
    (it.body?.he ? plain(it.body.he).split(' ').slice(0, 6).join(' ') : '') ||
    it.sourceLabel ||
    it.key;

  // Shade the lines a text belongs to.
  const shade = createMemo(() => {
    const h = hotSegs();
    if (!h) return '';
    return h.segs
      .map(
        (s) =>
          `.data-page .daf-main .daf-word[data-seg="${s}"]{background:color-mix(in srgb, ${h.color} 22%, transparent);box-shadow:inset 0 -2px 0 ${h.color}}`,
      )
      .join('\n');
  });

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
  const anchorY = (p: Placed) => {
    const first = rel(p.rects[0]);
    return p.how !== 'lines'
      ? first.y + first.h + 1
      : (first.y + rel(p.rects[p.rects.length - 1]).y) / 2;
  };
  // Each note goes to the margin nearer its words. If that margin is already full
  // at that height and the other one is not, it goes to the other one instead.
  const stack = () => {
    const main = pageBox?.querySelector<HTMLElement>('.daf-main');
    const mid = main ? rel(main.getBoundingClientRect()) : null;
    const midX = mid ? mid.x + mid.w / 2 : pageLeft() + dafW() / 2;
    const next: Record<string, number> = {};
    const side: Record<string, 'left' | 'right'> = {};
    const floor = { left: 0, right: 0 };
    const list = shown()
      .map((p) => ({ p, y: anchorY(p) }))
      .sort((a, b) => a.y - b.y);
    for (const { p, y } of list) {
      const h = calloutEls[p.note.id]?.offsetHeight ?? 90;
      const r = rel(p.rects[0]);
      const pref: 'left' | 'right' = r.x + r.w / 2 < midX ? 'left' : 'right';
      const other = pref === 'left' ? 'right' : 'left';
      const want = y - Math.min(22, h / 2);
      const atPref = Math.max(want, floor[pref]);
      const atOther = Math.max(want, floor[other]);
      const s = atPref - want > 140 && atOther < atPref - 60 ? other : pref;
      const top = s === pref ? atPref : atOther;
      side[p.note.id] = s;
      next[p.note.id] = top;
      floor[s] = top + h + 10;
    }
    setSides(side);
    setTops(next);
    setStageH(Math.max(pageBox?.offsetHeight ?? 0, floor.left, floor.right));
  };
  const sideOf = (p: Placed) => sides()[p.note.id] ?? 'left';

  const go = (e: Event) => {
    e.preventDefault();
    const m = draft()
      .trim()
      .match(/^(.+?)\s+(\d+[ab])$/i);
    if (m) open({ tractate: m[1], page: m[2].toLowerCase() });
  };
  const open = (r: { tractate: string; page: string }) => {
    setRef(r);
    setDraft(`${r.tractate} ${r.page}`);
    setTops({});
    setPlaced([]);
    setHotSegs(null);
    // The daf is an option of this page (/data?tractate=&page=), not the
    // reader's address, so a copied link reopens the same daf here.
    const query = new URLSearchParams(window.location.search);
    query.set('tractate', r.tractate);
    query.set('page', r.page);
    goTo(`${pageHref('data')}?${query}`, { replace: true, scroll: false });
  };
  const move = (dir: 1 | -1) => {
    const p = step(ref().page, dir);
    if (p) open({ tractate: ref().tractate, page: p });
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
  // page in the gap between two lines of text. In the margin it drops straight down
  // to its note and turns in. Each drop gets its own track (the first note on a side
  // takes the outermost one), so no two lines cross. Two notes on the same line of
  // text are nudged apart as well.
  const lanes = createMemo(() => {
    const nudge: Record<string, number> = {};
    const track: Record<string, number> = {};
    for (const s of ['left', 'right'] as const) {
      const list = shown()
        .filter((x) => sideOf(x) === s)
        .sort((a, b) => anchorY(a) - anchorY(b));
      const seen: number[] = [];
      list.forEach((p, i) => {
        const y = Math.round(anchorY(p));
        nudge[p.note.id] = p.how !== 'lines' ? seen.filter((v) => Math.abs(v - y) < 4).length : 0;
        seen.push(y);
        track[p.note.id] = list.length - 1 - i;
      });
    }
    return { nudge, track };
  });
  const leader = (p: Placed): string => {
    const top = tops()[p.note.id];
    if (top === undefined) return '';
    const left = sideOf(p) === 'left';
    const ey = top + 18;
    const ex = left ? noteW() : pageRight() + GAP;
    const n = shown().filter((x) => sideOf(x) === sideOf(p)).length;
    const stepX = Math.min(4, (GAP - 14) / Math.max(n - 1, 1));
    const off = 6 + (lanes().track[p.note.id] ?? 0) * stepX;
    const lane = left ? pageLeft() - off : pageRight() + off;
    const first = rel(p.rects[0]);
    const last = rel(p.rects[p.rects.length - 1]);
    if (p.how === 'lines') {
      // Tied to whole lines: a bracket just outside the page, beside those lines.
      const bx = left ? pageLeft() - 3 : pageRight() + 3;
      const tick = left ? 3 : -3;
      const y0 = first.y;
      const y1 = last.y + last.h;
      return `M${bx + tick} ${y0} H${bx} V${y1} H${bx + tick} M${bx} ${(y0 + y1) / 2} H${lane} V${ey} H${ex}`;
    }
    // Hebrew runs right to left: a line going left leaves from the words' left end.
    const ax = left ? first.x : first.x + first.w;
    const ay = anchorY(p) + (lanes().nudge[p.note.id] ?? 0) * 2.5;
    return `M${ax} ${ay} H${lane} V${ey} H${ex}`;
  };

  let wrap: HTMLDivElement | undefined;
  onSettled(() => {
    const ro = new ResizeObserver(() => {
      if (wrap) setWidth(wrap.clientWidth);
      measure();
    });
    if (wrap) ro.observe(wrap);
    return () => ro.disconnect();
  });

  return (
    <div ref={wrap}>
      <p class="data-lede">{t('data.daf.lede')}</p>
      <div class="data-controls">
        <div class="data-lens" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={lens() === 'notes' ? 'true' : 'false'}
            class={{ on: lens() === 'notes' }}
            onClick={() => {
              setLens('notes');
              setHotSegs(null);
              requestAnimationFrame(measure);
            }}
          >
            {t('data.daf.lens.notes', { n: String(placed().length) })}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={lens() === 'read' ? 'true' : 'false'}
            class={{ on: lens() === 'read' }}
            onClick={() => setLens('read')}
          >
            {t('data.daf.lens.read', { n: String(tally().read) })}
          </button>
        </div>
        <Show when={lens() === 'notes'}>
          <For each={kindsHere()}>
            {(k) => (
              <button
                type="button"
                class={['data-kind', { off: off().has(k) }]}
                style={{ '--c': KIND_COLOR[k] }}
                onClick={() => toggleKind(k)}
              >
                {t(`data.daf.kind.${k}`)}
              </button>
            )}
          </For>
        </Show>
        <form onSubmit={go} class="data-pick">
          <button
            type="button"
            aria-label={t('data.daf.prev')}
            disabled={!step(ref().page, -1)}
            onClick={() => move(-1)}
          >
            ‹
          </button>
          <input
            value={draft()}
            onInput={(e) => setDraft(e.currentTarget.value)}
            aria-label={t('data.daf.pick')}
          />
          <button type="button" aria-label={t('data.daf.next')} onClick={() => move(1)}>
            ›
          </button>
          <button type="submit">{t('data.daf.go')}</button>
        </form>
      </div>
      <Show when={!data.loading && html()}>
        <p class="data-tally">
          {t('data.daf.stats', {
            read: String(tally().read),
            line: String(tally().line),
            whole: String(tally().whole),
            notes: String(tally().notes),
            exact: String(tally().exact),
          })}
        </p>
      </Show>

      <Show when={!data.loading} fallback={<p class="data-muted">{t('data.daf.loading')}</p>}>
        <Show when={html()} fallback={<p class="data-muted">{t('data.daf.missing')}</p>}>
          {(h) => (
            <div class="data-stage-scroll">
              <style>{shade()}</style>
              <div
                ref={stage}
                class="data-stage"
                style={{
                  width: `${pageRight() + GAP + noteW()}px`,
                  height: `${lens() === 'notes' ? stageH() : (pageBox?.offsetHeight ?? stageH())}px`,
                }}
              >
                <div
                  ref={pageBox}
                  class="data-page"
                  style={{ left: `${pageLeft()}px`, width: `${dafW()}px` }}
                >
                  <Show when={dafW()} keyed>
                    {(w) => (
                      <DafRenderer
                        main={h().main}
                        inner={h().inner}
                        outer={h().outer}
                        amud={amud()}
                        options={{ contentWidth: w, mainWidth: 0.48 }}
                        onLayout={() => setTimeout(measure, 30)}
                      />
                    )}
                  </Show>
                </div>

                <Show when={lens() === 'notes'}>
                  <div class="data-overlay">
                    <For each={shown().filter((p) => p.how !== 'lines')}>
                      {(p) => (
                        <For each={p.rects}>
                          {(r) => {
                            const b = rel(r);
                            return (
                              <div
                                class={[
                                  'data-hl',
                                  {
                                    hot: hot() === p.note.id,
                                    dim: !!hot() && hot() !== p.note.id,
                                  },
                                ]}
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
                      const sum =
                        n.summary.length > 200
                          ? `${n.summary.slice(0, 198).replace(/\s\S*$/, '')}…`
                          : n.summary;
                      return (
                        // biome-ignore lint/a11y/noStaticElementInteractions: hover only links a margin note to its words; all the note text is visible without it
                        <div
                          ref={(el) => {
                            calloutEls[n.id] = el;
                          }}
                          role="presentation"
                          class={[
                            'data-callout',
                            { hot: hot() === n.id, dim: !!hot() && hot() !== n.id },
                          ]}
                          style={{
                            '--c': KIND_COLOR[n.kind],
                            left: sideOf(p) === 'left' ? '0px' : `${pageRight() + GAP}px`,
                            top: `${tops()[n.id] ?? 0}px`,
                            width: `${noteW()}px`,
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
                          <div class="how">{t(`data.daf.how.${p.how}`)}</div>
                        </div>
                      );
                    }}
                  </For>
                </Show>

                <Show when={lens() === 'read'}>
                  <div class="data-read-groups" style={{ width: `${noteW()}px` }}>
                    <For each={readGroups()}>
                      {(g) => (
                        <button
                          type="button"
                          class={['data-read-group', { on: activeGroup()?.id === g.id }]}
                          style={{ '--c': g.color }}
                          onClick={() => setGroup(g.id)}
                          onMouseEnter={() =>
                            setHotSegs({
                              segs: [...new Set(g.items.flatMap((it) => it.segs ?? []))],
                              color: g.color,
                            })
                          }
                          onMouseLeave={() => setHotSegs(null)}
                        >
                          <span class="name">{t(`data.daf.read.${g.id}`)}</span>
                          <span class="n">{g.items.length}</span>
                          <span class="bar">
                            <i style={{ width: `${(g.line / g.items.length) * 100}%` }} />
                          </span>
                          <span class="sub">
                            {t('data.daf.read.onLine', {
                              n: String(g.line),
                              of: String(g.items.length),
                            })}
                          </span>
                        </button>
                      )}
                    </For>
                  </div>
                  <Show when={activeGroup()}>
                    {(g) => (
                      <div
                        class="data-read-items"
                        style={{
                          left: `${pageRight() + GAP}px`,
                          width: `${noteW()}px`,
                          'max-height': `${pageBox?.offsetHeight ?? 800}px`,
                          '--c': g().color,
                        }}
                      >
                        <h4>{t(`data.daf.read.${g().id}`)}</h4>
                        <ul>
                          <For
                            each={[...g().items].sort(
                              (a, b) => (a.segs?.[0] ?? 999) - (b.segs?.[0] ?? 999),
                            )}
                          >
                            {(it) => (
                              // biome-ignore lint/a11y/noNoninteractiveElementInteractions: pointing only shades the lines on the page; the row's text says the same
                              <li
                                class={{ whole: !it.segs?.length }}
                                onMouseEnter={() =>
                                  it.segs?.length && setHotSegs({ segs: it.segs, color: g().color })
                                }
                                onMouseLeave={() => setHotSegs(null)}
                              >
                                <span class="title">
                                  <Show when={it.url} fallback={itemTitle(it)}>
                                    <a href={it.url} target="_blank" rel="noreferrer">
                                      {itemTitle(it)}
                                    </a>
                                  </Show>
                                </span>
                                <span class="how">{t(`data.daf.tie.${howTied(it)}`)}</span>
                              </li>
                            )}
                          </For>
                        </ul>
                      </div>
                    )}
                  </Show>
                </Show>
              </div>
            </div>
          )}
        </Show>
      </Show>
      <Show when={!data.loading && html() && notes().length === 0 && lens() === 'notes'}>
        <p class="data-muted">{t('data.daf.noNotes')}</p>
      </Show>
    </div>
  );
}
