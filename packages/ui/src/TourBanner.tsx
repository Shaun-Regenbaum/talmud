/**
 * The guided tour's first-visit bar and the two things a browser remembers
 * about the tour, shared by both readers.
 *
 * The offer is one small line of text above the reader: a question, a plain
 * link and an ×. It is meant to be easy to ignore: no box, no filled button,
 * nothing that pops up or covers the text. It sits in normal flow and shows
 * until the reader either takes the tour or dismisses it. The two flags are
 * distinct on purpose: dismissing the line must not mark the tour done, so
 * the tour stays reachable from the Help link.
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
  /** The link, e.g. "Take the one-minute tour". */
  action: string;
  /** What a screen reader calls the ×. */
  dismissLabel: string;
  /** The tour's address. A plain link, which the app's router follows. */
  href: string;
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
        <a class="tour-banner-action" href={props.href}>
          {props.action}
        </a>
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
