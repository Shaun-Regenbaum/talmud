/**
 * One line in the Dvar Torah list: whose it is, and its title. Choosing it opens
 * the reading underneath, in place, and choosing it again closes it.
 */

import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export interface DvarRowProps {
  /** Which of the three it is: modern, plain or chassidic. */
  kind: string;
  /** "Modern · Rabbi Jonathan Sacks" */
  from: string;
  /** Not known until the dvar has loaded. Until then the row cannot be opened. */
  title?: string;
  /** Set when the title stays in English whatever the reader's language. */
  englishTitle?: boolean;
  open: boolean;
  onToggle: () => void;
  /** What shows in place of the title while it loads, or if it fails. */
  status?: JSX.Element;
  children: JSX.Element;
  ref?: (el: HTMLElement) => void;
}

export function DvarRow(props: DvarRowProps): JSX.Element {
  return (
    <article class="dvar-card" data-kind={props.kind} ref={(el) => props.ref?.(el)}>
      <Show
        when={props.title}
        fallback={
          <>
            <p class="dvar-kicker">{props.from}</p>
            {props.status}
          </>
        }
      >
        {(title) => (
          <>
            <h4>
              <button
                type="button"
                class="dvar-row"
                aria-expanded={props.open ? 'true' : 'false'}
                onClick={() => props.onToggle()}
              >
                <span class="dvar-kicker">{props.from}</span>
                <span class="dvar-title">
                  <bdi lang={props.englishTitle ? 'en' : undefined}>{title()}</bdi>
                </span>
              </button>
            </h4>
            <Show when={props.open}>
              <div class="dvar-body">{props.children}</div>
            </Show>
          </>
        )}
      </Show>
    </article>
  );
}
