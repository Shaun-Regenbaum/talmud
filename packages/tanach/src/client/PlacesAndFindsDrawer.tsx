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
import { ReaderIcon, type ReaderIconKind } from '@corpus/ui/ReaderIcon';
import { ChoiceCard, StatusMessage } from '@corpus/ui/Study';
import { StudyOverview } from '@corpus/ui/StudyOverview';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { ARCHAEOLOGY_CATALOG, type ArchaeologyFind } from '../lib/archaeology.ts';
import { bookTitle } from '../lib/books.ts';
import {
  type FindForm,
  findCard,
  findDetailPhoto,
  findForm,
  findListPhoto,
  findPhotoCaption,
} from '../lib/findCards.ts';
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
import { noteIn, proseIn } from '../lib/prose.ts';
import { pageHref } from '../lib/routes.ts';
import { t } from './i18n.ts';

export interface ArchaeologyChapterNote {
  summaryEn: string;
  summaryHe: string;
  connections: { findId: string; en: string; he: string }[];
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

/**
 * The icon for a find with no helpful photo, by what kind of thing it is. These
 * are the reader's own glyphs: a quill for something written, a Torah scroll
 * for a scroll or papyrus, a city wall for a place that was dug, an oil lamp
 * for a small object.
 */
const FORM_ICON: Record<FindForm, ReaderIconKind> = {
  text: 'rishonim',
  scroll: 'pesuk',
  site: 'yerushalmi',
  object: 'aggadata',
};

/** A find's name on the map: its short card title, cut at a word if needed. */
function shortFindLabel(name: string): string {
  const clean = name.replace(/["“”]/g, '').trim();
  if (clean.length <= 26) return clean;
  const words = clean.split(/\s+/);
  let out = '';
  for (const w of words) {
    if (out && out.length + 1 + w.length > 26) break;
    out = out ? `${out} ${w}` : w;
  }
  return out || clean.slice(0, 26);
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
  /** Finds whose small photo failed to load: they get the plain tile instead. */
  const [brokenThumbs, setBrokenThumbs] = createSignal<ReadonlySet<string>>(new Set());
  let detailEl: HTMLDivElement | undefined;

  // Reset tab, frame, and broken-photo state cleanly when switching chapters.
  createEffect(
    () => `${props.book}:${props.chapter}:${hasFinds()}`,
    () => {
      setFrame('full');
      setTab(hasFinds() ? 'finds' : 'places');
      setBrokenPhotoUrl(null);
      setBrokenThumbs(new Set<string>());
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
        name: shortFindLabel(findCard(item.find, 'en').title),
        nameHe: shortFindLabel(findCard(item.find, 'he').title),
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

  const canRenderMap = () => mapPoints().length > 0;

  return (
    <div class="paf-root">
      <Show when={props.placesLoading && !canRenderMap()}>
        <StatusMessage>{t('loadingMap', props.lang)}</StatusMessage>
      </Show>

      <Show when={canRenderMap()}>
        <div class="paf-map-section">
          <GeoMap
            bbox={mapBbox()}
            points={mapPoints()}
            arcs={mapArcs()}
            lang={props.lang}
            // Finds have a list below them. Without any, the map is the main thing.
            aspect={hasFinds() ? 1.4 : 1.1}
            expandable
            // The six layer buttons live in the full-screen map only. In this
            // narrow drawer they were a second row of controls nobody needed.
            layerToggle={false}
            layerLabels={layerLabels()}
            selected={props.selectedId}
            onSelect={handleMapSelect}
          />

          <Show when={hasFinds() || showFrameSwitch()}>
            <div class="paf-mapbar" dir={isRtl() ? 'rtl' : 'ltr'}>
              <Show when={hasFinds()}>
                <span class="paf-legend">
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
                </span>
              </Show>
              <Show when={showFrameSwitch()}>
                <span class="paf-frame">
                  <button
                    type="button"
                    aria-pressed={frame() === 'full' ? 'true' : 'false'}
                    class={['paf-frame-btn', { active: frame() === 'full' }]}
                    onClick={() => setFrame('full')}
                  >
                    {t('geoFrameFull', props.lang)}
                  </button>
                  <button
                    type="button"
                    aria-pressed={frame() === 'israel' ? 'true' : 'false'}
                    class={['paf-frame-btn', { active: frame() === 'israel' }]}
                    onClick={() => setFrame('israel')}
                  >
                    {t('geoFrameIsrael', props.lang)}
                  </button>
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
                <h3 class="paf-detail-title">{findCard(f(), props.lang).title}</h3>
                <div class="paf-detail-meta">
                  {proseIn(props.lang, f().dateEn, f().dateHe)}
                  {' · '}
                  {proseIn(props.lang, f().whereEn, f().whereHe)}
                </div>
                {/* 500 pixels wide is plenty for this drawer and a fifth of the
                    weight of the full rendering. */}
                <Show when={brokenPhotoUrl() !== f().imageUrl ? findDetailPhoto(f()) : null}>
                  {(src) => (
                    <figure class="arch-drawer-media">
                      <img
                        class="arch-photo"
                        src={src()}
                        alt={
                          findPhotoCaption(f(), props.lang) ??
                          proseIn(props.lang, f().nameEn, f().nameHe)
                        }
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        onError={() => setBrokenPhotoUrl(f().imageUrl ?? null)}
                      />
                      {/* A photo of the find carries the formal name a museum uses,
                          for anyone who wants to look it up. A photo of something
                          near it (the ruins, a drawing) says what it shows. */}
                      <figcaption class="paf-photo-cap">
                        {findPhotoCaption(f(), props.lang) ??
                          proseIn(props.lang, f().nameEn, f().nameHe)}
                      </figcaption>
                    </figure>
                  )}
                </Show>
                {/* The chapter's own note says what the find shows here, so the
                    long catalog description is kept for when there is no note.
                    It is added below the quote, never swapped in. */}
                <Show when={findCard(f(), props.lang).line}>
                  {(line) => <p class="paf-detail-line">{line()}</p>}
                </Show>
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
                        <BidiText text={noteIn(props.lang, c().en, c().he)} />
                      </p>
                    </div>
                  )}
                </Show>
                <Show when={!props.archaeologyLoading && !conn()}>
                  <p class="ui-prose">
                    <BidiText text={noteIn(props.lang, f().factEn, f().factHe)} />
                  </p>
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
                <h3 class="paf-detail-title">
                  {props.lang === 'he' ? place().he || place().en : place().en}
                  <Show when={props.lang !== 'he' && place().he}>
                    <span class="paf-place-he" dir="rtl" lang="he">
                      {place().he}
                    </span>
                  </Show>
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
                              <strong>{findCard(lf.find, props.lang).title}</strong>
                              <span>{proseIn(props.lang, lf.find.dateEn, lf.find.dateHe)}</span>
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
          <div class="paf-list panel-list">
            <For each={linkedFinds()}>
              {(item) => {
                const isActive = () => props.selectedId === `find:${item.find.id}`;
                const shown = () => findCard(item.find, props.lang);
                const thumb = () =>
                  brokenThumbs().has(item.find.id) ? null : findListPhoto(item.find);
                return (
                  <button
                    type="button"
                    class={['paf-find', { active: isActive() }]}
                    aria-pressed={isActive() ? 'true' : 'false'}
                    onClick={() => selectFind(item, true)}
                  >
                    <Show
                      when={thumb()}
                      fallback={
                        <span class="paf-find-thumb paf-find-thumb-none" aria-hidden="true">
                          <ReaderIcon kind={FORM_ICON[findForm(item.find)]} size={20} />
                        </span>
                      }
                    >
                      {(src) => (
                        <img
                          class="paf-find-thumb"
                          src={src()}
                          alt=""
                          loading="lazy"
                          referrerpolicy="no-referrer"
                          onError={() =>
                            setBrokenThumbs((prev) => new Set<string>([...prev, item.find.id]))
                          }
                        />
                      )}
                    </Show>
                    <span class="paf-find-copy">
                      <strong class="paf-find-title">{shown().title}</strong>
                      <Show when={shown().line}>
                        <span class="paf-find-line">{shown().line}</span>
                      </Show>
                    </span>
                    <Show when={item.verses.length > 0}>
                      <span class="paf-find-ref">
                        {formatVerseRuns(props.chapter, item.verses, props.lang)}
                      </span>
                    </Show>
                  </button>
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
            <div class="paf-list panel-list">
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

      {/* The chapter's historical setting, from /api/archaeology when present */}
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
                    each={noteIn(props.lang, arch().summaryEn, arch().summaryHe)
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
