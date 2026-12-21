import { noteAiResponse } from '@corpus/ui/aiStatus';
import { startStudy } from '@corpus/ui/studyMetrics';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from 'solid-js';
import { LruMap } from '../lib/lruMap';
import { phraseGloss } from '../lib/translation-phrases';
import { hasWordInfo, markRootLetters, type WordInfo, wordInfoEligible } from '../lib/word-info';
import { lang, t } from './i18n';

type Rect = { top: number; left: number; bottom: number; right: number };

const scopes = ['word', 'phrase', 'sentence'] as const;
export type TranslationScope = (typeof scopes)[number];

export interface TranslationPopupProps {
  word: string;
  tractate: string;
  page: string;
  corpus?: 'yerushalmi';
  sourceRef?: string;
  anchor: Rect;
  onClose: () => void;
  /** ~30 words of daf text immediately before the click, used by the server
   *  to align to a Sefaria segment and pick a contextually-correct translation. */
  hebrewBefore?: string;
  /** ~30 words of daf text immediately after the click. */
  hebrewAfter?: string;
  /** Sefaria segment index resolved client-side from `data-seg` on the
   *  clicked .daf-word. The server uses it directly when provided. */
  segIdx?: number;
  /** Mobile mode: always place the popup ABOVE the selected words (never over
   *  them) and auto-scroll the page to make room if needed, so the reader can
   *  always see the words and tap nearby ones to extend the selection. Also
   *  shows the tap-to-extend hint. */
  mobile?: boolean;
  /** Live bounding rect of the selected word(s) in viewport coords. Used on
   *  mobile to re-measure after an auto-scroll (the static `anchor` goes stale
   *  once we scroll). Falls back to `anchor` when absent. */
  getAnchorRect?: () => Rect | null;
  /** Max words a tap-to-extend region can span (mobile hint copy). */
  maxWords?: number;
  scope?: TranslationScope;
  hasPhrase?: boolean;
  hasSentence?: boolean;
  onScopeChange?: (scope: TranslationScope) => void;
  /** A rabbi's name or a place was tapped: show the name and a link to its
   *  card instead of fetching a translation. */
  entity?: PopupEntity;
  onOpenEntity?: (entity: PopupEntity) => void;
}

export type PopupEntity = { kind: 'rabbi' | 'place'; name: string };

// Module-level cache so reopening the popup for a word we already translated
// skips the network call entirely.
const localCache = new LruMap<string, string>(512);
// The language and shoresh of a word. null is a real answer: nothing safe to show.
const infoCache = new LruMap<string, WordInfo | null>(512);

export function TranslationPopup(props: TranslationPopupProps): JSX.Element {
  const [translation, setTranslation] = createSignal<string | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  let popupRef: HTMLDivElement | undefined;

  // Cache key includes a cheap hash of the surrounding text so the same word
  // in two different passages gets two separate translations.
  const ctxHash = (s: string): string => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  };
  // Key by target language too — an English and a Hebrew gloss of the same word
  // are distinct cached answers (mirrors the server's per-lang cache key).
  const cacheKey = () =>
    `${props.corpus ? `${props.corpus}:${props.sourceRef}:` : ''}${lang()}:${props.tractate}:${props.page}:${props.word}:${ctxHash(`${props.hebrewBefore ?? ''}|${props.hebrewAfter ?? ''}`)}`;

  const requestBody = createMemo(() =>
    JSON.stringify({
      word: props.word,
      tractate: props.tractate,
      page: props.page,
      hebrewBefore: props.hebrewBefore,
      hebrewAfter: props.hebrewAfter,
      segIdx: props.segIdx,
      corpus: props.corpus,
      sourceRef: props.sourceRef,
      lang: lang(),
    }),
  );
  const showTranslation = createMemo(() => !props.entity);

  // The language and shoresh of one plain word, asked for beside the
  // translation and shown on the word's own row. A phrase, an abbreviation, a
  // name card and the old Yerushalmi page get none and make no request.
  const [info, setInfo] = createSignal<WordInfo | null>(null);
  const infoRequest = createMemo(() =>
    !props.entity && !props.corpus && wordInfoEligible(props.word)
      ? JSON.stringify({
          word: props.word,
          tractate: props.tractate,
          page: props.page,
          hebrewBefore: props.hebrewBefore,
          hebrewAfter: props.hebrewAfter,
          segIdx: props.segIdx,
        })
      : null,
  );
  createEffect(infoRequest, (body) => {
    setInfo(null);
    if (!body) return;
    const saved = infoCache.get(body);
    if (saved !== undefined) {
      setInfo(saved);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        try {
          const response = await fetch('/api/word-info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            signal: controller.signal,
          });
          const data = (await response.json()) as { info?: WordInfo | null; cached?: boolean };
          if (controller.signal.aborted) return;
          const answer = response.ok && hasWordInfo(data.info) ? data.info : null;
          // No answer from a failed call is not saved: the next tap asks again.
          if (response.ok && (answer || data.info)) infoCache.set(body, answer);
          setInfo(answer);
        } catch {
          // These are extras. Without them the translation stands alone.
        }
      },
      props.mobile ? 220 : 80,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  });

  createEffect(
    () => [requestBody(), showTranslation()] as const,
    ([body, translate]) => {
      setError(null);
      setTranslation(null);
      if (!translate) {
        setLoading(false);
        return;
      }
      const key = cacheKey();
      const finish = startStudy('translation');
      const cached =
        (props.corpus ? undefined : phraseGloss(props.word)?.gloss[lang()]) ?? localCache.get(key);
      if (cached !== undefined) {
        finish(cached ? 'ready' : 'empty');
        setTranslation(cached);
        setLoading(false);
        return () => finish('left');
      }

      setLoading(true);
      const controller = new AbortController();
      // Let a quick second tap settle before starting a paid request.
      const timer = window.setTimeout(
        async () => {
          try {
            const response = await fetch('/api/translate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body,
              signal: controller.signal,
            });
            const data = (await response.json()) as { translation?: string; error?: string };
            if (controller.signal.aborted) return;
            if (!response.ok || data.error || !data.translation) {
              finish('failed');
              noteAiResponse(data);
              setError(t('translation.unavailable'));
            } else {
              finish('ready');
              localCache.set(key, data.translation);
              setTranslation(data.translation);
            }
          } catch {
            if (!controller.signal.aborted) {
              finish('failed');
              setError(t('translation.unavailable'));
            }
          } finally {
            if (!controller.signal.aborted) setLoading(false);
          }
        },
        props.mobile ? 220 : 80,
      );
      return () => {
        window.clearTimeout(timer);
        controller.abort();
        finish('left');
      };
    },
  );

  // Dismiss on Escape or outside click
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') props.onClose();
  };
  const onDocClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (popupRef?.contains(target)) return;
    // A tap on another daf word should retarget/extend the selection (handled
    // by the viewer's mouseup), not dismiss the popup — otherwise mobile
    // tap-to-extend would clear the anchor before the second tap registers.
    if (target?.closest('.daf-word')) return;
    props.onClose();
  };
  window.addEventListener('keydown', onKey);
  // Use capture so we beat the viewer's own click handler on `.daf-word`
  document.addEventListener('mousedown', onDocClick, true);
  onCleanup(() => {
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('mousedown', onDocClick, true);
  });

  const GAP = 8; // space between popup and the selected words
  const TOP_MARGIN = 8; // min gap from the viewport top
  const SIDE_MARGIN = 8; // min gap from the viewport sides

  const liveAnchor = (): Rect => props.getAnchorRect?.() ?? props.anchor;

  // Keep the popup on-screen horizontally. It's centred on the word via
  // translateX(-50%), so a word near either edge would otherwise push half the
  // popup off-screen (badly so for the wide Hebrew column). Clamp the centre so
  // both edges stay inside the viewport; if the popup is wider than the
  // viewport, just centre it.
  const clampCenterX = (center: number): number => {
    const w = popupSize().width;
    const vw = window.innerWidth;
    const half = w / 2;
    if (w + 2 * SIDE_MARGIN >= vw) return vw / 2;
    return Math.min(Math.max(center, half + SIDE_MARGIN), vw - half - SIDE_MARGIN);
  };

  const [popupSize, setPopupSize] = createSignal({ width: 240, height: 128 });
  onSettled(() => {
    if (!popupRef || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      if (popupRef) setPopupSize({ width: popupRef.offsetWidth, height: popupRef.offsetHeight });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(popupRef);
    measure();
    return () => observer.disconnect();
  });

  // — Desktop: above if there's room, else below (static, from the click anchor).
  const popupStyle = (): JSX.CSSProperties => {
    const a = props.anchor;
    const popupHeight = popupSize().height;
    const above = a.top > popupHeight + 16;
    const preferred = above ? a.top - GAP - popupHeight : a.bottom + GAP;
    const top = Math.max(
      TOP_MARGIN,
      Math.min(preferred, window.innerHeight - popupHeight - TOP_MARGIN),
    );
    const centerX = (a.left + a.right) / 2;
    return {
      position: 'fixed',
      top: `${top}px`,
      left: `${clampCenterX(centerX)}px`,
      transform: 'translateX(-50%)',
      'z-index': 'var(--translation-popup-z, 1000)',
    };
  };

  // — Mobile: always above the words. If there isn't room above, scroll the
  // page so the words drop down (revealing space), then re-measure. Keeps the
  // selected text visible so the reader can tap adjacent words to extend.
  const [mobilePos, setMobilePos] = createSignal<{ top: number; left: number } | null>(null);
  const placeAbove = (allowScroll: boolean) => {
    const a = liveAnchor();
    const h = popupRef?.offsetHeight ?? 80;
    const deficit = TOP_MARGIN + h + GAP - a.top;
    if (allowScroll && deficit > 0) {
      // Scroll up (content moves down) by the deficit, then re-measure the now
      // lower selection on the next frame — without scrolling again.
      window.scrollBy({ top: -deficit });
      requestAnimationFrame(() => placeAbove(false));
    }
    setMobilePos({
      top: Math.max(TOP_MARGIN, a.top - h - GAP),
      left: clampCenterX((a.left + a.right) / 2),
    });
  };
  // What placeAbove reads: the selection (via liveAnchor) and the popup size
  // (via clampCenterX). Re-place when any of them change.
  const placementInputs = () => [props.anchor, props.getAnchorRect, popupSize()];
  // Reposition (with a scroll if needed) whenever the selection changes.
  createEffect(
    () => props.mobile && placementInputs(),
    (mobile) => {
      if (mobile) placeAbove(true);
    },
  );
  // Re-place (no scroll) when the popup's height changes as the translation
  // text arrives, so it stays glued just above the words.
  createEffect(
    () => props.mobile && [translation(), loading(), error(), info(), placementInputs()],
    (mobile) => {
      if (mobile) placeAbove(false);
    },
  );

  const positionStyle = (): JSX.CSSProperties => {
    if (!props.mobile) return popupStyle();
    const p = mobilePos();
    const a = liveAnchor();
    const top = p ? p.top : Math.max(TOP_MARGIN, a.top - 80 - GAP);
    const left = p ? p.left : clampCenterX((a.left + a.right) / 2);
    return {
      position: 'fixed',
      top: `${top}px`,
      left: `${left}px`,
      transform: 'translateX(-50%)',
      'z-index': 'var(--translation-popup-z, 1000)',
    };
  };

  return (
    <div
      ref={popupRef}
      class="translation-popup"
      style={{
        ...positionStyle(),
        background: '#fff',
        border: '1px solid #d0d0d0',
        'border-radius': '6px',
        'box-shadow': '0 4px 16px rgba(0, 0, 0, 0.12)',
        padding: '0.6rem 0.9rem',
        // A single word keeps room beside it for its language and shoresh.
        'min-width': infoRequest() ? '15rem' : '10rem',
        'max-width': 'min(22rem, calc(100vw - 16px))',
        'max-height': 'calc(100dvh - 16px)',
        'box-sizing': 'border-box',
        'overflow-y': 'auto',
        'font-family': 'system-ui, -apple-system, sans-serif',
      }}
    >
      {/* The word, with its language and shoresh on the same row. The row
          has room for them from the start, so nothing moves when they arrive.
          Every part reads info() afresh, so going from one saved word to
          another never leaves the first word's language behind. */}
      <div class="translation-popup-head">
        <div
          dir="rtl"
          lang="he"
          class="translation-popup-word"
          style={{
            'font-family': '"Mekorot Vilna", serif',
            'font-size': '1.2rem',
            'font-weight': 'bold',
            color: '#333',
          }}
        >
          <For each={markRootLetters(props.word, info()?.root)}>
            {(run) => (
              <span class={run.root ? 'translation-root-letter' : undefined}>{run.text}</span>
            )}
          </For>
        </div>
        <Show when={!props.entity && info()}>
          <span class="translation-word-info" dir={lang() === 'he' ? 'rtl' : 'ltr'}>
            <Show
              when={info()?.origin}
              fallback={
                <>
                  <Show when={info()?.language}>
                    {t(`translation.language.${info()?.language}`)}
                  </Show>
                  <Show when={info()?.language && info()?.root}>{' · '}</Show>
                  <Show when={info()?.root}>
                    {t('translation.root')}{' '}
                    <bdi lang="he" class="translation-word-root">
                      {info()?.root}
                    </bdi>
                  </Show>
                </>
              }
            >
              {t(`translation.from.${info()?.origin?.language}`)}
            </Show>
          </span>
        </Show>
      </div>
      <Show
        when={props.entity}
        fallback={
          <>
            <div style={{ 'font-size': '0.95rem', color: '#222', 'min-height': '1.4em' }}>
              <Show when={loading()}>
                <span style={{ color: '#888', 'font-style': 'italic' }}>
                  {t('translation.loading')}
                </span>
              </Show>
              <Show when={error()}>
                <span style={{ color: '#c33' }}>{error()}</span>
              </Show>
              <Show when={!loading() && !error() && translation()}>{translation()}</Show>
            </div>
            <Show when={info()?.origin?.word}>
              <div class="translation-word-note">
                <bdi class="translation-word-source">{info()?.origin?.word}</bdi>
                <Show when={lang() === 'en' && info()?.origin?.meaning}>
                  {`, ${info()?.origin?.meaning}`}
                </Show>
              </div>
            </Show>
            <Show when={props.scope && (props.hasPhrase || props.hasSentence)}>
              <fieldset class="translation-scope" aria-label={t('translation.scope')}>
                <For
                  each={scopes.filter(
                    (item) =>
                      item === 'word' || (item === 'phrase' ? props.hasPhrase : props.hasSentence),
                  )}
                >
                  {(scope) => (
                    <button
                      type="button"
                      aria-pressed={props.scope === scope ? 'true' : 'false'}
                      onClick={() => props.onScopeChange?.(scope)}
                    >
                      {t(`translation.${scope}`)}
                    </button>
                  )}
                </For>
              </fieldset>
            </Show>
            <Show when={props.mobile}>
              <div
                style={{
                  'margin-top': '0.4rem',
                  'padding-top': '0.35rem',
                  'border-top': '1px solid #eee',
                  'font-size': '0.7rem',
                  color: '#999',
                  'line-height': 1.35,
                }}
              >
                {t('translation.mobileHint', { max: props.maxWords ?? 20 })}
              </div>
            </Show>
          </>
        }
      >
        {(ent) => (
          <>
            <div style={{ 'font-size': '0.95rem', color: '#222' }}>{ent().name}</div>
            <button
              type="button"
              class="translation-popup-link"
              onClick={() => props.onOpenEntity?.(ent())}
              style={{
                'margin-top': '0.45rem',
                padding: '0.35rem 0',
                'min-height': '44px',
                background: 'none',
                border: 'none',
                'border-top': '1px solid #eee',
                width: '100%',
                'text-align': 'start',
                color: 'var(--accent, #8a2432)',
                'font-size': '0.9rem',
                'font-weight': 600,
                cursor: 'pointer',
              }}
            >
              {t(ent().kind === 'rabbi' ? 'translation.seeProfile' : 'translation.aboutPlace')}
            </button>
          </>
        )}
      </Show>
    </div>
  );
}
