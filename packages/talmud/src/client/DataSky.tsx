/**
 * The "The sages" tab of /data: one sage at a time, and everyone we found them
 * talking with, laid out by generation (top to bottom) and by where they lived
 * (Land of Israel, Babylonia). A search box finds any sage by English or Hebrew
 * name. Each linked sage is a chip coloured by how the two are linked most often;
 * pointing at a chip shows every kind of link with its count, clicking moves there.
 * Links come from /api/sage-graph/network. The hand-curated layer is left out, so
 * only links found in the text are shown.
 */

import { createResource } from '@corpus/ui/resource';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { pageHref } from '../lib/routes';
import { t } from './i18n';

interface NetNode {
  id: string;
  name: string;
  nameHe?: string;
  generation?: string | null;
}
interface Net {
  nodes: NetNode[];
  edges: Array<[number, number, string, string, number]>;
}
interface RabbiView {
  pieces?: Record<string, { parsed?: { instances?: Array<{ fields?: Record<string, unknown> }> } }>;
}
interface Sage {
  i: number;
  id: string;
  name: string;
  he: string;
  gen: string;
  row: string;
  bavel: boolean;
  deg: number;
}
type Group = 'disagree' | 'agree' | 'discuss' | 'quote' | 'family' | 'other';

const GROUPS: Group[] = ['disagree', 'agree', 'discuss', 'quote', 'family', 'other'];
const COLOR: Record<Group, string> = {
  disagree: '#c0453a',
  agree: '#2f8a57',
  discuss: '#2f6db3',
  quote: '#8e5cb8',
  family: '#b07d1a',
  other: '#8a8178',
};
/** Every link kind in the graph, sorted into six plain groups a reader can tell apart. */
function groupOf(kind: string): Group {
  if (kind === 'opposes') return 'disagree';
  if (kind === 'supports') return 'agree';
  if (
    /^(asks|answers|responds_to_teaching|responds-to|resolves|speaks_to|acts_on|interacts_with|reported_exchange|question_and_answer|reported_reply)$/.test(
      kind,
    )
  )
    return 'discuss';
  if (/^(reports_in_name_of|cites|quotation|transmission|reported_teaching)$/.test(kind))
    return 'quote';
  if (
    /^(student_of|teaches|teacher|child_of|sibling_of|child_in_law_of|explicit_genealogy|sitting_before|reported_learning)$/.test(
      kind,
    )
  )
    return 'family';
  return 'other';
}

/** The rows of the chart, earliest first. Dates are the usual rough ranges. */
const ROWS: Array<{
  id: string;
  years: [number, number];
  israel: string | null;
  bavel: string | null;
}> = [
  { id: 'zugot', years: [-170, 10], israel: 'zugim', bavel: null },
  ...[1, 2, 3, 4, 5, 6].map((n, k) => ({
    id: `tanna-${n}`,
    years: (
      [
        [10, 80],
        [80, 110],
        [110, 135],
        [135, 170],
        [170, 200],
        [200, 220],
      ] as Array<[number, number]>
    )[k],
    israel: `tanna-${n}`,
    bavel: null,
  })),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n, k) => ({
    id: `amora-${n}`,
    years: (
      [
        [220, 250],
        [250, 290],
        [290, 320],
        [320, 350],
        [350, 375],
        [375, 425],
        [425, 460],
        [460, 500],
      ] as Array<[number, number]>
    )[k],
    israel: `amora-ey-${n}`,
    bavel: `amora-bavel-${n}`,
  })),
  { id: 'savora', years: [500, 600], israel: null, bavel: 'savora' },
];
const ROW_OF = new Map<string, { row: string; bavel: boolean }>();
for (const r of ROWS) {
  if (r.israel) ROW_OF.set(r.israel, { row: r.id, bavel: false });
  if (r.bavel) ROW_OF.set(r.bavel, { row: r.id, bavel: true });
}

const NIQQUD = /[֑-ׇ]/g;
const short = (s: string) => s.replace(/ \[.*?\]/g, '');

function rowLabel(id: string): string {
  if (id === 'zugot') return t('data.sky.row.zugot');
  if (id === 'savora') return t('data.sky.row.savora');
  const [kind, n] = id.split('-');
  return t(`data.sky.row.${kind}`, { n });
}
function rowYears(id: string): string {
  const r = ROWS.find((x) => x.id === id);
  if (!r) return '';
  const [a, b] = r.years;
  return a < 0
    ? t('data.sky.yearsBce', { a: String(-a), b: String(b) })
    : t('data.sky.years', { a: String(a), b: String(b) });
}

let netLoad: Promise<Net | null> | null = null;
/** One fetch of the sage network per page load. /data calls this when it opens so the
 *  chart is usually ready before the tab is clicked, and switching tabs never refetches. */
export function loadSageNetwork(): Promise<Net | null> {
  netLoad ??= fetch('/api/sage-graph/network')
    .then((r) => (r.ok ? (r.json() as Promise<Net>) : null))
    .catch(() => null);
  netLoad.then((n) => {
    if (!n) netLoad = null;
  });
  return netLoad;
}

export function DataSky(): JSX.Element {
  const [net] = createResource(loadSageNetwork);
  const params = new URLSearchParams(window.location.search);
  const tractate = params.get('tractate') ?? 'Berakhot';
  const page = params.get('page') ?? '2a';
  const [onDaf] = createResource(() =>
    fetch(`/api/daf-view/${encodeURIComponent(tractate)}/${encodeURIComponent(page)}`)
      .then((r) => (r.ok ? (r.json() as Promise<RabbiView>) : null))
      .then((v: RabbiView | null) => [
        ...new Set(
          (v?.pieces?.rabbi?.parsed?.instances ?? [])
            .map((i) => i.fields?.slug)
            .filter((s): s is string => typeof s === 'string'),
        ),
      ])
      .catch(() => [] as string[]),
  );
  const [sel, setSel] = createSignal<number | null>(null);
  const [trail, setTrail] = createSignal<number[]>([]);
  const [hover, setHover] = createSignal<{ i: number; x: number; y: number } | null>(null);
  const [q, setQ] = createSignal('');
  const [pick, setPick] = createSignal(0);
  const [off, setOff] = createSignal<Set<Group>>(new Set());
  const [lines, setLines] = createSignal<Array<{ i: number; d: string; g: Group }>>([]);
  const [h, setH] = createSignal(0);
  let chart: HTMLDivElement | undefined;

  const graph = createMemo(() => {
    const n = net();
    if (!n) return null;
    const edges = n.edges.filter(([a, b, layer]) => layer !== 'curated' && a !== b);
    const deg = new Map<number, number>();
    for (const [a, b] of edges) {
      deg.set(a, (deg.get(a) ?? 0) + 1);
      deg.set(b, (deg.get(b) ?? 0) + 1);
    }
    const sages = new Map<number, Sage>();
    n.nodes.forEach((x, i) => {
      const g = x.generation ?? '';
      const at = ROW_OF.get(g);
      if (!at) return;
      sages.set(i, {
        i,
        id: x.id,
        name: x.name,
        he: x.nameHe ?? '',
        gen: g,
        row: at.row,
        bavel: at.bavel,
        deg: deg.get(i) ?? 0,
      });
    });
    return { sages, edges: edges.filter(([a, b]) => sages.has(a) && sages.has(b)) };
  });

  const go = (i: number) => {
    const cur = sel();
    if (cur !== null && cur !== i)
      setTrail((tr) => [cur, ...tr.filter((x) => x !== cur && x !== i)].slice(0, 6));
    setSel(i);
    setHover(null);
    setQ('');
  };

  // Start on the first sage named on the daf the reader came from, else the most linked.
  createEffect(
    () => {
      const g = graph();
      if (!g || sel() !== null || onDaf.loading) return undefined;
      const first = (onDaf() ?? [])
        .map((id) => [...g.sages.values()].find((s) => s.id === id))
        .find(Boolean);
      const top = [...g.sages.values()].sort((a, b) => b.deg - a.deg)[0];
      return first ?? top;
    },
    (start) => {
      if (start) setSel(start.i);
    },
  );

  /** Everyone linked to the chosen sage, with how often each kind of link was found. */
  const links = createMemo(() => {
    const g = graph();
    const i = sel();
    if (!g || i === null) return null;
    const by = new Map<number, { w: number; by: Record<Group, number> }>();
    const totals: Record<Group, number> = {
      disagree: 0,
      agree: 0,
      discuss: 0,
      quote: 0,
      family: 0,
      other: 0,
    };
    for (const [a, b, , k, w] of g.edges) {
      if (a !== i && b !== i) continue;
      const o = a === i ? b : a;
      const grp = groupOf(k);
      const e = by.get(o) ?? {
        w: 0,
        by: { disagree: 0, agree: 0, discuss: 0, quote: 0, family: 0, other: 0 },
      };
      e.w += w;
      e.by[grp] += w;
      totals[grp] += w;
      by.set(o, e);
    }
    const main = (b: Record<Group, number>) =>
      GROUPS.reduce((best, x) => (b[x] > b[best] ? x : best), 'other' as Group);
    const list = [...by.entries()].map(([o, e]) => ({ i: o, w: e.w, by: e.by, main: main(e.by) }));
    return { list, totals, sum: list.reduce((a, x) => a + x.w, 0) };
  });
  const visible = createMemo(() => {
    const l = links();
    if (!l) return [];
    const o = off();
    return l.list.filter((x) => GROUPS.some((g) => x.by[g] > 0 && !o.has(g)));
  });
  const linkOf = createMemo(() => new Map(visible().map((x) => [x.i, x])));

  /** Each cell of the chart: the linked sages (heaviest first) and how many others lived then. */
  const cell = (rowId: string, bavel: boolean) => {
    const g = graph();
    if (!g) return { linked: [], rest: 0, self: null as Sage | null };
    const here = [...g.sages.values()].filter((s) => s.row === rowId && s.bavel === bavel);
    const lm = linkOf();
    const linked = here
      .filter((s) => lm.has(s.i))
      .sort((a, b) => (lm.get(b.i)?.w ?? 0) - (lm.get(a.i)?.w ?? 0));
    const self = here.find((s) => s.i === sel()) ?? null;
    return { linked, rest: here.length - linked.length - (self ? 1 : 0), self };
  };

  // Lines from the chosen sage's chip to every linked chip, measured from the page.
  let raf = 0;
  const measure = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = sel();
      if (!chart || i === null) return;
      const c = chart.getBoundingClientRect();
      // Look the chips up at drawing time: a sage's chip is rebuilt when they become
      // (or stop being) the chosen one.
      const chipAt = (n: number) => chart?.querySelector<HTMLElement>(`[data-i="${n}"]`);
      const from = chipAt(i)?.getBoundingClientRect();
      if (!from) return;
      const x1 = from.left + from.width / 2 - c.left;
      const y1 = from.top + from.height / 2 - c.top;
      const out: Array<{ i: number; d: string; g: Group }> = [];
      for (const v of visible()) {
        const r = chipAt(v.i)?.getBoundingClientRect();
        if (!r) continue;
        const x2 = r.left + r.width / 2 - c.left;
        const y2 = r.top + r.height / 2 - c.top;
        const bend = Math.min(120, Math.abs(y2 - y1) * 0.35) * (x2 >= x1 ? 1 : -1);
        out.push({
          i: v.i,
          g: v.main,
          d: `M${x1} ${y1} C${x1 + bend} ${(y1 + y2) / 2}, ${x2 - bend} ${(y1 + y2) / 2}, ${x2} ${y2}`,
        });
      }
      setLines(out);
      setH(chart.offsetHeight);
    });
  };
  const ro = new ResizeObserver(measure);
  onCleanup(() => ro.disconnect());
  createEffect(
    () => [sel(), visible()],
    () => measure(),
  );

  const hits = createMemo(() => {
    const g = graph();
    const s = q().trim().toLowerCase();
    if (!g || s.length < 2) return [];
    const he = q().replace(NIQQUD, '').trim();
    return [...g.sages.values()]
      .filter(
        (d) =>
          d.name.toLowerCase().includes(s) || (!!d.he && d.he.replace(NIQQUD, '').includes(he)),
      )
      .sort((a, b) => b.deg - a.deg)
      .slice(0, 8);
  });
  const sage = (i: number | null) => (i === null ? null : (graph()?.sages.get(i) ?? null));
  const picks = createMemo(() => {
    const g = graph();
    if (!g) return { daf: [] as Sage[], top: [] as Sage[] };
    const all = [...g.sages.values()];
    const daf = (onDaf() ?? [])
      .map((id) => all.find((s) => s.id === id))
      .filter((s): s is Sage => !!s);
    const top = all
      .filter((s) => !daf.includes(s))
      .sort((a, b) => b.deg - a.deg)
      .slice(0, 6);
    return { daf, top };
  });
  const where = (s: Sage) =>
    `${rowLabel(s.row)}, ${s.bavel ? t('data.sky.bavelName') : t('data.sky.israelName')} · ${rowYears(s.row)}`;

  const onKey = (e: KeyboardEvent) => {
    const list = hits();
    if (!list.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setPick((p) => (p + 1) % list.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setPick((p) => (p - 1 + list.length) % list.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const s = list[Math.min(pick(), list.length - 1)];
      if (s) go(s.i);
    } else if (e.key === 'Escape') setQ('');
  };
  const toggleGroup = (g: Group) =>
    setOff((o) => {
      const c = new Set(o);
      if (c.has(g)) c.delete(g);
      else c.add(g);
      return c;
    });

  const Chip = (p: { s: Sage; self?: boolean }) => {
    const l = () => linkOf().get(p.s.i);
    return (
      <button
        type="button"
        data-i={p.s.i}
        class={[
          'sky-chip',
          { self: !!p.self, hot: hover()?.i === p.s.i, big: (l()?.w ?? 0) >= 20 },
        ]}
        style={{ '--c': p.self ? 'var(--fg)' : COLOR[l()?.main ?? 'other'] }}
        onClick={() => !p.self && go(p.s.i)}
        onMouseEnter={(e) => {
          if (p.self) return;
          const r = e.currentTarget.getBoundingClientRect();
          const c = chart?.getBoundingClientRect();
          if (c) setHover({ i: p.s.i, x: r.left - c.left, y: r.bottom - c.top + 6 });
        }}
        onMouseLeave={() => setHover(null)}
      >
        {short(p.s.name)}
        <Show when={l()}>{(x) => <span class="w">{x().w}</span>}</Show>
      </button>
    );
  };

  return (
    <div class="sky">
      <p class="data-lede">{t('data.sky.lede')}</p>
      <Show when={!net.loading} fallback={<p class="data-muted">{t('data.sky.loading')}</p>}>
        <div class="sky-search">
          <input
            type="search"
            value={q()}
            placeholder={t('data.sky.search')}
            aria-label={t('data.sky.search')}
            onInput={(e) => {
              setQ(e.currentTarget.value);
              setPick(0);
            }}
            onKeyDown={onKey}
          />
          <Show when={hits().length > 0}>
            <ul>
              <For each={hits()}>
                {(d, k) => (
                  <li>
                    <button
                      type="button"
                      class={{ on: k() === pick() }}
                      onMouseEnter={() => setPick(k())}
                      onClick={() => go(d.i)}
                    >
                      <span>
                        <b>{short(d.name)}</b>
                        <small>{where(d)}</small>
                      </span>
                      <span dir="rtl" lang="he">
                        {d.he}
                      </span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show when={q().trim().length >= 2 && hits().length === 0}>
            <ul>
              <li class="none">{t('data.sky.noHit')}</li>
            </ul>
          </Show>
        </div>
        <div class="sky-picks">
          <Show when={picks().daf.length > 0}>
            <span>{t('data.sky.onDaf')}</span>
            <For each={picks().daf}>
              {(s) => (
                <button type="button" class={{ on: sel() === s.i }} onClick={() => go(s.i)}>
                  {short(s.name)}
                </button>
              )}
            </For>
          </Show>
          <span>{t('data.sky.try')}</span>
          <For each={picks().top}>
            {(s) => (
              <button type="button" class={{ on: sel() === s.i }} onClick={() => go(s.i)}>
                {short(s.name)}
              </button>
            )}
          </For>
        </div>

        <Show when={sage(sel())}>
          {(s) => (
            <>
              <div class="sky-head">
                <div>
                  <h2>{short(s().name)}</h2>
                  <div class="where">{where(s())}</div>
                  <Show when={trail().length > 0}>
                    <div class="trail">
                      {t('data.sky.back')}{' '}
                      <For each={trail()}>
                        {(x) => (
                          <button type="button" onClick={() => go(x)}>
                            {short(sage(x)?.name ?? '')}
                          </button>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>
                <div class="he" dir="rtl" lang="he">
                  {s().he}
                </div>
              </div>

              <Show when={links()}>
                {(l) => (
                  <div class="sky-sum">
                    <div class="sky-count">
                      {t('data.sky.linked', {
                        n: String(l().list.length),
                        m: String(l().sum),
                      })}
                      <a href={pageHref('sages', s().id)}>{t('data.sky.open')} →</a>
                    </div>
                    <div class="sky-stack">
                      <For each={GROUPS.filter((g) => l().totals[g] > 0)}>
                        {(g) => (
                          <i
                            style={{
                              width: `${(l().totals[g] / Math.max(l().sum, 1)) * 100}%`,
                              background: COLOR[g],
                              opacity: off().has(g) ? 0.2 : 1,
                            }}
                          />
                        )}
                      </For>
                    </div>
                    <div class="sky-legend">
                      <For each={GROUPS.filter((g) => l().totals[g] > 0)}>
                        {(g) => (
                          <button
                            type="button"
                            class={{ off: off().has(g) }}
                            style={{ '--c': COLOR[g] }}
                            onClick={() => toggleGroup(g)}
                          >
                            {t(`data.sky.g.${g}`)} <b>{l().totals[g]}</b>
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                )}
              </Show>

              <div
                class="sky-chart"
                ref={(el) => {
                  chart = el;
                  ro.observe(el);
                }}
              >
                <svg class="sky-lines" style={{ height: `${h()}px` }} aria-hidden="true">
                  <For each={lines()}>
                    {(ln) => (
                      <path
                        d={ln.d}
                        stroke={COLOR[ln.g]}
                        class={{
                          on: hover()?.i === ln.i,
                          dim: !!hover() && hover()?.i !== ln.i,
                        }}
                      />
                    )}
                  </For>
                </svg>
                <div class="sky-row sky-cols">
                  <div />
                  <div>{t('data.sky.israelName')}</div>
                  <div>{t('data.sky.bavelName')}</div>
                </div>
                <For each={ROWS}>
                  {(r) => (
                    <div class={['sky-row', { mine: s().row === r.id }]}>
                      <div class="sky-when">
                        <b>{rowLabel(r.id)}</b>
                        <span>{rowYears(r.id)}</span>
                      </div>
                      <For each={[false, true]}>
                        {(bavel) => {
                          const has = bavel ? r.bavel : r.israel;
                          const c = () => cell(r.id, bavel);
                          return (
                            <div class={['sky-cell', { none: !has }]}>
                              <Show when={has}>
                                <Show when={c().self}>{(me) => <Chip s={me()} self />}</Show>
                                <For each={c().linked}>{(x) => <Chip s={x} />}</For>
                                <Show when={c().rest > 0}>
                                  <span class="rest">
                                    {t('data.sky.others', { n: String(c().rest) })}
                                  </span>
                                </Show>
                              </Show>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  )}
                </For>
                <Show when={hover()}>
                  {(hv) => {
                    const x = () => linkOf().get(hv().i);
                    const who = () => sage(hv().i);
                    return (
                      <div class="sky-tip" style={{ left: `${hv().x}px`, top: `${hv().y}px` }}>
                        <b>{short(who()?.name ?? '')}</b>
                        <span class="he" dir="rtl" lang="he">
                          {who()?.he}
                        </span>
                        <div class="where">{who() ? where(who() as Sage) : ''}</div>
                        <For each={GROUPS.filter((g) => (x()?.by[g] ?? 0) > 0)}>
                          {(g) => (
                            <div class="tip-row" style={{ '--c': COLOR[g] }}>
                              <span>{t(`data.sky.g.${g}`)}</span>
                              <b>{x()?.by[g]}</b>
                            </div>
                          )}
                        </For>
                        <div class="hint">{t('data.sky.clickToGo')}</div>
                      </div>
                    );
                  }}
                </Show>
              </div>
            </>
          )}
        </Show>
        <p class="data-muted" style={{ 'max-width': '70ch', 'margin-top': '1rem' }}>
          {t('data.sky.caveat')}
        </p>
      </Show>
    </div>
  );
}
