import { describe, expect, it } from 'vitest';
import { dafTextApiPath } from '../src/lib/routes';
import { dafPreloadTag, withDafPreload } from '../src/worker/daf-shell';

// A daf page's HTML names that daf's text request so the browser starts it
// early. The browser reuses the early answer only when the address matches
// the reader's own request exactly.
describe('the daf page hint', () => {
  it('names the same request the reader makes', () => {
    expect(dafPreloadTag('/daf/Berakhot/2a')).toBe(
      `<link rel="preload" href="${dafTextApiPath('Berakhot', '2a')}" as="fetch" crossorigin="anonymous">`,
    );
    expect(dafTextApiPath('Berakhot', '2a')).toBe('/api/daf/Berakhot/2a?commentary=defer');
  });

  it('turns underscores back into spaces, then encodes them', () => {
    expect(dafPreloadTag('/daf/Bava_Kamma/2a')).toContain('href="/api/daf/Bava%20Kamma/2a?');
  });

  it('asks for the last page when the address is past the end, as the reader does', () => {
    expect(dafPreloadTag('/daf/Megillah/40b')).toContain('/api/daf/Megillah/32a?');
  });

  it('adds nothing when the address names no page or a strange one', () => {
    expect(dafPreloadTag('/daf/Berakhot')).toBeNull();
    expect(dafPreloadTag('/daf/Berakhot/x"><script>')).toBeNull();
    expect(dafPreloadTag('/sages/abaye')).toBeNull();
  });

  it('goes at the end of <head>', () => {
    const html = '<html><head><title>Talmud</title></head><body></body></html>';
    const out = withDafPreload(html, '/daf/Shabbat/3a');
    expect(out.indexOf('rel="preload"')).toBeLessThan(out.indexOf('</head>'));
    expect(out).toContain('/api/daf/Shabbat/3a?commentary=defer');
    expect(withDafPreload(html, '/about')).toBe(html);
  });
});
