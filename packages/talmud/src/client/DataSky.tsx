/**
 * The "The sages" tab of #data: every sage in /api/sage-graph/network as a dot,
 * left to right by era, Land of Israel on top and Babylonia below, with a line
 * wherever we found two sages answering, quoting or disputing each other.
 * Search by English or Hebrew name; click a dot to move to that sage. The
 * hand-curated layer is left out: only links found in the text are drawn.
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
interface Dot {
  i: number;
  id: string;
  name: string;
  he: string;
  gen: string;
  col: number;
  deg: number;
  x: number;
  y: number;
  r: number;
}

const NIQQUD = /[֑-ׇ]/g;
const KINDS = new Set([
  'opposes',
  'supports',
  'responds_to_teaching',
  'responds-to',
  'cites',
  'teacher',
  'reports_in_name_of',
  'colleague',
  'answers',
  'asks',
  'resolves',
]);
const EDGE_COLOR: Record<string, string> = {
  opposes: '#e0645a',
  supports: '#7cc48a',
  cites: '#9fb3c8',
  reports_in_name_of: '#9fb3c8',
  teacher: '#e7c35a',
};

/** Column on the time axis: 0 Zugot, 1-6 Tannaim, 7-14 Amoraim by generation, 15 Savoraim. */
function column(g: string): number | null {
  if (g === 'zugim') return 0;
  let m = g.match(/^tanna-(\d)/);
  if (m) return Number(m[1]);
  m = g.match(/^amora-(ey|bavel)-(\d)/);
  if (m) return 6 + Number(m[2]);
  if (g === 'savora') return 15;
  return null;
}
const inBavel = (g: string) => /bavel|savora/.test(g);
const dotColor = (g: string) =>
  /tanna|zugim/.test(g) ? '#e8806f' : /amora/.test(g) ? '#f2b48a' : '#f7d9a8';
const kindLabel = (k: string) => (KINDS.has(k) ? t(`data.sky.kind.${k}`) : k.replace(/[_-]/g, ' '));

let netLoad: Promise<Net | null> | null = null;
/** One fetch of the sage network per page load. #data calls this when it opens so the
 *  map is usually ready before the tab is clicked, and switching tabs never refetches. */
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
      ]),
  );
  const [sel, setSel] = createSignal<number | null>(null);
  const [hover, setHover] = createSignal<number | null>(null);
  const [q, setQ] = createSignal('');
  let canvas: HTMLCanvasElement | undefined;

  const graph = createMemo(() => {
    const n = net();
    if (!n) return null;
    const edges = n.edges.filter(([a, b, layer]) => layer !== 'curated' && a !== b);
    const deg = new Map<number, number>();
    for (const [a, b] of edges) {
      deg.set(a, (deg.get(a) ?? 0) + 1);
      deg.set(b, (deg.get(b) ?? 0) + 1);
    }
    const dots = new Map<number, Dot>();
    n.nodes.forEach((x, i) => {
      const g = x.generation ?? '';
      const col = column(g);
      if (col === null) return;
      dots.set(i, {
        i,
        id: x.id,
        name: x.name,
        he: x.nameHe ?? '',
        gen: g,
        col,
        deg: deg.get(i) ?? 0,
        x: 0,
        y: 0,
        r: 0,
      });
    });
    return { dots, edges: edges.filter(([a, b]) => dots.has(a) && dots.has(b)) };
  });

  const layout = (W: number, H: number) => {
    const g = graph();
    if (!g) return;
    const cols = new Map<string, Dot[]>();
    for (const d of g.dots.values()) {
      const k = `${d.col}${inBavel(d.gen) ? 'B' : 'E'}`;
      const arr = cols.get(k) ?? [];
      arr.push(d);
      cols.set(k, arr);
    }
    const padX = 60;
    const cw = (W - padX - 360) / 15;
    for (const [k, arr] of cols) {
      arr.sort((a, b) => b.deg - a.deg);
      const cy = k.endsWith('B') ? H * 0.75 : H * 0.27;
      const step = Math.min(15, (H * 0.38) / Math.max(arr.length, 1));
      arr.forEach((d, j) => {
        const off = (j % 2 ? 1 : -1) * Math.ceil(j / 2);
        const jit = ((d.i * 9301 + 49297) % 233280) / 233280 - 0.5;
        d.x = padX + d.col * cw + jit * cw * 0.55;
        d.y = cy + off * step;
        d.r = 2 + Math.sqrt(d.deg) * 0.75;
      });
    }
  };

  const neighbours = (i: number | null) => {
    const s = new Set<number>();
    const g = graph();
    if (i === null || !g) return s;
    for (const [a, b] of g.edges) {
      if (a === i) s.add(b);
      if (b === i) s.add(a);
    }
    return s;
  };

  let laidFor = 0;
  const draw = () => {
    const g = graph();
    if (!canvas || !g) return;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.offsetWidth;
    const H = canvas.offsetHeight;
    if (!W) return;
    if (canvas.width !== W * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    if (laidFor !== W) {
      layout(W, H);
      laidFor = W;
    }
    const x = canvas.getContext('2d');
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,.025)';
    x.fillRect(0, 0, W, H * 0.5);
    x.font = '600 11px system-ui';
    x.fillStyle = '#7d6f60';
    x.fillText(t('data.sky.israel'), 16, H * 0.5 - 12);
    x.fillText(t('data.sky.bavel'), 16, H - 14);
    const focus = hover() ?? sel();
    const nb = neighbours(focus);
    for (const [a, b, , k] of g.edges) {
      const A = g.dots.get(a);
      const B = g.dots.get(b);
      if (!A || !B) continue;
      const on = focus !== null && (a === focus || b === focus);
      x.lineWidth = on ? 1.4 : 0.6;
      x.strokeStyle = on
        ? (EDGE_COLOR[k] ?? '#d8c3a0')
        : focus !== null
          ? 'rgba(220,200,170,.035)'
          : 'rgba(220,200,170,.09)';
      x.beginPath();
      x.moveTo(A.x, A.y);
      x.quadraticCurveTo((A.x + B.x) / 2, (A.y + B.y) / 2 - Math.abs(A.x - B.x) * 0.18, B.x, B.y);
      x.stroke();
    }
    const here = new Set(onDaf() ?? []);
    for (const d of g.dots.values()) {
      x.globalAlpha = focus === null || d.i === focus || nb.has(d.i) ? 1 : 0.25;
      x.fillStyle = dotColor(d.gen);
      x.beginPath();
      x.arc(d.x, d.y, d.r, 0, 7);
      x.fill();
      if (here.has(d.id)) {
        x.strokeStyle = '#fff';
        x.lineWidth = 1.5;
        x.beginPath();
        x.arc(d.x, d.y, d.r + 4, 0, 7);
        x.stroke();
      }
    }
    x.globalAlpha = 1;
    const all = [...g.dots.values()];
    const lab =
      focus !== null
        ? [g.dots.get(focus), ...all.filter((d) => nb.has(d.i)).sort((a, b) => b.deg - a.deg)]
        : all.sort((a, b) => b.deg - a.deg).slice(0, 26);
    const boxes: Array<{ l: number; r: number; t: number; b: number }> = [];
    x.textAlign = 'center';
    for (const d of lab.slice(0, 22)) {
      if (!d) continue;
      const s = d.name.replace(/ \[.*?\]| \(.*?\)/g, '');
      x.font = `${d.i === focus ? '600 14px' : '12px'} system-ui`;
      const w = x.measureText(s).width;
      const b = { l: d.x - w / 2 - 3, r: d.x + w / 2 + 3, t: d.y - d.r - 18, b: d.y - d.r - 2 };
      if (boxes.some((o) => !(b.r < o.l || b.l > o.r || b.b < o.t || b.t > o.b))) continue;
      boxes.push(b);
      x.fillStyle = 'rgba(27,23,20,.75)';
      x.fillRect(b.l, b.t, b.r - b.l, b.b - b.t);
      x.fillStyle = d.i === focus ? '#fff' : '#e6d8c2';
      x.fillText(s, d.x, d.y - d.r - 5);
    }
    x.textAlign = 'left';
  };

  const nearest = (e: MouseEvent): number | null => {
    const g = graph();
    if (!canvas || !g) return null;
    const r = canvas.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best: number | null = null;
    let bd = 144;
    for (const d of g.dots.values()) {
      const dd = (d.x - px) ** 2 + (d.y - py) ** 2;
      if (dd < bd) {
        bd = dd;
        best = d.i;
      }
    }
    return best;
  };

  onMount(() => {
    const onResize = () => {
      laidFor = 0;
      draw();
    };
    window.addEventListener('resize', onResize);
    onCleanup(() => window.removeEventListener('resize', onResize));
  });

  // Redraw whenever the data, the focus or the ringed sages change.
  createMemo(() => {
    graph();
    hover();
    sel();
    onDaf();
    requestAnimationFrame(draw);
  });
  // Start on the first sage named on the current daf.
  createMemo(() => {
    const g = graph();
    const first = onDaf()?.[0];
    if (!g || sel() !== null) return;
    const d = [...g.dots.values()].find((x) => x.id === first);
    if (d) setSel(d.i);
  });

  const hits = createMemo(() => {
    const g = graph();
    const s = q().trim().toLowerCase();
    if (!g || s.length < 2) return [];
    const he = q().replace(NIQQUD, '').trim();
    return [...g.dots.values()]
      .filter(
        (d) => d.name.toLowerCase().includes(s) || (d.he && d.he.replace(NIQQUD, '').includes(he)),
      )
      .sort((a, b) => b.deg - a.deg)
      .slice(0, 8);
  });

  const info = createMemo(() => {
    const g = graph();
    const i = sel();
    if (!g || i === null) return null;
    const d = g.dots.get(i);
    if (!d) return null;
    const by = new Map<number, { w: number; k: Map<string, number> }>();
    for (const [a, b, , k, w] of g.edges) {
      if (a !== i && b !== i) continue;
      const o = a === i ? b : a;
      const e = by.get(o) ?? { w: 0, k: new Map<string, number>() };
      e.w += w;
      e.k.set(k, (e.k.get(k) ?? 0) + w);
      by.set(o, e);
    }
    const rows = [...by.entries()]
      .sort((a, b) => b[1].w - a[1].w)
      .slice(0, 30)
      .map(([o, e]) => ({
        i: o,
        name: g.dots.get(o)?.name ?? '',
        kind: [...e.k.entries()].sort((a, b) => b[1] - a[1])[0][0],
      }));
    return { d, rows, count: by.size };
  });

  return (
    <div>
      <p class="data-lede">{t('data.sky.lede')}</p>
      <Show when={!net.loading} fallback={<p class="data-muted">{t('data.sky.loading')}</p>}>
        <div class="data-sky">
          <canvas
            ref={canvas}
            onMouseMove={(e) => {
              const n = nearest(e);
              if (n !== hover()) setHover(n);
            }}
            onMouseLeave={() => setHover(null)}
            onClick={() => {
              const h = hover();
              if (h !== null) setSel(h);
            }}
          />
          <div class="data-sky-bar">
            <div class="data-sky-search">
              <input
                type="search"
                value={q()}
                placeholder={t('data.sky.search')}
                aria-label={t('data.sky.search')}
                onInput={(e) => setQ(e.currentTarget.value)}
              />
              <Show when={hits().length > 0}>
                <ul>
                  <For each={hits()}>
                    {(d) => (
                      <li>
                        <button
                          type="button"
                          onClick={() => {
                            setSel(d.i);
                            setQ('');
                          }}
                        >
                          <span>{d.name}</span>
                          <span dir="rtl" lang="he">
                            {d.he}
                          </span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </div>
          </div>
          <Show when={info()}>
            {(inf) => (
              <div class="data-sky-info">
                <h3>{inf().d.name}</h3>
                <div class="he" dir="rtl" lang="he">
                  {inf().d.he}
                </div>
                <div class="meta">{t('data.sky.linked', { n: String(inf().count) })}</div>
                <ul>
                  <For each={inf().rows}>
                    {(r) => (
                      <li>
                        <button type="button" onClick={() => setSel(r.i)}>
                          <span>{r.name}</span>
                          <span>{kindLabel(r.kind)}</span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
                <a href={`#sages/${inf().d.id}`}>{t('data.sky.open')} →</a>
              </div>
            )}
          </Show>
        </div>
        <div class="data-sky-eras">
          <span>{t('data.sky.era.start')}</span>
          <span>{t('data.sky.era.tannaim')}</span>
          <span>{t('data.sky.era.amoraim')}</span>
          <span>{t('data.sky.era.end')}</span>
        </div>
        <p class="data-muted" style={{ 'max-width': '70ch' }}>
          {t('data.sky.caveat')}
        </p>
      </Show>
    </div>
  );
}
