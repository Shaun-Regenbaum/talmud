import { describe, expect, it } from 'vitest';
import {
  dafHref,
  legacyPath,
  PAGES,
  pageHref,
  parseDafPath,
  tractateFromSlug,
  tractateToSlug,
} from '../src/lib/routes';

const legacy = (address: string) => legacyPath(new URL(address, 'https://talmud.dev'));

describe('addresses', () => {
  it('writes a daf with underscores for spaces and reads it back', () => {
    expect(dafHref('Berakhot', '2a')).toBe('/daf/Berakhot/2a');
    expect(dafHref('Bava Kamma', '113b')).toBe('/daf/Bava_Kamma/113b');
    expect(dafHref('Jerusalem Talmud Berakhot', '1a')).toBe('/daf/Jerusalem_Talmud_Berakhot/1a');
    expect(dafHref('Megillah')).toBe('/daf/Megillah');
    expect(parseDafPath('/daf/Bava_Kamma/113b')).toEqual({ tractate: 'Bava Kamma', page: '113b' });
    expect(parseDafPath('/daf/Megillah')).toEqual({ tractate: 'Megillah', page: undefined });
    expect(parseDafPath('/sages/abaye')).toBeNull();
    expect(tractateFromSlug(tractateToSlug('Moed Katan'))).toBe('Moed Katan');
  });

  it('encodes each part of a page address', () => {
    expect(pageHref('about')).toBe('/about');
    expect(pageHref('sages', 'abaye', 'with', 'rava')).toBe('/sages/abaye/with/rava');
    expect(pageHref('stories', 'q', 'רבי עקיבא')).toBe(
      `/stories/q/${encodeURIComponent('רבי עקיבא')}`,
    );
  });
});

describe('old addresses', () => {
  it('moves the old daf address to the new one and keeps other options', () => {
    expect(legacy('/?tractate=Berakhot&page=2a')).toBe('/daf/Berakhot/2a');
    expect(legacy('/?tractate=Bava%20Kamma&page=3b&lang=he#daf')).toBe(
      '/daf/Bava_Kamma/3b?lang=he',
    );
    expect(legacy('/?tractate=Megillah')).toBe('/daf/Megillah');
    expect(legacy('/?page=5a')).toBe('/daf/Berakhot/5a');
  });

  it('moves every old # page to its path', () => {
    for (const page of PAGES) expect(legacy(`/#${page}`)).toBe(`/${page}`);
    expect(legacy('/#sages/abaye/with/rava')).toBe('/sages/abaye/with/rava');
    expect(legacy('/#stories/q/%D7%A8%D7%91%D7%90')).toBe('/stories/q/%D7%A8%D7%91%D7%90');
    expect(legacy('/#usage/traffic?x=1')).toBe('/usage/traffic?x=1');
    expect(legacy('/?lang=he#about/sources')).toBe('/about/sources?lang=he');
    // Options that lived inside the old # join the address's own query.
    expect(legacy('/?lang=en#source-person/x?revision=a&otherRevision=none')).toBe(
      '/source-person/x?lang=en&revision=a&otherRevision=none',
    );
  });

  it('follows the old aliases', () => {
    expect(legacy('/#help')).toBe('/tutorial');
    expect(legacy('/#mcp')).toBe('/connect');
    expect(legacy('/#admin-rabbis')).toBe('/sages');
    expect(legacy('/#network/abaye')).toBe('/sages/abaye');
    expect(legacy('/#voices/anything')).toBe('/argument');
    expect(legacy('/#experiment')).toBe('/');
    expect(legacy('/?tractate=Shabbat&page=2a#enrichment')).toBe('/daf/Shabbat/2a');
    expect(legacy('/#daf')).toBe('/');
  });

  it('keeps the daf for the old pages that read it beside the #', () => {
    expect(legacy('/?tractate=Bava%20Kamma&page=2a#argument')).toBe('/argument/Bava_Kamma/2a');
    expect(legacy('/?tractate=Bava%20Metzia#spine')).toBe('/spine/bava_metzia');
    expect(legacy('/?tractate=Shabbat&page=3a&lang=he#align')).toBe(
      '/align?tractate=Shabbat&page=3a&lang=he',
    );
    expect(legacy('/?tractate=Shabbat&page=3a#data')).toBe('/data?tractate=Shabbat&page=3a');
    expect(legacy('/?tractate=Shabbat&page=3a#spine/eruvin')).toBe('/spine/eruvin');
    // The server's 301 moves the query into the path first; the # rides along.
    expect(legacy('/daf/Bava_Kamma/2a?lang=he#argument')).toBe('/argument/Bava_Kamma/2a?lang=he');
    expect(legacy('/daf/Shabbat/3a?lang=he#data')).toBe('/data?tractate=Shabbat&page=3a&lang=he');
  });

  it('reads an old # page that the Daf Yomi redirect carried onto a daf address', () => {
    expect(legacy('/daf/Arakhin/33a#help')).toBe('/tutorial');
    expect(legacy('/daf/Arakhin/33a?lang=he#sages/abaye')).toBe('/sages/abaye?lang=he');
    expect(legacy('/daf/Arakhin/33a#daf')).toBe('/daf/Arakhin/33a');
    expect(legacy('/daf/Arakhin/33a?tractate=Shabbat')).toBeNull();
  });

  it('leaves current addresses and in-page anchors alone', () => {
    expect(legacy('/')).toBeNull();
    expect(legacy('/?lang=he')).toBeNull();
    expect(legacy('/daf/Berakhot/2a')).toBeNull();
    expect(legacy('/sages/abaye')).toBeNull();
    expect(legacy('/about#sources')).toBeNull();
    expect(legacy('/#not-a-page')).toBeNull();
  });
});
