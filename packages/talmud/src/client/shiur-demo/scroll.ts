export interface RevealState {
  revealedPage: string | null;
}
export function shouldReveal(
  state: RevealState,
  page: string | undefined,
  hasHighlight: boolean,
  following: boolean,
  started: boolean,
): boolean {
  return Boolean(page && hasHighlight && following && started && state.revealedPage !== page);
}
export function visibleTargetTop(
  viewportHeight: number,
  headerBottom: number,
  playerTop: number,
): number {
  const top = Math.max(16, headerBottom + 20);
  const bottom = Math.max(top + 60, Math.min(viewportHeight, playerTop) - 20);
  return top + Math.min(100, (bottom - top) / 3);
}
