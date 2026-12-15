import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sageProfile } from '../src/worker/rabbi-profile';
import { unpackRows } from '../src/worker/sage-index';

const staticRoot = new URL('../static/', import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, staticRoot), 'utf8'));

describe('Assi retained data', () => {
  it('keeps every saved connection at both the old and retained URLs', () => {
    const old = read('sage-interactions/rabbi-assi-2.json');
    const kept = read('sage-interactions/rabbi-assi.json');
    expect(kept).toEqual({ ...old, slug: 'rabbi-assi' });
  });

  it('counts both spellings with distinct pages and tractates from the real index', () => {
    const pages = new Set<string>();
    const tractates = new Set<string>();
    let mentions = 0;
    for (const file of readdirSync(new URL('sage-index/', staticRoot))) {
      if (!file.endsWith('.json')) continue;
      const doc = read(`sage-index/${file}`);
      for (const [page, raw] of Object.entries(doc.amudim)) {
        const rows = unpackRows(raw as Parameters<typeof unpackRows>[0]);
        const hits = rows.filter((r) => r.slug === 'rabbi-assi');
        mentions += hits.length;
        if (hits.length) {
          pages.add(`${file}/${page}`);
          tractates.add(file);
        }
        expect(rows.some((r) => r.slug === 'rabbi-ami-and-rabbi-asi')).toBe(false);
      }
    }
    expect(sageProfile('rabbi-assi')).toMatchObject({
      mentions,
      amudim: pages.size,
      tractates: tractates.size,
    });
    expect(mentions).toBe(299);
    expect(sageProfile('rabbi-assi-2')).toEqual(sageProfile('rabbi-assi'));
    expect(sageProfile('rabbi-ami-and-rabbi-asi')).toBeNull();
  });
});
