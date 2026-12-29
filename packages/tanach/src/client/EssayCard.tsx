/**
 * Rabbi Jonathan Sacks's essay on the parsha, first in the Dvar Torah pill. It
 * opens with its own first paragraphs and unfolds to the whole essay. The words
 * are his and are shown as printed: no Hebrew is added to them, and they are not
 * shortened or translated. The credit and licence stay with the text.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { sanitizeHtml } from '@corpus/core/text/sanitizeHtml';
import { createResource } from '@corpus/ui/resource';
import { StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, For, Show } from 'solid-js';
import { type Essay, openingCount } from '../lib/essay.ts';
import type { Parsha } from '../lib/parshiyot.ts';
import { sefariaHref } from '../lib/sources.ts';
import { t } from './i18n.ts';
import { PanelAction } from './PanelAction.tsx';

const LICENCE_PAGE = 'https://creativecommons.org/licenses/by-nc/4.0/';

export function EssayCard(props: { parsha: Parsha; lang: ContentLang }): JSX.Element {
  const [open, setOpen] = createSignal(false);
  let card: HTMLElement | undefined;
  createEffect(
    () => props.parsha.section,
    () => {
      setOpen(false);
    },
  );
  const [essay] = createResource(
    () => props.parsha.section,
    async (section) => {
      const res = await fetch(`/api/essay/${encodeURIComponent(section)}`);
      return res.ok ? ((await res.json()) as Essay) : null;
    },
  );
  const fold = () => {
    setOpen(false);
    // Closing from the end of a long essay would leave the reader far below it.
    requestAnimationFrame(() => card?.scrollIntoView({ block: 'start' }));
  };

  return (
    <article class="dvar-card" data-kind="modern" ref={(el) => (card = el)}>
      <p class="dvar-kicker">
        {t('dvarModern', props.lang)} · {t('dvarSacks', props.lang)}
      </p>
      <h4 dir="ltr" lang="en">
        {props.parsha.essay.title}
      </h4>
      <Show when={essay.loading}>
        <StatusMessage>{t('loading', props.lang)}</StatusMessage>
      </Show>
      <Show when={!essay.loading && !essay.error && essay()}>
        {(e) => {
          const shown = () =>
            open() ? e().paragraphs : e().paragraphs.slice(0, openingCount(e().paragraphs));
          return (
            <>
              <div class="essay" dir="ltr" lang="en">
                <For each={shown()}>
                  {(paragraph) => <p class="ui-prose" innerHTML={sanitizeHtml(paragraph)} />}
                </For>
                <Show when={open() && e().notes.length > 0}>
                  <ol class="essay-notes">
                    <For each={e().notes}>{(note) => <li innerHTML={sanitizeHtml(note)} />}</For>
                  </ol>
                </Show>
              </div>
              <Show when={shown().length < e().paragraphs.length || open()}>
                <div class="dvar-actions">
                  <PanelAction expanded={open()} onClick={() => (open() ? fold() : setOpen(true))}>
                    {t(open() ? 'essayLess' : 'essayMore', props.lang)}
                  </PanelAction>
                </div>
              </Show>
            </>
          );
        }}
      </Show>
      <Show when={!essay.loading && (essay.error || !essay())}>
        <p class="ui-prose">{t('dvarSacksNote', props.lang)}</p>
      </Show>
      <p class="essay-credit">
        {t('essayCredit', props.lang)}{' '}
        <a href={LICENCE_PAGE} target="_blank" rel="noreferrer license">
          CC BY-NC
        </a>
        {' · '}
        <a href={sefariaHref(props.parsha.essay.ref)} target="_blank" rel="noreferrer">
          {t('dvarOnSefaria', props.lang)}
        </a>
      </p>
    </article>
  );
}
