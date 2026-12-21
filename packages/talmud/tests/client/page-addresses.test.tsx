import { describe, expect, it } from 'vitest';
import { argumentDaf } from '../../src/client/ArgumentGraphPage';
import { spineAddress } from '../../src/client/SpineCoveragePage';
import { tabFromRest } from '../../src/client/usageTabs';

// `rest` is what the router hands a page: everything after its name, each part
// already decoded (/spine/bava_metzia/flow/overview gives "bava_metzia/flow/overview").
describe('page sub-addresses', () => {
  it('reads the tractate and the overview view from /spine/...', () => {
    expect(spineAddress('bava_metzia')).toEqual({ tractate: 'bava_metzia', overview: false });
    expect(spineAddress('Chullin/flow/overview')).toEqual({ tractate: 'chullin', overview: true });
    expect(spineAddress('Bava Metzia')).toEqual({ tractate: 'bava_metzia', overview: false });
    expect(spineAddress('')).toEqual({ tractate: 'berakhot', overview: false });
    expect(spineAddress(undefined)).toEqual({ tractate: 'berakhot', overview: false });
  });

  it('reads the daf from /argument/<Tractate>/<page>, written like the reader', () => {
    expect(argumentDaf('Bava_Kamma/2b')).toEqual({ tractate: 'Bava Kamma', page: '2b' });
    expect(argumentDaf('Chullin')).toEqual({ tractate: 'Chullin', page: '2a' });
    expect(argumentDaf('')).toEqual({ tractate: 'Berakhot', page: '2a' });
  });

  it('reads the usage tab from /usage/<tab>', () => {
    expect(tabFromRest('cost')).toBe('cost');
    expect(tabFromRest('cost/')).toBe('cost');
    expect(tabFromRest('nope')).toBeUndefined();
    expect(tabFromRest('')).toBeUndefined();
    expect(tabFromRest(undefined)).toBeUndefined();
  });
});
