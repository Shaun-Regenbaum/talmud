/**
 * The guided tour's first-visit bar and the two things a browser remembers
 * about the tour, shared by both readers.
 *
 * The bar sits in normal flow above the text (it pushes content rather than
 * covering it) and shows until the reader either takes the tour or dismisses
 * the bar. The two flags are distinct on purpose: dismissing the bar must not
 * mark the tour done, so the tour stays reachable from the Help button.
 *
 *  - 'tutorial:completed' is set when the tour ends (finished or left early).
 *  - 'tutorial:banner-dismissed' is set when the bar's × is clicked.
 *
 * Each site keeps its own copy: the flags live in that site's localStorage.
 */

import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import './tourbanner.css';

const COMPLETED_KEY = 'tutorial:completed';
const BANNER_DISMISSED_KEY = 'tutorial:banner-dismissed';

function readFlag(key: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return true;
  }
}

function writeFlag(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    /* private mode — the bar simply re-offers next session */
  }
}

/** True once the tour has been finished or left. */
export function tourCompleted(): boolean {
  return readFlag(COMPLETED_KEY);
}

/** Record that the tour ended. Also suppresses the bar. */
export function markTourCompleted(): void {
  writeFlag(COMPLETED_KEY);
}

/** True once the first-visit bar has been dismissed. */
export function tourBannerDismissed(): boolean {
  return readFlag(BANNER_DISMISSED_KEY);
}

/** Record that the reader dismissed the bar (without taking the tour). */
export function markTourBannerDismissed(): void {
  writeFlag(BANNER_DISMISSED_KEY);
}

export interface TourBannerProps {
  /** The short question, e.g. "New here?". */
  text: string;
  /** The button, e.g. "Take the one-minute tour". */
  action: string;
  /** What a screen reader calls the ×. */
  dismissLabel: string;
  onStart: () => void;
}

export function TourBanner(props: TourBannerProps): JSX.Element {
  const [visible, setVisible] = createSignal(!tourCompleted() && !tourBannerDismissed());

  const dismiss = () => {
    markTourBannerDismissed();
    setVisible(false);
  };

  return (
    <Show when={visible()}>
      <div class="tour-banner">
        <span class="tour-banner-text">{props.text}</span>
        <button type="button" class="ui-button ui-button-primary" onClick={() => props.onStart()}>
          {props.action}
        </button>
        <button
          type="button"
          class="tour-banner-dismiss"
          onClick={dismiss}
          aria-label={props.dismissLabel}
          title={props.dismissLabel}
        >
          ×
        </button>
      </div>
    </Show>
  );
}
