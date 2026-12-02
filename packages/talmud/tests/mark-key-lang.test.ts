import { describe, expect, it } from 'vitest';
import { CODE_MARKS } from '../src/worker/code-marks';
import { markKeyLang } from '../src/worker/index';

describe('markKeyLang', () => {
  it('keeps a computed mark on the English key in every language', () => {
    const computed = CODE_MARKS.filter(
      (d) => (d.extractor as { kind?: string }).kind === 'computed',
    );
    expect(computed.length).toBeGreaterThan(0);
    for (const def of computed) {
      for (const lang of ['en', 'he', 'fr', 'es'] as const) {
        expect(markKeyLang(def, lang), `${def.id} ${lang}`).toBe('en');
      }
    }
  });

  it('keys a model-written mark by the requested language', () => {
    const llm = CODE_MARKS.filter((d) => (d.extractor as { kind?: string }).kind === 'llm');
    expect(llm.length).toBeGreaterThan(0);
    for (const def of llm) {
      expect(markKeyLang(def, 'fr')).toBe('fr');
      expect(markKeyLang(def, 'he')).toBe('he');
      expect(markKeyLang(def, 'en')).toBe('en');
    }
  });
});
