import type { JSX } from '@solidjs/web';
/**
 * @corpus/ui — Pill.
 *
 * A small rounded chip-button, used for whole-unit affordances (the tanach
 * reader's perek pills: Overview / Geography / Tidbit). Styling lives in
 * components.css (`.ui-pill`), driven by the shared tokens; the app imports
 * @corpus/ui/components.css once.
 */

export interface PillProps {
  /** Selected state (the open pill). */
  active?: boolean;
  onClick?: () => void;
  title?: string;
  /** Optional data-tour marker for the guided tour. */
  tour?: string;
  children: JSX.Element;
}

export function Pill(props: PillProps): JSX.Element {
  return (
    <button
      type="button"
      class={['ui-pill', { active: props.active }]}
      aria-pressed={props.active ? 'true' : 'false'}
      title={props.title}
      data-tour={props.tour}
      onClick={() => props.onClick?.()}
    >
      {props.children}
    </button>
  );
}

/** A centered row of pills, sitting at the top of a unit (chapter / daf). */
export function PillRow(props: { children: JSX.Element }): JSX.Element {
  return <div class="ui-pill-row">{props.children}</div>;
}
