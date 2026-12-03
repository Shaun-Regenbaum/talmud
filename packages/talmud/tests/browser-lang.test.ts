import { describe, expect, it } from 'vitest';
import { detectBrowserLang } from '../src/lib/browserLang';

describe('detectBrowserLang', () => {
  it('follows the first language the site has', () => {
    expect(detectBrowserLang(['es-MX', 'en-US'])).toBe('es');
    expect(detectBrowserLang(['de', 'es-ES'])).toBe('es');
    expect(detectBrowserLang(['fr-CA', 'en'])).toBe('fr');
    expect(detectBrowserLang(['he-IL', 'en-US'])).toBe('he');
    expect(detectBrowserLang(['iw'])).toBe('he');
  });
  it('keeps English when the browser prefers it first', () => {
    expect(detectBrowserLang(['en-US', 'fr'])).toBe('en');
  });
  it('skips languages the site does not have, and gives null for none', () => {
    expect(detectBrowserLang(['de', 'fr'])).toBe('fr');
    expect(detectBrowserLang(['de', 'ja'])).toBeNull();
    expect(detectBrowserLang([])).toBeNull();
    expect(detectBrowserLang(undefined)).toBeNull();
  });
});
