/** This week's haftarah in the Parsha drawer: where to read it, and why it goes
 *  with the parsha. Shows each custom separately when they differ. */

import type { ContentLang } from '@corpus/core/cache/lang';
import { noteAiResponse, noteAiSuccess } from '@corpus/ui/aiStatus';
import { Button } from '@corpus/ui/Button';
import { createResource } from '@corpus/ui/resource';
import { SectionHeading, StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { localizeRef } from '../lib/books.ts';
import { type Haftarah, type ParshaRange, parseParshaRef, parshaQuery } from '../lib/parsha.ts';
import { t } from './i18n.ts';
import { TermedProse } from './TermedProse.tsx';

export interface HaftarahSectionProps {
  haftarot: readonly Haftarah[];
  parshaRef: string;
  location: 'israel' | 'diaspora';
  lang: ContentLang;
  onOpen: (range: ParshaRange) => void;
}

function HaftarahCard(
  props: Omit<HaftarahSectionProps, 'haftarot'> & { haftarah: Haftarah; which: number },
): JSX.Element {
  const [note] = createResource(
    () => ({ which: props.which, ref: props.parshaRef, lang: props.lang }),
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
  const open = (ref: string) => {
    const range = parseParshaRef(ref);
    if (range) props.onOpen(range);
  };
  return (
    <article class="haftarah-card">
      <Show when={props.haftarah.custom}>
        {(custom) => (
          <p class="dvar-kicker">
            {t(custom() === 'ashkenazi' ? 'haftarahAshkenazi' : 'haftarahSephardi', props.lang)}
          </p>
        )}
      </Show>
      <div class="haftarah-refs">
        <For each={props.haftarah.refs}>
          {(ref) => (
            <Button variant="primary" onClick={() => open(ref)}>
              {localizeRef(ref, props.lang)}
            </Button>
          )}
        </For>
      </div>
      <Show when={note.loading}>
        <StatusMessage>{t('haftarahLoading', props.lang)}</StatusMessage>
      </Show>
      {/* The passage is what matters. If the note fails, its buttons still work. */}
      <Show when={!note.loading && !note.error && note()}>
        {(n) => <TermedProse en={n().en} he={n().he} lang={props.lang} />}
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
