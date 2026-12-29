import type { ContentLang } from '@corpus/core/cache/lang';
import { BidiText } from '@corpus/ui/BidiText';
import { createResource } from '@corpus/ui/resource';
import { FilterChip, SourceCard, StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { bookTitle } from '../lib/books.ts';
import { hebrewNumeral } from '../lib/hebrew.ts';
import type { ParallelPassage, TanachParallel } from '../lib/parallels.ts';
import { noteIn, proseIn } from '../lib/prose.ts';
import { t } from './i18n.ts';

interface ChapterVerse {
  n: number;
  he: string;
  en: string;
}

interface ChapterPayload {
  book: string;
  chapter: number;
  verses: ChapterVerse[];
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:nbsp|thinsp|ensp|emsp|hairsp);/g, ' ')
    .replace(/&(?:zwnj|zwj);/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function passageLabel(p: ParallelPassage, lang: ContentLang): string {
  const b = bookTitle(p.book, lang);
  const ch = lang === 'he' ? hebrewNumeral(p.chapter) : String(p.chapter);
  if (p.startVerse && p.endVerse) return `${b} ${ch}:${p.startVerse}–${p.endVerse}`;
  return `${b} ${ch}`;
}

function sliceVerses(verses: ChapterVerse[], p: ParallelPassage): ChapterVerse[] {
  if (!p.startVerse && !p.endVerse) return verses;
  const start = p.startVerse ?? 1;
  const end = p.endVerse ?? verses.length;
  return verses.filter((v) => v.n >= start && v.n <= end);
}

function ParallelCard(props: {
  parallel: TanachParallel;
  currentBook: string;
  currentChapter: number;
  currentVerses: ChapterVerse[];
  lang: ContentLang;
  onOpenChapter: (book: string, chapter: number, verse?: number) => void;
}): JSX.Element {
  const twins = createMemo(() =>
    props.parallel.passages.filter(
      (p) => !(p.book === props.currentBook && p.chapter === props.currentChapter),
    ),
  );
  const selfPassage = createMemo(
    () =>
      props.parallel.passages.find(
        (p) => p.book === props.currentBook && p.chapter === props.currentChapter,
      ) ?? { book: props.currentBook, chapter: props.currentChapter },
  );
  const [selectedIdx, setSelectedIdx] = createSignal(0);
  const activeTwin = createMemo(() => twins()[selectedIdx()] ?? twins()[0]);
  const [expanded, setExpanded] = createSignal(false);

  const [twinChapter] = createResource(
    () => {
      const twin = activeTwin();
      return twin ? { book: twin.book, chapter: twin.chapter } : undefined;
    },
    async (k) => {
      const res = await fetch(`/api/chapter/${encodeURIComponent(k.book)}/${k.chapter}`);
      if (!res.ok) return null;
      return (await res.json()) as ChapterPayload;
    },
  );

  const leftVerses = createMemo(() => sliceVerses(props.currentVerses, selfPassage()));
  const rightVerses = createMemo(() => {
    const ch = twinChapter();
    const twin = activeTwin();
    if (!ch || !twin) return [];
    return sliceVerses(ch.verses, twin);
  });

  const rows = createMemo(() => {
    const left = leftVerses();
    const right = rightVerses();
    const max = Math.max(left.length, right.length);
    const limit = expanded() ? max : Math.min(max, 8);
    return Array.from({ length: limit }, (_, i) => ({
      left: left[i] ?? null,
      right: right[i] ?? null,
    }));
  });

  const totalRows = createMemo(() => Math.max(leftVerses().length, rightVerses().length));

  return (
    <SourceCard
      title={proseIn(props.lang, props.parallel.titleEn, props.parallel.titleHe)}
      actions={
        <Show when={activeTwin()}>
          {(twin) => (
            <button
              type="button"
              class="arch-verse-btn"
              onClick={() => props.onOpenChapter(twin().book, twin().chapter, twin().startVerse)}
            >
              {t('parallelOpen', props.lang).replace('{ref}', passageLabel(twin(), props.lang))}{' '}
              &#8594;
            </button>
          )}
        </Show>
      }
    >
      <p class="ui-prose" dir={props.lang === 'he' ? 'rtl' : 'ltr'}>
        <BidiText text={noteIn(props.lang, props.parallel.diffEn, props.parallel.diffHe)} />
      </p>

      <Show when={twins().length > 1}>
        <div class="parallel-tabs">
          <For each={twins()}>
            {(twin, idx) => (
              <FilterChip active={selectedIdx() === idx()} onClick={() => setSelectedIdx(idx())}>
                {passageLabel(twin, props.lang)}
              </FilterChip>
            )}
          </For>
        </div>
      </Show>

      <Show when={twinChapter.loading}>
        <StatusMessage>{t('parallelLoading', props.lang)}</StatusMessage>
      </Show>

      <Show when={!twinChapter.loading && rightVerses().length > 0}>
        <div class="parallel-compare">
          <div class="parallel-col-head">
            <span>{passageLabel(selfPassage(), props.lang)}</span>
            <span>{activeTwin() ? passageLabel(activeTwin()!, props.lang) : ''}</span>
          </div>
          <For each={rows()}>
            {(row) => (
              <div class="parallel-row">
                <div class="parallel-cell" dir="rtl" lang="he">
                  <Show when={row.left}>
                    {(v) => (
                      <>
                        <span class="parallel-vnum">{hebrewNumeral(v().n)}</span>{' '}
                        {stripTags(v().he)}
                      </>
                    )}
                  </Show>
                </div>
                <div class="parallel-cell" dir="rtl" lang="he">
                  <Show when={row.right}>
                    {(v) => (
                      <>
                        <span class="parallel-vnum">{hebrewNumeral(v().n)}</span>{' '}
                        {stripTags(v().he)}
                      </>
                    )}
                  </Show>
                </div>
              </div>
            )}
          </For>
          <Show when={totalRows() > 8}>
            <button type="button" class="parallel-more" onClick={() => setExpanded((v) => !v)}>
              {expanded()
                ? t('parallelShowLess', props.lang)
                : t('parallelShowAll', props.lang).replace('{n}', String(totalRows()))}
            </button>
          </Show>
        </div>
      </Show>
    </SourceCard>
  );
}

export function ParallelsDrawer(props: {
  parallels: TanachParallel[];
  currentBook: string;
  currentChapter: number;
  currentVerses: ChapterVerse[];
  lang: ContentLang;
  onOpenChapter: (book: string, chapter: number, verse?: number) => void;
}): JSX.Element {
  return (
    <div class="arch-list">
      <For each={props.parallels}>
        {(parallel) => (
          <ParallelCard
            parallel={parallel}
            currentBook={props.currentBook}
            currentChapter={props.currentChapter}
            currentVerses={props.currentVerses}
            lang={props.lang}
            onOpenChapter={props.onOpenChapter}
          />
        )}
      </For>
    </div>
  );
}
