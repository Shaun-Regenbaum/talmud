import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  chapterLinkAddress,
  chapterLinkUrl,
  yerushalmiReaderUrl,
} from '../src/client/yerushalmiRoute';
import { parseDafPath } from '../src/lib/routes';
import { parseVilnaCatalog } from '../src/worker/yerushalmi-daf';

// Unmodified Sefaria capture of the Vilna page index (see yerushalmi-daf.test.ts).
const catalog = parseVilnaCatalog(
  JSON.parse(
    readFileSync(new URL('./fixtures/yerushalmi-daf/index.json', import.meta.url), 'utf8'),
  ),
);
const base = 'https://staging.talmud.dev/#yerushalmi';
const pageOf = (url: string) => parseDafPath(new URL(url).pathname)?.page;

describe('Yerushalmi links open the shared reader', () => {
  it('sends a page link to that page of Jerusalem Talmud Berakhot', () => {
    const url = new URL(yerushalmiReaderUrl('yerushalmi/Berakhot/2b', base));
    expect(url.pathname).toBe('/daf/Jerusalem_Talmud_Berakhot/2b');
    expect(parseDafPath(url.pathname)?.tractate).toBe('Jerusalem Talmud Berakhot');
    expect(url.hash).toBe('');
  });

  it('opens 1a for the bare link and for malformed links', () => {
    for (const hash of [
      'yerushalmi',
      '#yerushalmi',
      'yerushalmi/Peah/1a',
      'yerushalmi/Berakhot/0a',
    ]) {
      expect(pageOf(yerushalmiReaderUrl(hash, base))).toBe('1a');
    }
  });

  it('sends an old chapter link to the Vilna page that prints it', async () => {
    expect(chapterLinkAddress('yerushalmi/Berakhot/1/1/8')).toEqual({
      chapter: 1,
      halakhah: 1,
      segment: 8,
    });
    expect(chapterLinkAddress('yerushalmi/Berakhot/2b')).toBeNull();
    expect(pageOf(await chapterLinkUrl('yerushalmi/Berakhot/1/1', async () => catalog, base))).toBe(
      '1a',
    );
    const later = pageOf(
      await chapterLinkUrl('yerushalmi/Berakhot/2/1', async () => catalog, base),
    );
    expect(later).not.toBe('1a');
    expect(later).toMatch(/^\d+[ab]$/);
  });

  it('falls back to 1a when the page index cannot be read', async () => {
    const failing = async () => {
      throw new Error('offline');
    };
    expect(pageOf(await chapterLinkUrl('yerushalmi/Berakhot/2/1', failing, base))).toBe('1a');
  });
});
