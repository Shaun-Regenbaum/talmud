import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(`../src/client/${f}`, import.meta.url), 'utf8');
const keys = (src: string, re: RegExp) => new Set([...src.matchAll(re)].map((m) => m[1]));

describe('French interface strings', () => {
  it('has a French string for every English and Hebrew catalog key', () => {
    const catalog = keys(read('i18n.ts'), /^ {2}'([^']+)': \{/gm);
    const french = keys(read('i18n-fr.ts'), /^ {2}'([^']+)':/gm);
    expect(catalog.size).toBeGreaterThan(1000);
    expect([...catalog].filter((k) => !french.has(k))).toEqual([]);
    expect([...french].filter((k) => !catalog.has(k))).toEqual([]);
  });
});
