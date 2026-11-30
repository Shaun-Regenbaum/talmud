/**
 * The top of #data. It takes one real line of one real daf and builds it up
 * one layer at a time: the words, where the line sits in the argument, who is
 * speaking, what it quotes, the law it teaches, a story, a parallel, what the
 * Rishonim say. Below that it draws the sage's real links to other sages.
 * Every item comes from the daf-view, daf text and rabbi-network endpoints.
 * Nothing here is sample data.
 */
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  type JSX,
  on,
  onCleanup,
  Show,
} from 'solid-js';
import { colorForGeneration } from './generations';
import { t } from './i18n';

interface Instance {
  startSegIdx?: number;
  endSegIdx?: number;
  segIdx?: number;
  excerpt?: string;
  fields?: Record<string, unknown>;
}
interface Piece {
  kind: 'mark' | 'enrichment';
  label: string;
  parsed?: { instances?: Instance[] };
}
interface DafView {
  pieces: Record<string, Piece>;
}
interface SageRow {
  slug: string;
  canonical: string;
  canonicalHe?: string;
  aliases?: string[];
  generation?: string | null;
}
interface NetEdge {
  kind: string;
  weight: number;
  dafs: string[];
  other: { slug: string; name: string; generation?: string };
}
interface Net {
  dapim?: number;
  node?: { name: string; generation?: string };
  edges: NetEdge[];
}

const NIQQUD = /[֑-ׇ]/g;
const stripTags = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
const str = (v: unknown) => (typeof v === 'string' ? v : '');

async function loadDaf(ref: { tractate: string; page: string }) {
  const q = `${encodeURIComponent(ref.tractate)}/${encodeURIComponent(ref.page)}`;
  const [view, text] = await Promise.all([
    fetch(`/api/daf-view/${q}`).then((r) => (r.ok ? (r.json() as Promise<DafView>) : null)),
    fetch(`/api/daf/${q}`).then((r) =>
      r.ok ? (r.json() as Promise<{ mainSegmentsHe?: string[] }>) : null,
    ),
  ]);
  return { view, segments: (text?.mainSegmentsHe ?? []).map(stripTags) };
}

/** Where an excerpt sits in a line, ignoring vowel marks. Offsets are in the original string. */
function findExcerpt(seg: string, excerpt: string): [number, number] | null {
  const map: number[] = [];
  let norm = '';
  for (let i = 0; i < seg.length; i++) {
    if (/[֑-ׇ]/.test(seg[i])) continue;
    norm += seg[i];
    map.push(i);
  }
  const want = excerpt.replace(NIQQUD, '').trim();
  if (!want) return null;
  const at = norm.indexOf(want);
  if (at < 0) return null;
  return [map[at], map[at + want.length - 1] + 1];
}

type LayerId =
  | 'text'
  | 'argument'
  | 'speakers'
  | 'quotes'
  | 'law'
  | 'story'
  | 'parallel'
  | 'commentary';

const COLORS: Record<LayerId, string> = {
  text: '#444444',
  argument: '#8b2a2a',
  speakers: '#b0457a',
  quotes: '#2f7d4f',
  law: '#1f6f8b',
  story: '#a8651d',
  parallel: '#6b4fa0',
  commentary: '#7a7a2a',
};

interface Item {
  title: string;
  body: string;
  /** Exact words in the line this item is tied to, if it quotes them. */
  words?: string;
  /** Lines it covers, for items tied to a range. */
  from?: number;
  to?: number;
  sages?: Array<{ slug: string; name: string; gen: string; words: string }>;
}
interface Layer {
  id: LayerId;
  items: Item[];
}

function covers(i: Instance, li: number): boolean {
  const a = typeof i.startSegIdx === 'number' ? i.startSegIdx : i.segIdx;
  if (typeof a !== 'number') return false;
  const b = typeof i.endSegIdx === 'number' ? i.endSegIdx : a;
  return li >= a && li <= b;
}

function layersFor(view: DafView | null, segments: string[], li: number): Layer[] {
  const seg = segments[li] ?? '';
  const inst = (key: string) => view?.pieces[key]?.parsed?.instances ?? [];
  const ex = (i: Instance) => str(i.excerpt) || str(i.fields?.excerpt);
  const rng = (i: Instance) => ({
    from: typeof i.startSegIdx === 'number' ? i.startSegIdx : i.segIdx,
    to: typeof i.endSegIdx === 'number' ? i.endSegIdx : (i.startSegIdx ?? i.segIdx),
  });
  const mk = (i: Instance, title: string, body: string): Item => ({
    title,
    body,
    ...rng(i),
    words: ex(i) && findExcerpt(seg, ex(i)) ? ex(i) : undefined,
  });

  const sageList: NonNullable<Item['sages']> = [];
  for (const i of inst('rabbi')) {
    const f = i.fields ?? {};
    if (ex(i) && findExcerpt(seg, ex(i)) && str(f.slug)) {
      if (!sageList.some((s) => s.slug === f.slug))
        sageList.push({
          slug: str(f.slug),
          name: str(f.name),
          gen: str(f.generation),
          words: ex(i),
        });
    }
  }
  const moves = inst('argument-move').filter((i) => covers(i, li));
  const speakers: Item[] = moves.map((i) => ({
    title: str(i.fields?.voice) || str(i.fields?.role),
    body: str(i.fields?.summary),
    words: ex(i) && findExcerpt(seg, ex(i)) ? ex(i) : undefined,
  }));
  if (sageList.length) {
    if (speakers.length === 0) speakers.push({ title: '', body: '' });
    speakers[0].sages = sageList;
  }

  const comments: Item[] = inst('rishonim')
    .filter((i) => i.segIdx === li)
    .map((i) => {
      const cs = (i.fields?.comments as Array<{ work?: string; textHe?: string }>) ?? [];
      const works = [...new Set(cs.map((c) => c.work).filter(Boolean))].join(', ');
      const first = stripTags(cs[0]?.textHe ?? '');
      return {
        title: t('data.layers.comments', { n: String(cs.length), works }),
        body: first.length > 260 ? `${first.slice(0, 260)}…` : first,
      };
    });

  const layers: Layer[] = [
    { id: 'text', items: [{ title: '', body: '' }] },
    {
      id: 'argument',
      items: inst('argument')
        .filter((i) => covers(i, li))
        .map((i) => mk(i, str(i.fields?.title), str(i.fields?.summary))),
    },
    { id: 'speakers', items: speakers },
    {
      id: 'quotes',
      items: inst('pesukim')
        .filter((i) => covers(i, li))
        .map((i) => mk(i, str(i.fields?.verseRef), str(i.fields?.summary))),
    },
    {
      id: 'law',
      items: inst('halacha')
        .filter((i) => covers(i, li))
        .map((i) => mk(i, str(i.fields?.topic), str(i.fields?.summary))),
    },
    {
      id: 'story',
      items: inst('aggadata')
        .filter((i) => covers(i, li))
        .map((i) => mk(i, str(i.fields?.title), str(i.fields?.summary))),
    },
    {
      id: 'parallel',
      items: inst('yerushalmi')
        .filter((i) => covers(i, li))
        .map((i) => mk(i, str(i.fields?.yerushalmiRef), str(i.fields?.summary))),
    },
    { id: 'commentary', items: comments },
  ];
  return layers.filter((l) => l.items.length > 0);
}

/** The Hebrew line, with the exact words of every layer shown so far marked in that layer's colour. */
function HebrewLine(props: { seg: string; layers: Layer[] }): JSX.Element {
  const runs = createMemo(() => {
    const spans: Array<{ a: number; b: number; color: string }> = [];
    for (const l of props.layers) {
      for (const it of l.items) {
        if (!it.words) continue;
        const hit = findExcerpt(props.seg, it.words);
        if (hit) spans.push({ a: hit[0], b: hit[1], color: COLORS[l.id] });
      }
      if (l.id === 'speakers') {
        for (const s of l.items.flatMap((x) => x.sages ?? [])) {
          const hit = findExcerpt(props.seg, s.words);
          if (hit) spans.push({ a: hit[0], b: hit[1], color: COLORS.speakers });
        }
      }
    }
    const cuts = new Set<number>([0, props.seg.length]);
    for (const s of spans) {
      cuts.add(s.a);
      cuts.add(s.b);
    }
    const pts = [...cuts].sort((x, y) => x - y);
    const out: Array<{ text: string; color?: string }> = [];
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k];
      const b = pts[k + 1];
      const on = spans.filter((s) => s.a <= a && s.b >= b);
      out.push({ text: props.seg.slice(a, b), color: on[on.length - 1]?.color });
    }
    return out;
  });
  return (
    <p
      dir="rtl"
      lang="he"
      style={{
        margin: 0,
        'font-size': '1.55rem',
        'line-height': 2.1,
        'font-family': "'Frank Ruhl Libre', 'Times New Roman', serif",
      }}
    >
      <For each={runs()}>
        {(r) => (
          <span
            style={
              r.color
                ? {
                    background: `${r.color}26`,
                    'box-shadow': `inset 0 -3px 0 ${r.color}`,
                    'border-radius': '2px',
                  }
                : undefined
            }
          >
            {r.text}
          </span>
        )}
      </For>
    </p>
  );
}

const muted = { color: 'var(--muted)' } as const;
const sectionTitle = { margin: '2rem 0 0.2rem', 'font-size': '1.15rem' } as const;
const hint = {
  margin: '0 0 0.8rem',
  ...muted,
  'font-size': '0.88rem',
  'max-width': '62ch',
} as const;
function pinText(it: Item, li: number): string {
  if (it.words) return t('data.layers.pin.words');
  if (typeof it.from === 'number' && typeof it.to === 'number' && it.to > it.from)
    return t('data.layers.pin.lines', { a: String(it.from + 1), b: String(it.to + 1) });
  return t('data.layers.pin.line', { n: String(li + 1) });
}

function LayerCard(props: { layer: Layer; li: number; onSage: (slug: string) => void }) {
  const color = COLORS[props.layer.id];
  return (
    <section
      style={{
        'border-left': `4px solid ${color}`,
        padding: '0.15rem 0 0.15rem 0.9rem',
        margin: '0 0 1rem',
      }}
    >
      <h4 style={{ margin: 0, 'font-size': '0.95rem', color }}>
        {t(`data.layers.${props.layer.id}.title`)}
      </h4>
      <p style={{ margin: '0 0 0.45rem', ...muted, 'font-size': '0.82rem' }}>
        {t(`data.layers.${props.layer.id}.desc`)}
      </p>
      <Show when={props.layer.id !== 'text'}>
        <For each={props.layer.items}>
          {(it) => (
            <div style={{ margin: '0 0 0.6rem' }}>
              <Show when={it.title}>
                <strong style={{ 'font-size': '0.92rem' }}>{it.title}</strong>
              </Show>
              <Show when={it.body}>
                <p
                  style={{
                    margin: '0.1rem 0 0',
                    'font-size': '0.9rem',
                    'max-width': '66ch',
                    ...(props.layer.id === 'commentary'
                      ? { direction: 'rtl', 'text-align': 'right' }
                      : {}),
                  }}
                >
                  {it.body}
                </p>
              </Show>
              <Show when={it.sages}>
                <div
                  style={{
                    display: 'flex',
                    'flex-wrap': 'wrap',
                    gap: '0.35rem',
                    'margin-top': '0.3rem',
                  }}
                >
                  <For each={it.sages}>
                    {(s) => (
                      <button
                        type="button"
                        onClick={() => props.onSage(s.slug)}
                        style={{
                          border: `2px solid ${colorForGeneration(s.gen)}`,
                          background: 'transparent',
                          color: 'var(--fg)',
                          'border-radius': '999px',
                          padding: '0.1rem 0.65rem',
                          'font-size': '0.82rem',
                          cursor: 'pointer',
                        }}
                      >
                        {s.name}
                      </button>
                    )}
                  </For>
                </div>
              </Show>
              <Show when={props.layer.id !== 'speakers' || it.body}>
                <p style={{ margin: '0.15rem 0 0', ...muted, 'font-size': '0.75rem' }}>
                  {pinText(it, props.li)}
                </p>
              </Show>
            </div>
          )}
        </For>
      </Show>
    </section>
  );
}

const EDGE_COLORS: Record<string, string> = {
  opposes: '#b22d2d',
  'responds-to': '#d9822b',
  supports: '#2f7d4f',
  cites: '#7a8794',
  resolves: '#2b6cb0',
};

function SageGraph(props: { slug: string; onSage: (slug: string) => void }): JSX.Element {
  const [net] = createResource(
    () => props.slug,
    (slug) =>
      fetch(`/api/rabbi-network/${encodeURIComponent(slug)}`).then((r) =>
        r.ok ? (r.json() as Promise<Net>) : null,
      ),
  );
  const nodes = createMemo(() => {
    const by = new Map<
      string,
      {
        slug: string;
        name: string;
        gen: string;
        weight: number;
        kinds: Map<string, number>;
        dafs: Set<string>;
      }
    >();
    for (const e of net()?.edges ?? []) {
      const n = by.get(e.other.slug) ?? {
        slug: e.other.slug,
        name: e.other.name,
        gen: e.other.generation ?? '',
        weight: 0,
        kinds: new Map<string, number>(),
        dafs: new Set<string>(),
      };
      n.weight += e.weight;
      n.kinds.set(e.kind, (n.kinds.get(e.kind) ?? 0) + e.weight);
      for (const d of e.dafs) n.dafs.add(d);
      by.set(e.other.slug, n);
    }
    return [...by.values()].sort((a, b) => b.weight - a.weight).slice(0, 14);
  });
  const W = 1000;
  const H = 460;
  const pos = (k: number, n: number) => {
    const ang = (k / Math.max(n, 1)) * Math.PI * 2 - Math.PI / 2;
    return { x: W / 2 + Math.cos(ang) * 270, y: H / 2 + Math.sin(ang) * 175, ang };
  };
  const kindsUsed = () => [...new Set(nodes().flatMap((n) => [...n.kinds.keys()]))];
  return (
    <Show when={!net.loading} fallback={<p style={hint}>{t('data.graph.loading')}</p>}>
      <Show when={nodes().length > 0} fallback={<p style={hint}>{t('data.graph.none')}</p>}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={t('data.graph.title')}
          style={{ width: '100%', 'max-width': `${W}px`, height: 'auto', display: 'block' }}
        >
          <For each={nodes()}>
            {(n, k) => {
              const p = pos(k(), nodes().length);
              const main = [...n.kinds.entries()].sort((a, b) => b[1] - a[1])[0][0];
              return (
                <line
                  x1={W / 2}
                  y1={H / 2}
                  x2={p.x}
                  y2={p.y}
                  stroke={EDGE_COLORS[main] ?? '#999'}
                  stroke-width={Math.min(1.5 + n.weight * 0.9, 9)}
                  stroke-opacity="0.75"
                >
                  <title>{`${[...n.kinds.keys()].map((x) => t(`data.graph.kind.${x}`)).join(', ')} · ${[...n.dafs].slice(0, 6).join(', ')}`}</title>
                </line>
              );
            }}
          </For>
          <For each={nodes()}>
            {(n, k) => {
              const p = pos(k(), nodes().length);
              const right = Math.cos(p.ang) >= 0;
              return (
                // biome-ignore lint/a11y/useSemanticElements: a button cannot be an SVG group; keyboard and click are both handled
                <g
                  role="button"
                  tabindex="0"
                  style={{ cursor: 'pointer' }}
                  onClick={() => props.onSage(n.slug)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') props.onSage(n.slug);
                  }}
                >
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={9}
                    fill={colorForGeneration(n.gen)}
                    stroke="#fff"
                    stroke-width="2"
                  />
                  <text
                    x={p.x + (right ? 14 : -14)}
                    y={p.y + 4}
                    text-anchor={right ? 'start' : 'end'}
                    font-size="13"
                    fill="currentColor"
                  >
                    {n.name}
                  </text>
                </g>
              );
            }}
          </For>
          <circle
            cx={W / 2}
            cy={H / 2}
            r={15}
            fill={colorForGeneration(net()?.node?.generation)}
            stroke="#222"
            stroke-width="2.5"
          />
          <text
            x={W / 2}
            y={H / 2 + 34}
            text-anchor="middle"
            font-size="14"
            font-weight="700"
            fill="currentColor"
          >
            {net()?.node?.name}
          </text>
        </svg>
        <div
          style={{
            display: 'flex',
            'flex-wrap': 'wrap',
            gap: '0.9rem',
            margin: '0.5rem 0',
            'font-size': '0.8rem',
          }}
        >
          <For each={kindsUsed()}>
            {(k) => (
              <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '0.3rem' }}>
                <span
                  style={{
                    width: '1.4rem',
                    height: '4px',
                    background: EDGE_COLORS[k] ?? '#999',
                    display: 'inline-block',
                  }}
                />
                {t(`data.graph.kind.${k}`)}
              </span>
            )}
          </For>
        </div>
        <p style={{ ...hint, 'margin-bottom': '0.3rem' }}>
          {t('data.graph.hint', { name: net()?.node?.name ?? '', dafs: String(net()?.dapim ?? 0) })}
        </p>
        <a href={`#sages/${props.slug}`}>
          {t('data.graph.open', { name: net()?.node?.name ?? '' })} →
        </a>
      </Show>
    </Show>
  );
}

function SageSearch(props: { onSage: (slug: string) => void }): JSX.Element {
  const [rows] = createResource(() =>
    fetch('/api/sages-index').then((r) =>
      r.ok ? (r.json() as Promise<{ rows: SageRow[] }>) : null,
    ),
  );
  const [q, setQ] = createSignal('');
  const hits = createMemo(() => {
    const s = q().trim().toLowerCase();
    if (s.length < 2) return [];
    const he = q().replace(NIQQUD, '').trim();
    return (rows()?.rows ?? [])
      .filter(
        (r) =>
          r.canonical.toLowerCase().includes(s) ||
          (r.canonicalHe ?? '').includes(he) ||
          (r.aliases ?? []).some((a) => a.toLowerCase().includes(s)),
      )
      .slice(0, 8);
  });
  return (
    <div style={{ position: 'relative', 'max-width': '420px' }}>
      <input
        type="search"
        value={q()}
        placeholder={t('data.search.placeholder')}
        aria-label={t('data.search.placeholder')}
        onInput={(e) => setQ(e.currentTarget.value)}
        style={{
          width: '100%',
          padding: '0.5rem 0.7rem',
          border: '1px solid var(--line)',
          'border-radius': '6px',
          background: 'var(--card-bg, transparent)',
          color: 'var(--fg)',
          'font-size': '0.95rem',
          'box-sizing': 'border-box',
        }}
      />
      <Show when={q().trim().length >= 2}>
        <ul
          style={{
            'list-style': 'none',
            margin: '0.3rem 0 0',
            padding: 0,
            border: '1px solid var(--line)',
            'border-radius': '6px',
          }}
        >
          <Show
            when={hits().length > 0}
            fallback={
              <li style={{ padding: '0.5rem 0.7rem', ...muted }}>{t('data.search.none')}</li>
            }
          >
            <For each={hits()}>
              {(r) => (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      props.onSage(r.slug);
                      setQ('');
                    }}
                    style={{
                      display: 'flex',
                      'justify-content': 'space-between',
                      width: '100%',
                      padding: '0.4rem 0.7rem',
                      background: 'transparent',
                      border: 0,
                      color: 'var(--fg)',
                      cursor: 'pointer',
                      'text-align': 'start',
                    }}
                  >
                    <span>
                      <span
                        style={{
                          display: 'inline-block',
                          width: '0.7rem',
                          height: '0.7rem',
                          'border-radius': '50%',
                          background: colorForGeneration(r.generation),
                          'margin-inline-end': '0.5rem',
                        }}
                      />
                      {r.canonical}
                    </span>
                    <span dir="rtl" lang="he" style={muted}>
                      {r.canonicalHe}
                    </span>
                  </button>
                </li>
              )}
            </For>
          </Show>
        </ul>
      </Show>
    </div>
  );
}

export function DataStart(): JSX.Element {
  const params = new URLSearchParams(window.location.search);
  const [ref, setRef] = createSignal({
    tractate: params.get('tractate') ?? 'Berakhot',
    page: params.get('page') ?? '2a',
  });
  const [draft, setDraft] = createSignal(`${ref().tractate} ${ref().page}`);
  const [data] = createResource(ref, loadDaf);
  const [line, setLine] = createSignal<number | null>(null);
  const [upTo, setUpTo] = createSignal(1);
  const [sage, setSage] = createSignal('rabban-gamliel');

  const segs = () => data()?.segments ?? [];
  const richness = (li: number) => layersFor(data()?.view ?? null, segs(), li).length;
  // The richest line is the best first example.
  const best = createMemo(() => {
    let b = 0;
    let n = -1;
    for (let i = 0; i < segs().length; i++) {
      const r = richness(i);
      if (r > n) {
        n = r;
        b = i;
      }
    }
    return b;
  });
  const cur = () => line() ?? best();
  const layers = createMemo(() => layersFor(data()?.view ?? null, segs(), cur()));

  // Build the layers up one at a time, then stop. Any click on a step also stops it.
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
  const play = () => {
    stop();
    setUpTo(1);
    timer = setInterval(() => {
      if (upTo() >= layers().length) return stop();
      setUpTo((n) => n + 1);
    }, 1400);
  };
  createEffect(on([() => cur(), () => data()], () => layers().length > 0 && play()));
  onCleanup(stop);

  // The first sage named on the chosen line starts the graph.
  createEffect(
    on(layers, (ls) => {
      const s = ls.find((l) => l.id === 'speakers')?.items.flatMap((i) => i.sages ?? [])[0];
      if (s) setSage(s.slug);
    }),
  );

  const shown = () => layers().slice(0, upTo());
  const go = (e: Event) => {
    e.preventDefault();
    const m = draft()
      .trim()
      .match(/^(.+?)\s+(\d+[ab])$/i);
    if (m) {
      setLine(null);
      setRef({ tractate: m[1], page: m[2].toLowerCase() });
    }
  };

  return (
    <div>
      <SageSearch onSage={setSage} />

      <h3 style={sectionTitle}>{t('data.layers.title')}</h3>
      <p style={hint}>{t('data.layers.intro')}</p>
      <form
        onSubmit={go}
        style={{
          display: 'flex',
          gap: '0.4rem',
          'align-items': 'center',
          'margin-bottom': '0.8rem',
        }}
      >
        <input
          value={draft()}
          onInput={(e) => setDraft(e.currentTarget.value)}
          aria-label={t('data.layers.dafLabel')}
          style={{
            width: '11rem',
            padding: '0.3rem 0.5rem',
            border: '1px solid var(--line)',
            'border-radius': '6px',
            background: 'transparent',
            color: 'var(--fg)',
          }}
        />
        <button type="submit" class="btn" style={{ padding: '0.3rem 0.8rem' }}>
          {t('data.layers.go')}
        </button>
      </form>

      <Show when={!data.loading} fallback={<p style={hint}>{t('data.layers.loading')}</p>}>
        <Show
          when={segs().length > 0 && Object.keys(data()?.view?.pieces ?? {}).length > 0}
          fallback={
            <p style={hint}>{t('data.layers.cold', { daf: `${ref().tractate} ${ref().page}` })}</p>
          }
        >
          <div
            style={{
              display: 'flex',
              'flex-wrap': 'wrap',
              gap: '0.25rem',
              'margin-bottom': '0.7rem',
            }}
          >
            <For each={segs()}>
              {(_, i) => (
                <button
                  type="button"
                  aria-label={t('data.layers.line', {
                    n: String(i() + 1),
                    total: String(segs().length),
                  })}
                  onClick={() => setLine(i())}
                  style={{
                    width: '2rem',
                    height: '2rem',
                    'border-radius': '6px',
                    border: `1px solid ${cur() === i() ? 'var(--accent, #8b2a2a)' : 'var(--line)'}`,
                    background: cur() === i() ? 'var(--accent, #8b2a2a)' : 'transparent',
                    color: cur() === i() ? '#fff' : 'var(--fg)',
                    cursor: 'pointer',
                    'font-size': '0.78rem',
                    opacity: richness(i()) > 1 ? 1 : 0.55,
                  }}
                >
                  {i() + 1}
                </button>
              )}
            </For>
          </div>

          <div
            style={{
              border: '1px solid var(--line)',
              'border-radius': '8px',
              padding: '1rem 1.2rem',
              'margin-bottom': '1rem',
            }}
          >
            <HebrewLine seg={segs()[cur()] ?? ''} layers={shown()} />
          </div>

          <div
            role="tablist"
            style={{
              display: 'flex',
              'flex-wrap': 'wrap',
              gap: '0.35rem',
              'margin-bottom': '1rem',
            }}
          >
            <For each={layers()}>
              {(l, i) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={i() < upTo()}
                  onClick={() => {
                    stop();
                    setUpTo(i() + 1);
                  }}
                  style={{
                    border: `1px solid ${COLORS[l.id]}`,
                    background: i() < upTo() ? COLORS[l.id] : 'transparent',
                    color: i() < upTo() ? '#fff' : COLORS[l.id],
                    'border-radius': '999px',
                    padding: '0.15rem 0.75rem',
                    'font-size': '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  {i() + 1}. {t(`data.layers.${l.id}.title`)}
                </button>
              )}
            </For>
            <button
              type="button"
              onClick={play}
              style={{
                border: 0,
                background: 'transparent',
                color: 'var(--muted)',
                'text-decoration': 'underline',
                cursor: 'pointer',
                'font-size': '0.8rem',
              }}
            >
              {t('data.layers.replay')}
            </button>
          </div>

          <For each={shown()}>{(l) => <LayerCard layer={l} li={cur()} onSage={setSage} />}</For>
          <Show when={layers().length <= 1}>
            <p style={hint}>{t('data.layers.none')}</p>
          </Show>
        </Show>
      </Show>

      <h3 style={sectionTitle}>{t('data.graph.title')}</h3>
      <p style={hint}>{t('data.graph.intro')}</p>
      <SageGraph slug={sage()} onSage={setSage} />
    </div>
  );
}
