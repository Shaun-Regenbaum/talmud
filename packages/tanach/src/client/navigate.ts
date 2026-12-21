import type { Navigator } from '@solidjs/router';

/**
 * Moving to another address from code rather than from a link.
 *
 * Links are plain <a href>, and the router handles their clicks itself. Code
 * that has to move on its own (the reader turning to another chapter, a
 * page writing its options into the address) calls goTo(). The app's root
 * layout hands over the router's navigate function when it starts. Without a
 * router (a component test, say) goTo still changes the address, through the
 * History API.
 */
let navigate: Navigator | undefined;

export function setNavigator(next: Navigator | undefined): void {
  navigate = next;
}

export function goTo(to: string, options: { replace?: boolean; scroll?: boolean } = {}): void {
  if (navigate) {
    navigate(to, options);
    return;
  }
  if (options.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
}
