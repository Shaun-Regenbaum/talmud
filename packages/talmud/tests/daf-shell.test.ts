import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DAF_SHAPE_VERSION, DAF_SHAPE_WIDTH, type SavedDafShape } from '../src/lib/daf-shape';
import { dafTextApiPath } from '../src/lib/routes';
import {
  allowServerDafScripts,
  dafLayoutFor,
  dafPreloadTag,
  LAYOUT_CREDIT_HEIGHT,
  SERVER_DAF_SCRIPTS,
  savedShapeFor,
  serverDafScriptHashes,
  usableShape,
  withDafPreload,
  withServerDaf,
} from '../src/worker/daf-shell';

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

const saved = (over: Partial<SavedDafShape> = {}): SavedDafShape => ({
  version: DAF_SHAPE_VERSION,
  tractate: 'Shabbat',
  page: '3a',
  width: DAF_SHAPE_WIDTH,
  fingerprint: 'abc',
  measuredAt: '2026-12-21T00:00:00Z',
  shape: {
    texts: { main: '<span class="daf-word">אמר</span>', inner: 'רש"י', outer: 'תוס׳' },
    spacers: {
      start: 60,
      inner: 300,
      outer: 300,
      end: 0,
      innerEnd: 0,
      outerEnd: 0,
      layoutCase: 'stairs',
      exception: 0,
    },
    totalHeight: 900,
  },
  ...over,
});

const kv = (value: unknown) => ({ get: async () => value }) as unknown as KVNamespace;

// With SERVER_DAF on and a saved shape, the daf page arrives already drawn.
describe('the server-drawn daf', () => {
  const shell = '<html><head></head><body><div id="root"></div></body></html>';

  it('draws the daf before #root and hides #root until the reader takes over', () => {
    const out = withServerDaf(shell, saved());
    expect(out.indexOf('id="ssr-daf"')).toBeLessThan(out.indexOf('id="root"'));
    expect(out).toContain('<div id="root" class="ssr-hidden"></div>');
    expect(out).toContain('class="daf-root"');
    expect(out).toContain('<span class="daf-word">אמר</span>');
    expect(out).toContain('--ssr-daf-h:900px');
    expect(out).toContain(`<script>${SERVER_DAF_SCRIPTS.scale}</script>`);
  });

  it('draws the first-visit tour bar above the daf, with the script that hides it from returning readers', () => {
    const out = withServerDaf(shell, saved());
    const bar = out.indexOf('id="ssr-daf-banner"');
    expect(bar).toBeGreaterThan(0);
    expect(bar).toBeLessThan(out.indexOf('class="daf-surface"'));
    expect(out).toContain('New here?');
    // A real link, so it opens the tour even before the app's code has loaded.
    expect(out).toContain(
      '<a class="tour-banner-action" href="/tutorial">Take the one-minute tour</a>',
    );
    expect(out.indexOf(`<script>${SERVER_DAF_SCRIPTS.banner}</script>`)).toBeGreaterThan(bar);
    expect(withServerDaf(shell, saved(), 'he')).toContain('חדשים כאן?');
  });

  it('escapes the page name it shows', () => {
    const out = withServerDaf(shell, saved({ tractate: '<b>x</b>' }));
    expect(out).toContain('&lt;b&gt;x&lt;/b&gt; 3a');
  });

  it('only draws a shape of this version and width, for the same page', () => {
    expect(usableShape(saved(), 'Shabbat', '3a')).not.toBeNull();
    expect(usableShape(saved({ version: DAF_SHAPE_VERSION + 1 }), 'Shabbat', '3a')).toBeNull();
    expect(usableShape(saved({ width: 400 }), 'Shabbat', '3a')).toBeNull();
    expect(usableShape(saved(), 'Shabbat', '3b')).toBeNull();
    expect(usableShape(null, 'Shabbat', '3a')).toBeNull();
    expect(usableShape({ ...saved(), shape: { totalHeight: 1 } }, 'Shabbat', '3a')).toBeNull();
  });

  it('reads the saved shape only when SERVER_DAF is on, for an in-range page', async () => {
    const value = saved();
    expect(await savedShapeFor({ SERVER_DAF: '1', CACHE: kv(value) }, '/daf/Shabbat/3a')).toEqual(
      value,
    );
    expect(await savedShapeFor({ CACHE: kv(value) }, '/daf/Shabbat/3a')).toBeNull();
    expect(await savedShapeFor({ SERVER_DAF: '1', CACHE: kv(value) }, '/daf/Shabbat')).toBeNull();
    // Past the end: the reader shows the last page, so nothing is drawn.
    expect(
      await savedShapeFor({ SERVER_DAF: '1', CACHE: kv(value) }, '/daf/Megillah/40b'),
    ).toBeNull();
    const broken = {
      get: async () => {
        throw new Error('KV down');
      },
    } as unknown as KVNamespace;
    expect(await savedShapeFor({ SERVER_DAF: '1', CACHE: broken }, '/daf/Shabbat/3a')).toBeNull();
  });

  it('lets the page policy run its two inline scripts, by hash', async () => {
    const hashes = await serverDafScriptHashes();
    const expected = Object.values(SERVER_DAF_SCRIPTS).map(
      (script) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
    );
    expect(hashes).toEqual(expected);
    const hash = hashes.join(' ');
    const headers = new Headers({
      'Content-Security-Policy-Report-Only':
        "default-src 'self'; script-src 'self' https://x; style-src 'self'",
    });
    allowServerDafScripts(headers, hashes);
    expect(headers.get('content-security-policy-report-only')).toBe(
      `default-src 'self'; script-src 'self' https://x ${hash}; style-src 'self'`,
    );
  });
});

// A page fitted to the printed Vilna page is drawn from its print plan, with
// the credit TorahLM's terms ask for, and the reader can fetch the plan.
describe('a page laid out from the print', () => {
  const shell = '<html><head></head><body><div id="root"></div></body></html>';
  const spacers = { ...saved().shape.spacers, mainStart: 70, mainInner: 290, mainOuter: 290 };
  const printed: NonNullable<SavedDafShape['printed']> = {
    width: DAF_SHAPE_WIDTH,
    options: {
      mainWidth: 0.475,
      halfway: 0.48,
      padding: { vertical: 0, horizontal: 18.3 },
      fontSize: { main: 13.5, side: 8.75 },
      lineHeight: { main: 14.203125, side: 12.578125 },
    },
    spacers,
    totalHeight: 775,
    columns: { main: { words: 1, breaks: [] } },
    credit: { name: 'TorahApp', link: 'https://torahapp.org/share/book/Shabbat/r/3a' },
  };
  const fromPrint = saved({ printed, shape: { ...saved().shape, spacers, totalHeight: 775 } });

  it("draws with the plan's type and credits TorahApp under the daf", () => {
    const out = withServerDaf(shell, fromPrint);
    expect(out).toContain('class="daf-root daf-printed"');
    expect(out).toContain('--daf-font-size-main: 13.5px');
    expect(out).toContain('--daf-font-size-side: 8.75px');
    expect(out).toContain(
      'Line layout: <a class="daf-credit-link" href="https://torahapp.org/share/book/Shabbat/r/3a" target="_blank" rel="noopener">Made by TorahApp</a>',
    );
    // The frame leaves room for the credit line, so nothing jumps when the reader takes over.
    expect(out).toContain(`--ssr-daf-h:${775 + LAYOUT_CREDIT_HEIGHT}px`);
    expect(withServerDaf(shell, fromPrint, 'he')).toContain('עימוד השורות:');
  });

  it('has no credit when the page was measured', () => {
    expect(withServerDaf(shell, saved())).not.toContain('daf-credit');
  });

  it('gives the reader the plan and the text it was fitted to', async () => {
    expect(await dafLayoutFor({ CACHE: kv(fromPrint) }, 'Shabbat', '3a')).toEqual({
      tractate: 'Shabbat',
      page: '3a',
      fingerprint: 'abc',
      printed,
    });
  });

  it('has nothing for a measured page, another page, or a bad address', async () => {
    expect(await dafLayoutFor({ CACHE: kv(saved()) }, 'Shabbat', '3a')).toBeNull();
    expect(await dafLayoutFor({ CACHE: kv(fromPrint) }, 'Shabbat', '4a')).toBeNull();
    expect(await dafLayoutFor({ CACHE: kv(fromPrint) }, 'Shabbat', 'x')).toBeNull();
    expect(await dafLayoutFor({}, 'Shabbat', '3a')).toBeNull();
  });
});
