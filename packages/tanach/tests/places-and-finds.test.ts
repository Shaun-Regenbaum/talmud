import { describe, expect, it } from 'vitest';
import { archaeologyForChapter } from '../src/lib/archaeology';
import type { LocatedPlace } from '../src/lib/geography';
import {
  findsLinkedToPlace,
  frameToAspect,
  hasLocalAndWidePoints,
  haversineKm,
  inBasemap,
  linkFindsToPlaces,
} from '../src/lib/placesAndFinds';

/** The real mapped places returned by /api/geography/II%20Kings/18. */
const KINGS_18_PLACES: LocatedPlace[] = [
  { en: 'Jerusalem', he: 'יְרוּשָׁלַם', lat: 31.7767, lng: 35.2342, verses: [2, 17, 22, 35] },
  {
    en: 'Assyria',
    he: 'אַשּׁוּר',
    lat: 36.3594,
    lng: 43.1528,
    verses: [7, 11, 13, 14, 16, 17, 19, 23, 25, 28, 31, 33],
  },
  { en: 'Gaza', he: 'עַזָּה', lat: 31.504, lng: 34.4644, verses: [8] },
  { en: 'Samaria', he: 'שֹׁמְרוֹן', lat: 32.2761, lng: 35.195, verses: [9, 10, 34] },
  { en: 'Lachish', he: 'לָכִישׁ', lat: 31.5653, lng: 34.8492, verses: [14, 17] },
  { en: 'Egypt', he: 'מִצְרַיִם', lat: 30.1294, lng: 31.3075, verses: [21, 24] },
  { en: 'Media', he: 'מָדַי', lat: 34.8065, lng: 48.5162, verses: [11] },
];

describe('linking archaeological finds to a chapter’s mapped places', () => {
  it('classifies II Kings 18 finds into on-site, remote (with arc), and unlisted sites', () => {
    const finds = archaeologyForChapter('II Kings', 18);
    expect(finds.length).toBeGreaterThanOrEqual(5);

    const linked = linkFindsToPlaces(finds, KINGS_18_PLACES, 'II Kings', 18);
    const byId = new Map(linked.map((l) => [l.find.id, l]));

    // Found in Nineveh (~850 km away), title names Lachish -> remote link to Lachish (not Assyria).
    const prism = byId.get('sennacherib-prism');
    expect(prism?.relation).toBe('remote');
    expect(prism?.aboutPlace?.en).toBe('Lachish');
    expect(prism?.distanceKm).toBeGreaterThan(750);
    expect(prism?.distanceKm).toBeLessThan(950);

    // Excavated right at Tel Lachish -> on site.
    const ramp = byId.get('tel-lachish-ramp');
    expect(ramp?.relation).toBe('onsite');
    expect(ramp?.aboutPlace?.en).toBe('Lachish');
    expect(ramp?.distanceKm).toBe(0);

    // Excavated at Jerusalem's Ophel -> on site.
    const bulla = byId.get('hezekiah-bulla');
    expect(bulla?.relation).toBe('onsite');
    expect(bulla?.aboutPlace?.en).toBe('Jerusalem');

    // Tel Beersheba altar: Beersheba is not named in II Kings 18 -> unlisted site.
    const altar = byId.get('tel-beersheba-altar');
    expect(altar?.relation).toBe('unlisted');
    expect(altar?.aboutPlace).toBeNull();
  });

  it('finds all archaeological items linked to a specific biblical place', () => {
    const finds = archaeologyForChapter('II Kings', 18);
    const linked = linkFindsToPlaces(finds, KINGS_18_PLACES, 'II Kings', 18);

    const lachishFinds = findsLinkedToPlace(linked, 'Lachish').map((f) => f.find.id);
    expect(lachishFinds).toContain('sennacherib-prism');
    expect(lachishFinds).toContain('tel-lachish-ramp');

    const jerusalemFinds = findsLinkedToPlace(linked, 'Jerusalem').map((f) => f.find.id);
    expect(jerusalemFinds).toContain('hezekiah-bulla');
  });

  it('still returns finds as unlisted when a chapter has no mapped places', () => {
    const finds = archaeologyForChapter('Numbers', 6);
    const linked = linkFindsToPlaces(finds, [], 'Numbers', 6);
    expect(linked.length).toBeGreaterThan(0);
    expect(linked.every((l) => l.relation === 'unlisted' && l.aboutPlace === null)).toBe(true);
  });

  it('computes sensible distances and basemap bounds', () => {
    // Nineveh to Lachish is roughly 850–900 km.
    const d = haversineKm(36.36, 43.15, 31.5653, 34.8492);
    expect(d).toBeGreaterThan(850);
    expect(d).toBeLessThan(950);

    expect(inBasemap(31.7767, 35.2342)).toBe(true);
    expect(inBasemap(25.72, 32.61)).toBe(true);
    expect(inBasemap(29.935, 52.89)).toBe(false);
  });

  it('offers the Land of Israel frame switch only when points span both local and wide areas', () => {
    expect(hasLocalAndWidePoints(KINGS_18_PLACES)).toBe(true);
    // Purely local Judah/Israel sites do not need a second frame button.
    expect(
      hasLocalAndWidePoints([
        { lat: 31.7767, lng: 35.2342 },
        { lat: 31.5653, lng: 34.8492 },
        { lat: 32.2761, lng: 35.195 },
      ]),
    ).toBe(false);
  });
});

describe('one shape for every map frame', () => {
  const drawn = (b: { latMin: number; latMax: number; lonMin: number; lonMax: number }) =>
    ((b.lonMax - b.lonMin) * Math.cos((((b.latMin + b.latMax) / 2) * Math.PI) / 180)) /
    (b.latMax - b.latMin);

  it('widens a tall frame and keeps everything that was inside', () => {
    const judah = { latMin: 30.8, latMax: 32.6, lonMin: 34.6, lonMax: 35.6 };
    const out = frameToAspect(judah, 2);
    expect(drawn(out)).toBeCloseTo(2, 5);
    expect(out.latMin).toBe(judah.latMin);
    expect(out.latMax).toBe(judah.latMax);
    expect(out.lonMin).toBeLessThan(judah.lonMin);
    expect(out.lonMax).toBeGreaterThan(judah.lonMax);
  });

  it('heightens a wide frame the same way', () => {
    const wide = { latMin: 30, latMax: 33, lonMin: 30, lonMax: 48 };
    const out = frameToAspect(wide, 2);
    expect(drawn(out)).toBeCloseTo(2, 2);
    expect(out.lonMin).toBe(wide.lonMin);
    expect(out.latMin).toBeLessThan(wide.latMin);
    expect(out.latMax).toBeGreaterThan(wide.latMax);
  });

  it('leaves an empty or broken frame alone', () => {
    const flat = { latMin: 31, latMax: 31, lonMin: 34, lonMax: 36 };
    expect(frameToAspect(flat, 2)).toBe(flat);
  });
});
