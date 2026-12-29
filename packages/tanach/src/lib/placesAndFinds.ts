/**
 * Spatial linking between a chapter's biblical places (from `/api/geography`)
 * and its curated archaeological finds (from `archaeology.ts`).
 *
 * Kept pure so every rule is unit-tested:
 *   - Great-circle distance (`haversineKm`) between where an artifact was dug
 *     up and the biblical place it mentions or depicts.
 *   - Deterministic classification of each find into three map relationships:
 *       onsite   — excavated at or within 25 km of a place named in the chapter
 *       remote   — excavated elsewhere (> 25 km away) and directly tied to a
 *                  place named in the chapter (drawn with a dashed link arc)
 *       unlisted — excavated at a site not named in the chapter (drawn as a
 *                  hollow diamond marker so readers see where it was found)
 *   - Smart map framing (`computeMapFrames`): offers a `Land of Israel` local
 *     view alongside `Full map` whenever points span both distant empires
 *     (Assyria, Babylonia, Egypt) and a local cluster in Israel/Judah.
 */

import type { GeoBBox } from '@corpus/ui/GeoMap';
import type { ArchaeologyFind } from './archaeology.ts';
import { archaeologyVersesFor } from './archaeology.ts';
import type { LocatedPlace } from './geography.ts';

/** Natural Earth basemap coverage in `@corpus/ui/geo/basemap.ts`. */
export const BASEMAP_BOUNDS: GeoBBox = {
  lonMin: 27,
  lonMax: 50.5,
  latMin: 25,
  latMax: 39.8,
};

/** Tight framing for the Land of Israel (Judah, Samaria, Shephelah, Galilee). */
export const ISRAEL_FOCUS_BBOX: GeoBBox = {
  lonMin: 33.85,
  lonMax: 36.25,
  latMin: 30.85,
  latMax: 33.4,
};

/** Distance threshold (km) within which a find counts as excavated on site. */
export const ONSITE_KM = 25;

/** Broad empires / regions whose single gazetteer centroid shouldn't swallow a
 *  more specific city target (e.g. a prism found in Nineveh talking about
 *  Jerusalem or Lachish should link to Jerusalem/Lachish, not "Assyria"). */
const BROAD_REGIONS = new Set([
  'assyria',
  'babylon',
  'babylonia',
  'chaldea',
  'egypt',
  'persia',
  'media',
  'syria',
  'aram',
  'canaan',
  'philistia',
  'moab',
  'edom',
  'ammon',
  'midian',
  'arabia',
  'greece',
  'elam',
  'mesopotamia',
  'aram-naharaim',
  'paddan-aram',
  'shinar',
  'judea',
  'galilee',
  'bashan',
  'gilead',
  'negeb',
  'shephelah',
]);

export type FindPlaceRelation = 'onsite' | 'remote' | 'unlisted';

export interface LinkedFind {
  find: ArchaeologyFind;
  relation: FindPlaceRelation;
  /** The mapped place in this chapter that the find sits at or talks about. */
  aboutPlace: LocatedPlace | null;
  /** Rounded great-circle distance in km (0 when on site or unlisted). */
  distanceKm: number;
  /** Verses in this chapter linked to this find. */
  verses: number[];
  /** Whether the find's excavation coordinates fall inside the SVG basemap. */
  mappable: boolean;
}

export function inBasemap(lat: number, lng: number): boolean {
  return (
    lat >= BASEMAP_BOUNDS.latMin &&
    lat <= BASEMAP_BOUNDS.latMax &&
    lng >= BASEMAP_BOUNDS.lonMin &&
    lng <= BASEMAP_BOUNDS.lonMax
  );
}

/** Great-circle distance in kilometres between two WGS-84 coordinates. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentionsPlace(haystack: string, placeName: string): boolean {
  const clean = placeName.trim();
  if (clean.length < 2) return false;
  return new RegExp(`\\b${escapeRegExp(clean)}\\b`, 'i').test(haystack);
}

function isBroadRegion(name: string): boolean {
  return BROAD_REGIONS.has(name.trim().toLowerCase());
}

function sharedVerseCount(a: readonly number[], b: readonly number[]): number {
  if (!a.length || !b.length) return 0;
  const set = new Set(a);
  let n = 0;
  for (const v of b) if (set.has(v)) n++;
  return n;
}

/**
 * Link each curated find for a chapter to the chapter's mapped biblical places.
 *
 * Priority order:
 *   1. A specific (non-regional) biblical place named in the find's title. If
 *      that place is within ONSITE_KM of the findspot, it is `onsite`;
 *      otherwise it is `remote` (draws a link arc).
 *   2. Otherwise, any specific mapped place within ONSITE_KM of the findspot
 *      (`onsite`).
 *   3. Otherwise, a specific mapped place named inside the ancient inscription
 *      quote itself (`onsite` or `remote`).
 *   4. Otherwise, a broad region named in the find's title or provenance if
 *      the find sits within ONSITE_KM of it (`onsite`).
 *   5. Otherwise, `unlisted` (the dig site is not named in this chapter).
 */
export function linkFindsToPlaces(
  finds: readonly ArchaeologyFind[],
  places: readonly LocatedPlace[],
  book: string,
  chapter: number,
): LinkedFind[] {
  return finds.map((find) => {
    const verses = archaeologyVersesFor(find, book, chapter);
    const mappable = inBasemap(find.lat, find.lng);

    if (!places.length) {
      return {
        find,
        relation: 'unlisted',
        aboutPlace: null,
        distanceKm: 0,
        verses,
        mappable,
      };
    }

    const titleText = find.nameEn;
    const quoteText = find.quote?.en ?? '';
    const whereText = find.whereEn;

    // Score candidate places by how clearly this find is about them.
    // Precision over recall for remote arcs: only link a distant find to a
    // biblical place when the place is named in the find's own title or inside
    // its ancient inscription quote — never from passing context in modern prose
    // (e.g. Tel Beersheba's altar mentions "centralization in Jerusalem", which
    // shouldn't draw an arc from Beersheba to Jerusalem).
    interface Candidate {
      place: LocatedPlace;
      distKm: number;
      broad: boolean;
      inTitle: boolean;
      inWhere: boolean;
      inQuote: boolean;
      overlap: number;
    }

    const candidates: Candidate[] = places.map((place) => ({
      place,
      distKm: haversineKm(find.lat, find.lng, place.lat, place.lng),
      broad: isBroadRegion(place.en),
      inTitle: mentionsPlace(titleText, place.en),
      inWhere: mentionsPlace(whereText, place.en),
      inQuote: mentionsPlace(quoteText, place.en),
      overlap: sharedVerseCount(verses, place.verses),
    }));

    // 1. Specific place explicitly named in title (e.g. "Lachish Reliefs" -> Lachish).
    const titleSpecific = candidates
      .filter((c) => !c.broad && c.inTitle)
      .sort((a, b) => b.overlap - a.overlap || a.distKm - b.distKm)[0];

    // 2. Specific place right on site (within ONSITE_KM of excavation).
    const onsiteSpecific = candidates
      .filter((c) => !c.broad && c.distKm <= ONSITE_KM)
      .sort(
        (a, b) =>
          Number(b.inWhere) - Number(a.inWhere) ||
          Number(b.inQuote) - Number(a.inQuote) ||
          b.overlap - a.overlap ||
          a.distKm - b.distKm,
      )[0];

    // 3. Specific place named inside the ancient inscription quote itself.
    const quoteSpecific = candidates
      .filter((c) => !c.broad && c.inQuote)
      .sort((a, b) => b.overlap - a.overlap || a.distKm - b.distKm)[0];

    // Prefer an explicit title match first; then an on-site specific match; then a quote match.
    const chosen = titleSpecific ?? onsiteSpecific ?? quoteSpecific ?? null;

    if (chosen) {
      if (chosen.distKm <= ONSITE_KM) {
        return {
          find,
          relation: 'onsite',
          aboutPlace: chosen.place,
          distanceKm: 0,
          verses,
          mappable,
        };
      }
      return {
        find,
        relation: 'remote',
        aboutPlace: chosen.place,
        distanceKm: Math.max(5, Math.round(chosen.distKm / 5) * 5),
        verses,
        mappable,
      };
    }

    // 4. Broad region fallback ONLY if the find sits right on it AND names it
    // (e.g. Etemenanki Ziggurat in Babylon -> Babylon in Genesis 11).
    const onsiteRegion = candidates
      .filter((c) => c.broad && c.distKm <= ONSITE_KM && (c.inTitle || c.inWhere))
      .sort((a, b) => a.distKm - b.distKm)[0];
    if (onsiteRegion) {
      return {
        find,
        relation: 'onsite',
        aboutPlace: onsiteRegion.place,
        distanceKm: 0,
        verses,
        mappable,
      };
    }

    return {
      find,
      relation: 'unlisted',
      aboutPlace: null,
      distanceKm: 0,
      verses,
      mappable,
    };
  });
}

/** Finds linked to a given biblical place (either excavated on site, or found
 *  elsewhere and pointing to it). */
export function findsLinkedToPlace(linked: readonly LinkedFind[], placeEn: string): LinkedFind[] {
  const target = placeEn.trim().toLowerCase();
  return linked.filter((item) => item.aboutPlace?.en.trim().toLowerCase() === target);
}

/** Whether a point sits inside the Land of Israel local focus box. */
export function inIsraelFocus(lat: number, lng: number): boolean {
  return (
    lat >= ISRAEL_FOCUS_BBOX.latMin &&
    lat <= ISRAEL_FOCUS_BBOX.latMax &&
    lng >= ISRAEL_FOCUS_BBOX.lonMin &&
    lng <= ISRAEL_FOCUS_BBOX.lonMax
  );
}

/**
 * Decide whether the drawer should offer a `Full map` / `Land of Israel` frame
 * toggle (useful whenever a chapter spans Assyria/Babylonia/Egypt AND a local
 * cluster in Israel/Judah, so the local sites aren't pinched into one corner).
 */
export function hasLocalAndWidePoints(points: readonly { lat: number; lng: number }[]): boolean {
  const mappable = points.filter((p) => inBasemap(p.lat, p.lng));
  if (mappable.length < 3) return false;
  let localCount = 0;
  let outsideCount = 0;
  for (const p of mappable) {
    if (inIsraelFocus(p.lat, p.lng)) localCount++;
    else outsideCount++;
  }
  if (localCount < 2 || outsideCount < 1) return false;
  const lats = mappable.map((p) => p.lat);
  const lngs = mappable.map((p) => p.lng);
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lonSpan = Math.max(...lngs) - Math.min(...lngs);
  return lonSpan > 4.2 || latSpan > 3.6;
}

/**
 * Widen a map frame until it has the wanted shape (width over height, as drawn).
 *
 * The map fills the drawer's width, so its drawn height follows the frame's
 * shape. A frame fitted to a few towns in Judah is tall and thin, and the map
 * grew to three times its height when a reader opened one find, pushing the
 * text off the screen. With one shape for every frame the map stays put.
 * Only ever grows the frame, so every point inside stays inside.
 */
export function frameToAspect(bbox: GeoBBox, aspect: number): GeoBBox {
  const latSpan = bbox.latMax - bbox.latMin;
  const lonSpan = bbox.lonMax - bbox.lonMin;
  if (!(latSpan > 0) || !(lonSpan > 0) || !(aspect > 0)) return bbox;
  const k = Math.cos((((bbox.latMin + bbox.latMax) / 2) * Math.PI) / 180);
  const drawn = (lonSpan * k) / latSpan;
  if (drawn < aspect) {
    const grow = ((aspect * latSpan) / k - lonSpan) / 2;
    return { ...bbox, lonMin: bbox.lonMin - grow, lonMax: bbox.lonMax + grow };
  }
  const grow = ((lonSpan * k) / aspect - latSpan) / 2;
  return { ...bbox, latMin: bbox.latMin - grow, latMax: bbox.latMax + grow };
}
