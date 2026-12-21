import { afterEach, describe, expect, it, vi } from 'vitest';

// The server's drawing stays until the reader has drawn its own daf; then the
// reader is shown in its place in one step.
async function page() {
  document.body.innerHTML =
    '<main id="ssr-daf"><div class="daf-root"></div></main><div id="root" class="ssr-hidden"></div>';
  vi.resetModules();
  return import('../../src/client/serverDaf');
}

describe('swapping the server-drawn daf for the reader', () => {
  afterEach(() => vi.useRealTimers());

  it('removes the drawing and shows the reader', async () => {
    const { revealReader, serverDafShowing } = await page();
    expect(serverDafShowing()).toBe(true);
    revealReader();
    expect(document.getElementById('ssr-daf')).toBeNull();
    expect(document.getElementById('root')?.classList.contains('ssr-hidden')).toBe(false);
    expect(serverDafShowing()).toBe(false);
    revealReader();
  });

  it('shows the reader after a while even if it never draws a daf', async () => {
    vi.useFakeTimers();
    const { revealReaderLater, REVEAL_AFTER_MS } = await page();
    revealReaderLater();
    vi.advanceTimersByTime(REVEAL_AFTER_MS - 1);
    expect(document.getElementById('ssr-daf')).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(document.getElementById('ssr-daf')).toBeNull();
  });

  it('does nothing on a page the server did not draw', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    vi.resetModules();
    const { revealReader, serverDafShowing } = await import('../../src/client/serverDaf');
    expect(serverDafShowing()).toBe(false);
    revealReader();
    expect(document.getElementById('root')).not.toBeNull();
  });
});
