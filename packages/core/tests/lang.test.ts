import { describe, expect, it } from 'vitest';
import {
  FRENCH_OUTPUT_DIRECTIVE,
  HEBREW_OUTPUT_DIRECTIVE,
  ITALIAN_OUTPUT_DIRECTIVE,
  langDirective,
  langKeySeg,
  langOfKeySeg,
  parseLang,
  RUSSIAN_OUTPUT_DIRECTIVE,
  SPANISH_OUTPUT_DIRECTIVE,
} from '../src/cache/lang';

describe('content language', () => {
  it('reads a language, treating anything unknown as English', () => {
    expect(parseLang('he')).toBe('he');
    expect(parseLang('es')).toBe('es');
    expect(parseLang('fr')).toBe('fr');
    expect(parseLang('ru')).toBe('ru');
    expect(parseLang('it')).toBe('it');
    expect(parseLang('en')).toBe('en');
    expect(parseLang('de')).toBe('en');
    expect(parseLang(undefined)).toBe('en');
    expect(parseLang(null)).toBe('en');
  });

  it('gives English no key suffix, so English keys never change', () => {
    expect(langKeySeg('en')).toBe('');
    expect(langKeySeg('he')).toBe(':he');
    expect(langKeySeg('es')).toBe(':es');
    expect(langKeySeg('fr')).toBe(':fr');
    expect(langKeySeg('ru')).toBe(':ru');
    expect(langKeySeg('it')).toBe(':it');
  });

  it('reads the language back out of a key segment', () => {
    expect(langOfKeySeg('es')).toBe('es');
    expect(langOfKeySeg('fr')).toBe('fr');
    expect(langOfKeySeg('ru')).toBe('ru');
    expect(langOfKeySeg('it')).toBe('it');
    expect(langOfKeySeg('he')).toBe('he');
    expect(langOfKeySeg('abaye')).toBe('en');
    expect(langOfKeySeg(undefined)).toBe('en');
  });

  it('adds a directive only where the prompt cannot already speak the language', () => {
    expect(langDirective('es', true)).toBe(SPANISH_OUTPUT_DIRECTIVE);
    expect(langDirective('es', false)).toBe(SPANISH_OUTPUT_DIRECTIVE);
    expect(langDirective('ru', true)).toBe(RUSSIAN_OUTPUT_DIRECTIVE);
    expect(langDirective('ru', false)).toBe(RUSSIAN_OUTPUT_DIRECTIVE);
    expect(langDirective('it', true)).toBe(ITALIAN_OUTPUT_DIRECTIVE);
    expect(langDirective('it', false)).toBe(ITALIAN_OUTPUT_DIRECTIVE);
    expect(langDirective('en', false)).toBe('');
    expect(langDirective('fr', false)).toBe(FRENCH_OUTPUT_DIRECTIVE);
    expect(langDirective('fr', true)).toBe(FRENCH_OUTPUT_DIRECTIVE);
    expect(langDirective('he', false)).toBe(HEBREW_OUTPUT_DIRECTIVE);
    expect(langDirective('he', true)).toBe('');
  });

  it('tells the model to leave keys, enum values and source quotes alone', () => {
    for (const d of [
      FRENCH_OUTPUT_DIRECTIVE,
      HEBREW_OUTPUT_DIRECTIVE,
      SPANISH_OUTPUT_DIRECTIVE,
      RUSSIAN_OUTPUT_DIRECTIVE,
      ITALIAN_OUTPUT_DIRECTIVE,
    ]) {
      expect(d).toContain('JSON keys');
      expect(d).toContain('enum');
    }
  });
});
