import type { ContentLang } from '@corpus/core/cache/lang';
import { BidiText } from '@corpus/ui/BidiText';
import {
  fitBbox,
  GEO_BBOX,
  type GeoArc,
  type GeoLayer,
  GeoMap,
  type GeoPoint,
} from '@corpus/ui/GeoMap';
import { ChoiceCard, SourceCard, StatusMessage } from '@corpus/ui/Study';
import { StudyOverview } from '@corpus/ui/StudyOverview';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import {
  ARCHAEOLOGY_CATALOG,
  type ArchaeologyFind,
  type ArchaeologyKind,
} from '../lib/archaeology.ts';
import { bookTitle } from '../lib/books.ts';
import type { LocatedPlace } from '../lib/geography.ts';
import { hebrewNumeral } from '../lib/hebrew.ts';
import {
  findsLinkedToPlace,
  hasLocalAndWidePoints,
  ISRAEL_FOCUS_BBOX,
  inBasemap,
  inIsraelFocus,
  type LinkedFind,
  linkFindsToPlaces,
} from '../lib/placesAndFinds.ts';
import { proseIn } from '../lib/prose.ts';
import { pageHref } from '../lib/routes.ts';
import { t } from './i18n.ts';

export interface ArchaeologyChapterNote {
  summaryEn: string;
  summaryHe: string;
  connections: { findId: string; en: string; he: string }[];
  limitsEn: string;
  limitsHe: string;
}

export interface PlacesAndFindsDrawerProps {
  book: string;
  chapter: number;
  lang: ContentLang;
  places: readonly LocatedPlace[];
  placesLoading: boolean;
  placesError: boolean;
  onRetryPlaces: () => void;
  finds: readonly ArchaeologyFind[];
  archaeologyNote: ArchaeologyChapterNote | null | undefined;
  archaeologyLoading: boolean;
  archaeologyError: boolean;
  archaeologyErrorText: string;
  onRetryArchaeology: () => void;
  selectedId: string | undefined;
  onSelect: (id: string | undefined, verses: number[], kind: 'place' | 'find') => void;
}

function archaeologyKindLabel(kind: ArchaeologyKind, lang: ContentLang): string {
  if (kind === 'direct') return t('archKindDirect', lang);
  if (kind === 'manuscript') return t('archKindManuscript', lang);
  return t('archKindBackground', lang);
}

function shortFindLabel(name: string): string {
  const clean = name.split('(')[0].split('&')[0].trim();
  if (clean.length <= 24) return clean;
  const words = clean.split(/\s+/);
  let out = '';
  for (const w of words) {
    if (out && out.length + 1 + w.length > 24) break;
    out = out ? `${out} ${w}` : w;
  }
  return out || clean.slice(0, 24);
}

function formatVerseRuns(chapter: number, verses: readonly number[], lang: ContentLang): string {
  const vs = [...verses].sort((a, b) => a - b);
  if (!vs.length) return '';
  const fmt = (n: number) => (lang === 'he' ? hebrewNumeral(n) : String(n));
  const runs: string[] = [];
  let start = vs[0];
  let prev = vs[0];
  for (let i = 1; i < vs.length; i++) {
    if (vs[i] === prev + 1) {
      prev = vs[i];
    } else {
      runs.push(start === prev ? fmt(start) : `${fmt(start)}–${fmt(prev)}`);
      start = prev = vs[i];
    }
  }
  runs.push(start === prev ? fmt(start) : `${fmt(start)}–${fmt(prev)}`);
  return `${fmt(chapter)}:${runs.join(', ')}`;
}

export function PlacesAndFindsDrawer(props: PlacesAndFindsDrawerProps): JSX.Element {
  const isRtl = () => props.lang === 'he';
  const hasFinds = () => props.finds.length > 0;

  const [frame, setFrame] = createSignal<'full' | 'israel'>('full');
  const [tab, setTab] = createSignal<'finds' | 'places'>('finds');
  const [brokenPhotoUrl, setBrokenPhotoUrl] = createSignal<string | null>(null);
  let detailEl: HTMLDivElement | undefined;

  // Reset tab, frame, and broken-photo state cleanly when switching chapters.
  createEffect(
    () => `${props.book}:${props.chapter}:${hasFinds()}`,
    () => {
      setFrame('full');
      setTab(hasFinds() ? 'finds' : 'places');
      setBrokenPhotoUrl(null);
    },
  );

  const linkedFinds = createMemo<LinkedFind[]>(() =>
    linkFindsToPlaces(props.finds, props.places, props.book, props.chapter),
  );

  const selectedFind = createMemo<LinkedFind | null>(() => {
    const id = props.selectedId;
    if (!id?.startsWith('find:')) return null;
    const raw = id.slice(5);
    return linkedFinds().find((f) => f.find.id === raw) ?? null;
  });

  const selectedPlace = createMemo<LocatedPlace | null>(() => {
    const id = props.selectedId;
    if (!id || id.startsWith('find:')) return null;
    return props.places.find((p) => p.en === id) ?? null;
  });

  const allMapCoords = createMemo(() => {
    const coords: { lat: number; lng: number }[] = [];
    for (const p of props.places) {
      if (inBasemap(p.lat, p.lng)) coords.push({ lat: p.lat, lng: p.lng });
    }
    for (const f of linkedFinds()) {
      if (f.mappable) coords.push({ lat: f.find.lat, lng: f.find.lng });
    }
    return coords;
  });

  const showFrameSwitch = createMemo(() => hasLocalAndWidePoints(allMapCoords()));

  const mapBbox = createMemo(() => {
    if (showFrameSwitch() && frame() === 'israel') {
      const local = allMapCoords().filter((c) => inIsraelFocus(c.lat, c.lng));
      return local.length
        ? fitBbox(local, ISRAEL_FOCUS_BBOX, { padFrac: 0.2, minSpan: 0.9 })
        : ISRAEL_FOCUS_BBOX;
    }
    return fitBbox(allMapCoords(), GEO_BBOX.israel, { padFrac: 0.22, minSpan: 0.8 });
  });

  const activePlaceTarget = createMemo(() => selectedFind()?.aboutPlace?.en ?? null);
  const activePlaceFinds = createMemo(() => {
    const pl = selectedPlace();
    if (!pl) return new Set<string>();
    return new Set(findsLinkedToPlace(linkedFinds(), pl.en).map((f) => f.find.id));
  });

  const mapPoints = createMemo<GeoPoint[]>(() => {
    const pts: GeoPoint[] = [];
    // Biblical places first so co-located finds spiral cleanly around the place dot.
    for (const p of props.places) {
      if (!inBasemap(p.lat, p.lng)) continue;
      pts.push({
        id: p.en,
        name: p.en,
        nameHe: p.he,
        lat: p.lat,
        lng: p.lng,
        kind: 'site',
        shape: 'circle',
        linked: activePlaceTarget() === p.en,
      });
    }
    for (const item of linkedFinds()) {
      if (!item.mappable) continue;
      pts.push({
        id: `find:${item.find.id}`,
        name: shortFindLabel(item.find.nameEn),
        nameHe: shortFindLabel(item.find.nameHe),
        lat: item.find.lat,
        lng: item.find.lng,
        kind: 'find',
        shape: item.relation === 'unlisted' ? 'diamond-open' : 'diamond',
        star: item.find.kind === 'direct',
        linked: activePlaceFinds().has(item.find.id),
      });
    }
    return pts;
  });

  const mapArcs = createMemo<GeoArc[]>(() => {
    const arcs: GeoArc[] = [];
    for (const item of linkedFinds()) {
      if (item.relation !== 'remote' || !item.aboutPlace || !item.mappable) continue;
      if (!inBasemap(item.aboutPlace.lat, item.aboutPlace.lng)) continue;
      const isAct =
        selectedFind()?.find.id === item.find.id || activePlaceFinds().has(item.find.id);
      const kmLabel = props.lang === 'he' ? `כ־${item.distanceKm} ק״מ` : `~${item.distanceKm} km`;
      arcs.push({
        id: `find:${item.find.id}`,
        fromLat: item.find.lat,
        fromLng: item.find.lng,
        toLat: item.aboutPlace.lat,
        toLng: item.aboutPlace.lng,
        active: isAct,
        label: kmLabel,
      });
    }
    return arcs;
  });

  const layerLabels = createMemo<Partial<Record<GeoLayer, string>>>(() => ({
    water: t('geoLayerWater', props.lang),
    rivers: t('geoLayerRivers', props.lang),
    sites: t('geoLayerSites', props.lang),
    finds: t('geoLayerFinds', props.lang),
    arcs: t('geoLayerArcs', props.lang),
    labels: t('geoLayerLabels', props.lang),
  }));

  const scrollDrawerToTop = () => {
    const body = detailEl?.closest('.ui-drawer-body');
    if (body) body.scrollTop = 0;
  };

  const selectFind = (item: LinkedFind, scrollDetail = false) => {
    const id = `find:${item.find.id}`;
    if (showFrameSwitch()) {
      if (item.relation === 'remote' || !inIsraelFocus(item.find.lat, item.find.lng)) {
        setFrame('full');
      } else if (inIsraelFocus(item.find.lat, item.find.lng)) {
        setFrame('israel');
      }
    }
    props.onSelect(id, item.verses, 'find');
    if (scrollDetail) {
      requestAnimationFrame(scrollDrawerToTop);
    }
  };

  const selectPlace = (place: LocatedPlace, scrollDetail = false) => {
    if (showFrameSwitch() && !inIsraelFocus(place.lat, place.lng)) {
      setFrame('full');
    }
    props.onSelect(place.en, place.verses, 'place');
    if (scrollDetail) {
      requestAnimationFrame(scrollDrawerToTop);
    }
  };

  const handleMapSelect = (pt: GeoPoint) => {
    if (!pt.id) return;
    if (pt.id.startsWith('find:')) {
      const raw = pt.id.slice(5);
      const found = linkedFinds().find((f) => f.find.id === raw);
      if (found) selectFind(found, true);
      return;
    }
    const place = props.places.find((p) => p.en === pt.id);
    if (place) selectPlace(place, true);
  };

  const relationLabel = (rel: LinkedFind['relation']) => {
    if (rel === 'onsite') return t('geoRelOnsite', props.lang);
    if (rel === 'remote') return t('geoRelRemote', props.lang);
    return t('geoRelUnlisted', props.lang);
  };

  const hasUnlistedFind = createMemo(() => linkedFinds().some((f) => f.relation === 'unlisted'));
  const hasRemoteFind = createMemo(() => mapArcs().length > 0);
  const canRenderMap = () => mapPoints().length > 0;

  return (
    <div class="paf-root">
      <Show when={props.placesLoading && !canRenderMap()}>
        <StatusMessage>{t('loadingMap', props.lang)}</StatusMessage>
      </Show>

      <Show when={canRenderMap()}>
        <div class="paf-map-section">
          <Show when={showFrameSwitch()}>
            <div class="paf-frame-row">
              <div class="ui-segmented paf-frame-switch">
                <button
                  type="button"
                  aria-pressed={frame() === 'full' ? 'true' : 'false'}
                  class={{ active: frame() === 'full' }}
                  onClick={() => setFrame('full')}
                >
                  {t('geoFrameFull', props.lang)}
                </button>
                <button
                  type="button"
                  aria-pressed={frame() === 'israel' ? 'true' : 'false'}
                  class={{ active: frame() === 'israel' }}
                  onClick={() => setFrame('israel')}
                >
                  {t('geoFrameIsrael', props.lang)}
                </button>
              </div>
            </div>
          </Show>

          <GeoMap
            bbox={mapBbox()}
            points={mapPoints()}
            arcs={mapArcs()}
            lang={props.lang}
            height={hasFinds() ? 270 : 420}
            expandable
            layerLabels={layerLabels()}
            selected={props.selectedId}
            onSelect={handleMapSelect}
          />

          <Show when={hasFinds()}>
            <div class="paf-legend" dir={isRtl() ? 'rtl' : 'ltr'}>
              <Show when={props.places.length > 0}>
                <span class="paf-legend-item">
                  <span class="paf-leg-circle" />
                  {t('geoLegendPlace', props.lang)}
                </span>
              </Show>
              <span class="paf-legend-item">
                <span class="paf-leg-diamond" />
                {t('geoLegendFind', props.lang)}
              </span>
              <Show when={hasUnlistedFind()}>
                <span class="paf-legend-item">
                  <span class="paf-leg-diamond-open" />
                  {t('geoLegendFindUnlisted', props.lang)}
                </span>
              </Show>
              <Show when={hasRemoteFind()}>
                <span class="paf-legend-item">
                  <span class="paf-leg-dash" />
                  {t('geoLegendArc', props.lang)}
                </span>
              </Show>
            </div>
          </Show>
        </div>
      </Show>

      <Show when={!props.placesLoading && props.placesError && !hasFinds()}>
        <StatusMessage
          tone="error"
          onRetry={props.onRetryPlaces}
          retryLabel={t('retry', props.lang)}
        >
          {t('unavailable', props.lang)}
        </StatusMessage>
      </Show>

      <Show when={!props.placesLoading && !props.placesError && !canRenderMap() && !hasFinds()}>
        <StatusMessage>{t('noPlaces', props.lang)}</StatusMessage>
      </Show>

      {/* Selected find or place spotlight */}
      <div ref={(el) => (detailEl = el)}>
        <Show when={selectedFind()}>
          {(item) => {
            const f = () => item().find;
            const conn = () => props.archaeologyNote?.connections.find((c) => c.findId === f().id);
            const verseText = () => formatVerseRuns(props.chapter, item().verses, props.lang);
            return (
              <section class="paf-detail paf-detail-find" dir={isRtl() ? 'rtl' : 'ltr'}>
                <div class="paf-detail-top">
                  <span class={['paf-rel-badge', `paf-rel-${item().relation}`]}>
                    {relationLabel(item().relation)}
                  </span>
                  <span class={['arch-kind', `arch-kind-${f().kind}`]}>
                    {archaeologyKindLabel(f().kind, props.lang)}
                  </span>
                </div>
                <h3 class="paf-detail-title">{proseIn(props.lang, f().nameEn, f().nameHe)}</h3>
                <div class="paf-detail-where">
                  <span class="paf-where-label">{t('geoFoundAt', props.lang)}:</span>{' '}
                  <strong>{proseIn(props.lang, f().whereEn, f().whereHe)}</strong>
                  <Show when={item().relation === 'remote' && item().aboutPlace}>
                    {(about) => (
                      <>
                        <span class="paf-where-arrow">{isRtl() ? '←' : '→'}</span>
                        <span class="paf-where-label">{t('geoAboutPlace', props.lang)}:</span>{' '}
                        <strong>
                          {props.lang === 'he' ? about().he || about().en : about().en}
                        </strong>
                        <span class="paf-where-dist">
                          ({t('geoKmAway', props.lang).replace('{n}', String(item().distanceKm))})
                        </span>
                      </>
                    )}
                  </Show>
                </div>
                <div class="paf-detail-date">{proseIn(props.lang, f().dateEn, f().dateHe)}</div>
                <Show
                  when={f().imageUrl && brokenPhotoUrl() !== f().imageUrl ? f().imageUrl : null}
                >
                  {(src) => (
                    <div class="arch-drawer-media">
                      <img
                        class="arch-photo"
                        src={src()}
                        alt={proseIn(props.lang, f().nameEn, f().nameHe)}
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        onError={() => setBrokenPhotoUrl(src())}
                      />
                    </div>
                  )}
                </Show>
                <p class="ui-prose">
                  <BidiText text={proseIn(props.lang, f().factEn, f().factHe)} />
                </p>
                <Show when={f().quote}>
                  {(q) => (
                    <blockquote class="arch-quote" dir={isRtl() ? 'rtl' : 'ltr'}>
                      <Show when={q().original}>
                        {(orig) => (
                          <p class="arch-quote-orig" dir="rtl" lang="he">
                            {orig()}
                          </p>
                        )}
                      </Show>
                      <p class="arch-quote-text">
                        <BidiText text={proseIn(props.lang, q().en, q().he)} />
                      </p>
                      <cite class="arch-quote-src">
                        {proseIn(props.lang, q().sourceEn, q().sourceHe)}
                      </cite>
                    </blockquote>
                  )}
                </Show>
                <Show when={conn()}>
                  {(c) => (
                    <div class="arch-connection">
                      <p class="ui-prose">
                        <BidiText text={proseIn(props.lang, c().en, c().he)} />
                      </p>
                    </div>
                  )}
                </Show>
                <div class="arch-actions">
                  <Show when={item().verses.length > 0}>
                    <button
                      type="button"
                      class="arch-verse-btn active"
                      onClick={() => props.onSelect(`find:${f().id}`, item().verses, 'find')}
                    >
                      {t('archHighlightVerses', props.lang).replace('{verses}', verseText())}
                    </button>
                  </Show>
                  <a class="arch-link" href={f().url} target="_blank" rel="noopener noreferrer">
                    {t('archReference', props.lang)} &#8599;
                  </a>
                </div>
              </section>
            );
          }}
        </Show>

        <Show when={selectedPlace()}>
          {(place) => {
            const linked = () => findsLinkedToPlace(linkedFinds(), place().en);
            const verseText = () => formatVerseRuns(props.chapter, place().verses, props.lang);
            return (
              <section class="paf-detail paf-detail-place" dir={isRtl() ? 'rtl' : 'ltr'}>
                <div class="paf-detail-top">
                  <span class="paf-rel-badge paf-rel-place">{t('geoLegendPlace', props.lang)}</span>
                  <Show when={place().he}>
                    <span class="paf-place-he" dir="rtl" lang="he">
                      {place().he}
                    </span>
                  </Show>
                </div>
                <h3 class="paf-detail-title">
                  {props.lang === 'he' ? place().he || place().en : place().en}
                </h3>
                <Show when={place().verses.length > 0}>
                  <div class="arch-actions">
                    <button
                      type="button"
                      class="arch-verse-btn active"
                      onClick={() => props.onSelect(place().en, place().verses, 'place')}
                    >
                      {t('archHighlightVerses', props.lang).replace('{verses}', verseText())}
                    </button>
                  </div>
                </Show>
                <Show when={hasFinds()}>
                  <div class="paf-linked-box">
                    <div class="paf-linked-head">
                      {t('geoLinkedFinds', props.lang)} ({linked().length})
                    </div>
                    <Show
                      when={linked().length > 0}
                      fallback={
                        <div class="paf-linked-empty">{t('geoNoLinkedFinds', props.lang)}</div>
                      }
                    >
                      <For each={linked()}>
                        {(lf) => (
                          <button
                            type="button"
                            class="paf-mini-find"
                            onClick={() => selectFind(lf, true)}
                          >
                            <span class="paf-mini-copy">
                              <strong>{proseIn(props.lang, lf.find.nameEn, lf.find.nameHe)}</strong>
                              <span>
                                {relationLabel(lf.relation)} ·{' '}
                                {proseIn(props.lang, lf.find.dateEn, lf.find.dateHe)}
                              </span>
                            </span>
                            <span class="paf-mini-mark" aria-hidden="true">
                              &#9670;
                            </span>
                          </button>
                        )}
                      </For>
                    </Show>
                  </div>
                </Show>
              </section>
            );
          }}
        </Show>
      </div>

      {/* Segmented list switcher when chapter has finds; plain places list otherwise */}
      <Show when={hasFinds() || props.places.length > 0}>
        <Show when={hasFinds()}>
          <div class="paf-tabs-row">
            <div class="ui-segmented" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab() === 'finds' ? 'true' : 'false'}
                class={{ active: tab() === 'finds' }}
                onClick={() => setTab('finds')}
              >
                {t('geoTabFinds', props.lang).replace('{n}', String(linkedFinds().length))}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab() === 'places' ? 'true' : 'false'}
                class={{ active: tab() === 'places' }}
                onClick={() => setTab('places')}
              >
                {t('geoTabPlaces', props.lang).replace('{n}', String(props.places.length))}
              </button>
            </div>
          </div>
        </Show>

        <Show when={hasFinds() && tab() === 'finds'}>
          <div class="paf-list">
            <For each={linkedFinds()}>
              {(item) => {
                const isActive = () => props.selectedId === `find:${item.find.id}`;
                const stripe = () =>
                  item.relation === 'onsite'
                    ? 'var(--ink-teal)'
                    : item.relation === 'remote'
                      ? 'var(--ink-ochre)'
                      : 'var(--ink-umber)';
                const detail = () => {
                  const whereShort = proseIn(props.lang, item.find.whereEn, item.find.whereHe)
                    .split('·')[0]
                    .trim();
                  if (item.relation === 'remote' && item.aboutPlace) {
                    const target =
                      props.lang === 'he'
                        ? item.aboutPlace.he || item.aboutPlace.en
                        : item.aboutPlace.en;
                    return `${whereShort} ${isRtl() ? '←' : '→'} ${target}`;
                  }
                  return `${relationLabel(item.relation)} · ${whereShort}`;
                };
                return (
                  <ChoiceCard
                    class="paf-find-card"
                    active={isActive()}
                    stripe={stripe()}
                    title={proseIn(props.lang, item.find.nameEn, item.find.nameHe)}
                    detail={detail()}
                    meta={
                      item.verses.length
                        ? formatVerseRuns(props.chapter, item.verses, props.lang)
                        : proseIn(props.lang, item.find.dateEn, item.find.dateHe)
                    }
                    onClick={() => selectFind(item, true)}
                  />
                );
              }}
            </For>
          </div>
        </Show>

        <Show when={!hasFinds() || tab() === 'places'}>
          <Show when={props.placesLoading}>
            <StatusMessage>{t('loadingMap', props.lang)}</StatusMessage>
          </Show>
          <Show when={!props.placesLoading && props.placesError}>
            <StatusMessage
              tone="error"
              onRetry={props.onRetryPlaces}
              retryLabel={t('retry', props.lang)}
            >
              {t('unavailable', props.lang)}
            </StatusMessage>
          </Show>
          <Show when={props.places.length > 0}>
            <div class="paf-list">
              <For each={props.places}>
                {(place) => {
                  const isActive = () => props.selectedId === place.en;
                  const linkedCount = () => findsLinkedToPlace(linkedFinds(), place.en).length;
                  const title = () => (props.lang === 'he' ? place.he || place.en : place.en);
                  const subtitle = () => {
                    const vs = place.verses.length
                      ? formatVerseRuns(props.chapter, place.verses, props.lang)
                      : '';
                    const alt = props.lang === 'he' ? place.en : place.he;
                    return [alt, vs].filter(Boolean).join(' · ');
                  };
                  return (
                    <ChoiceCard
                      active={isActive()}
                      stripe="var(--accent)"
                      title={title()}
                      detail={subtitle()}
                      meta={
                        linkedCount() > 0 ? (
                          <span class="paf-find-count">&#9670; {linkedCount()}</span>
                        ) : undefined
                      }
                      onClick={() => selectPlace(place, true)}
                    />
                  );
                }}
              </For>
            </div>
          </Show>
        </Show>
      </Show>

      {/* Historical summary & scholarly limits from /api/archaeology when present */}
      <Show when={hasFinds()}>
        <Show when={props.archaeologyLoading}>
          <StatusMessage>{t('loadingArchaeology', props.lang)}</StatusMessage>
        </Show>
        <Show when={props.archaeologyNote}>
          {(arch) => (
            <>
              <Show when={arch().summaryEn || arch().summaryHe}>
                <StudyOverview
                  reference={
                    props.lang === 'he'
                      ? `${bookTitle(props.book, 'he')} ${hebrewNumeral(props.chapter)}`
                      : `${bookTitle(props.book, props.lang)} ${props.chapter}`
                  }
                  title={t('geoFindsSummary', props.lang)}
                >
                  <For
                    each={proseIn(props.lang, arch().summaryEn, arch().summaryHe)
                      .split(/\n\s*\n/)
                      .filter(Boolean)}
                  >
                    {(para) => (
                      <p class="ui-prose" dir={isRtl() ? 'rtl' : 'ltr'}>
                        <BidiText text={para} />
                      </p>
                    )}
                  </For>
                </StudyOverview>
              </Show>
              <Show when={arch().limitsEn || arch().limitsHe}>
                <SourceCard title={t('archLimitsHeading', props.lang)}>
                  <p class="ui-prose" dir={isRtl() ? 'rtl' : 'ltr'}>
                    <BidiText text={proseIn(props.lang, arch().limitsEn, arch().limitsHe)} />
                  </p>
                </SourceCard>
              </Show>
            </>
          )}
        </Show>
        <Show
          when={
            !props.archaeologyLoading && (props.archaeologyError || props.archaeologyNote === null)
          }
        >
          <StatusMessage
            tone="error"
            onRetry={props.onRetryArchaeology}
            retryLabel={t('retry', props.lang)}
          >
            {props.archaeologyErrorText}
          </StatusMessage>
        </Show>

        <div class="arch-explore-foot">
          <a
            class="arch-link"
            href={`${pageHref('archaeology')}${props.lang === 'en' ? '' : `?lang=${props.lang}`}`}
          >
            {t('archExploreAll', props.lang).replace('{n}', String(ARCHAEOLOGY_CATALOG.length))}{' '}
            {isRtl() ? '←' : '→'}
          </a>
        </div>
      </Show>
    </div>
  );
}
