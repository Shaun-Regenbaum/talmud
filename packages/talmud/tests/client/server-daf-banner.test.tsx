import { afterEach, describe, expect, it } from 'vitest';
import { SERVER_DAF_SCRIPTS } from '../../src/worker/daf-shell';

// The server draws the "New here?" bar above the daf. A reader who has taken
// or dismissed the tour never sees it in the app, so the inline script must
// remove it before the swap, or the daf would jump up when the app takes over.
function run() {
  document.body.innerHTML = '<div id="ssr-daf-banner">New here?</div>';
  new Function(SERVER_DAF_SCRIPTS.banner)();
  return document.getElementById('ssr-daf-banner');
}

describe('the server-drawn tour bar', () => {
  afterEach(() => localStorage.clear());

  it('stays for a first-time reader', () => expect(run()).not.toBeNull());

  it('goes for a reader who finished the tour', () => {
    localStorage.setItem('tutorial:completed', '1');
    expect(run()).toBeNull();
  });

  it('goes for a reader who dismissed the bar', () => {
    localStorage.setItem('tutorial:banner-dismissed', '1');
    expect(run()).toBeNull();
  });
});
