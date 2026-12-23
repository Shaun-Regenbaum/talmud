/**
 * Per-rabbi places MAP — the map-first replacement for the old vertical
 * "Places — Timeline". A rabbi's life is drawn as a numbered path on the shared
 * @corpus/ui GeoMap (the SAME real-coordinate atlas the whole-daf geography card
 * uses), built from the one shared builder (buildTrajectory). Clicking a
 * numbered badge opens its detail below the map: the life-stage, the context
 * sentence, the on-daf evidence ("show on daf"), and the "you are here" marker
 * for the current sugya.
 *
 * Replaces RabbiPlacesTimeline: same data + evidence + location, map instead of
 * a list.
 */

import { fitBbox, GEO_BBOX, GeoMap, type GeoTrajectoryStop } from '@corpus/ui/GeoMap';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { buildTrajectory, type TrajectoryStop } from '../lib/geographyModel';
import { collapsePlaced, type PlacedStop, regionTint, stopLatLng, TRAJ_COLOR } from './geoMapBase';
import { Hebraized } from './Hebraized';
import { lang, t } from './i18n';
import { proseText } from './prose';
import type { GeographyData, GeographyEvidence } from './RabbiGeographyCard';

export interface LocationInference {
  place: string;
  region: 'israel' | 'bavel' | 'other' | 'unknown';
  confidence: 'high' | 'medium' | 'low';
  justification: string;
}

interface Props {
  journeyControls?: boolean;
  sourceForPlace?: (place: string) => JSX.Element;
  labelForPlace?: (place: string) => string;
  data: GeographyData;
  evidence: GeographyEvidence[];
  /** Per-daf inference of WHERE the rabbi is in this sugya — its stop gets the
   *  "you are here" marker and is the detail shown by default. */
  location?: LocationInference | null;
  onHighlightRange?: (
    range: {
      start: number;
      end: number;
      key: string;
      tokenStart?: number;
      tokenEnd?: number;
    } | null,
  ) => void;
}

const EVIDENCE_BG = '#fef3c7';
const EVIDENCE_BORDER = '#eab308';

export default function RabbiTrajectoryMap(props: Props): JSX.Element {
  const [activeEvidenceKey, setActiveEvidenceKey] = createSignal<string | null>(null);
  const [picked, setPicked] = createSignal<number | null>(null);

  // The geography special block REUSES this component across rabbi switches: on a
  // warm daf the next rabbi's deps refill synchronously, so the wrapping <Show>
  // never toggles to remount us, and these interaction signals (plus any daf
  // highlight we painted) would otherwise carry the PREVIOUS rabbi's selection
  // into the new card. Reset them whenever the rabbi (its geography data) changes.
  createEffect(
    () => props.data,
    () => {
      setPicked(null);
      setActiveEvidenceKey(null);
      props.onHighlightRange?.(null);
    },
  );

  const hasOrder = () => buildTrajectory(props.data).every((s) => s.seq != null);
  const placed = (): PlacedStop[] => collapsePlaced(buildTrajectory(props.data));
  // Stops we can actually plot — the detail card + default selection key off
  // these so a numbered badge is always reachable.
  const positioned = (): PlacedStop[] => placed().filter((p) => p.pos);

  const evidenceByKey = (): Map<string, GeographyEvidence> => {
    const m = new Map<string, GeographyEvidence>();
    for (const e of props.evidence) {
      const k = `${e.kind}:${e.place}`.toLowerCase();
      if (!m.has(k)) m.set(k, e);
    }
    return m;
  };
  // Evidence for ONE event: by (kind, place); for a movement, also by its origin
  // (the daf may cite either end). birth's evidence kind is 'birthplace'.
  const evidenceForStop = (stop: TrajectoryStop): GeographyEvidence | undefined => {
    const m = evidenceByKey();
    const kind = stop.kind === 'birth' ? 'birthplace' : stop.kind;
    const hit = m.get(`${kind}:${stop.place}`.toLowerCase());
    if (hit) return hit;
    if (stop.kind === 'movement' && stop.from?.place)
      return m.get(`movement:${stop.from.place}`.toLowerCase());
    return undefined;
  };

  // The placed node the rabbi is at in THIS sugya (rabbi.location), scanning ALL
  // merged events at each node: prefer a movement that landed here, then a
  // non-movement event here, then a movement's origin.
  const hereNum = createMemo<number | null>(() => {
    const place = props.location?.place?.toLowerCase();
    if (!place) return null;
    const ps = placed();
    const isPlace = (s: TrajectoryStop) => s.place.toLowerCase() === place;
    const isFrom = (s: TrajectoryStop) => s.from?.place?.toLowerCase() === place;
    const hit =
      ps.find((p) => p.stops.some((s) => s.kind === 'movement' && isPlace(s))) ??
      ps.find((p) => p.stops.some((s) => s.kind !== 'movement' && isPlace(s))) ??
      ps.find((p) => p.stops.some((s) => isPlace(s) || isFrom(s)));
    return hit?.num ?? null;
  });

  // Which node's detail is open: an explicit click wins, else the current-daf
  // "you are here" node (when plottable), else the first plottable node.
  const activeNum = (): number | null => {
    if (picked() != null) return picked();
    const h = hereNum();
    if (h != null && placed().find((p) => p.num === h)?.pos) return h;
    return positioned()[0]?.num ?? null;
  };
  const activeStop = (): PlacedStop | undefined => placed().find((p) => p.num === activeNum());

  const pick = (p: PlacedStop) => {
    setPicked(p.num);
    // Selecting a different stop drops any active daf highlight.
    setActiveEvidenceKey(null);
    props.onHighlightRange?.(null);
  };

  const toggleEvidence = (stop: TrajectoryStop) => {
    const e = evidenceForStop(stop);
    if (!e || typeof e.startSegIdx !== 'number' || typeof e.endSegIdx !== 'number') return;
    const key = `rabbi-traj:${stop.kind}:${stop.place}:${e.startSegIdx}:${e.tokenStart ?? 0}`;
    if (activeEvidenceKey() === key) {
      setActiveEvidenceKey(null);
      props.onHighlightRange?.(null);
    } else {
      setActiveEvidenceKey(key);
      props.onHighlightRange?.({
        start: e.startSegIdx,
        end: e.endSegIdx,
        key,
        tokenStart: e.tokenStart,
        tokenEnd: e.tokenEnd,
      });
    }
  };

  const regionLabel = (r: 'israel' | 'bavel' | 'other' | 'unknown' | null): string => {
    if (r === 'israel') return t('geography.eretzYisrael');
    if (r === 'bavel') return t('geography.bavel');
    return r === 'unknown' ? t('region.unknown') : t('region.other');
  };

  // The numbered life-path drawn on the shared GeoMap: one stop per placed node
  // (in life order), positioned by real lat/lng; the open node is `active` so
  // its badge rings and labels. seq === the PlacedStop num, so a badge click
  // maps straight back to its node.
  const trajStops = createMemo<GeoTrajectoryStop[]>(() => {
    const active = activeNum();
    return placed().flatMap((p) => {
      const ll = stopLatLng(p.stop);
      if (!ll) return [];
      return [
        {
          lat: ll.lat,
          lng: ll.lng,
          seq: p.num,
          label: props.labelForPlace?.(p.stop.place) ?? p.stop.place,
          active: p.num === active,
        },
      ];
    });
  });
  // Auto-frame the path. A migrant's stops span both regions, and fitting ALL
  // of them zooms out so far the badges are an unreadable smear (the path still
  // draws toward the off-screen region, and the detail list + expand modal show
  // every stop) — so when both regions are present we frame the BUSIER one.
  // Single-region rabbis just fit their stops. (lng 39 splits EY from Bavel.)
  const mapBbox = createMemo(() => {
    const stops = trajStops();
    if (props.journeyControls) {
      return fitBbox(stops, GEO_BBOX.nearEast, { minSpan: 1.4 });
    }
    const bavel = stops.filter((s) => s.lng >= 39);
    const ey = stops.filter((s) => s.lng < 39);
    if (bavel.length && ey.length) {
      return fitBbox(bavel.length >= ey.length ? bavel : ey, GEO_BBOX.nearEast, { minSpan: 1.4 });
    }
    return fitBbox(stops, GEO_BBOX.nearEast, { minSpan: 1.4 });
  });
  const onTrajectoryStop = (s: GeoTrajectoryStop) => {
    const p = placed().find((pp) => pp.num === s.seq);
    if (p) pick(p);
  };

  return (
    <Show when={positioned().length > 0}>
      <div
        class={{ 'journey-map': !!props.journeyControls }}
        style={{
          border: props.journeyControls ? '0' : '1px solid #eae8e0',
          'border-radius': '6px',
          background: props.journeyControls ? 'transparent' : 'var(--bg)',
          padding: props.journeyControls ? '0' : '0.7rem 0.8rem 0.8rem',
          'margin-top': props.journeyControls ? '6px' : '0.7rem',
        }}
      >
        <div
          style={{
            'font-size': '0.7rem',
            'text-transform': 'uppercase',
            'letter-spacing': '0.08em',
            color: '#888',
            'margin-bottom': '0.5rem',
          }}
        >
          {t('rabbi.places.title')}
        </div>

        {/* The life-path on the shared real-coordinate atlas — auto-framed to
            wherever the rabbi lived. Clicking a numbered badge opens its node. */}
        <GeoMap
          annotation={
            props.journeyControls ? (
              <Show when={activeStop()}>
                {(p) => (
                  <div class="journey-annotation">
                    <strong>
                      {p().num}. {props.labelForPlace?.(p().stop.place) ?? p().stop.place}
                    </strong>
                    <For each={p().stops}>
                      {(s) => (
                        <span>
                          {t(`rabbi.places.kind.${s.kind}`)}
                          {s.detail ? ` · ${proseText(s.detail)}` : ''}
                        </span>
                      )}
                    </For>
                    {props.sourceForPlace?.(p().stop.place)}
                    <Show when={!hasOrder()}>
                      <small>{t('journey.unknownOrder')}</small>
                    </Show>
                  </div>
                )}
              </Show>
            ) : undefined
          }
          bbox={mapBbox()}
          points={[]}
          lang={lang() === 'he' ? 'he' : 'en'}
          height={300}
          layerToggle={false}
          expandable
          trajectory={trajStops()}
          connectTrajectory={props.journeyControls ? hasOrder() : undefined}
          onTrajectoryStop={onTrajectoryStop}
        />

        {/* Detail card for the open node — renders EVERY event collapsed at that
            spot (e.g. moved-to + studied + notable in one city) so nothing the
            old timeline showed is lost. */}
        <Show when={!props.journeyControls && activeStop()}>
          {(p) => {
            const isHere = (): boolean => p().num === hereNum();
            return (
              <div
                style={{
                  'margin-top': '0.55rem',
                  padding: '0.5rem 0.6rem',
                  border: `1px solid ${isHere() ? '#cbd6e2' : '#eae8e0'}`,
                  'border-radius': '6px',
                  background: isHere() ? '#eef1f4' : '#fff',
                }}
              >
                {/* Header: number + place + region (shared by all merged events). */}
                <div style={{ display: 'flex', 'align-items': 'baseline', gap: '0.4rem' }}>
                  <span
                    style={{
                      'flex-shrink': 0,
                      width: '1.15rem',
                      height: '1.15rem',
                      'border-radius': '50%',
                      background: TRAJ_COLOR,
                      color: '#fff',
                      'font-size': '0.64rem',
                      'font-weight': 700,
                      display: 'inline-flex',
                      'align-items': 'center',
                      'justify-content': 'center',
                    }}
                  >
                    {p().num}
                  </span>
                  <span style={{ 'font-weight': 600, color: '#222', 'font-size': '0.9rem' }}>
                    {p().stop.place}
                  </span>
                  <span
                    style={{
                      color: regionTint(p().stop.region),
                      'font-size': '0.62rem',
                      'text-transform': 'uppercase',
                      'letter-spacing': '0.06em',
                    }}
                  >
                    {regionLabel(p().stop.region)}
                  </span>
                  <Show when={isHere()}>
                    <span
                      style={{
                        color: '#0066CC',
                        'font-size': '0.6rem',
                        'font-weight': 700,
                        'margin-left': 'auto',
                        'text-transform': 'uppercase',
                        'letter-spacing': '0.08em',
                      }}
                    >
                      {t('rabbi.places.youAreHere')}
                      {props.location?.confidence
                        ? ` · ${t(`rabbi.places.confidence.${props.location.confidence}`)}`
                        : ''}
                    </span>
                  </Show>
                </div>

                {/* One line per merged event: kind · detail (+ on-daf evidence). */}
                <For each={p().stops}>
                  {(s) => {
                    const ev = (): GeographyEvidence | undefined => evidenceForStop(s);
                    const evActive = (): boolean =>
                      activeEvidenceKey()?.startsWith(`rabbi-traj:${s.kind}:${s.place}:`) === true;
                    return (
                      <div style={{ 'margin-top': '0.3rem' }}>
                        <span
                          style={{
                            color: regionTint(s.region),
                            'font-size': '0.6rem',
                            'text-transform': 'uppercase',
                            'letter-spacing': '0.06em',
                            'font-weight': 600,
                          }}
                        >
                          {t(`rabbi.places.kind.${s.kind}`)}
                        </span>
                        <Show when={s.detail}>
                          <span
                            style={{ 'font-size': '0.8rem', color: '#555', 'line-height': 1.5 }}
                          >
                            {' · '}
                            <Hebraized text={s.detail} />
                          </span>
                        </Show>
                        <Show when={ev()}>
                          {' '}
                          <button
                            type="button"
                            onClick={() => toggleEvidence(s)}
                            title={ev()?.note || ev()?.excerpt}
                            style={{
                              padding: '0.05rem 0.4rem',
                              border: `1px solid ${evActive() ? EVIDENCE_BORDER : '#fde68a'}`,
                              background: evActive() ? EVIDENCE_BG : '#fefce8',
                              'border-radius': '4px',
                              cursor: 'pointer',
                              'font-family': 'inherit',
                              'font-size': '0.68rem',
                              color: '#a16207',
                              'font-weight': 600,
                            }}
                          >
                            {t('rabbi.onDaf')}
                          </button>
                        </Show>
                      </div>
                    );
                  }}
                </For>

                <Show when={isHere() && props.location?.justification}>
                  <div
                    style={{
                      'font-size': '0.78rem',
                      color: '#34506f',
                      'margin-top': '0.3rem',
                      'line-height': 1.5,
                    }}
                  >
                    {props.location?.justification}
                  </div>
                </Show>
              </div>
            );
          }}
        </Show>
      </div>
    </Show>
  );
}
