/**
 * @corpus/ui — LangToggle.
 *
 * The EN / עב (and optionally FR) segmented switch in app chrome. Chrome (--font-ui). Styling:
 * `.ui-lang-toggle` in components.css.
 */

import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

type ToggleLang = 'en' | 'he' | 'fr' | 'es';

export interface LangToggleProps<L extends ToggleLang = 'en' | 'he'> {
  lang: L;
  /** Which buttons to show, in order. Defaults to EN + עב. */
  languages?: readonly L[];
  'data-tour'?: string;
  onChange: (lang: L) => void;
}

const LABELS: Record<ToggleLang, string> = { en: 'EN', he: 'עב', fr: 'FR', es: 'ES' };

export function LangToggle<L extends ToggleLang = 'en' | 'he'>(
  props: LangToggleProps<L>,
): JSX.Element {
  const languages = (): readonly L[] => props.languages ?? (['en', 'he'] as L[]);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset brings UA margin/min-inline-size that changes the segmented layout; div+role="group" carries the same semantics
    <div
      class="ui-lang-toggle"
      role="group"
      aria-label={{ en: 'Language', he: 'שפה', fr: 'Langue', es: 'Idioma' }[props.lang]}
      dir="ltr"
      data-tour={props['data-tour']}
    >
      <For each={languages()}>
        {(l) => (
          <button
            type="button"
            class={{ active: props.lang === l }}
            aria-pressed={props.lang === l ? 'true' : 'false'}
            onClick={() => props.onChange(l)}
          >
            {LABELS[l]}
          </button>
        )}
      </For>
    </div>
  );
}
