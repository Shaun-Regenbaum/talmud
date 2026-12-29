/**
 * Tanach word, clause, and verse translation popup.
 *
 * Shows a single word's contextual meaning, highlighted shoresh letters,
 * prefix/root/suffix morpheme chips, dictionary base form, and plain-language
 * grammar — or a multi-word phrase, half-verse, or full verse translation with
 * an interactive word-by-word breakdown where tapping any word drills into its
 * shoresh breakdown.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { aiStatus, noteAiResponse, noteAiSuccess } from '@corpus/ui/aiStatus';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import type { SourceKind } from '../lib/sources.ts';
import {
  markRootLetters,
  type PhraseBreakdown,
  plainWord,
  type SingleWordBreakdown,
  type TanachBreakdown,
  type WordOrigin,
  wordBreakdownEligible,
} from '../lib/wordBreakdown.ts';
import { type MessageKey, t } from './i18n.ts';
import { VerseSourceButtons } from './VerseSourceButtons.tsx';

export type BreakdownScope = 'word' | 'clause' | 'verse';

export interface AnchorRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

export interface TranslationPopupProps {
  /** Initial word or dragged selection. */
  he: string;
  /** Surrounding verse text for disambiguation. */
  ctx: string;
  /** Optional Masoretic half-verse (etnachta clause) containing the tapped word. */
  clause?: string | null;
  /** Optional full verse containing the word or selection. */
  verse?: string | null;
  /** Sefaria verse translation in the active language, when available. */
  sefariaVerseText?: string | null;
  /** Sefaria edition title for `sefariaVerseText`. */
  sefariaVerseVersion?: string | null;
  /** The reader tapped a whole verse, so there is no word to look up first. */
  wholeVerse?: boolean;
  /** True when the page already shows this verse's translation beside it, so
   *  the box need not repeat it under a word. */
  verseOnPage?: boolean;
  /** The kinds of source this verse has, offered as buttons at the bottom. */
  sourceKinds?: readonly SourceKind[];
  onOpenSource?: (kind: SourceKind) => void;
  book: string;
  chapter: number;
  verseNum?: number;
  lang: ContentLang;
  anchor: AnchorRect;
  onClose: () => void;
  onOutcome?: (outcome: 'loading' | 'ready' | 'failed') => void;
}

const ORIGIN_KEY: Record<WordOrigin, MessageKey> = {
  egyptian: 'xlateFromEgyptian',
  persian: 'xlateFromPersian',
  akkadian: 'xlateFromAkkadian',
  sumerian: 'xlateFromSumerian',
  greek: 'xlateFromGreek',
  latin: 'xlateFromLatin',
  arabic: 'xlateFromArabic',
};

// Bounded client cache so toggling Word <-> Half-verse <-> Verse or drilling
// into a word from a verse breakdown is instant.
const MAX_CACHE = 256;
const breakdownCache = new Map<string, TanachBreakdown>();
function cacheGet(key: string): TanachBreakdown | undefined {
  const hit = breakdownCache.get(key);
  if (hit !== undefined) {
    breakdownCache.delete(key);
    breakdownCache.set(key, hit);
  }
  return hit;
}
function cacheSet(key: string, value: TanachBreakdown): void {
  if (breakdownCache.size >= MAX_CACHE) {
    const oldest = breakdownCache.keys().next().value;
    if (oldest !== undefined) breakdownCache.delete(oldest);
  }
  breakdownCache.set(key, value);
}

const GAP = 8;
const MARGIN = 10;

export function TranslationPopup(props: TranslationPopupProps): JSX.Element {
  const [scope, setScope] = createSignal<BreakdownScope>('word');
  const [drillWord, setDrillWord] = createSignal<string | null>(null);
  const [wordsExpanded, setWordsExpanded] = createSignal(false);
  const [data, setData] = createSignal<TanachBreakdown | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  let popupRef: HTMLDivElement | undefined;

  // Reset scope and drill-down whenever the reader taps or selects something new.
  createEffect(
    () => [props.he, props.verseNum, props.book, props.chapter] as const,
    () => {
      setScope('word');
      setDrillWord(null);
      setWordsExpanded(false);
    },
  );

  const isSelectionSingleWord = createMemo(() => wordBreakdownEligible(props.he));

  const activeQuery = createMemo(() => {
    const drilled = drillWord();
    if (drilled) return drilled;
    if (scope() === 'clause' && props.clause) return props.clause;
    if (scope() === 'verse' && props.verse) return props.verse;
    return props.he;
  });

  // The whole verse's translation is already in hand. Show it at once, and ask
  // for the word-by-word list only when the reader wants it.
  const savedVerse = createMemo(() =>
    (scope() === 'verse' || props.wholeVerse) && !drillWord()
      ? (props.sefariaVerseText ?? null)
      : null,
  );
  // While a word is being looked up, its verse is something to read right away.
  const verseUnderWord = createMemo(() =>
    scope() === 'word' && !drillWord() && !props.verseOnPage && !props.wholeVerse
      ? (props.sefariaVerseText ?? null)
      : null,
  );

  const requestUrl = createMemo(() => {
    if (savedVerse() && !wordsExpanded()) return null;
    const qs = new URLSearchParams({
      q: activeQuery(),
      lang: props.lang,
    });
    if (props.ctx) qs.set('ctx', props.ctx);
    if (props.book) qs.set('book', props.book);
    if (props.chapter) qs.set('chapter', String(props.chapter));
    if (props.verseNum) qs.set('verse', String(props.verseNum));
    return `/api/translate-detail?${qs.toString()}`;
  });

  createEffect(requestUrl, (url) => {
    setError(null);
    if (url === null) {
      setData(null);
      setLoading(false);
      props.onOutcome?.('ready');
      return;
    }
    const cached = cacheGet(url);
    if (cached) {
      setData(cached);
      setLoading(false);
      props.onOutcome?.('ready');
      return;
    }

    setData(null);
    setLoading(true);
    props.onOutcome?.('loading');
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal });
        const body = (await res.json().catch(() => null)) as {
          breakdown?: TanachBreakdown;
          error?: string;
        } | null;
        if (controller.signal.aborted) return;
        if (res.ok && body?.breakdown) {
          noteAiSuccess();
          cacheSet(url, body.breakdown);
          setData(body.breakdown);
          props.onOutcome?.('ready');
        } else {
          noteAiResponse(body);
          setError(aiStatus() ? t('aiPaused', props.lang) : t('xlateUnavailable', props.lang));
          props.onOutcome?.('failed');
        }
      } catch {
        if (controller.signal.aborted) return;
        setError(t('xlateUnavailable', props.lang));
        props.onOutcome?.('failed');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  });

  // Measure popup size so we never clip past the viewport edges.
  const [size, setSize] = createSignal({ width: 320, height: 150 });
  onSettled(() => {
    if (!popupRef || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      if (popupRef) setSize({ width: popupRef.offsetWidth, height: popupRef.offsetHeight });
    };
    const obs = new ResizeObserver(measure);
    obs.observe(popupRef);
    measure();
    return () => obs.disconnect();
  });

  const style = createMemo<JSX.CSSProperties>(() => {
    const a = props.anchor;
    const { width, height } = size();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

    const spaceBelow = vh - a.bottom - GAP - MARGIN;
    const spaceAbove = a.top - GAP - MARGIN;
    const placeAbove = spaceBelow < height && spaceAbove > spaceBelow;
    const rawTop = placeAbove ? a.top - GAP - height : a.bottom + GAP;
    const top = Math.max(MARGIN, Math.min(rawTop, vh - height - MARGIN));

    const centerX = (a.left + a.right) / 2;
    const half = width / 2;
    const left =
      width + 2 * MARGIN >= vw
        ? vw / 2
        : Math.min(Math.max(centerX, half + MARGIN), vw - half - MARGIN);

    return {
      left: `${left}px`,
      top: `${top}px`,
    };
  });

  const wordData = createMemo<SingleWordBreakdown | null>(() => {
    const d = data();
    return d?.kind === 'word' ? d : null;
  });

  const phraseData = createMemo<PhraseBreakdown | null>(() => {
    const d = data();
    return d?.kind === 'phrase' ? d : null;
  });

  const showLemma = createMemo(() => {
    const w = wordData();
    if (!w?.lemma) return false;
    return plainWord(w.lemma) !== plainWord(activeQuery());
  });

  const availableScopes = createMemo<BreakdownScope[]>(() => {
    const out: BreakdownScope[] = ['word'];
    const basePlain = plainWord(props.he);
    if (props.clause && plainWord(props.clause) !== basePlain) out.push('clause');
    if (props.verse && plainWord(props.verse) !== basePlain) out.push('verse');
    return out;
  });

  const rtl = () => props.lang === 'he';

  return (
    <div
      ref={popupRef}
      class="xlate-pop"
      dir={rtl() ? 'rtl' : 'ltr'}
      lang={props.lang}
      style={style()}
    >
      <div class="xlate-head">
        <Show when={drillWord()}>
          <button
            type="button"
            class="xlate-back"
            onClick={() => setDrillWord(null)}
            aria-label={t('xlateBackToPhrase', props.lang)}
          >
            {rtl() ? '›' : '‹'}
          </button>
        </Show>
        <div
          class={['xlate-word', { 'xlate-word-long': !wordBreakdownEligible(activeQuery()) }]}
          dir="rtl"
          lang="he"
        >
          <Show when={wordData()} fallback={activeQuery()}>
            {(w) => (
              <For each={markRootLetters(activeQuery(), w().root)}>
                {(run) => <span class={run.root ? 'xlate-root-ch' : undefined}>{run.text}</span>}
              </For>
            )}
          </Show>
        </div>
        <Show when={wordData()}>
          {(w) => (
            <div class="xlate-badges">
              <Show when={w().root}>
                {(root) => (
                  <span class="xlate-root-badge">
                    <span class="xlate-root-label">{t('xlateRoot', props.lang)}</span>{' '}
                    <bdi lang="he" class="xlate-root-letters">
                      {root()}
                    </bdi>
                  </span>
                )}
              </Show>
              <Show when={w().language === 'aramaic'}>
                <span class="xlate-meta-tag">{t('lensTagAramaic', props.lang)}</span>
              </Show>
              <Show when={w().origin}>
                {(orig) => (
                  <span class="xlate-meta-tag">{t(ORIGIN_KEY[orig().language], props.lang)}</span>
                )}
              </Show>
            </div>
          )}
        </Show>
        <button
          type="button"
          class="xlate-close"
          onClick={props.onClose}
          aria-label={t('close', props.lang)}
        >
          ×
        </button>
      </div>

      <div class="xlate-body">
        <Show when={savedVerse()}>
          {(text) => (
            <>
              <Show when={!props.verseOnPage}>
                <div class="xlate-gloss xlate-gloss-phrase">{text()}</div>
                <Show when={props.sefariaVerseVersion}>
                  <div class="xlate-source-note">{props.sefariaVerseVersion}</div>
                </Show>
              </Show>
              <button
                type="button"
                class="xlate-words-toggle"
                aria-expanded={wordsExpanded() ? 'true' : 'false'}
                onClick={() => setWordsExpanded((v) => !v)}
              >
                {t(wordsExpanded() ? 'xlateHideWords' : 'xlateShowWords', props.lang)}
              </button>
            </>
          )}
        </Show>
        <Show when={loading()}>
          <div class="xlate-gloss xlate-muted">{t('xlateLoading', props.lang)}</div>
        </Show>
        <Show when={!loading() && error()}>
          <div class="xlate-gloss xlate-error">{error()}</div>
        </Show>

        {/* Single-word breakdown */}
        <Show when={!loading() && !error() && wordData()}>
          {(w) => (
            <>
              <div class="xlate-gloss">{w().translation}</div>

              <Show when={w().parts.length > 0}>
                <section class="xlate-parts" dir="rtl" aria-label={t('xlateParts', props.lang)}>
                  <For each={w().parts}>
                    {(part, i) => (
                      <>
                        <Show when={i() > 0}>
                          <span class="xlate-part-plus" aria-hidden="true">
                            +
                          </span>
                        </Show>
                        <span class={['xlate-part', { 'xlate-part-root': part.role === 'root' }]}>
                          <span class="xlate-part-he" lang="he">
                            {part.he}
                          </span>
                          <span class="xlate-part-gloss" dir={rtl() ? 'rtl' : 'ltr'}>
                            {part.gloss}
                          </span>
                        </span>
                      </>
                    )}
                  </For>
                </section>
              </Show>

              <Show
                when={
                  (w().root && w().rootMeaning) || showLemma() || w().grammar || w().origin?.word
                }
              >
                <dl class="xlate-facts">
                  <Show when={w().root && w().rootMeaning}>
                    <div>
                      <dt>{t('xlateRoot', props.lang)}</dt>
                      <dd>
                        <bdi lang="he" class="xlate-fact-root">
                          {w().root}
                        </bdi>
                        {' — '}
                        {w().rootMeaning}
                      </dd>
                    </div>
                  </Show>
                  <Show when={showLemma()}>
                    <div>
                      <dt>{t('xlateBaseForm', props.lang)}</dt>
                      <dd>
                        <bdi lang="he" class="xlate-fact-he">
                          {w().lemma}
                        </bdi>
                      </dd>
                    </div>
                  </Show>
                  <Show when={w().grammar}>
                    <div>
                      <dt>{t('xlateGrammar', props.lang)}</dt>
                      <dd>{w().grammar}</dd>
                    </div>
                  </Show>
                  <Show when={w().origin?.word}>
                    <div>
                      <dt>{t('xlateOrigin', props.lang)}</dt>
                      <dd>
                        <bdi class="xlate-fact-origin">{w().origin?.word}</bdi>
                        <Show when={w().origin?.meaning}>{` — ${w().origin?.meaning}`}</Show>
                      </dd>
                    </div>
                  </Show>
                </dl>
              </Show>
            </>
          )}
        </Show>

        {/* Multi-word / clause / verse breakdown */}
        <Show when={!loading() && !error() && phraseData()}>
          {(p) => {
            // The verse's own button (above) opens and closes its list.
            const collapsible = () => !savedVerse() && p().words.length > 6;
            const showList = () => !collapsible() || wordsExpanded();
            return (
              <>
                <Show when={!savedVerse()}>
                  <div class="xlate-gloss xlate-gloss-phrase">{p().translation}</div>
                </Show>
                <Show when={p().words.length > 0}>
                  <Show when={collapsible()}>
                    <button
                      type="button"
                      class="xlate-words-toggle"
                      aria-expanded={wordsExpanded() ? 'true' : 'false'}
                      onClick={() => setWordsExpanded((v) => !v)}
                    >
                      {wordsExpanded()
                        ? t('xlateHideWords', props.lang)
                        : t('xlateWordByWord', props.lang).replace('{n}', String(p().words.length))}
                    </button>
                  </Show>
                  <Show when={showList()}>
                    <div class="xlate-words-list">
                      <For each={p().words}>
                        {(item) => {
                          const clickable = () => wordBreakdownEligible(item.he);
                          return (
                            <button
                              type="button"
                              class="xlate-word-row"
                              disabled={!clickable()}
                              onClick={() => {
                                if (clickable()) setDrillWord(item.he);
                              }}
                            >
                              <span class="xlate-row-he" dir="rtl" lang="he">
                                <For each={markRootLetters(item.he, item.root)}>
                                  {(run) => (
                                    <span class={run.root ? 'xlate-root-ch' : undefined}>
                                      {run.text}
                                    </span>
                                  )}
                                </For>
                              </span>
                              <Show when={item.root}>
                                <span class="xlate-row-root" dir="rtl" lang="he">
                                  {item.root}
                                </span>
                              </Show>
                              <span class="xlate-row-gloss">{item.gloss}</span>
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </Show>
              </>
            );
          }}
        </Show>
      </div>

      <Show when={verseUnderWord()}>
        {(text) => (
          <p class="xlate-verse-line">
            <span>{t('xlateScopeVerse', props.lang)}</span> {text()}
          </p>
        )}
      </Show>

      {/* Scope switcher: Word / Half-verse / Verse */}
      <Show when={!drillWord() && availableScopes().length > 1}>
        <fieldset class="xlate-scopes" aria-label={t('xlateScopeLabel', props.lang)}>
          <For each={availableScopes()}>
            {(item) => (
              <button
                type="button"
                class={{ active: scope() === item }}
                aria-pressed={scope() === item ? 'true' : 'false'}
                onClick={() => {
                  setWordsExpanded(false);
                  setScope(item);
                }}
              >
                {t(
                  item === 'word'
                    ? isSelectionSingleWord()
                      ? 'xlateScopeWord'
                      : 'xlateScopeSelection'
                    : item === 'clause'
                      ? 'xlateScopeClause'
                      : 'xlateScopeVerse',
                  props.lang,
                )}
              </button>
            )}
          </For>
        </fieldset>
      </Show>

      <Show when={props.verseNum && props.onOpenSource && props.sourceKinds?.length}>
        <VerseSourceButtons
          kinds={props.sourceKinds ?? []}
          lang={props.lang}
          onOpen={(kind) => props.onOpenSource?.(kind)}
        />
      </Show>
    </div>
  );
}
