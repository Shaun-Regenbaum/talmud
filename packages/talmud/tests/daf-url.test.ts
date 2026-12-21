import { describe, expect, it } from 'vitest';
import { dafUrl, sefariaUrl } from '../src/client/sageInteractions';
import { dafHref } from '../src/lib/routes';
import { TRACTATE_END_AMUD } from '../src/lib/sefref/amudim';
import { TRACTATE_OPTIONS } from '../src/lib/sefref/tractates';

describe('dafUrl', () => {
  it.each(TRACTATE_OPTIONS)('links the first and last page of $value internally', ({ value }) => {
    for (const page of ['2a', TRACTATE_END_AMUD[value.toLowerCase()]]) {
      expect(dafUrl(`${value} ${page}:1`)).toBe(dafHref(value, page));
    }
  });

  it('writes a tractate with a space the way the reader reads it', () => {
    expect(dafUrl('Bava Kamma 2a:1')).toBe('/daf/Bava_Kamma/2a');
  });

  it.each([
    ['Megillah 32b:1', 'https://www.sefaria.org/Megillah.32b.1'],
    ['Berakhot 64b:1', 'https://www.sefaria.org/Berakhot.64b.1'],
    ['Shabbat 1a:1', 'https://www.sefaria.org/Shabbat.1a.1'],
    ['Shabbat 158a:1', 'https://www.sefaria.org/Shabbat.158a.1'],
    ['Rashi on Shabbat 2a:1', 'https://www.sefaria.org/Rashi_on_Shabbat.2a.1'],
    ['Tosafot on Shabbat 2a:1', 'https://www.sefaria.org/Tosafot_on_Shabbat.2a.1'],
    ['Tamid 25b:1', 'https://www.sefaria.org/Tamid.25b.1'],
    ['Jerusalem Talmud Berakhot 1:1:2', 'https://www.sefaria.org/Jerusalem_Talmud_Berakhot.1.1.2'],
  ])('leaves %s to the external reference path', (ref, externalUrl) => {
    expect(dafUrl(ref)).toBeNull();
    expect(sefariaUrl(ref)).toBe(externalUrl);
  });
});
