import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(`../src/client/${f}`, import.meta.url), 'utf8');
const keys = (src: string, re: RegExp) => new Set([...src.matchAll(re)].map((m) => m[1]));

describe.each(['fr', 'es', 'ru', 'it'])('%s interface strings', (lang) => {
  it('has a translated string for every English and Hebrew catalog key', () => {
    const catalog = keys(read('i18n.ts'), /^ {2}'([^']+)': \{/gm);
    const translated = keys(read(`i18n-${lang}.ts`), /^ {2}'([^']+)':/gm);
    expect(catalog.size).toBeGreaterThan(1000);
    expect([...catalog].filter((k) => !translated.has(k))).toEqual([]);
    expect([...translated].filter((k) => !catalog.has(k))).toEqual([]);
  });
});
