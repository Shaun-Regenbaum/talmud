import { describe, expect, it } from 'vitest';
import { yerushalmiReaderUrl } from '../src/client/yerushalmiRoute';

describe('Yerushalmi links open the shared reader', () => {
  const base = 'https://staging.talmud.dev/#yerushalmi';
  it('sends a page link to that page of Jerusalem Talmud Berakhot', () => {
    const url = new URL(yerushalmiReaderUrl('yerushalmi/Berakhot/2b', base));
    expect(url.searchParams.get('tractate')).toBe('Jerusalem Talmud Berakhot');
    expect(url.searchParams.get('page')).toBe('2b');
    expect(url.hash).toBe('');
  });
  it('opens 1a for the bare link and for old chapter or malformed links', () => {
    for (const hash of [
      'yerushalmi',
      '#yerushalmi',
      'yerushalmi/Berakhot/1/1',
      'yerushalmi/Peah/1a',
    ]) {
      expect(new URL(yerushalmiReaderUrl(hash, base)).searchParams.get('page')).toBe('1a');
    }
  });
});
