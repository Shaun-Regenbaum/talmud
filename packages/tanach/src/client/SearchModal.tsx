import type { ContentLang } from '@corpus/core/cache/lang';
import { BidiText } from '@corpus/ui/BidiText';
import { createResource } from '@corpus/ui/resource';
import { Input, StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { bookTitle } from '../lib/books.ts';
import { instantSuggestions, type JumpSuggestion } from '../lib/search.ts';
import { t } from './i18n.ts';

interface SearchHit {
  book: string;
  chapter: number;
  verse: number;
  ref: string;
  snippet: string;
}

export function SearchModal(props: {
  lang: ContentLang;
  onClose: () => void;
  onJump: (book: string, chapter: number, verse?: number) => void;
}): JSX.Element {
  const [rawQuery, setRawQuery] = createSignal('');
  const [debouncedQuery, setDebouncedQuery] = createSignal('');
  let inputRef: HTMLInputElement | undefined;

  createEffect(rawQuery, (q) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setDebouncedQuery('');
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmed), 280);
    onCleanup(() => clearTimeout(timer));
  });

  const jumps = createMemo(() => instantSuggestions(rawQuery(), props.lang));

  const [textHits] = createResource(
    () => {
      const q = debouncedQuery();
      // Skip server text search if the query is an exact book+chapter ref.
      if (!q || jumps().some((j) => j.kind === 'ref')) return undefined;
      return q;
    },
    async (q) => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) return [] as SearchHit[];
      const data = (await res.json()) as { results?: SearchHit[] };
      return data.results ?? [];
    },
  );

  const choose = (book: string, chapter: number, verse?: number) => {
    props.onJump(book, chapter, verse);
    props.onClose();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      props.onClose();
      return;
    }
    if (e.key === 'Enter') {
      const firstJump = jumps()[0];
      if (firstJump) {
        e.preventDefault();
        choose(firstJump.book, firstJump.chapter, firstJump.verse);
        return;
      }
      const firstHit = textHits()?.[0];
      if (firstHit) {
        e.preventDefault();
        choose(firstHit.book, firstHit.chapter, firstHit.verse);
      }
    }
  };

  queueMicrotask(() => inputRef?.focus());

  const isRtl = () => props.lang === 'he';

  return (
    <div
      class="search-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('searchTitle', props.lang)}
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <div class="search-dialog" dir={isRtl() ? 'rtl' : 'ltr'}>
        <div class="search-bar">
          <Input
            ref={(el) => {
              inputRef = el;
            }}
            type="search"
            class="search-input"
            value={rawQuery()}
            placeholder={t('searchPlaceholder', props.lang)}
            onInput={(e) => setRawQuery(e.currentTarget.value)}
          />
          <button
            type="button"
            class="search-close"
            onClick={props.onClose}
            aria-label={t('close', props.lang)}
          >
            &times;
          </button>
        </div>

        <Show when={!rawQuery().trim()}>
          <p class="search-hint">{t('searchHint', props.lang)}</p>
        </Show>

        <Show when={jumps().length > 0}>
          <div class="search-group">
            <div class="search-group-label">{t('searchJump', props.lang)}</div>
            <ul class="search-list">
              <For each={jumps()}>
                {(item: JumpSuggestion) => (
                  <li>
                    <button
                      type="button"
                      class="search-item"
                      onClick={() => choose(item.book, item.chapter, item.verse)}
                    >
                      <span class="search-item-title">{item.label}</span>
                      <span class="search-item-meta">{item.detail}</span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </div>
        </Show>

        <Show when={debouncedQuery().length >= 2 && !jumps().some((j) => j.kind === 'ref')}>
          <div class="search-group">
            <div class="search-group-label">{t('searchVerses', props.lang)}</div>
            <Show when={textHits.loading}>
              <StatusMessage>{t('searchLoading', props.lang)}</StatusMessage>
            </Show>
            <Show when={!textHits.loading && (textHits()?.length ?? 0) === 0}>
              <p class="search-hint">{t('searchNoResults', props.lang)}</p>
            </Show>
            <Show when={(textHits()?.length ?? 0) > 0}>
              <ul class="search-list">
                <For each={textHits()}>
                  {(hit: SearchHit) => (
                    <li>
                      <button
                        type="button"
                        class="search-item search-verse-item"
                        onClick={() => choose(hit.book, hit.chapter, hit.verse)}
                      >
                        <span class="search-item-title">
                          {bookTitle(hit.book, props.lang)} {hit.chapter}:{hit.verse}
                        </span>
                        <Show when={hit.snippet}>
                          <span class="search-snippet">
                            <BidiText text={hit.snippet} />
                          </span>
                        </Show>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
}
