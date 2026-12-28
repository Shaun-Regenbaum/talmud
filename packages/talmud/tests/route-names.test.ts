import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TANACH_OPENAPI } from '../../tanach/src/worker/mcp-openapi';
import { ES } from '../src/client/i18n-es';
import { FR } from '../src/client/i18n-fr';
import { IT } from '../src/client/i18n-it';
import { RU } from '../src/client/i18n-ru';
import { routeNameKey } from '../src/lib/routeNames';
import { TALMUD_OPENAPI } from '../src/worker/mcp-openapi';

const paths = (spec: Record<string, unknown>) => Object.keys(spec.paths as object);
const every = [...paths(TALMUD_OPENAPI), ...paths(TANACH_OPENAPI)];

describe('plain names for API routes', () => {
  it('finds the same name however the route is written', () => {
    expect(routeNameKey('/api/daf/{tractate}/{page}')).toBe('usage.route.dafText');
    expect(routeNameKey('/api/daf/:tractate/:page')).toBe('usage.route.dafText');
    expect(routeNameKey('/api/daf/:t/:p/')).toBe('usage.route.dafText');
    expect(routeNameKey('other')).toBe('usage.route.other');
  });

  it('tells apart routes that share a first part', () => {
    expect(routeNameKey('/api/marks')).toBe('usage.route.noteTypes');
    expect(routeNameKey('/api/marks/:id')).toBe('usage.route.noteTypes');
    expect(routeNameKey('/api/marks/:tractate/:page')).toBe('usage.route.dafNotes');
    expect(routeNameKey('/api/parsha')).toBe('usage.route.parsha');
    expect(routeNameKey('/api/parsha-study')).toBe('usage.route.parshaStudy');
  });

  it('leaves a route it does not know to be shown by its path', () => {
    expect(routeNameKey('/api/brand-new/:id')).toBeUndefined();
    expect(routeNameKey('/api/toString')).toBeUndefined();
  });

  it('names every route either site documents', () => {
    expect(every.filter((path) => !routeNameKey(path))).toEqual([]);
  });

  it('has each name in all six languages', () => {
    const keys = [...new Set([...every, 'other'].map((path) => routeNameKey(path) as string))];
    expect(keys.length).toBeGreaterThan(30);
    const catalog = readFileSync(new URL('../src/client/i18n.ts', import.meta.url), 'utf8');
    for (const key of keys) {
      // English and Hebrew sit together in one entry of the main catalog.
      const entry = catalog.match(
        new RegExp(`'${key}': \\{\\s*en: '[^']+',\\s*he: '[^']+',?\\s*\\}`),
      );
      expect(entry, key).toBeTruthy();
      expect(FR[key], key).toBeTruthy();
      expect(ES[key], key).toBeTruthy();
      expect(RU[key], key).toBeTruthy();
      expect(IT[key], key).toBeTruthy();
    }
  });
});
