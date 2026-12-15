import { cleanup, render, waitFor } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/client/i18n';
import { YerushalmiPage } from '../src/client/YerushalmiPage';
import { yerushalmiHtml } from '../src/client/yerushalmiHtml';
import { parseYerushalmiCatalog, parseYerushalmiPage } from '../src/worker/yerushalmi';
import source from './fixtures/yerushalmi/berakhot-1-3.json';
import shape from './fixtures/yerushalmi/shape.json';

// Replay the real source captures used by the endpoint tests; no invented study text.
const catalog = parseYerushalmiCatalog(shape);
const passage = parseYerushalmiPage(source, catalog, { chapter: 1, halakhah: 3 });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Yerushalmi reader', () => {
  it('selects the deep-linked halakhah after the catalog loads', async () => {
    setLang('en');
    window.location.hash = '#yerushalmi/Berakhot/1/3';
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url: string) =>
          new Response(JSON.stringify(url.endsWith('/catalog') ? catalog : passage)),
      ),
    );
    const view = render(() => <YerushalmiPage />);
    await waitFor(() =>
      expect(view.container.querySelectorAll('.yerushalmi-segment').length).toBe(3),
    );
    const chapter = view.getByLabelText('Chapter');
    const halakhah = view.getByLabelText('Halakhah');
    expect(chapter).toBeInstanceOf(HTMLSelectElement);
    expect(halakhah).toBeInstanceOf(HTMLSelectElement);
    if (!(chapter instanceof HTMLSelectElement) || !(halakhah instanceof HTMLSelectElement)) {
      throw new Error('Navigation controls must be select elements');
    }
    expect(chapter.value).toBe('1');
    expect(halakhah.value).toBe('3');
    expect(view.container.querySelector('.footnote')).not.toBeNull();
    for (const link of view.container.querySelectorAll('.yerushalmi-texts a[href]')) {
      expect(link.getAttribute('href')).toMatch(/^https?:\/\//);
    }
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
    expect(view.container.querySelector('.yerushalmi-segment')).toBeNull();
  });

  it('leaves a malformed source link as readable text', () => {
    // Invalid markup is a sanitizer input, not a source-text fixture.
    const element = document.createElement('div');
    element.innerHTML = yerushalmiHtml('<a href="https://[">citation</a>');
    expect(element.textContent).toBe('citation');
    expect(element.querySelector('a')?.hasAttribute('href')).toBe(false);
  });
});
