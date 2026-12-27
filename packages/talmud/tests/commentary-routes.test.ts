import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  keyForHalachaRefs,
  keyForPasukCommentary,
  keyForSaCommentary,
} from '../src/worker/cache-keys';
import { app } from '../src/worker/index';
import { pasukCacheKey } from '../src/worker/pasuk';

const safeRef = (ref: string) => ref.replace(/[^A-Za-z0-9._:,-]+/g, '_');

function makeKv(initial: Record<string, unknown>): KVNamespace {
  const store = new Map<string, string>(
    Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
  );
  return {
    get: async (key: string) => store.get(key) ?? null,
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
    list: async () => ({ keys: [], list_complete: true, cacheStatus: null }),
    getWithMetadata: async () => ({ value: null, metadata: null, cacheStatus: null }),
  } as unknown as KVNamespace;
}

describe('raw commentary API endpoints', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      throw new Error(`Unexpected live fetch in unit test: ${String(input)}`);
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('GET /api/sa-commentary returns 400 when ref is missing and returns cached cleaned commentaries', async () => {
    const saRef = 'Shulchan Arukh, Orach Chayim 671:1';
    const kv = makeKv({
      [keyForSaCommentary(safeRef(saRef))]: {
        'Mishnah Berurah': {
          ref: 'Mishnah Berurah 671:1',
          hebrew: '<b>מצוה חביבה</b>',
          english: 'A beloved mitzvah',
        },
        'Pitchei Teshuva': {
          ref: 'Pitchei Teshuva 671:1',
          hebrew: 'עיין בתשובה',
          english: '',
        },
      },
    });
    const env = { CACHE: kv } as never;

    const bad = await app.request('/api/sa-commentary', {}, env);
    expect(bad.status).toBe(400);

    const res = await app.request(`/api/sa-commentary?ref=${encodeURIComponent(saRef)}`, {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ref: string;
      commentaries: Record<string, { ref: string; hebrew: string; english: string }>;
    };
    expect(body.ref).toBe(saRef);
    expect(body.commentaries['Mishnah Berurah']).toEqual({
      ref: 'Mishnah Berurah 671:1',
      hebrew: 'מצוה חביבה',
      english: 'A beloved mitzvah',
    });
    expect(body.commentaries['Pitchei Teshuva']?.hebrew).toBe('עיין בתשובה');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('GET /api/halacha-text attaches saCommentaries only when commentaries=1 is requested', async () => {
    const saRef = 'Shulchan Arukh, Orach Chayim 671:1';
    const kv = makeKv({
      [keyForHalachaRefs('Shabbat', '21b')]: {
        'Shulchan Arukh, Orach Chayim': [
          {
            ref: saRef,
            heRef: 'שולחן ערוך, אורח חיים תרע״א:א׳',
            hebrew: 'נר חנוכה מצוה חביבה',
            english: 'The Hanukkah lamp is a beloved mitzvah',
            einMishpat: true,
            segStart: 1,
            segEnd: 2,
          },
        ],
      },
      [keyForSaCommentary(safeRef(saRef))]: {
        'Mishnah Berurah': {
          ref: 'Mishnah Berurah 671:1',
          hebrew: 'פירוש משנה ברורה',
          english: 'MB explanation',
        },
      },
    });
    const env = { CACHE: kv } as never;

    const baseRes = await app.request('/api/halacha-text/Shabbat/21b?start=0&end=3', {}, env);
    expect(baseRes.status).toBe(200);
    const baseBody = (await baseRes.json()) as { saCommentaries?: unknown };
    expect(baseBody.saCommentaries).toBeUndefined();

    const richRes = await app.request(
      '/api/halacha-text/Shabbat/21b?start=0&end=3&commentaries=1',
      {},
      env,
    );
    expect(richRes.status).toBe(200);
    const richBody = (await richRes.json()) as {
      saCommentaries?: Array<{
        saRef: string;
        commentaries: Record<string, { hebrew: string; english: string }>;
      }>;
    };
    expect(richBody.saCommentaries).toHaveLength(1);
    expect(richBody.saCommentaries?.[0]?.saRef).toBe(saRef);
    expect(richBody.saCommentaries?.[0]?.commentaries['Mishnah Berurah']?.hebrew).toBe(
      'פירוש משנה ברורה',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('GET /api/pasuk attaches commentaries and torahTemimah only when commentaries=1 is requested', async () => {
    const verseRef = 'Psalms 4:5';
    const kv = makeKv({
      [pasukCacheKey(verseRef)]: {
        ref: verseRef,
        heRef: 'תהלים ד׳:ה׳',
        he: 'רִגְזוּ וְאַל תֶּחֱטָאוּ',
        en: 'Tremble and do not sin',
        prevRef: 'Psalms 4:4',
        nextRef: 'Psalms 4:6',
        book: 'Psalms',
      },
      [keyForPasukCommentary(safeRef(verseRef))]: {
        commentaries: {
          Malbim: {
            ref: 'Malbim on Psalms 4:5:1',
            hebrew: 'ביאור מלבי"ם',
            english: 'Malbim note',
          },
        },
        torahTemimah: {
          ref: 'Torah Temimah on Psalms 4:5:1',
          hebrew: 'תורה תמימה',
          english: '',
        },
      },
    });
    const env = { CACHE: kv } as never;

    const plainRes = await app.request(`/api/pasuk?ref=${encodeURIComponent(verseRef)}`, {}, env);
    expect(plainRes.status).toBe(200);
    const plainBody = (await plainRes.json()) as {
      commentaries?: unknown;
      torahTemimah?: unknown;
    };
    expect(plainBody.commentaries).toBeUndefined();
    expect(plainBody.torahTemimah).toBeUndefined();

    const richRes = await app.request(
      `/api/pasuk?ref=${encodeURIComponent(verseRef)}&commentaries=1`,
      {},
      env,
    );
    expect(richRes.status).toBe(200);
    const richBody = (await richRes.json()) as {
      commentaries?: Record<string, { hebrew: string }>;
      torahTemimah?: { hebrew: string };
    };
    expect(richBody.commentaries?.Malbim?.hebrew).toBe('ביאור מלבי"ם');
    expect(richBody.torahTemimah?.hebrew).toBe('תורה תמימה');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
