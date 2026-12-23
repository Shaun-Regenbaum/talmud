/**
 * @corpus/ui — SegmentedSwitch.
 *
 * A row of two or three choices where exactly one is on, such as which site a
 * page reports on. It shares LangToggle's look (`.ui-segmented` sits beside
 * `.ui-lang-toggle` in components.css). The app passes the group's name and
 * each option's label, already translated.
 */

import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

export interface SegmentedSwitchProps<T extends string> {
  /** Accessible name for the group, e.g. "Site". */
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  class?: string;
}

export function SegmentedSwitch<T extends string>(props: SegmentedSwitchProps<T>): JSX.Element {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset brings UA margin/min-inline-size that changes the segmented layout; div+role="group" carries the same semantics
    <div
      class={props.class ? `ui-segmented ${props.class}` : 'ui-segmented'}
      role="group"
      aria-label={props.label}
    >
      <For each={props.options}>
        {(option) => (
          <button
            type="button"
            class={{ active: props.value === option.value }}
            aria-pressed={props.value === option.value ? 'true' : 'false'}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  );
}
