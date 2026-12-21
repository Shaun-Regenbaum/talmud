/**
 * Each deploy replaces the app's code files. A tab opened before a deploy
 * still asks for the old files the first time it opens a page it has not
 * shown yet, and those files are gone. Vite reports that as a
 * `vite:preloadError` event. This loads the new version once: the link the
 * reader just clicked, since the router changes the address only after the
 * new page has loaded, or else the page they are on.
 *
 * A second failure within a minute is left to show as an error, so a real
 * outage cannot turn into a reload loop. Without session storage that time
 * cannot be recorded, so it does nothing then.
 */
const KEY = 'corpus:stale-build-reload';
const WINDOW_MS = 60_000;
const CLICK_MS = 10_000;

export function reloadOnStaleBuild(win: Window = window): void {
  let clicked: { href: string; at: number } | undefined;
  win.document.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element | null)?.closest?.(
        'a[href]',
      ) as HTMLAnchorElement | null;
      if (link && new URL(link.href, win.location.href).origin === win.location.origin)
        clicked = { href: link.href, at: Date.now() };
    },
    true,
  );
  win.addEventListener('vite:preloadError', (event) => {
    try {
      const last = Number(win.sessionStorage.getItem(KEY)) || 0;
      if (Date.now() - last < WINDOW_MS) return;
      win.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    event.preventDefault();
    if (clicked && Date.now() - clicked.at < CLICK_MS) win.location.assign(clicked.href);
    else win.location.reload();
  });
}
