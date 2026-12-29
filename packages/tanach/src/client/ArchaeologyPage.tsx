import { type ContentLang, isContentLang } from '@corpus/core/cache/lang';
import { BidiText } from '@corpus/ui/BidiText';
import { fitBbox, GEO_BBOX, GeoMap } from '@corpus/ui/GeoMap';
import { LangToggle } from '@corpus/ui/LangToggle';
import { FilterChip, Input, StatusMessage } from '@corpus/ui/Study';
import type { RouteSectionProps } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show } from 'solid-js';
import {
  ARCHAEOLOGY_CATALOG,
  ARCHAEOLOGY_ERAS,
  type ArchaeologyEra,
  type ArchaeologyFind,
  type ArchaeologyKind,
  archaeologyStats,
} from '../lib/archaeology.ts';
import { bookTitle } from '../lib/books.ts';
import { findDetailPhoto, findPhotoCaption } from '../lib/findCards.ts';
import { noteIn, proseIn } from '../lib/prose.ts';
import { chapterHref } from '../lib/routes.ts';
import { type MessageKey, t, UI_LANGS } from './i18n.ts';

const KINDS: readonly ArchaeologyKind[] = ['direct', 'manuscript', 'background'];

function kindLabel(kind: ArchaeologyKind, lang: ContentLang): string {
  if (kind === 'direct') return t('archKindDirect', lang);
  if (kind === 'manuscript') return t('archKindManuscript', lang);
  return t('archKindBackground', lang);
}

function eraLabel(era: ArchaeologyEra, lang: ContentLang): string {
  return t(`archEra.${era}` as MessageKey, lang);
}

function chapterLinkHref(
  book: string,
  chapter: number,
  verses: readonly number[] | undefined,
  lang: ContentLang,
): string {
  const params = new URLSearchParams();
  if (verses?.length) params.set('v', String(verses[0]));
  if (lang !== 'en') params.set('lang', lang);
  const qs = params.toString();
  return `${chapterHref(book, chapter)}${qs ? `?${qs}` : ''}`;
}

function shortMapLabel(name: string): string {
  const clean = name.split('(')[0].split('&')[0].trim();
  if (clean.length <= 22) return clean;
  const words = clean.split(/\s+/);
  let out = '';
  for (const w of words) {
    if (out && out.length + 1 + w.length > 22) break;
    out = out ? `${out} ${w}` : w;
  }
  return out || clean.slice(0, 22);
}

export default function ArchaeologyPage(props: RouteSectionProps): JSX.Element {
  const initialLang = (): ContentLang => {
    const raw = new URLSearchParams(props.location.search).get('lang');
    return isContentLang(raw) ? raw : 'en';
  };
  const [lang, setLang] = createSignal<ContentLang>(initialLang());
  const [era, setEra] = createSignal<ArchaeologyEra | 'all'>('all');
  const [kind, setKind] = createSignal<ArchaeologyKind | 'all'>('all');
  const [query, setQuery] = createSignal('');
  const [selectedId, setSelectedId] = createSignal<string | undefined>();

  const stats = archaeologyStats();
  const isRtl = () => lang() === 'he';

  const filtered = createMemo(() => {
    const e = era();
    const k = kind();
    const q = query().trim().toLowerCase();
    return ARCHAEOLOGY_CATALOG.filter((find) => {
      if (e !== 'all' && find.era !== e) return false;
      if (k !== 'all' && find.kind !== k) return false;
      if (!q) return true;
      const hay = [
        find.nameEn,
        find.nameHe,
        find.whereEn,
        find.whereHe,
        find.dateEn,
        find.factEn,
        find.factHe,
        ...find.chapters.map((c) => `${c.book} ${bookTitle(c.book, lang())}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  const mapPoints = createMemo(() =>
    filtered()
      // Bundled Natural Earth basemap ends at 49.5°E and 39.5°N.
      .filter((find) => find.lng <= 49.5 && find.lat <= 39.5)
      .map((find) => ({
        id: find.id,
        name: shortMapLabel(find.nameEn),
        nameHe: shortMapLabel(find.nameHe),
        lat: find.lat,
        lng: find.lng,
        kind: 'find' as const,
        shape: 'diamond' as const,
        star: find.kind === 'direct',
      })),
  );

  const mapBbox = createMemo(() =>
    fitBbox(mapPoints(), GEO_BBOX.nearEast, { padFrac: 0.14, minSpan: 3 }),
  );

  const selectFromMap = (id?: string) => {
    if (!id) return;
    setSelectedId(id);
    document
      .getElementById(`arch-find-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const backHref = () => (lang() === 'en' ? '/' : `/?lang=${lang()}`);

  const introText = () =>
    t('archPageIntro', lang())
      .replace('{finds}', String(stats.finds))
      .replace('{books}', String(stats.books))
      .replace('{chapters}', String(stats.chapters));

  return (
    <main class="arch-page" dir={isRtl() ? 'rtl' : 'ltr'}>
      <header class="arch-page-header">
        <div class="arch-page-top">
          <a class="arch-back" href={backHref()}>
            {t('backReader', lang())}
          </a>
          <LangToggle lang={lang()} languages={UI_LANGS} onChange={setLang} />
        </div>
        <h1>{t('archPageTitle', lang())}</h1>
        <p class="arch-page-intro">{introText()}</p>
      </header>

      <section class="arch-map-wrap">
        <GeoMap
          bbox={mapBbox()}
          points={mapPoints()}
          lang={lang()}
          aspect={1.5}
          expandable
          selected={selectedId()}
          onSelect={(pt) => selectFromMap(pt.id)}
        />
      </section>

      <section class="arch-filters" aria-label={t('archPageTitle', lang())}>
        <div class="arch-filter-row">
          <FilterChip active={era() === 'all'} onClick={() => setEra('all')}>
            {t('all', lang())}
          </FilterChip>
          <For each={ARCHAEOLOGY_ERAS}>
            {(e) => (
              <FilterChip
                active={era() === e}
                count={ARCHAEOLOGY_CATALOG.filter((f) => f.era === e).length}
                onClick={() => setEra((cur) => (cur === e ? 'all' : e))}
              >
                {eraLabel(e, lang())}
              </FilterChip>
            )}
          </For>
        </div>
        <div class="arch-filter-row arch-filter-secondary">
          <div class="arch-kind-filters">
            <FilterChip active={kind() === 'all'} onClick={() => setKind('all')}>
              {t('all', lang())}
            </FilterChip>
            <For each={KINDS}>
              {(k) => (
                <FilterChip
                  active={kind() === k}
                  onClick={() => setKind((cur) => (cur === k ? 'all' : k))}
                >
                  {kindLabel(k, lang())}
                </FilterChip>
              )}
            </For>
          </div>
          <Input
            type="search"
            class="arch-search"
            value={query()}
            placeholder={t('archSearchPlaceholder', lang())}
            onInput={(e) => setQuery(e.currentTarget.value)}
          />
        </div>
      </section>

      <Show
        when={filtered().length > 0}
        fallback={<StatusMessage>{t('archNoMatches', lang())}</StatusMessage>}
      >
        <div class="arch-grid">
          <For each={filtered()}>
            {(find: ArchaeologyFind) => (
              <article
                id={`arch-find-${find.id}`}
                class={['arch-card', { 'is-selected': selectedId() === find.id }]}
              >
                {/* Only a photo that was looked at and found to show the find
                    (lib/findPhotos.ts). The wrong picture is worse than none. */}
                <Show when={findDetailPhoto(find)}>
                  {(src) => (
                    <div class="arch-card-media">
                      <img
                        class="arch-photo"
                        src={src()}
                        alt={
                          findPhotoCaption(find, lang()) ??
                          proseIn(lang(), find.nameEn, find.nameHe)
                        }
                        title={findPhotoCaption(find, lang()) ?? undefined}
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.parentElement?.remove();
                        }}
                      />
                    </div>
                  )}
                </Show>
                <div class="arch-card-body">
                  <div class="arch-card-head">
                    <h2>{proseIn(lang(), find.nameEn, find.nameHe)}</h2>
                    <span class={['arch-kind', `arch-kind-${find.kind}`]}>
                      {kindLabel(find.kind, lang())}
                    </span>
                  </div>
                  <div class="arch-meta">
                    <span>{proseIn(lang(), find.dateEn, find.dateHe)}</span>
                    <span> · </span>
                    <span>{proseIn(lang(), find.whereEn, find.whereHe)}</span>
                  </div>
                  <p class="ui-prose">
                    <BidiText text={noteIn(lang(), find.factEn, find.factHe)} />
                  </p>
                  <Show when={find.quote}>
                    {(q) => (
                      <blockquote class="arch-quote">
                        <Show when={q().original}>
                          {(orig) => (
                            <p class="arch-quote-orig" dir="rtl" lang="he">
                              {orig()}
                            </p>
                          )}
                        </Show>
                        <p class="arch-quote-text">
                          <BidiText text={proseIn(lang(), q().en, q().he)} />
                        </p>
                        <cite class="arch-quote-src">
                          {proseIn(lang(), q().sourceEn, q().sourceHe)}
                        </cite>
                      </blockquote>
                    )}
                  </Show>
                  <div class="arch-card-foot">
                    <div class="arch-chapters">
                      <For each={find.chapters}>
                        {(ref) => (
                          <For each={ref.chapters}>
                            {(ch) => (
                              <a
                                class="arch-ch-chip"
                                href={chapterLinkHref(ref.book, ch, ref.verses?.[ch], lang())}
                              >
                                {bookTitle(ref.book, lang())} {ch}
                              </a>
                            )}
                          </For>
                        )}
                      </For>
                    </div>
                    <a class="arch-link" href={find.url} target="_blank" rel="noopener noreferrer">
                      {t('archReference', lang())} &#8599;
                    </a>
                  </div>
                </div>
              </article>
            )}
          </For>
        </div>
      </Show>
    </main>
  );
}
