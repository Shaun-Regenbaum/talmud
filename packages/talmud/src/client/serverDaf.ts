/**
 * When the server sent the daf already drawn (src/worker/daf-shell.ts), that
 * drawing stays on screen while the reader starts in a hidden #root. Once the
 * reader has drawn its own daf, revealReader swaps them in one step: the
 * drawing is removed and the reader shown in its place, with the daf in the
 * same spot. Taps work from then on.
 *
 * The reader is also shown if it moves off the daf before drawing one, and
 * after REVEAL_AFTER_MS at the latest, so a slow or failed daf load never
 * leaves it hidden.
 */
export const REVEAL_AFTER_MS = 10_000;

let drawn: HTMLElement | null =
  typeof document !== 'undefined' ? document.getElementById('ssr-daf') : null;

/** Whether the server's drawing is still standing in for the reader. */
export function serverDafShowing(): boolean {
  return drawn !== null;
}

/** Shows the reader and removes the server's drawing. Safe to call more than once. */
export function revealReader(): void {
  if (!drawn) return;
  drawn.remove();
  drawn = null;
  document.getElementById('root')?.classList.remove('ssr-hidden');
}

/** Shows the reader after REVEAL_AFTER_MS even if it never drew a daf. */
export function revealReaderLater(ms = REVEAL_AFTER_MS): void {
  if (drawn) setTimeout(revealReader, ms);
}
