/** This week's haftarah in the Parsha drawer: where to read it, and why it goes
 *  with the parsha. Shows each custom separately when they differ. */

import type { ContentLang } from '@corpus/core/cache/lang';
import { aiStatus, noteAiResponse, noteAiSuccess } from '@corpus/ui/aiStatus';
import { createResource } from '@corpus/ui/resource';
import { SectionHeading, StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Show } from 'solid-js';
import { localizeRef } from '../lib/books.ts';
import { type Haftarah, type ParshaRange, parseParshaRef, parshaQuery } from '../lib/parsha.ts';
import { t } from './i18n.ts';
import { PanelAction } from './PanelAction.tsx';
import { TermedProse } from './TermedProse.tsx';

export interface HaftarahSectionProps {
  haftarot: readonly Haftarah[];
  parshaRef: string;
  location: 'israel' | 'diaspora';
  lang: ContentLang;
  onOpen: (range: ParshaRange) => void;
}

/** "Isaiah 29:22-23" to "29:22–23", for a second passage from the same book. */
const versesOnly = (ref: string): string => ref.replace(/^.* (?=\d)/, '').replace(/-/g, '–');
const sameBook = (a: string, b: string): boolean =>
  parseParshaRef(a)?.book === parseParshaRef(b)?.book;

function HaftarahCard(
  props: Omit<HaftarahSectionProps, 'haftarot'> & { haftarah: Haftarah; which: number },
): JSX.Element {
  const [open, setOpen] = createSignal(false);
  // Asked for only when the reader opens it.
  const [note, { refetch }] = createResource(
    () => (open() ? { which: props.which, ref: props.parshaRef, lang: props.lang } : null),
    async ({ which, ref, lang }) => {
      const qs = lang !== 'en' && lang !== 'he' ? `&lang=${lang}` : '';
      const res = await fetch(`/api/haftarah/${which}?${parshaQuery(props.location, ref)}${qs}`);
      if (res.ok) {
        noteAiSuccess();
        return (await res.json()) as { en: string; he: string };
      }
      noteAiResponse(await res.json().catch(() => null));
      return null;
    },
  );
  const read = (ref: string) => {
    const range = parseParshaRef(ref);
    if (range) props.onOpen(range);
  };
  return (
    <article class="haftarah-card">
      <div class="haftarah-row">
        <Show when={props.haftarah.custom}>
          {(custom) => (
            <span class="haftarah-custom">
              {t(custom() === 'ashkenazi' ? 'haftarahAshkenazi' : 'haftarahSephardi', props.lang)}
            </span>
          )}
        </Show>
        <span class="haftarah-refs">
          <For each={props.haftarah.refs}>
            {(ref, i) => (
              <PanelAction label={localizeRef(ref, props.lang)} onClick={() => read(ref)}>
                {i() > 0 && sameBook(ref, props.haftarah.refs[i() - 1])
                  ? versesOnly(ref)
                  : localizeRef(ref, props.lang).replace(/-/g, '–')}
              </PanelAction>
            )}
          </For>
        </span>
        <PanelAction
          expanded={open()}
          label={t('haftarahWhy', props.lang)}
          onClick={() => setOpen((shown) => !shown)}
        >
          {t('haftarahWhyShort', props.lang)}
        </PanelAction>
      </div>
      <Show when={open()}>
        <Show when={note.loading}>
          <StatusMessage>{t('haftarahLoading', props.lang)}</StatusMessage>
        </Show>
        <Show when={!note.loading && (note.error || note() === null)}>
          <StatusMessage
            tone="error"
            onRetry={() => void refetch()}
            retryLabel={t('retry', props.lang)}
          >
            {t(aiStatus() ? 'aiPausedShort' : 'unavailable', props.lang)}
          </StatusMessage>
        </Show>
        <Show when={!note.loading && !note.error && note()}>
          {(n) => <TermedProse en={n().en} he={n().he} lang={props.lang} />}
        </Show>
      </Show>
    </article>
  );
}

export function HaftarahSection(props: HaftarahSectionProps): JSX.Element {
  return (
    <Show when={props.haftarot.length > 0}>
      <section class="parsha-section">
        <SectionHeading title={t('haftarah', props.lang)} />
        <For each={props.haftarot}>
          {(haftarah, which) => (
            <HaftarahCard
              haftarah={haftarah}
              which={which()}
              parshaRef={props.parshaRef}
              location={props.location}
              lang={props.lang}
              onOpen={props.onOpen}
            />
          )}
        </For>
      </section>
    </Show>
  );
}
