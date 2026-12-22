import { describe, expect, it } from 'vitest';
import { localizedGeographyModel, localizeGeography } from '../src/lib/localizedGeography';

const model = {
  trajectories: [
    {
      name: 'Rabbi Yochanan',
      slug: 'rabbi-yochanan-b-napacha',
      stops: [
        { place: 'Tiberias', detail: 'Yeshiva of Tiberias · youth onward' },
        { place: 'Sura', detail: 'ישיבת סורא' },
      ],
    },
  ],
};

describe('the geography piece in French and Spanish', () => {
  it('spells names the language’s way, drops English-only detail and keeps Hebrew', () => {
    const fr = localizedGeographyModel(model, 'fr').trajectories[0];
    expect(fr.name).toBe('Rabbi Yohanan');
    expect(fr.slug).toBe('rabbi-yochanan-b-napacha');
    expect(fr.stops.map((s) => s.detail)).toEqual(['', 'ישיבת סורא']);
    expect(localizedGeographyModel(model, 'es').trajectories[0].name).toBe('Rabí Yochanan');
  });

  it('serves every other piece exactly as saved', () => {
    const pieces = {
      a: { producerId: 'argument', parsed: { title: 'Rashi' } },
      b: { producerId: 'argument.synthesis', parsed: { s: 'Rashi' } },
      c: { producerId: 'geography', parsed: model },
    };
    const out = localizeGeography(pieces, 'fr');
    expect(out.a).toBe(pieces.a);
    expect(out.b).toBe(pieces.b);
    expect(out.c).not.toBe(pieces.c);
  });
});
