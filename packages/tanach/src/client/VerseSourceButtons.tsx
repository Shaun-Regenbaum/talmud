/**
 * "Commentary · In the Talmud · Midrash" for one verse, as plain buttons.
 *
 * A wide screen marks its best verses with icons in the margin. A phone has no
 * margin, so there the only way in was to know that the tiny verse number can
 * be tapped. These buttons sit in the box that opens when a word is tapped,
 * which is what readers already do.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import type { SourceKind } from '../lib/sources.ts';
import { t } from './i18n.ts';

export interface VerseSourceButtonsProps {
  /** The kinds this verse has. */
  kinds: readonly SourceKind[];
  lang: ContentLang;
  onOpen: (kind: SourceKind) => void;
}

export function VerseSourceButtons(props: VerseSourceButtonsProps): JSX.Element {
  return (
    <fieldset class="verse-sources" aria-label={t('sourceTabs', props.lang)}>
      <For each={props.kinds}>
        {(kind) => (
          <button type="button" data-kind={kind} onClick={() => props.onOpen(kind)}>
            {t(kind, props.lang)}
          </button>
        )}
      </For>
    </fieldset>
  );
}
