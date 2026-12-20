import type { Navigator } from '@solidjs/router';

/**
 * Moving to another address from code rather than from a link.
 *
 * Links are plain <a href>, and the router handles their clicks itself. Code
 * that has to move on its own (after a search, from a keyboard shortcut, when
 * the reader turns a page) calls goTo(). The app's root layout hands over the
 * router's navigate function when it starts. Without a router (a component
 * test, say) goTo still changes the address, through the History API.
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

const LAST_DAF_KEY = 'talmud.lastDaf';

/** Note the daf the reader is showing, for readerHref(). */
export function rememberDaf(path: string): void {
  try {
    sessionStorage.setItem(LAST_DAF_KEY, path);
  } catch {
    /* storage blocked: "back to the daf" opens today's daf instead */
  }
}

/**
 * Where "back to the daf" goes from another page: the daf last shown in this
 * tab, or today's daf ("/") when there is none.
 */
export function readerHref(): string {
  try {
    return sessionStorage.getItem(LAST_DAF_KEY) ?? '/';
  } catch {
    return '/';
  }
}
