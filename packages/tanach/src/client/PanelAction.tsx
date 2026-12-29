/**
 * An action inside the side panel, as a small text link. The panel is for
 * reading: a filled or boxed button there outweighs the words around it, so
 * nothing in it should be louder than its headings. With `expanded` it opens and
 * closes something, and shows a small arrow that turns.
 */

import type { JSX } from '@solidjs/web';

export interface PanelActionProps {
  onClick: () => void;
  children: JSX.Element;
  /** Set when this opens and closes something. */
  expanded?: boolean;
  /** The full wording, when the words shown are short. */
  label?: string;
}

export function PanelAction(props: PanelActionProps): JSX.Element {
  return (
    <button
      type="button"
      class="panel-action"
      aria-label={props.label}
      title={props.label}
      aria-expanded={props.expanded === undefined ? undefined : props.expanded ? 'true' : 'false'}
      onClick={() => props.onClick()}
    >
      {props.children}
    </button>
  );
}
