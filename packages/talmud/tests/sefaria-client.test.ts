import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import {
  flattenPieces,
  flattenTalmudCommentaryPieces,
  isCanonicalTanakhRef,
  isEinMishpatLinkType,
  pickV3Version,
  rishonLabel,
  sefariaAPI,
} from '../src/lib/sefref/sefaria/client';
import { parseAnchorSegmentRange } from '../src/worker/commentary';

describe('rishonLabel', () => {
  it('maps Rishonim index_titles (various naming) to a short label', () => {
    expect(rishonLabel('Rashba on Eruvin', 'Eruvin')).toBe('Rashba');
    expect(rishonLabel('Ritva on Eruvin', 'Eruvin')).toBe('Ritva');
    expect(rishonLabel('Rosh on Eruvin', 'Eruvin')).toBe('Rosh');
    expect(rishonLabel('Beit HaBechira on Eruvin', 'Eruvin')).toBe('Meiri');
    expect(rishonLabel('Rif Eruvin', 'Eruvin')).toBe('Rif'); // no "on"
    expect(rishonLabel('Rashba on Bava Metzia', 'Bava Metzia')).toBe('Rashba'); // spaced tractate
  });
  it('maps the expanded Rishonim set (verified Sefaria index_titles)', () => {
    expect(rishonLabel('Meiri on Berakhot', 'Berakhot')).toBe('Meiri');
    expect(rishonLabel('Commentary of the Rosh on Nedarim', 'Nedarim')).toBe('Rosh');
    expect(rishonLabel('Yad Ramah on Sanhedrin', 'Sanhedrin')).toBe('Yad Ramah');
    expect(rishonLabel('Ri Migash on Bava Batra', 'Bava Batra')).toBe('Ri Migash');
    expect(rishonLabel('Rabbeinu Gershom on Bava Batra', 'Bava Batra')).toBe('Rabbeinu Gershom');
    expect(rishonLabel('Rabbeinu Yonah on Berakhot', 'Berakhot')).toBe('Rabbeinu Yonah');
    expect(rishonLabel('Rav Nissim Gaon on Berakhot', 'Berakhot')).toBe('Rav Nissim Gaon');
    expect(rishonLabel('Nimukei Yosef on Bava Metzia', 'Bava Metzia')).toBe('Nimukei Yosef');
    expect(rishonLabel('Milchemet Hashem on Sanhedrin', 'Sanhedrin')).toBe('Milchemet Hashem');
    expect(rishonLabel('Tosafot Rid on Bava Batra', 'Bava Batra')).toBe('Tosafot Rid');
    expect(rishonLabel('Tosafot HaRosh on Berakhot', 'Berakhot')).toBe('Tosafot HaRosh');
    expect(rishonLabel('Tosafot Yeshanim on Yoma', 'Yoma')).toBe('Tosafot Yeshanim');
    expect(rishonLabel('Tosafot Ri HaZaken on Kiddushin', 'Kiddushin')).toBe('Tosafot Ri HaZaken');
    expect(rishonLabel('Piskei Tosafot on Berakhot', 'Berakhot')).toBe('Piskei Tosafot');
    expect(rishonLabel('Shita Mekubetzet on Bava Batra', 'Bava Batra')).toBe('Shita Mekubetzet');
    expect(rishonLabel('Shita Mekubbetzet on Ketubot', 'Ketubot')).toBe('Shita Mekubetzet');
    expect(rishonLabel('Mordechai on Bava Batra', 'Bava Batra')).toBe('Mordechai');
    expect(rishonLabel('Ohr Zarua on Berakhot', 'Berakhot')).toBe('Ohr Zarua');
    expect(rishonLabel('HaMaor HaKatan on Berakhot', 'Berakhot')).toBe('Baal HaMaor');
    expect(rishonLabel("Chiddushei HaRa'ah on Berakhot", 'Berakhot')).toBe("Ra'ah");
    expect(rishonLabel('Chiddushei Ramban on Bava Batra', 'Bava Batra')).toBe('Ramban');
    expect(rishonLabel('Chidushei Halachot on Berakhot', 'Berakhot')).toBe('Maharsha');
    expect(rishonLabel('Chidushei Agadot on Sanhedrin', 'Sanhedrin')).toBe('Maharsha (Aggadah)');
  });

  it('matches both Sefaria Ein Mishpat link spellings', () => {
    expect(isEinMishpatLinkType('ein mishpat / ner mitsvah')).toBe(true);
    expect(isEinMishpatLinkType('ein mishpat')).toBe(true);
    expect(isEinMishpatLinkType('Ein Mishpat')).toBe(true);
    expect(isEinMishpatLinkType('allusion')).toBe(false);
    expect(isEinMishpatLinkType('')).toBe(false);
    expect(isEinMishpatLinkType(undefined)).toBe(false);
  });

  it('parses single-segment, multi-segment, and depth-3 commentary anchor refs', () => {
    expect(parseAnchorSegmentRange('Berakhot 2a:3')).toEqual({ start: 2, end: 2 });
    expect(parseAnchorSegmentRange('Berakhot 2a:1-5')).toEqual({ start: 0, end: 4 });
    expect(parseAnchorSegmentRange('Berakhot 5a:3:1-4')).toEqual({ start: 2, end: 2 });
    expect(parseAnchorSegmentRange('Berakhot 2a')).toBeNull();
  });
  it('maps the select Acharonim now surfaced in align', () => {
    expect(rishonLabel('Rashash on Eruvin', 'Eruvin')).toBe('Rashash');
    expect(rishonLabel('Gilyon HaShas on Bava Batra', 'Bava Batra')).toBe('Gilyon HaShas');
    expect(rishonLabel('Penei Yehoshua on Ketubot', 'Ketubot')).toBe('Penei Yehoshua');
    expect(rishonLabel('Ben Yehoyada on Sanhedrin', 'Sanhedrin')).toBe('Ben Yehoyada');
    expect(rishonLabel('Chidushei Chatam Sofer on Bava Batra', 'Bava Batra')).toBe('Chatam Sofer');
    expect(rishonLabel('Chiddushei Rabbi Akiva Eiger on Berakhot', 'Berakhot')).toBe(
      'Rabbi Akiva Eiger',
    );
    expect(rishonLabel('Tzelach on Berakhot', 'Berakhot')).toBe('Tzelach');
    expect(rishonLabel('Chokhmat Shlomo on Bava Metzia', 'Bava Metzia')).toBe('Chokhmat Shlomo');
    expect(rishonLabel('Maharam Schiff on Bava Metzia', 'Bava Metzia')).toBe('Maharam Schiff');
    expect(rishonLabel("Haggahot Ya'avetz on Kiddushin", 'Kiddushin')).toBe("Haggahot Ya'avetz");
    expect(rishonLabel('Petach Einayim on Sanhedrin', 'Sanhedrin')).toBe('Petach Einayim');
    expect(rishonLabel('Marit HaAyin on Bava Metzia', 'Bava Metzia')).toBe('Marit HaAyin');
    expect(rishonLabel('Yam shel Shelomoh on Kiddushin', 'Kiddushin')).toBe('Yam shel Shelomoh');
    expect(rishonLabel('Chiddushei HaRim on Kiddushin', 'Kiddushin')).toBe('Chiddushei HaRim');
  });
  it('excludes Rashi/Tosafot/Steinsaltz and unknown books', () => {
    expect(rishonLabel('Rashi on Eruvin', 'Eruvin')).toBeNull();
    expect(rishonLabel('Tosafot on Eruvin', 'Eruvin')).toBeNull();
    expect(rishonLabel('Steinsaltz on Eruvin', 'Eruvin')).toBeNull();
    expect(rishonLabel('Reshimot Shiurim on Berakhot', 'Berakhot')).toBeNull(); // modern shiurim, not kept
    expect(rishonLabel('Daf Shevui to Kiddushin', 'Kiddushin')).toBeNull();
  });
});

describe('flattenPieces', () => {
  it('returns a one-element array for a non-empty string', () => {
    expect(flattenPieces('hello')).toEqual(['hello']);
  });

  it('drops empty strings', () => {
    expect(flattenPieces('')).toEqual([]);
  });

  it('keeps non-empty entries in a flat array (depth-1, Rishonim shape)', () => {
    expect(flattenPieces(['a', '', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('flattens depth-2 arrays into one list (Talmud commentary shape)', () => {
    // Mirror of how Sefaria stores Rashi/Tosafot on Talmud: outer index =
    // gemara segment, inner = pieces per segment. Many segments are empty.
    const text = [
      ['piece-0a', 'piece-0b'],
      [],
      ['piece-2a'],
      [],
      ['piece-4a', 'piece-4b', 'piece-4c'],
    ];
    expect(flattenPieces(text)).toEqual([
      'piece-0a',
      'piece-0b',
      'piece-2a',
      'piece-4a',
      'piece-4b',
      'piece-4c',
    ]);
  });

  it('ignores non-string leaves', () => {
    // Defensive: if Sefaria ever emits null/number/object inside the array
    // we should drop it rather than coerce to "null"/"42".
    const text: unknown = ['ok', null, 42, ['nested', undefined, { a: 1 }, 'also-ok']];
    expect(flattenPieces(text)).toEqual(['ok', 'nested', 'also-ok']);
  });

  it('returns [] for null/undefined/non-array scalars', () => {
    expect(flattenPieces(null)).toEqual([]);
    expect(flattenPieces(undefined)).toEqual([]);
    expect(flattenPieces(42)).toEqual([]);
    expect(flattenPieces({})).toEqual([]);
  });

  it('returns [] for an empty array', () => {
    expect(flattenPieces([])).toEqual([]);
  });
});

describe('flattenTalmudCommentaryPieces', () => {
  it('emits 1-based "S:P" keys aligned with non-empty pieces (depth-2)', () => {
    // Mirrors Berakhot 2a Rashi: segment 1 has 2 pieces, 2 empty,
    // segment 3 has 1, segment 5 has multiple. Keys must match Sefaria's
    // ref convention so they line up with related-links refs like
    // "Rashi on Berakhot 2a:1:1" / ":3:1" / ":5:2".
    const text = [['p1a', 'p1b'], [], ['p3a'], [], ['p5a', 'p5b']];
    const { pieces, keys } = flattenTalmudCommentaryPieces(text);
    expect(pieces).toEqual(['p1a', 'p1b', 'p3a', 'p5a', 'p5b']);
    expect(keys).toEqual(['1:1', '1:2', '3:1', '5:1', '5:2']);
  });

  it('preserves inner index when empties appear mid-segment', () => {
    // Defensive: if Sefaria ever returns an empty-string placeholder inside
    // an inner array, the surviving pieces keep their original 1-based
    // positions so the keys still match link refs.
    const text = [['p1a', '', 'p1c']];
    const { pieces, keys } = flattenTalmudCommentaryPieces(text);
    expect(pieces).toEqual(['p1a', 'p1c']);
    expect(keys).toEqual(['1:1', '1:3']);
  });

  it('returns empty arrays for non-array / empty input', () => {
    expect(flattenTalmudCommentaryPieces(null)).toEqual({ pieces: [], keys: [] });
    expect(flattenTalmudCommentaryPieces('scalar')).toEqual({ pieces: [], keys: [] });
    expect(flattenTalmudCommentaryPieces([])).toEqual({ pieces: [], keys: [] });
  });
});

describe('pickV3Version', () => {
  it('finds hebrew by actualLanguage="he"', () => {
    const versions = [
      { actualLanguage: 'en', text: ['english'] },
      { actualLanguage: 'he', text: ['עברית'] },
    ];
    expect(pickV3Version(versions, 'he')).toEqual(['עברית']);
  });

  it('finds english by actualLanguage="en"', () => {
    const versions = [
      { actualLanguage: 'he', text: ['עברית'] },
      { actualLanguage: 'en', text: ['english'] },
    ];
    expect(pickV3Version(versions, 'en')).toEqual(['english']);
  });

  it('falls back to the language field when actualLanguage is missing', () => {
    const versions = [{ language: 'hebrew', text: ['עברית'] }];
    expect(pickV3Version(versions, 'he')).toEqual(['עברית']);
  });

  it('returns undefined when the requested language is not in the versions list', () => {
    const versions = [{ actualLanguage: 'he', text: ['עברית'] }];
    expect(pickV3Version(versions, 'en')).toBeUndefined();
  });

  it('returns undefined for an empty versions array', () => {
    expect(pickV3Version([], 'he')).toBeUndefined();
  });
});

describe('getTalmudPageWithCommentaries', () => {
  let fetchSpy: MockInstance<typeof fetch>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  // Helper to build a Response from a JSON body.
  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  it('uses v3 for Rashi/Tosafot and flattens nested commentary pieces', async () => {
    // Mock the three endpoints getTalmudPageWithCommentaries calls:
    //   1. /api/texts/Berakhot.2a       (main text)
    //   2. /api/related/Berakhot.2a     (commentary refs)
    //   3. /api/v3/texts/Rashi_on_Berakhot.2a
    //   4. /api/v3/texts/Tosafot_on_Berakhot.2a
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/texts/Berakhot.2a')) {
        return jsonResponse({
          ref: 'Berakhot 2a',
          he: ['gemara-seg-1', 'gemara-seg-2'],
          text: ['gemara-en-1', 'gemara-en-2'],
        });
      }
      if (url.endsWith('/api/related/Berakhot.2a')) {
        // Sefaria returns segment-anchored refs here (e.g.
        // "Rashi on Berakhot 2a:1:1") — not the daf-level ref. Passing
        // that suffix through to v3 would narrow the fetch to a single
        // piece, which is the bug we're guarding against. The
        // implementation must build the daf-level ref itself.
        return jsonResponse({
          links: [
            {
              index_title: 'Rashi on Berakhot',
              type: 'commentary',
              ref: 'Rashi on Berakhot 2a:1:1',
            },
            {
              index_title: 'Tosafot on Berakhot',
              type: 'commentary',
              ref: 'Tosafot on Berakhot 2a:5:1',
            },
          ],
        });
      }
      if (url.includes('/api/v3/texts/') && url.includes('Rashi%20on%20Berakhot%202a')) {
        // Depth-2 Talmud commentary shape with several non-empty segments —
        // this is the case v1 silently truncates to just segment 0.
        return jsonResponse({
          ref: 'Rashi on Berakhot 2a',
          versions: [
            {
              actualLanguage: 'he',
              text: [
                ['rashi-piece-0a', 'rashi-piece-0b'],
                [],
                ['rashi-piece-2a'],
                ['rashi-piece-3a', 'rashi-piece-3b'],
              ],
            },
            { actualLanguage: 'en', text: [['rashi-en-0a'], [], ['rashi-en-2a']] },
          ],
        });
      }
      if (url.includes('/api/v3/texts/') && url.includes('Tosafot%20on%20Berakhot%202a')) {
        return jsonResponse({
          ref: 'Tosafot on Berakhot 2a',
          versions: [{ actualLanguage: 'he', text: [['tos-0a'], [], ['tos-2a', 'tos-2b']] }],
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const data = await sefariaAPI.getTalmudPageWithCommentaries('Berakhot', '2a');

    // Main text — joined string from the v1 `he` array.
    expect(data.mainText.hebrew).toBe('gemara-seg-1 gemara-seg-2');
    expect(data.mainText.english).toBe('gemara-en-1 gemara-en-2');

    // Rashi pieces are the depth-2 array flattened to non-empty entries.
    // This is the regression guard: prior to v3 the result was 2 pieces
    // (segment 0 only); the real shape has 5 across 3 non-empty segments.
    expect(data.rashi?.pieces).toEqual([
      'rashi-piece-0a',
      'rashi-piece-0b',
      'rashi-piece-2a',
      'rashi-piece-3a',
      'rashi-piece-3b',
    ]);
    // pieceKeys are parallel to pieces and use Sefaria's 1-based "S:P"
    // convention — they're the bridge between the rendered piece spans
    // and the link refs ("Rashi on Berakhot 2a:S:P") used by the
    // daf↔commentary anchor index.
    expect(data.rashi?.pieceKeys).toEqual(['1:1', '1:2', '3:1', '4:1', '4:2']);
    expect(data.rashi?.hebrew).toBe(
      'rashi-piece-0a rashi-piece-0b rashi-piece-2a rashi-piece-3a rashi-piece-3b',
    );
    expect(data.rashi?.english).toBe('rashi-en-0a rashi-en-2a');

    // Tosafot also flattens correctly even when one language version is
    // missing from the v3 response.
    expect(data.tosafot?.pieces).toEqual(['tos-0a', 'tos-2a', 'tos-2b']);
    expect(data.tosafot?.pieceKeys).toEqual(['1:1', '3:1', '3:2']);
    expect(data.tosafot?.english).toBe('');

    // Sanity: we called the v3 endpoint, not v1, for both commentaries —
    // and with the daf-level ref, NOT the segment-anchored ref from
    // /api/related. A regression that re-introduces the suffix would
    // produce single-piece results in production.
    const calls = fetchSpy.mock.calls.map((c) =>
      typeof c[0] === 'string' ? c[0] : c[0].toString(),
    );
    expect(calls.some((u) => u.includes('/api/v3/texts/') && u.includes('Rashi'))).toBe(true);
    expect(calls.some((u) => u.includes('/api/v3/texts/') && u.includes('Tosafot'))).toBe(true);
    // Specifically: no v3 URL carries the ":N:N" segment suffix.
    expect(
      calls.find((u) => u.includes('/api/v3/texts/') && /%3A\d+%3A\d+/.test(u)),
    ).toBeUndefined();
  });

  it('omits commentary entries when Sefaria has no link for them', async () => {
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/texts/Berakhot.2a')) {
        return jsonResponse({ he: ['main'], text: ['main-en'] });
      }
      if (url.endsWith('/api/related/Berakhot.2a')) {
        // No commentary links present.
        return jsonResponse({ links: [] });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const data = await sefariaAPI.getTalmudPageWithCommentaries('Berakhot', '2a');
    expect(data.rashi).toBeUndefined();
    expect(data.tosafot).toBeUndefined();
  });

  it('returns undefined commentary when the v3 fetch returns no pieces', async () => {
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/texts/Berakhot.2a')) {
        return jsonResponse({ he: ['main'], text: ['main-en'] });
      }
      if (url.endsWith('/api/related/Berakhot.2a')) {
        return jsonResponse({
          links: [
            { index_title: 'Rashi on Berakhot', type: 'commentary', ref: 'Rashi on Berakhot 2a' },
          ],
        });
      }
      if (url.includes('/api/v3/texts/')) {
        return jsonResponse({ ref: 'Rashi on Berakhot 2a', versions: [] });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const data = await sefariaAPI.getTalmudPageWithCommentaries('Berakhot', '2a');
    expect(data.rashi).toBeUndefined();
  });
});

describe('fetchHalachicRefs — Ein Mishpat flagging', () => {
  let fetchSpy: MockInstance<typeof fetch>;
  beforeEach(() => {
    fetchSpy = vi.spyOn(global, 'fetch');
  });
  afterEach(() => {
    fetchSpy.mockRestore();
  });
  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  it('marks snippets whose link type is "ein mishpat / ner mitsvah"', async () => {
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/related/Chullin.45a')) {
        return jsonResponse({
          links: [
            // Authoritative classical codification — carries the daf anchor.
            {
              index_title: 'Mishneh Torah, Ritual Slaughter',
              category: 'Halakhah',
              type: 'ein mishpat / ner mitsvah',
              ref: 'Mishneh Torah, Ritual Slaughter 1:6',
              anchorRef: 'Chullin 45a:11',
            },
            // Same category, but a looser topical reference (no Ein Mishpat).
            {
              index_title: 'Shulchan Arukh, Yoreh Deah',
              category: 'Halakhah',
              type: 'reference',
              ref: 'Shulchan Arukh, Yoreh Deah 33:1',
              anchorRef: 'Chullin 45a:3',
            },
          ],
        });
      }
      if (url.includes('/api/texts/')) {
        return jsonResponse({
          ref: decodeURIComponent(url.split('/api/texts/')[1]),
          he: 'he',
          text: 'en',
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const bundle = await sefariaAPI.fetchHalachicRefs('Chullin', '45a');
    const mt = bundle['Mishneh Torah, Ritual Slaughter'];
    const sa = bundle['Shulchan Arukh, Yoreh Deah'];
    expect(mt?.[0].einMishpat).toBe(true);
    // segStart is the 0-indexed daf segment from anchorRef "...:11".
    expect(mt?.[0].segStart).toBe(10);
    // Untagged topical link leaves einMishpat unset (undefined, not false).
    expect(sa?.[0].einMishpat).toBeUndefined();
  });

  it('asks for the exact halacha (context=0) and keeps every linked line', async () => {
    const textUrls: string[] = [];
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/related/Berakhot.2a')) {
        const link = (anchorRef: string) => ({
          index_title: 'Mishneh Torah, Reading the Shema',
          category: 'Halakhah',
          type: 'ein mishpat / ner mitsvah',
          ref: 'Mishneh Torah, Reading the Shema 1:9',
          anchorRef,
        });
        return jsonResponse({
          links: [link('Berakhot 2a:3'), link('Berakhot 2a:1'), link('Berakhot 2a:2')],
        });
      }
      if (url.includes('/api/texts/')) {
        textUrls.push(url);
        return jsonResponse({ ref: 'Mishneh Torah, Reading the Shema 1:9', he: 'he', text: 'en' });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const bundle = await sefariaAPI.fetchHalachicRefs('Berakhot', '2a');
    const [s] = bundle['Mishneh Torah, Reading the Shema'];
    expect(textUrls).toHaveLength(1);
    expect(textUrls[0]).toContain('context=0');
    expect(s.anchors).toEqual([
      { segStart: 0, segEnd: 0 },
      { segStart: 1, segEnd: 1 },
      { segStart: 2, segEnd: 2 },
    ]);
    expect(s.segStart).toBe(0);
  });
});

describe('fetchCodeSources — Ein Mishpat flagging', () => {
  let fetchSpy: MockInstance<typeof fetch>;
  beforeEach(() => {
    fetchSpy = vi.spyOn(global, 'fetch');
  });
  afterEach(() => {
    fetchSpy.mockRestore();
  });
  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  it('flags the Talmud source asserted by Ein Mishpat', async () => {
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/related/')) {
        return jsonResponse({
          links: [
            {
              ref: 'Chullin 45a:11',
              category: 'Talmud',
              type: 'ein mishpat / ner mitsvah',
            },
            { ref: 'Shabbat 34b', category: 'Talmud', type: 'reference' },
            { ref: 'Rashi on Chullin 45a', category: 'Commentary', type: 'commentary' },
          ],
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const sources = await sefariaAPI.fetchCodeSources('Mishneh Torah, Ritual Slaughter 1:6');
    // Commentary dropped; Talmud sources kept with the flag preserved.
    expect(sources).toEqual([
      { ref: 'Chullin 45a:11', category: 'Talmud', einMishpat: true },
      { ref: 'Shabbat 34b', category: 'Talmud', einMishpat: undefined },
    ]);
  });

  it('fetchSaCommentary matches real Sefaria titles and requests context=0', async () => {
    const requestedUrls: string[] = [];
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      if (url.includes('/api/related/')) {
        return jsonResponse({
          links: [
            { index_title: 'Mishnah Berurah', ref: 'Mishnah Berurah 672:1' },
            { index_title: 'Biur Halacha', ref: 'Biur Halacha 672:1:1' },
            {
              index_title: 'Beur HaGra on Shulchan Arukh, Orach Chayim',
              ref: 'Beur HaGra on Shulchan Arukh, Orach Chayim 672:1',
            },
            {
              index_title: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim',
              ref: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 672:1',
            },
            {
              index_title: "Ba'er Hetev on Shulchan Arukh, Orach Chayim",
              ref: "Ba'er Hetev on Shulchan Arukh, Orach Chayim 672:1",
            },
            {
              index_title: 'Pitchei Teshuva on Shulchan Arukh, Yoreh Deah',
              ref: 'Pitchei Teshuva on Shulchan Arukh, Yoreh Deah 87:1',
            },
            {
              index_title: "Me'irat Einayim on Shulchan Arukh, Choshen Mishpat",
              ref: "Me'irat Einayim on Shulchan Arukh, Choshen Mishpat 227:1",
            },
            {
              index_title: 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim',
              ref: 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 672:1',
            },
            {
              index_title: 'Rabbi Akiva Eiger on Shulchan Arukh, Orach Chayim',
              ref: 'Rabbi Akiva Eiger on Shulchan Arukh, Orach Chayim 672:1',
            },
          ],
        });
      }
      return jsonResponse({ ref: 'matched-ref', he: 'פסק', text: 'ruling' });
    });

    const bundle = await sefariaAPI.fetchSaCommentary('Shulchan Arukh, Orach Chayim 672:1');
    expect(Object.keys(bundle).sort()).toEqual([
      "Ba'er Hetev",
      'Beur HaGra',
      'Biur Halacha',
      'Eliyah Rabbah',
      'Kaf HaChayim',
      'Mishnah Berurah',
      'Pitchei Teshuva',
      'Rabbi Akiva Eiger',
      'Sema',
    ]);
    const textCalls = requestedUrls.filter((u) => u.includes('/api/texts/'));
    expect(textCalls.length).toBe(9);
    for (const u of textCalls) expect(u).toContain('context=0');
  });

  it('isCanonicalTanakhRef keeps canonical verses and rejects modern books mis-tagged as Tanakh', () => {
    expect(isCanonicalTanakhRef('Exodus 23:2')).toBe(true);
    expect(isCanonicalTanakhRef('I Samuel 17:4-7')).toBe(true);
    expect(isCanonicalTanakhRef('Song of Songs 2:1')).toBe(true);
    expect(
      isCanonicalTanakhRef(
        'Lessons in Leadership; Hebrew Edition, Vayeshev; The Power of Praise 29',
      ),
    ).toBe(false);
    expect(isCanonicalTanakhRef('Exode 25:8')).toBe(false);
  });

  it('fetchDafTanakhLinks filters to canonical Tanakh verses and converts anchor refs to 0-based segments', async () => {
    fetchSpy.mockImplementation(async () =>
      jsonResponse({
        links: [
          { category: 'Tanakh', ref: 'Exodus 23:2', anchorRef: 'Bava Metzia 59b:5' },
          {
            category: 'Tanakh',
            ref: 'Lessons in Leadership; Hebrew Edition, Vayeshev; The Power of Praise 29',
            anchorRef: 'Bava Metzia 59b:1',
          },
          {
            category: 'Commentary',
            ref: 'Rashi on Bava Metzia 59b:5:1',
            anchorRef: 'Bava Metzia 59b:5',
          },
        ],
      }),
    );

    const links = await sefariaAPI.fetchDafTanakhLinks('Bava Metzia', '59b');
    expect(links).toEqual([{ ref: 'Exodus 23:2', segStart: 4, segEnd: 4 }]);
  });

  it('fetchPasukCommentaries loads expanded classical commentaries and Torah Temimah across Tanach with context=0', async () => {
    const urls: string[] = [];
    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      urls.push(url);
      if (url.includes('/api/related/')) {
        return jsonResponse({
          links: [
            {
              category: 'Commentary',
              index_title: 'Rashi on Psalms',
              ref: 'Rashi on Psalms 4:5:1',
            },
            {
              category: 'Commentary',
              index_title: 'Malbim Beur Hamilot on Psalms',
              ref: 'Malbim Beur Hamilot on Psalms 4:5:1',
            },
            {
              category: 'Commentary',
              index_title: 'Haamek Davar on Deuteronomy',
              ref: 'Haamek Davar on Deuteronomy 6:7:1',
            },
            {
              category: 'Commentary',
              index_title: 'Torah Temimah on Psalms',
              ref: 'Torah Temimah on Psalms 4:5:1',
            },
          ],
        });
      }
      return jsonResponse({ ref: 'r', he: '<b>פירוש</b>', text: 'comment' });
    });

    const bundle = await sefariaAPI.fetchPasukCommentaries('Psalms 4:5');
    expect(Object.keys(bundle.commentaries).sort()).toEqual(['Haamek Davar', 'Malbim', 'Rashi']);
    expect(bundle.commentaries.Rashi?.hebrew).toBe('פירוש');
    expect(bundle.torahTemimah?.hebrew).toBe('פירוש');
    const textCalls = urls.filter((u) => u.includes('/api/texts/'));
    expect(textCalls).toHaveLength(4);
    for (const u of textCalls) expect(u).toContain('context=0');
  });
});
