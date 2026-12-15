import { cleanup, render, waitFor } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/client/i18n';
import { YerushalmiPage } from '../src/client/YerushalmiPage';
import { prepareYerushalmiColumn } from '../src/client/yerushalmiDafText';
import { yerushalmiHtml } from '../src/client/yerushalmiHtml';
import { parseVilnaCatalog } from '../src/worker/yerushalmi-daf';
import source from './fixtures/yerushalmi/berakhot-1-3.json';
import index from './fixtures/yerushalmi-daf/index.json';

vi.hoisted(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve() },
  });
});

// Source fixtures are real Sefaria captures. Layout is verified in a real browser.
const catalog = parseVilnaCatalog(index);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Yerushalmi daf reader', () => {
  it('keeps the printed-page dropdown on a direct link after the catalog arrives', async () => {
    setLang('en');
    window.location.hash = '#yerushalmi/Berakhot/1b';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/catalog')
          ? new Response(JSON.stringify(catalog))
          : new Response(null, { status: 503 }),
      ),
    );
    const view = render(() => <YerushalmiPage />);
    await waitFor(() => expect(view.getByRole('button', { name: 'Try again' })).toBeTruthy());
    const select = view.getByLabelText('Daf');
    if (!(select instanceof HTMLSelectElement)) throw new Error('Daf control must be a select');
    expect(select.value).toBe('1b');
  });
  it('keeps retry available when the catalog request fails', async () => {
    setLang('en');
    window.location.hash = '#yerushalmi';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 503 })),
    );
    const view = render(() => <YerushalmiPage />);
    await waitFor(() => expect(view.getByRole('button', { name: 'Try again' })).toBeTruthy());
    expect(view.container.querySelector('.daf-root')).toBeNull();
  });
  it('keeps native source identity and continuous word indices in every column', () => {
    const refs = source.he.map((_, i) => `Jerusalem Talmud Berakhot 1:3:${i + 1}`);
    const html = prepareYerushalmiColumn(source.he.map((he, i) => ({ ref: refs[i], he })));
    const root = document.createElement('div');
    root.innerHTML = html;
    const words = Array.from(root.querySelectorAll<HTMLElement>('.daf-word'));
    expect(words.length).toBeGreaterThan(30);
    expect(words.map((word) => Number(word.dataset.wordIndex))).toEqual(words.map((_, i) => i));
    expect(new Set(words.map((word) => word.dataset.sourceRef))).toEqual(new Set(refs));
    expect(words.every((word) => word.tabIndex === 0)).toBe(true);
  });
  it('leaves malformed source links readable without navigating', () => {
    const element = document.createElement('div');
    element.innerHTML = yerushalmiHtml('<a href="https://[">citation</a>');
    expect(element.textContent).toBe('citation');
    expect(element.querySelector('a')?.hasAttribute('href')).toBe(false);
  });
});
