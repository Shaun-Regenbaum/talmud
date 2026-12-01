import { describe, expect, it } from 'vitest';
import { parseDafCostKey, summarizeDafSpend } from '../src/worker/daf-spend';

const k = (page: string, lang: string, c: number, p: string, t = 1000) => ({
  name: `llmcost-daf:v1:Berakhot:${page}:${lang}:abc-${Math.random()}`,
  metadata: { c, p, k: 'enrichment', m: 'x', t, pt: 1, ct: 1 },
});

describe('daf spend', () => {
  it('parses a key', () => {
    expect(parseDafCostKey('llmcost-daf:v1:Berakhot:2a:fr:abc-d')).toEqual({
      page: '2a',
      lang: 'fr',
    });
    expect(parseDafCostKey('llmcost:v1:abc')).toBeNull();
  });

  it('splits spend by page, language and card', () => {
    const r = summarizeDafSpend('Berakhot', [
      k('2a', 'en', 0.1, 'rabbi'),
      k('2a', 'fr', 0.2, 'rabbi'),
      k('2a', 'fr', 0.3, 'argument.synthesis'),
      k('2b', 'fr', 0.4, 'rabbi'),
    ]);
    expect(r.total.calls).toBe(4);
    expect(r.total.usd).toBeCloseTo(1.0);
    expect(r.byLang.fr?.usd).toBeCloseTo(0.9);
    expect(r.byLang.en?.usd).toBeCloseTo(0.1);
    expect(r.pages['2a']?.byProducer['argument.synthesis:fr']?.usd).toBeCloseTo(0.3);
    expect(r.pages['2a']?.byProducer.rabbi?.usd).toBeCloseTo(0.1);
  });

  it('drops calls before since and keys without cost', () => {
    const r = summarizeDafSpend(
      'Berakhot',
      [
        k('2a', 'en', 0.1, 'rabbi', 500),
        k('2a', 'en', 0.2, 'rabbi', 2000),
        { name: 'llmcost-daf:v1:Berakhot:2a:en:x' },
      ],
      { since: 1000 },
    );
    expect(r.total.usd).toBeCloseTo(0.2);
  });
});
