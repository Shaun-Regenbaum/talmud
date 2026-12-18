/**
 * @corpus/ui — GeoMap.
 *
 * One shared cartographic map for every corpus app. A clean atlas (not tiles):
 * a bundled, public-domain Natural-Earth basemap (coastline + rivers + inland
 * seas) projected to SVG, with toggleable layers and labelled points/routes/
 * regions fed by the app. Both Talmud (sages & academies) and Tanach (biblical
 * sites) render through it — only the data + bbox differ.
 *
 * Grounding principle: callers pass REAL coordinates ({lat,lng}) — typically
 * from a deterministic gazetteer, not an LLM. The map only draws what it's
 * given. Styling: `.geomap*` in geomap.css (shared tokens).
 */

import {
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  onCleanup,
  onSettled,
  Show,
} from 'solid-js';
import { Portal, type JSX } from '@solidjs/web';
import { BASEMAP } from './geo/basemap.ts';
import { type LabelCandidate, placeLabels } from './geo/labels.ts';

export interface GeoBBox {
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
}
export interface GeoPoint {
  /** Stable id (for selection + keys). */
  id?: string;
  /** Label; empty string renders no label (e.g. a clustered satellite dot). */
  name: string;
  nameHe?: string;
  lat: number;
  lng: number;
  /** Emphasised marker (filled with the accent). */
  star?: boolean;
  /** Per-point marker fill (e.g. a generation colour). Overrides the default. */
  color?: string;
}
export interface GeoRoute {
  name?: string;
  nameHe?: string;
  /** Ordered [lng, lat] waypoints. */
  pts: [number, number][];
}
export interface GeoRegion {
  name: string;
  nameHe?: string;
  lat: number;
  lng: number;
}
export type GeoLayer = 'water' | 'rivers' | 'regions' | 'routes' | 'sites' | 'labels';

/** An ordered stop on a numbered drill-down path (e.g. a sage's life route). */
export interface GeoTrajectoryStop {
  lat: number;
  lng: number;
  /** Badge number (1-based); falls back to position when omitted. */
  seq?: number;
  label?: string;
  /** Emphasised stop (e.g. the "you are here" / selected node). */
  active?: boolean;
}

export interface GeoMapProps {
  bbox: GeoBBox;
  points: GeoPoint[];
  routes?: GeoRoute[];
  regions?: GeoRegion[];
  lang?: 'en' | 'he';
  /** Target pixel height; width follows the projection's aspect. */
  height?: number;
  /** Initial layer visibility (merged over the defaults). */
  layers?: Partial<Record<GeoLayer, boolean>>;
  /** Show the built-in layer-toggle chip bar (default true). */
  layerToggle?: boolean;
  onSelect?: (p: GeoPoint) => void;
  /** id of the currently-selected point. */
  selected?: string;
  /** When set, draws a NUMBERED life-path (stops connected + numbered badges)
   *  and dims the regular markers — a drill-down overlay (e.g. one sage's
   *  journey). Clear it to return to the full map. */
  trajectory?: GeoTrajectoryStop[];
  connectTrajectory?: boolean;
  annotation?: JSX.Element;
  /** Click a numbered trajectory badge (makes them interactive buttons). */
  onTrajectoryStop?: (stop: GeoTrajectoryStop, index: number) => void;
  /** Enable wheel-zoom + drag-pan (used by the expanded modal). The inline map
   *  leaves this off and stays static. */
  panZoom?: boolean;
  /** Show an "expand" affordance; clicking it (or the empty map) opens a large,
   *  pannable/zoomable copy in a modal. Off inside the modal itself. */
  expandable?: boolean;
}

/** Standard viewports apps can reuse. */
export const GEO_BBOX = {
  nearEast: { lonMin: 29, lonMax: 49, latMin: 27, latMax: 38 },
  israel: { lonMin: 34, lonMax: 36.3, latMin: 29.4, latMax: 33.6 },
  // Babylonia + Eretz Yisrael — the talmudic world.
  bavelToEy: { lonMin: 33.5, lonMax: 46.5, latMin: 30.5, latMax: 35.5 },
  // Bavel alone (the academies cluster) — for a zoom preset.
  bavel: { lonMin: 42.5, lonMax: 45.6, latMin: 31, latMax: 34 },
} satisfies Record<string, GeoBBox>;

/** Fit a bbox to a set of points (with padding + a minimum span so a lone or
 *  tightly-clustered set isn't a pinprick). Falls back when there are none. */
export function fitBbox(
  pts: { lat: number; lng: number }[],
  fallback: GeoBBox = GEO_BBOX.israel,
  opts?: { padFrac?: number; minSpan?: number },
): GeoBBox {
  if (!pts.length) return fallback;
  const padFrac = opts?.padFrac ?? 0.3;
  const minSpan = opts?.minSpan ?? 0.7;
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const latMin = Math.min(...lats);
  const latMax = Math.max(...lats);
  const lngMin = Math.min(...lngs);
  const lngMax = Math.max(...lngs);
  const padLat = Math.max((latMax - latMin) * padFrac, minSpan);
  const padLng = Math.max((lngMax - lngMin) * padFrac, minSpan);
  return {
    latMin: latMin - padLat,
    latMax: latMax + padLat,
    lonMin: lngMin - padLng,
    lonMax: lngMax + padLng,
  };
}

const LAYER_LABELS: Record<GeoLayer, string> = {
  water: 'Seas',
  rivers: 'Rivers',
  regions: 'Regions',
  routes: 'Routes',
  sites: 'Sites',
  labels: 'Labels',
};
const DEFAULT_LAYERS: Record<GeoLayer, boolean> = {
  water: true,
  rivers: true,
  regions: true,
  routes: true,
  sites: true,
  labels: true,
};

function projection(bbox: GeoBBox, height: number) {
  const meanLat = ((bbox.latMin + bbox.latMax) / 2) * (Math.PI / 180);
  const k = Math.cos(meanLat);
  const scale = height / (bbox.latMax - bbox.latMin);
  const W = (bbox.lonMax - bbox.lonMin) * k * scale;
  const project = (lng: number, lat: number): [number, number] => [
    (lng - bbox.lonMin) * k * scale,
    (bbox.latMax - lat) * scale,
  ];
  // Inverse of project — maps a viewBox px back to lon/lat (drives pan + zoom).
  const unproject = (x: number, y: number): [number, number] => [
    bbox.lonMin + x / (k * scale),
    bbox.latMax - y / scale,
  ];
  return { project, unproject, W: +W.toFixed(1), H: height, k, scale };
}

const ringD = (ring: number[][], project: (a: number, b: number) => [number, number]) =>
  `M${ring
    .map(([lon, lat]) =>
      project(lon, lat)
        .map((n) => n.toFixed(1))
        .join(','),
    )
    .join('L')}Z`;
const lineD = (line: number[][], project: (a: number, b: number) => [number, number]) =>
  `M${line
    .map(([lon, lat]) =>
      project(lon, lat)
        .map((n) => n.toFixed(1))
        .join(','),
    )
    .join('L')}`;

export function GeoMap(props: GeoMapProps): JSX.Element {
  const height = () => props.height ?? 560;
  const he = () => props.lang === 'he';

  // Pan/zoom override (modal only): the wheel + drag mutate this bbox. Null =
  // follow props.bbox. Reset on every incoming bbox change (a preset/auto-fit
  // switch) so external framing always wins over a stale pan/zoom.
  const [dynBbox, setDynBbox] = createSignal<GeoBBox | null>(null);
  createEffect(
    on(
      () => props.bbox,
      () => setDynBbox(null),
    ),
  );
  const activeBbox = (): GeoBBox => (props.panZoom ? (dynBbox() ?? props.bbox) : props.bbox);

  const proj = createMemo(() => projection(activeBbox(), height()));

  let svgEl: SVGSVGElement | undefined;
  // Client px (clientX/Y) -> viewBox coords (the svg is width:100%, viewBox 0..W).
  const toView = (clientX: number, clientY: number): [number, number] => {
    const p = proj();
    const r = svgEl?.getBoundingClientRect();
    if (!r) return [p.W / 2, p.H / 2];
    if (!r.width || !r.height) return [p.W / 2, p.H / 2];
    return [((clientX - r.left) / r.width) * p.W, ((clientY - r.top) / r.height) * p.H];
  };
  // Zoom about a viewBox point, preserving aspect; clamp the lat-span so you
  // can't zoom past a street or out past the region.
  const zoomAt = (sx: number, sy: number, rawFactor: number) => {
    const b = activeBbox();
    const curLat = b.latMax - b.latMin;
    const targetLat = Math.min(Math.max(curLat * rawFactor, 0.12), 22);
    const factor = targetLat / curLat;
    if (factor === 1) return;
    const [lng, lat] = projection(b, height()).unproject(sx, sy);
    const lonSpan = (b.lonMax - b.lonMin) * factor;
    const latSpan = curLat * factor;
    const lonMin = lng - ((lng - b.lonMin) / (b.lonMax - b.lonMin)) * lonSpan;
    const latMin = lat - ((lat - b.latMin) / curLat) * latSpan;
    setDynBbox({ lonMin, lonMax: lonMin + lonSpan, latMin, latMax: latMin + latSpan });
  };
  const onWheel = (e: WheelEvent) => {
    if (!props.panZoom) return;
    e.preventDefault();
    const [sx, sy] = toView(e.clientX, e.clientY);
    zoomAt(sx, sy, e.deltaY < 0 ? 1 / 1.15 : 1.15);
  };
  // wheel must be a non-passive listener to preventDefault the page scroll
  onSettled(() => {
    const el = svgEl;
    if (!props.panZoom || !el) return;
    const h = (e: WheelEvent) => onWheel(e);
    el.addEventListener('wheel', h, { passive: false });
    onCleanup(() => el.removeEventListener('wheel', h));
  });
  let drag: { x: number; y: number } | null = null;
  const onPointerDown = (e: PointerEvent) => {
    if (!props.panZoom) return;
    drag = { x: e.clientX, y: e.clientY };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!props.panZoom || !drag) return;
    const p = proj();
    const r = svgEl?.getBoundingClientRect();
    if (!r) return;
    const dxView = ((e.clientX - drag.x) / r.width) * p.W;
    const dyView = ((e.clientY - drag.y) / r.height) * p.H;
    drag = { x: e.clientX, y: e.clientY };
    const b = activeBbox();
    const dLon = dxView / (p.k * p.scale);
    const dLat = dyView / p.scale;
    setDynBbox({
      lonMin: b.lonMin - dLon,
      lonMax: b.lonMax - dLon,
      latMin: b.latMin + dLat,
      latMax: b.latMax + dLat,
    });
  };
  const endDrag = () => {
    drag = null;
  };
  const zoomButton = (dir: 'in' | 'out') => {
    const p = proj();
    zoomAt(p.W / 2, p.H / 2, dir === 'in' ? 1 / 1.5 : 1.5);
  };

  // Expand-to-modal (inline map only): an internal large, pannable copy.
  const [modalOpen, setModalOpen] = createSignal(false);
  const canExpand = () => props.expandable && !props.panZoom;
  // Open on a click that isn't a pin/badge/control (those stopPropagation).
  const onMapClick = () => {
    if (canExpand()) setModalOpen(true);
  };
  onSettled(() => {
    if (!props.expandable || props.panZoom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    document.addEventListener('keydown', onKey);
    onCleanup(() => document.removeEventListener('keydown', onKey));
  });

  const land = createMemo(() => BASEMAP.land.map((r) => ringD(r, proj().project)));
  const lakes = createMemo(() => BASEMAP.lakes.map((r) => ringD(r, proj().project)));
  const rivers = createMemo(() => BASEMAP.rivers.map((l) => lineD(l, proj().project)));

  const [overrides, setOverrides] = createSignal<Partial<Record<GeoLayer, boolean>>>({});
  const layers = createMemo<Record<GeoLayer, boolean>>(() => ({
    ...DEFAULT_LAYERS,
    ...props.layers,
    ...overrides(),
  }));
  const toggle = (l: GeoLayer) => setOverrides((o) => ({ ...o, [l]: !layers()[l] }));

  // points/regions kept in-frame (the SVG clips, but skipping off-view labels
  // avoids stray text in the margins).
  const inView = (lng: number, lat: number) => {
    const b = props.bbox;
    return lng >= b.lonMin && lng <= b.lonMax && lat >= b.latMin && lat <= b.latMax;
  };
  // Project points, then DE-OVERLAP co-located ones (many points at the same
  // place — e.g. several sages in one city): spiral the group around its centre
  // with a sunflower/golden-angle pattern so each marker is distinct. Index 0
  // of a group stays at the centre (the labelled "anchor", e.g. the city dot);
  // the rest fan out. Single points are untouched.
  const GOLDEN = 2.39996323; // golden angle (radians)
  const SPIRAL_STEP = 9; // px between successive ring radii (room for bigger dots)
  const sites = createMemo(() => {
    const visible = props.points.filter((p) => inView(p.lng, p.lat));
    const groups = new Map<string, number>(); // location key -> running index
    return visible.map((p) => {
      const [x, y] = proj().project(p.lng, p.lat);
      const key = `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
      const i = groups.get(key) ?? 0;
      groups.set(key, i + 1);
      if (i === 0) return { p, xy: [x, y] as [number, number] };
      const r = SPIRAL_STEP * Math.sqrt(i);
      const a = i * GOLDEN;
      return { p, xy: [x + r * Math.cos(a), y + r * Math.sin(a)] as [number, number] };
    });
  });
  const regions = createMemo(() =>
    (props.regions ?? [])
      .filter((r) => inView(r.lng, r.lat))
      .map((r) => ({ r, xy: proj().project(r.lng, r.lat) })),
  );
  const routes = createMemo(() => (props.routes ?? []).map((rt) => lineD(rt.pts, proj().project)));

  // Trajectory drill-down: the ordered stops projected, plus the connecting
  // path. When present, the regular markers dim so the numbered path reads.
  const trajActive = () => (props.trajectory?.length ?? 0) > 0;
  const trajStops = createMemo(() =>
    (props.trajectory ?? []).map((s, i) => ({
      xy: proj().project(s.lng, s.lat),
      seq: s.seq ?? i + 1,
      label: s.label,
      active: !!s.active,
      stop: s,
      index: i,
    })),
  );
  const trajectoryLabelPlacement = createMemo(() => {
    const font = he() ? 12.5 : 11;
    const candidates = trajStops().map((s, index) => {
      const estimatedWidth = (s.label?.length ?? 0) * font * 0.7;
      const left = s.xy[0] + 12 + estimatedWidth > proj().W - 4;
      return {
        index,
        x: s.xy[0],
        y: s.xy[1],
        text: s.active ? (s.label ?? '') : '',
        anchorX: s.xy[0] + (left ? -12 : 12),
        anchor: left ? ('end' as const) : ('start' as const),
        priority: s.active,
      };
    });
    const positions = placeLabels(candidates, {
      width: proj().W,
      height: proj().H,
      lineHeight: font,
      charWidth: 0.7,
      pad: 3,
      dotRadius: 11,
    });
    return new Map(positions.map((p) => [p.index, { ...p, anchor: candidates[p.index].anchor }]));
  });
  const trajPath = createMemo(() => {
    const pts = trajStops();
    if (pts.length < 2) return '';
    return `M${pts.map((s) => s.xy.map((n) => n.toFixed(1)).join(',')).join('L')}`;
  });

  const labelFor = (p: GeoPoint) => (he() ? p.nameHe || p.name : p.name);
  // RTL labels sit left of the marker (flipping to the right near the left
  // edge); LTR to the right (flipping left near the right edge).
  const labelGeom = (x: number): { x: number; anchor: 'start' | 'end'; dir: 'ltr' | 'rtl' } => {
    const W = proj().W;
    if (he()) {
      const flip = x < W * 0.22;
      return { x: flip ? x + 7 : x - 7, anchor: flip ? 'start' : 'end', dir: 'rtl' };
    }
    const flip = x > W * 0.78;
    return { x: flip ? x - 7 : x + 7, anchor: flip ? 'end' : 'start', dir: 'ltr' };
  };

  // Which labels can actually be drawn. The dots are already de-overlapped
  // above; their TEXT was not, so a dense map (Numbers 33's forty encampments
  // in the Sinai) drew every name on top of every other and none could be
  // read. `placeLabels` nudges what it can and drops what it can't — each
  // marker keeps its name as a tooltip and as its accessible name, so a
  // dropped label costs nothing but the ink.
  const LABEL_FONT = 11; // .geomap-label font-size
  const LABEL_FONT_HE = 13.5; // .geomap-he .geomap-label
  const labelPlacement = createMemo(() => {
    if (!layers().labels) return new Map<number, { x: number; y: number }>();
    const hebrew = he();
    const candidates: LabelCandidate[] = sites().map((s, index) => {
      const g = labelGeom(s.xy[0]);
      return {
        index,
        x: s.xy[0],
        y: s.xy[1],
        text: labelFor(s.p),
        anchorX: g.x,
        anchor: g.anchor,
        // A starred or selected point keeps its label whatever else crowds it.
        priority: !!s.p.star || (!!props.selected && props.selected === s.p.id),
      };
    });
    const placed = placeLabels(candidates, {
      width: proj().W,
      height: proj().H,
      lineHeight: hebrew ? LABEL_FONT_HE : LABEL_FONT,
      // Mean glyph width, measured a little generously: this estimate decides
      // how close two labels may sit, so under-estimating lets them touch.
      // Hebrew sets wider than the Latin UI face at the same size.
      charWidth: hebrew ? 0.58 : 0.55,
      pad: 2,
      // The drawn markers (r 5.5, or 6.5 starred) plus a hair of clearance.
      dotRadius: 7.5,
    });
    return new Map(placed.map((p) => [p.index, { x: p.x, y: p.y }]));
  });

  return (
    <div class="geomap" classList={{ 'geomap-he': he() }}>
      <Show when={props.layerToggle ?? true}>
        <div class="geomap-layers">
          <For each={Object.keys(LAYER_LABELS) as GeoLayer[]}>
            {(l) => (
              <button
                type="button"
                class="geomap-chip"
                classList={{ on: layers()[l] }}
                onClick={() => toggle(l)}
              >
                {LAYER_LABELS[l]}
              </button>
            )}
          </For>
        </div>
      </Show>
      <div class="geomap-stage">
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: clicking the empty map opens the expand modal as a mouse convenience; the labelled Expand button is the keyboard-accessible equivalent */}
        <svg
          ref={svgEl}
          class="geomap-svg"
          classList={{ 'geomap-grab': !!props.panZoom, 'geomap-zoomable': canExpand() }}
          viewBox={`0 0 ${proj().W} ${proj().H}`}
          width={proj().W}
          height={proj().H}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Map"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
          onClick={onMapClick}
        >
          <Show when={!layers().water}>
            <rect x="0" y="0" width={proj().W} height={proj().H} class="geomap-drybg" />
          </Show>
          <For each={land()}>{(d) => <path class="geomap-land" d={d} />}</For>
          <Show when={layers().water}>
            <For each={lakes()}>{(d) => <path class="geomap-lake" d={d} />}</For>
          </Show>
          <Show when={layers().rivers}>
            <For each={rivers()}>{(d) => <path class="geomap-river" d={d} />}</For>
          </Show>
          <Show when={layers().regions}>
            <For each={regions()}>
              {(r) => (
                <text class="geomap-region" x={r.xy[0]} y={r.xy[1]} text-anchor="middle">
                  {he() ? r.r.nameHe || r.r.name : r.r.name}
                </text>
              )}
            </For>
          </Show>
          <Show when={layers().routes}>
            <For each={routes()}>{(d) => <path class="geomap-route" d={d} />}</For>
          </Show>
          <Show when={layers().sites}>
            {/* base markers dim while a trajectory drill-down is active */}
            <g classList={{ 'geomap-dim': trajActive() }}>
              <For each={sites()}>
                {(s, i) => {
                  const g = labelGeom(s.xy[0]);
                  const interactive = !!props.onSelect;
                  const spot = () => labelPlacement().get(i());
                  return (
                    // biome-ignore lint/a11y/noStaticElementInteractions: an SVG <g> marker can't be a real <button>; role + tabindex + keydown below make it a proper, keyboard-operable button
                    <g
                      class="geomap-site"
                      classList={{
                        selected: !!props.selected && props.selected === s.p.id,
                        interactive,
                      }}
                      role={interactive ? 'button' : undefined}
                      tabindex={interactive ? 0 : undefined}
                      aria-label={interactive ? labelFor(s.p) : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        props.onSelect?.(s.p);
                      }}
                      onKeyDown={(e) => {
                        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          props.onSelect?.(s.p);
                        }
                      }}
                    >
                      {/* a generous transparent hit-area so the small dot is
                          easy to click/tap (the visible marker stays compact) */}
                      <Show when={interactive}>
                        <circle class="geomap-hit" cx={s.xy[0]} cy={s.xy[1]} r={11} />
                      </Show>
                      <Show when={!!props.selected && props.selected === s.p.id}>
                        <circle
                          class="geomap-halo"
                          cx={s.xy[0]}
                          cy={s.xy[1]}
                          r={s.p.star ? 9.5 : 8.5}
                        />
                      </Show>
                      <circle
                        class="geomap-dot"
                        classList={{ star: !!s.p.star }}
                        style={
                          s.p.color
                            ? { '--dot-fill': s.p.color, '--dot-stroke': '#ffffff' }
                            : undefined
                        }
                        cx={s.xy[0]}
                        cy={s.xy[1]}
                        r={s.p.star ? 6.5 : 5.5}
                      />
                      {/* Every marker names itself on hover, so a label the
                          placement pass had to drop is still reachable. */}
                      <Show when={labelFor(s.p)}>
                        <title>{labelFor(s.p)}</title>
                      </Show>
                      <Show when={spot()}>
                        {(at) => (
                          <text
                            class="geomap-label"
                            x={at().x}
                            y={at().y}
                            text-anchor={g.anchor}
                            direction={g.dir}
                          >
                            {labelFor(s.p)}
                          </text>
                        )}
                      </Show>
                    </g>
                  );
                }}
              </For>
            </g>
          </Show>
          {/* the numbered drill-down path on top */}
          <Show when={trajActive()}>
            <g class="geomap-traj">
              <Show when={props.connectTrajectory !== false && trajPath()}>
                <path class="geomap-traj-path" d={trajPath()} />
              </Show>
              <For each={trajStops()}>
                {(s) => {
                  const interactive = !!props.onTrajectoryStop;
                  return (
                    // biome-ignore lint/a11y/noStaticElementInteractions: an SVG <g> badge can't be a real <button>; role + tabindex + keydown make it keyboard-operable
                    <g
                      class="geomap-traj-stop"
                      classList={{ active: s.active, interactive }}
                      role={interactive ? 'button' : undefined}
                      tabindex={interactive ? 0 : undefined}
                      aria-label={interactive ? s.label || `Stop ${s.seq}` : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        props.onTrajectoryStop?.(s.stop, s.index);
                      }}
                      onKeyDown={(e) => {
                        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          props.onTrajectoryStop?.(s.stop, s.index);
                        }
                      }}
                    >
                      <circle
                        class="geomap-traj-badge"
                        classList={{ active: s.active }}
                        cx={s.xy[0]}
                        cy={s.xy[1]}
                        r="8"
                      />
                      <text
                        class="geomap-traj-num"
                        x={s.xy[0]}
                        y={s.xy[1] + 3}
                        text-anchor="middle"
                      >
                        {s.seq}
                      </text>
                      <Show when={s.active && s.label && trajectoryLabelPlacement().get(s.index)}>
                        <text
                          class="geomap-traj-label"
                          x={trajectoryLabelPlacement().get(s.index)?.x}
                          y={trajectoryLabelPlacement().get(s.index)?.y}
                          text-anchor={trajectoryLabelPlacement().get(s.index)?.anchor}
                        >
                          {s.label}
                        </text>
                      </Show>
                    </g>
                  );
                }}
              </For>
            </g>
          </Show>
        </svg>
        <Show when={props.annotation}>
          <div class="geomap-annotation">{props.annotation}</div>
        </Show>
        <Show when={canExpand()}>
          <button
            type="button"
            class="geomap-expand"
            title="Expand map"
            aria-label="Expand map"
            onClick={() => setModalOpen(true)}
          >
            {'⤢'}
          </button>
        </Show>
        <Show when={props.panZoom}>
          <div class="geomap-zoom">
            <button type="button" aria-label="Zoom in" onClick={() => zoomButton('in')}>
              +
            </button>
            <button type="button" aria-label="Zoom out" onClick={() => zoomButton('out')}>
              {'−'}
            </button>
            <button type="button" aria-label="Reset view" onClick={() => setDynBbox(null)}>
              {'⌂'}
            </button>
          </div>
        </Show>
      </div>
      <Show when={modalOpen()}>
        <Portal>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click-to-dismiss only when the backdrop itself is clicked; Esc + the labelled Close button are the keyboard paths */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: a backdrop is a presentational scrim, not a control */}
          <div
            class="geomap-modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
          >
            <div class="geomap-modal" role="dialog" aria-modal="true" aria-label="Map">
              <button
                type="button"
                class="geomap-modal-close"
                aria-label="Close map"
                onClick={() => setModalOpen(false)}
              >
                {'×'}
              </button>
              <GeoMap
                bbox={props.bbox}
                points={props.points}
                routes={props.routes}
                regions={props.regions}
                lang={props.lang}
                layers={props.layers}
                layerToggle={true}
                onSelect={props.onSelect}
                selected={props.selected}
                trajectory={props.trajectory}
                connectTrajectory={props.connectTrajectory}
                annotation={props.annotation}
                onTrajectoryStop={props.onTrajectoryStop}
                panZoom={true}
                height={680}
              />
            </div>
          </div>
        </Portal>
      </Show>
    </div>
  );
}
