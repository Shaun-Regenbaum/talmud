import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js';
import { DafRenderer } from '../lib/daf-render';
import type { YerushalmiSage } from '../lib/yerushalmi-aids';
import type { GenerationId } from './generations';
import { injectRabbiUnderlines } from './injectRabbiUnderlines';
import { TranslationPopup, type TranslationScope } from './TranslationPopup';
import { readingRanges } from './tappedPhrase';
import { pageScaleFrame, readingScale, textZoom } from './textZoom';
import { prepareYerushalmiColumn, type SourcePiece } from './yerushalmiDafText';

type Selection = {
  words: HTMLElement[];
  tapped: HTMLElement;
  scope: TranslationScope;
  manual?: HTMLElement[];
};

export function YerushalmiDafSurface(props: {
  page: string;
  main: SourcePiece[];
  inner: SourcePiece[];
  outer: SourcePiece[];
  /** Sages to underline in the main text, colored by generation. */
  sages?: YerushalmiSage[];
  /** Inclusive main-text passage range to highlight. */
  highlight?: [number, number] | null;
}) {
  let surface: HTMLDivElement | undefined;
  const [width, setWidth] = createSignal(window.innerWidth - 32);
  const [mobile, setMobile] = createSignal(window.innerWidth <= 767);
  const [height, setHeight] = createSignal(0);
  const [active, setActive] = createSignal<Selection | null>(null);
  const [layoutTick, setLayoutTick] = createSignal(0);
  // Underlines that arrive while a translation is open wait until it closes:
  // re-rendering the page would remove the words the popup points at.
  const sages = createMemo<YerushalmiSage[] | undefined>((shown) =>
    active() ? shown : props.sages,
  );
  const texts = createMemo(() => ({
    main: injectRabbiUnderlines(
      prepareYerushalmiColumn(props.main),
      (sages() ?? []).flatMap((sage) =>
        sage.forms.map((form) => ({
          name: sage.name,
          nameHe: form,
          generation: sage.generation as GenerationId,
        })),
      ),
    ),
    inner: prepareYerushalmiColumn(props.inner, true),
    outer: prepareYerushalmiColumn(props.outer, true),
  }));
  const frame = createMemo(() =>
    pageScaleFrame(readingScale(mobile(), Math.min(1, width() / 520), textZoom()), 520, height()),
  );
  onMount(() => {
    const resize = () => {
      setMobile(window.innerWidth <= 767);
      setWidth(surface?.clientWidth ?? window.innerWidth - 32);
    };
    const observer = new ResizeObserver(resize);
    if (surface) observer.observe(surface);
    window.addEventListener('resize', resize);
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest('.translation-popup') && !surface?.contains(event.target))
        setActive(null);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActive(null);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', onEscape);
    resize();
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', onEscape);
    });
  });
  createEffect(() => {
    texts();
    setActive(null);
  });
  createEffect(() => {
    const words = active()?.words ?? [];
    for (const word of words) word.classList.add('yerushalmi-selected-word');
    onCleanup(() => {
      for (const word of words) word.classList.remove('yerushalmi-selected-word');
    });
  });
  const rect = () => {
    layoutTick();
    const words = active()?.words.filter((word) => word.isConnected) ?? [];
    if (!words.length) return null;
    const boxes = words.map((word) => word.getBoundingClientRect());
    return {
      top: Math.min(...boxes.map((b) => b.top)),
      bottom: Math.max(...boxes.map((b) => b.bottom)),
      left: Math.min(...boxes.map((b) => b.left)),
      right: Math.max(...boxes.map((b) => b.right)),
    };
  };
  const samePieceWords = (word: HTMLElement) =>
    Array.from(
      word.parentElement
        ?.closest('[data-source-ref]')
        ?.querySelectorAll<HTMLElement>('.daf-word') ?? [],
    );
  const select = (word: HTMLElement, drag?: Range) => {
    const pieceWords = samePieceWords(word);
    if (drag) {
      const words = Array.from(surface?.querySelectorAll<HTMLElement>('.daf-word') ?? []).filter(
        (element) => drag.intersectsNode(element),
      );
      if (
        !words.length ||
        words.length > 60 ||
        words.some((element) => element.dataset.sourceRef !== word.dataset.sourceRef)
      ) {
        setActive(null);
        return;
      }
      setActive({
        words,
        tapped: word,
        scope: words.length > 1 ? 'phrase' : 'word',
        manual: words.length > 1 ? words : undefined,
      });
      return;
    }
    const previous = active();
    if (mobile() && previous && previous.tapped.dataset.sourceRef === word.dataset.sourceRef) {
      if (previous.words.includes(word)) {
        setActive(null);
        return;
      }
      const start = pieceWords.indexOf(previous.tapped);
      const end = pieceWords.indexOf(word);
      if (start >= 0 && end >= 0 && Math.abs(end - start) < 60) {
        setActive({
          words: pieceWords.slice(Math.min(start, end), Math.max(start, end) + 1),
          tapped: previous.tapped,
          scope: 'phrase',
          manual: pieceWords.slice(Math.min(start, end), Math.max(start, end) + 1),
        });
        return;
      }
    }
    setActive({ words: [word], tapped: word, scope: 'word' });
  };
  const context = createMemo(() => {
    const selected = active();
    if (!selected) return { before: '', after: '' };
    const all = samePieceWords(selected.tapped);
    const first = all.indexOf(selected.words[0]);
    const last = all.indexOf(selected.words[selected.words.length - 1]);
    return {
      before: all
        .slice(Math.max(0, first - 30), first)
        .map((word) => word.textContent)
        .join(' '),
      after: all
        .slice(last + 1, last + 31)
        .map((word) => word.textContent)
        .join(' '),
    };
  });
  const ranges = createMemo(() => (active() ? readingRanges(active()!.tapped) : {}));
  const highlightCss = createMemo(() => {
    const range = props.highlight;
    if (!range) return '';
    const selectors: string[] = [];
    for (let i = range[0]; i <= range[1]; i++)
      selectors.push(`.yerushalmi-daf-surface .daf-word[data-main-seg="${i}"]`);
    return `${selectors.join(',')}{background:var(--yerushalmi-passage-highlight)}`;
  });
  const changeScope = (scope: TranslationScope) => {
    const current = active();
    if (!current) return;
    const words =
      scope === 'word'
        ? [current.tapped]
        : scope === 'phrase'
          ? (current.manual ?? ranges().phrase?.words)
          : ranges().sentence;
    if (
      words?.length &&
      words.length <= 60 &&
      words.every((word) => word.dataset.sourceRef === current.tapped.dataset.sourceRef)
    )
      setActive({ ...current, words, scope });
  };
  return (
    <>
      <style>{highlightCss()}</style>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: delegated text selection; each word supports Enter and Space. */}
      <div
        class="daf-surface yerushalmi-daf-surface"
        ref={surface}
        onMouseUp={(event) => {
          const target =
            event.target instanceof Element ? event.target.closest<HTMLElement>('.daf-word') : null;
          if (!target) return;
          const selection = window.getSelection();
          select(
            target,
            !mobile() && selection && !selection.isCollapsed && selection.rangeCount
              ? selection.getRangeAt(0)
              : undefined,
          );
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          const target =
            event.target instanceof Element ? event.target.closest<HTMLElement>('.daf-word') : null;
          if (target) {
            event.preventDefault();
            select(target);
          }
        }}
      >
        <div class="daf-scale-wrap" style={frame().wrap}>
          <div style={frame().inner}>
            <DafRenderer
              main={texts().main}
              inner={texts().inner}
              outer={texts().outer}
              amud={props.page.endsWith('b') ? 'b' : 'a'}
              options={{ contentWidth: 520, mainWidth: 0.48 }}
              onLayout={(result) => {
                setHeight(result.totalHeight);
                setLayoutTick((tick) => tick + 1);
              }}
            />
          </div>
        </div>
      </div>
      <Show when={active()}>
        {(selected) => (
          <Show when={rect()}>
            {(anchor) => (
              <TranslationPopup
                word={selected()
                  .words.map((word) => word.textContent)
                  .join(' ')}
                tractate="Berakhot"
                page={props.page}
                corpus="yerushalmi"
                sourceRef={selected().tapped.dataset.sourceRef}
                anchor={anchor()}
                onClose={() => setActive(null)}
                hebrewBefore={context().before}
                hebrewAfter={context().after}
                mobile={mobile()}
                getAnchorRect={rect}
                maxWords={60}
                scope={selected().scope}
                hasPhrase={Boolean(selected().manual || ranges().phrase)}
                hasSentence={Boolean(ranges().sentence)}
                onScopeChange={changeScope}
              />
            )}
          </Show>
        )}
      </Show>
    </>
  );
}
