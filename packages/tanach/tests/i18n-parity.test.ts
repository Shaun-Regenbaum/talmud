import { describe, expect, it } from 'vitest';
import { MESSAGE_KEYS, t } from '../src/client/i18n';
import { ES } from '../src/client/i18n-es';
import { FR } from '../src/client/i18n-fr';
import { BOOKS, bookTitle, localizeRef } from '../src/lib/books';
import { detectBrowserLang } from '../src/lib/browserLang';

describe('Tanach French and Spanish catalog parity', () => {
  it('covers every message key in French and Spanish with non-empty strings', () => {
    for (const key of MESSAGE_KEYS) {
      expect(FR[key], `missing FR key: ${key}`).toBeTruthy();
      expect(ES[key], `missing ES key: ${key}`).toBeTruthy();
      expect(t(key, 'fr')).toBe(FR[key]);
      expect(t(key, 'es')).toBe(ES[key]);
    }
    expect(Object.keys(FR).sort()).toEqual([...MESSAGE_KEYS].sort());
    expect(Object.keys(ES).sort()).toEqual([...MESSAGE_KEYS].sort());
  });

  it('keeps placeholder tokens aligned across languages', () => {
    const tokens = (s: string) => [...s.matchAll(/\{[a-z]+\}/g)].map((m) => m[0]).sort();
    for (const key of MESSAGE_KEYS) {
      const enTokens = tokens(t(key, 'en'));
      expect(tokens(FR[key]), `FR placeholders for ${key}`).toEqual(enTokens);
      expect(tokens(ES[key]), `ES placeholders for ${key}`).toEqual(enTokens);
    }
  });

  it('localizes all 39 Tanach book names and verse references in French and Spanish', () => {
    for (const book of BOOKS) {
      expect(book.fr.trim()).not.toBe('');
      expect(book.es.trim()).not.toBe('');
    }
    expect(bookTitle('Genesis', 'fr')).toBe('Genèse');
    expect(bookTitle('Genesis', 'es')).toBe('Génesis');
    expect(localizeRef('Deuteronomy 14:22-16:17', 'fr')).toBe('Deutéronome 14:22-16:17');
    expect(localizeRef('Deuteronomy 14:22-16:17', 'es')).toBe('Deuteronomio 14:22-16:17');
  });

  it('detects French, Spanish, Hebrew, and English from browser preferences', () => {
    expect(detectBrowserLang(['fr-CA', 'en-US'])).toBe('fr');
    expect(detectBrowserLang(['es-MX', 'en'])).toBe('es');
    expect(detectBrowserLang(['iw'])).toBe('he');
    expect(detectBrowserLang(['de-DE', 'fr-FR'])).toBe('fr');
    expect(detectBrowserLang(['de-DE'])).toBeNull();
  });
});
