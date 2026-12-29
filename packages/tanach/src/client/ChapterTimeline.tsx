/**
 * The Chapter panel: the story as one line to move along. Every chapter of the
 * week's portion is a stop (outside the Torah, the chapters on either side). The
 * chapter being read opens into its points, and the point being read is marked
 * as the text scrolls. Choosing a point moves the text to it and opens a short
 * note underneath, in this chapter or in another one.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { createResource } from '@corpus/ui/resource';
import { StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, For, Show } from 'solid-js';
import {
  type ChapterLine,
  type ChapterTitles,
  chapterLine,
  pointAt,
  type StoryPoint,
} from '../lib/chapterLine.ts';
import { hebrewNumeral } from '../lib/hebrew.ts';
import type { Parsha } from '../lib/parshiyot.ts';
import { proseIn } from '../lib/prose';
import { t } from './i18n.ts';

export interface ChapterTimelineProps {
  book: string;
  chapter: number;
  lang: ContentLang;
  /** The portion the chapter is in. Null outside the Torah, undefined until known. */
  parsha: Parsha | null | undefined;
  /** This chapter's title, for when the list of titles has none. */
  title?: string;
  /** The points of the chapter on screen. Null while they load. */
  points: readonly StoryPoint[] | null;
  /** The verse being read. */
  verse: number;
  /** The chapter whose points show, which need not be the one on screen. */
  open: number | null;
  onOpen: (chapter: number | null) => void;
  /** The verse of the point whose note is open, in the chapter on screen. */
  openVerse: number | null;
  onChoose: (chapter: number, verse: number) => void;
  /** Shown under the title of the chapter on screen. */
  about: JSX.Element;
  /** Shown under the open point. */
  note: JSX.Element;
}

/** Where a stop is on the line, next to the one being read. */
const placeOf = (index: number, current: number) => ({
  past: index < current,
  current: index === current,
});

/** Keep a row in sight inside the panel. The page behind it must not move, so
 *  this is not scrollIntoView. */
function keepInSight(row: HTMLElement | null | undefined): void {
  const box = row?.closest<HTMLElement>('.ui-drawer-body');
  if (!row || !box) return;
  const inside = box.getBoundingClientRect();
  const at = row.getBoundingClientRect();
  if (at.top < inside.top + 12) box.scrollTop -= inside.top + 12 - at.top;
  else if (at.bottom > inside.bottom - 12) box.scrollTop += at.bottom - inside.bottom + 12;
}

export function ChapterTimeline(props: ChapterTimelineProps): JSX.Element {
  let root: HTMLElement | undefined;
  const number = (n: number) => (props.lang === 'he' ? hebrewNumeral(n) : String(n));

  const line = createMemo<ChapterLine | null>(
    (shown) => chapterLine(props.book, props.chapter, props.parsha, shown) ?? null,
  );
  const langQuery = (): Record<string, string> =>
    props.lang !== 'en' && props.lang !== 'he' ? { lang: props.lang } : {};
  const langKey = () => langQuery().lang ?? '';
  const langOf = (url: string) => new URLSearchParams(url.split('?')[1]).get('lang') ?? '';
  // The addresses are memos, so a move that leaves one the same fetches nothing.
  const titlesUrl = createMemo(() => {
    const at = line();
    if (!at) return null;
    const qs = new URLSearchParams({
      from: String(at.from),
      to: String(at.to),
      ...langQuery(),
    });
    return `/api/chapter-titles/${encodeURIComponent(at.book)}?${qs}`;
  });
  const [titles] = createResource(
    titlesUrl,
    async (url): Promise<(ChapterTitles & { lang: string }) | null> => {
      const lang = langOf(url);
      const res = await fetch(url);
      return res.ok ? { ...((await res.json()) as ChapterTitles), lang } : null;
    },
  );
  /** The stops. Just this chapter until the list arrives, or if it cannot. */
  const stops = createMemo<number[]>(
    () => {
      const list = titles.error ? null : titles();
      const chapters = list?.book === props.book ? list.chapters.map((c) => c.chapter) : [];
      return chapters.includes(props.chapter) ? chapters : [props.chapter];
    },
    { equals: (a, b) => !!a && a.length === b.length && a.every((n, i) => n === b[i]) },
  );
  const titleOf = (chapter: number): string => {
    const list = titles.error ? null : titles();
    // The last language's titles are still here while the new ones load.
    const ours = list?.book === props.book && list.lang === langKey();
    const row = ours && list.chapters.find((c) => c.chapter === chapter);
    return (
      (row && proseIn(props.lang, row.titleEn ?? '', row.titleHe ?? '')) ||
      (chapter === props.chapter && props.title) ||
      `${t('chapter', props.lang)} ${number(chapter)}`
    );
  };

  const othersUrl = createMemo(() => {
    const chapter = props.open;
    if (chapter === null || chapter === props.chapter) return null;
    const qs = new URLSearchParams(langQuery()).toString();
    return `/api/events/${encodeURIComponent(props.book)}/${chapter}${qs ? `?${qs}` : ''}`;
  });
  const [others] = createResource(othersUrl, async (url) => {
    const lang = langOf(url);
    const res = await fetch(url);
    if (!res.ok) return null;
    const found = (await res.json()) as { book: string; chapter: number; sections: StoryPoint[] };
    return { ...found, lang };
  });
  /** Null while they load. */
  const pointsOf = (chapter: number): readonly StoryPoint[] | null => {
    if (chapter === props.chapter) return props.points;
    if (others.error) return [];
    const found = others();
    if (found?.book === props.book && found.chapter === chapter && found.lang === langKey()) {
      return found.sections;
    }
    return others.loading ? null : [];
  };
  const reading = createMemo(() => pointAt(props.points ?? [], props.verse));

  createEffect(
    () => [reading(), props.chapter, props.points, stops(), props.openVerse] as const,
    () => {
      requestAnimationFrame(() => keepInSight(root?.querySelector<HTMLElement>('.ct-now')));
    },
  );

  const Points = (own: { chapter: number }) => {
    const here = () => own.chapter === props.chapter;
    const points = () => pointsOf(own.chapter);
    return (
      <Show when={points()} fallback={<StatusMessage>{t('loading', props.lang)}</StatusMessage>}>
        {(list) => (
          <ol class="ct-points">
            <For each={list()}>
              {(point, i) => {
                const place = () => (here() ? placeOf(i(), reading()) : {});
                const now = () => here() && i() === reading();
                const opened = () => here() && props.openVerse === point.verse;
                const verses = () => (list()[i() + 1]?.verse ?? point.verse + 1) - point.verse;
                return (
                  <li class={['ct-point', place()]} style={{ '--verses': Math.min(verses(), 9) }}>
                    <button
                      type="button"
                      class={['ct-row', { 'ct-now': now() }]}
                      aria-expanded={opened() ? 'true' : 'false'}
                      aria-current={now() ? 'true' : undefined}
                      onClick={() => props.onChoose(own.chapter, point.verse)}
                    >
                      <span class="ct-name">{proseIn(props.lang, point.en, point.he)}</span>
                      <span class="ct-verse">{number(point.verse)}</span>
                    </button>
                    <Show when={opened()}>
                      <div class="ct-note">{props.note}</div>
                    </Show>
                  </li>
                );
              }}
            </For>
          </ol>
        )}
      </Show>
    );
  };

  return (
    <nav
      class="chapter-timeline"
      aria-label={t('chapterPill', props.lang)}
      ref={(el) => (root = el)}
    >
      <Show when={line()?.parsha}>
        {(parsha) => <p class="ct-portion">{props.lang === 'he' ? parsha().he : parsha().en}</p>}
      </Show>
      <ol class="ct-line">
        <For each={stops()}>
          {(chapter, i) => (
            <li class={['ct-stop', placeOf(i(), stops().indexOf(props.chapter))]}>
              <button
                type="button"
                class="ct-row ct-chapter"
                aria-expanded={props.open === chapter ? 'true' : 'false'}
                onClick={() => props.onOpen(props.open === chapter ? null : chapter)}
              >
                <span class="ct-number">{number(chapter)}</span>
                <span class="ct-name">{titleOf(chapter)}</span>
              </button>
              <Show when={props.open === chapter}>
                <Show when={chapter === props.chapter}>{props.about}</Show>
                <Points chapter={chapter} />
              </Show>
            </li>
          )}
        </For>
      </ol>
    </nav>
  );
}
