import { describe, expect, it } from 'vitest';
import { parseYerushalmiHash, yerushalmiHash } from '../src/client/yerushalmiRoute';

describe('Yerushalmi reader links', () => {
  it('opens the beginning and preserves segment links', () => {
    expect(parseYerushalmiHash('#yerushalmi')).toEqual({ chapter: 1, halakhah: 1 });
    const address = { chapter: 1, halakhah: 1, segment: 2 };
    expect(parseYerushalmiHash(yerushalmiHash(address))).toEqual(address);
  });
  it('rejects Bavli pages, unsupported tractates and malformed numbers', () => {
    for (const hash of [
      '#daf',
      '#yerushalmi/Berakhot/2a',
      '#yerushalmi/Peah/1/1',
      '#yerushalmi/Berakhot/0/1',
      '#yerushalmi/Berakhot/1/1/0',
      '#yerushalmi/Berakhot/1/1/2/3',
      '#yerushalmi/Berakhot/9007199254740992/1',
    ]) {
      expect(parseYerushalmiHash(hash)).toBeNull();
    }
  });
});
