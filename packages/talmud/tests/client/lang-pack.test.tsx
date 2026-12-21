import { flush } from 'solid-js';
import { afterEach, describe, expect, it } from 'vitest';
import { loadLangPack, setLang, t } from '../../src/client/i18n';

// French and Spanish interface text is its own file, fetched only when a
// reader picks the language. Until it arrives the page shows English.
describe('the French and Spanish text files', () => {
  afterEach(() => {
    setLang('en');
    flush();
  });

  it('shows the language once its file has loaded', async () => {
    await loadLangPack('fr');
    setLang('fr');
    flush();
    expect(t('yerushalmi.bavli')).toBe('Retour au Bavli');
  });

  it('loads each file once, and English and Hebrew need none', async () => {
    const first = loadLangPack('es');
    expect(loadLangPack('es')).toBe(first);
    await first;
    await expect(loadLangPack('en')).resolves.toBeUndefined();
    await expect(loadLangPack('he')).resolves.toBeUndefined();
  });
});
