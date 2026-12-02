import { describe, expect, it } from 'vitest';
import {
  localizeDafPieces,
  localizedGeographyModel,
  normalizeFrenchString as n,
  normalizeFrench,
} from '../src/lib/frenchStyle';

describe('French style: one spelling per name', () => {
  it('fixes the drift seen on real dafim', () => {
    expect(n('Rabbi Meir et Rabbi Yochanan')).toBe('Rabbi Méïr et Rabbi Yohanan');
    expect(n('Yoḥanan, Yochanan, Yohanan')).toBe('Yohanan, Yohanan, Yohanan');
    expect(n('Shmuel dit selon Rashi et les Tosafot')).toBe(
      'Shmouel dit selon Rachi et les Tossafot',
    );
    expect(n('Reish Lakish et Pappa et Yosef')).toBe('Resh Lakish et Papa et Yossef');
    expect(n('la Gemara et la Mishna, Shabbat, une baraita')).toBe(
      'la Guemara et la Michna, Chabbat, une baraïta',
    );
  });
  it('does not touch longer words', () => {
    expect(n('Meiri et Yehudit')).toBe('Meiri et Yehudit');
    expect(n('Rashba')).toBe('Rashba');
  });
  it('is idempotent', () => {
    const s = 'Rabbi Meir (רבי מאיר) dans le Talmud, Rashi';
    expect(n(n(s))).toBe(n(s));
  });
});

describe('French style: Guemara, not Talmud', () => {
  it('replaces the page text but keeps the whole-work names', () => {
    expect(n('dans le Talmud')).toBe('dans la Guemara');
    expect(n('Le Talmud demande')).toBe('La Guemara demande');
    expect(n('le Talmud Bavli')).toBe('le Talmud Bavli');
    expect(n('du Talmud de Jérusalem')).toBe('du Talmud de Jérusalem');
  });
});

describe('French style: Hebrew first, no doubled names', () => {
  it('moves the Hebrew in front', () => {
    expect(n('Rabbi Yohanan (רבי יוחנן) dit')).toBe('רבי יוחנן (Rabbi Yohanan) dit');
    expect(n('au nom de Rabbi Yossi (רבי יוסי)')).toBe('au nom de רבי יוסי (Rabbi Yossi)');
    expect(n('Rav Yossef bar Hiyya (רב יוסף בר חייא)')).toBe(
      'רב יוסף בר חייא (Rav Yossef bar Hiyya)',
    );
  });
  it('leaves Hebrew-first alone', () => {
    expect(n('רבי יוחנן (Rabbi Yohanan) dit')).toBe('רבי יוחנן (Rabbi Yohanan) dit');
  });
  it('collapses a doubled name', () => {
    expect(n('Rabbi Yohanan (Rabbi Yohanan)')).toBe('Rabbi Yohanan');
    expect(n('Rabbi Éliézer (Rabbi Eliezer)')).toBe('Rabbi Éliézer');
  });
});

describe('normalizeFrench keeps data fields', () => {
  it('skips ids, refs, slugs and source text', () => {
    const out = normalizeFrench({
      id: 'Rashi-1',
      slug: 'rabbi-meir',
      ref: 'Rashi on Berakhot 2a',
      text: 'Rashi',
      summary: 'Rashi dit',
    });
    expect(out).toEqual({
      id: 'Rashi-1',
      slug: 'rabbi-meir',
      ref: 'Rashi on Berakhot 2a',
      text: 'Rashi',
      summary: 'Rachi dit',
    });
  });
});

describe('localizeDafPieces', () => {
  it('leaves marks alone (the reader keys cards off their fields)', () => {
    const mark = { producerId: 'argument', kind: 'mark', parsed: { title: 'Rashi' } };
    const enr = { producerId: 'argument.synthesis', kind: 'enrichment', parsed: { s: 'Rashi' } };
    const out = localizeDafPieces({ a: mark, b: enr }, 'fr');
    expect(out.a.parsed).toEqual({ title: 'Rashi' });
    expect(out.b.parsed).toEqual({ s: 'Rachi' });
  });
  it('drops English geography detail, keeps Hebrew, respells names', () => {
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
    const es = localizedGeographyModel(model, 'es');
    expect(es.trajectories[0].name).toBe(model.trajectories[0].name);
    expect(es.trajectories[0].stops[0].detail).toBe('');
    const out = localizedGeographyModel(model, 'fr');
    expect(out.trajectories[0].name).toBe('Rabbi Yohanan');
    expect(out.trajectories[0].slug).toBe('rabbi-yochanan-b-napacha');
    expect(out.trajectories[0].stops[0].detail).toBe('');
    expect(out.trajectories[0].stops[1].detail).toBe('ישיבת סורא');
  });
});

describe('normalizeFrench can protect keys', () => {
  it('leaves a protected key alone and fixes the rest', () => {
    const out = normalizeFrench(
      { name: 'Rabbi Meir', title: 'Rabbi Meir et Rashi' },
      { protectKeys: ['name'] },
    );
    expect(out).toEqual({ name: 'Rabbi Meir', title: 'Rabbi Méïr et Rachi' });
  });
});
