/**
 * Rabbi Jonathan Sacks's essay on the parsha, first in the Dvar Torah list. It
 * opens to the whole essay, which is fetched only when a reader asks for it. The
 * words are his and are shown as printed: no Hebrew is added to them, and they
 * are not shortened or translated. The credit and licence stay with the text.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { sanitizeHtml } from '@corpus/core/text/sanitizeHtml';
import { createResource } from '@corpus/ui/resource';
import { StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Show } from 'solid-js';
import type { Essay } from '../lib/essay.ts';
import type { Parsha } from '../lib/parshiyot.ts';
import { sefariaHref } from '../lib/sources.ts';
import { DvarRow } from './DvarRow.tsx';
import { t } from './i18n.ts';
import { PanelAction } from './PanelAction.tsx';

const LICENCE_PAGE = 'https://creativecommons.org/licenses/by-nc/4.0/';

export function EssayCard(props: { parsha: Parsha; lang: ContentLang }): JSX.Element {
  const [open, setOpen] = createSignal(false);
  // Stays set once opened, so closing and opening again does not fetch twice.
  const [wanted, setWanted] = createSignal(false);
  let card: HTMLElement | undefined;
  const [essay] = createResource(
    () => (wanted() ? props.parsha.section : undefined),
    async (section) => {
      const res = await fetch(`/api/essay/${encodeURIComponent(section)}`);
      return res.ok ? ((await res.json()) as Essay) : null;
    },
  );
  const toggle = () => {
    setWanted(true);
    setOpen((was) => !was);
  };
  const fold = () => {
    setOpen(false);
    // Closing from the end of a long essay would leave the reader far below it.
    requestAnimationFrame(() => card?.scrollIntoView({ block: 'start' }));
  };

  return (
    <DvarRow
      kind="modern"
      from={`${t('dvarModern', props.lang)} · ${t('dvarSacks', props.lang)}`}
      title={props.parsha.essay.title}
      englishTitle
      open={open()}
      onToggle={toggle}
      ref={(el) => (card = el)}
    >
      <Show when={essay.loading}>
        <StatusMessage>{t('loading', props.lang)}</StatusMessage>
      </Show>
      <Show when={!essay.loading && !essay.error && essay()}>
        {(e) => (
          <>
            <div class="essay" dir="ltr" lang="en">
              <For each={e().paragraphs}>
                {(paragraph) => <p class="ui-prose" innerHTML={sanitizeHtml(paragraph)} />}
              </For>
              <Show when={e().notes.length > 0}>
                <ol class="essay-notes">
                  <For each={e().notes}>{(note) => <li innerHTML={sanitizeHtml(note)} />}</For>
                </ol>
              </Show>
            </div>
            <div class="dvar-actions">
              <PanelAction expanded onClick={fold}>
                {t('essayLess', props.lang)}
              </PanelAction>
            </div>
          </>
        )}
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
    </DvarRow>
  );
}
