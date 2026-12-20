import { describe, expect, it } from 'vitest';
import { keyForMark } from '../src/worker/cache-keys';
import { CODE_MARKS } from '../src/worker/code-marks';
import {
  augmentWithKnownRabbis,
  onlyInsideLongerNames,
  readCachedResult,
  repairYerushalmiRabbis,
} from '../src/worker/index';
import type { Bindings } from '../src/worker/types';
import { keyForYerushalmiPage } from '../src/worker/yerushalmi-source';

// Text below is quoted from Yerushalmi Berakhot 1b and 2a (Guggenheimer's
// edition on Sefaria), vowel points removed.
const SEG_1B_YOSE = 'אמר רבי יוסי תיפתר באילין כופרניא דקיקייא דאורחיהון מסתלקא עד דהוא יממא';
const SEG_1B_YOSE_2 = 'אמר רבי יוסי אין קורין אותה בבית הכנסת בשביל לצאת ידי חובתו';
const SEG_1B_ABBA = 'רבי פינחס בשם רבי אבא בר פפא כוכב אחד ודאי יום';
const SEG_2A_BUN = 'רבי יוסי בר בון בעי אין תימר שנים ספק';
const SEG_2A_PAZI = 'רבי יעקב דרומנה בשם רבי יהודה בן פזי כוכב אחד ודאי יום';

const rabbi = (name: string, nameHe: string, extra: Record<string, unknown> = {}) => ({
  excerpt: nameHe,
  fields: { name, nameHe, generation: 'unknown', ...extra },
});

describe('a short sage name inside a longer one', () => {
  it('counts only standalone mentions', () => {
    expect(onlyInsideLongerNames('רבי יוסי בר בון אמר', 'רבי יוסי', ['רבי יוסי בר בון'])).toBe(
      true,
    );
    expect(
      onlyInsideLongerNames('רבי יוסי בר בון אמר רבי יוסי', 'רבי יוסי', ['רבי יוסי בר בון']),
    ).toBe(false);
    expect(onlyInsideLongerNames('אמר רבי יוחנן', 'רבי יוסי', [])).toBe(false);
  });

  it('no longer adds Rabbi Yose b. Chalafta to a Bavli daf that only says "רבי יוסי בר חנינא"', () => {
    const text = 'אמר רבי יוסי בר חנינא מאי דכתיב';
    const found = augmentWithKnownRabbis(
      [{ name: 'Rabbi Yose b. Chanina', nameHe: 'רבי יוסי בר חנינא', generation: 'amora-ey-2' }],
      text,
    );
    expect(found.map((r) => r.nameHe)).toEqual(['רבי יוסי בר חנינא']);
  });

  it('still adds him when he is also named on his own', () => {
    const text = 'אמר רבי יוסי בר חנינא מאי דכתיב. רבי יוסי אומר';
    const found = augmentWithKnownRabbis(
      [{ name: 'Rabbi Yose b. Chanina', nameHe: 'רבי יוסי בר חנינא', generation: 'amora-ey-2' }],
      text,
    );
    expect(found.some((r) => r.nameHe === 'רבי יוסי')).toBe(true);
  });
});

describe('Yerushalmi sage corrections', () => {
  it('drops a sage named only inside a longer name (1b, 2a)', () => {
    const parsed = {
      instances: [
        rabbi('Rabbi Abba bar Pappa', 'רִבִּי אַבָּא בַּר פַּפָּא'),
        rabbi('Rabbi Abba', 'רבי אבא'),
        rabbi('Rabbi Yose bar Abun', 'רִבִּי יוֹסֵי בַּר בּוּן'),
        rabbi('Rabbi Yose b. Chalafta', 'רבי יוסי', { slug: 'rabbi-yose-b-chalafta' }),
        rabbi('Rabbi Yehudah ben Pazi', 'רִבִּי יְהוּדָה בֶן פָּזִי'),
        rabbi("Rabbi Yehudah [b. Il'ai]", 'רבי יהודה'),
      ],
    };
    const out = repairYerushalmiRabbis(parsed, [
      SEG_1B_ABBA,
      SEG_2A_BUN,
      SEG_2A_PAZI,
    ]) as typeof parsed;
    expect(out.instances.map((i) => i.fields.name)).toEqual([
      'Rabbi Abba bar Pappa',
      'Rabbi Yose bar Abun',
      'Rabbi Yehudah ben Pazi',
    ]);
  });

  it('reads a plain "Rabbi Yose" in the discussion as Rabbi Yose bar Zevida (1b)', () => {
    const parsed = {
      instances: [
        rabbi('Rabbi Yose', 'רִבִּי יוֹסֵי', {
          slug: 'rabbi-yose-b-chalafta',
          canonical: 'Rabbi Yose b. Chalafta',
          generation: 'tanna-4',
          genSource: 'unique',
        }),
      ],
    };
    const out = repairYerushalmiRabbis(parsed, [SEG_1B_YOSE, SEG_1B_YOSE_2]) as typeof parsed;
    expect(out.instances[0].fields).toMatchObject({
      name: 'Rabbi Yosei bar Zevida',
      nameHe: 'רִבִּי יוֹסֵי',
      slug: 'rabbi-yosei-bar-zevida',
      canonical: 'Rabbi Yosei bar Zevida',
      genSource: 'yerushalmi-usage',
    });
    expect(String(out.instances[0].fields.generation)).toMatch(/^amora-ey-/);
  });

  it('keeps the tanna when Rabbi Yose is quoted from a Mishnah or a baraita', () => {
    const tanna = () => ({
      instances: [rabbi('Rabbi Yose', 'רבי יוסי', { slug: 'rabbi-yose-b-chalafta' })],
    });
    for (const segments of [
      ['משנה רבי יוסי אומר עד חצות'],
      ['תני רבי יוסי עד שתשקע החמה'],
      ['רבי יוסי אומר כל הלילה'],
      // Both kinds on one page: left as it was.
      [SEG_1B_YOSE, 'תני רבי יוסי עד שתשקע החמה'],
    ]) {
      const parsed = tanna();
      expect(repairYerushalmiRabbis(parsed, segments)).toBe(parsed);
    }
  });

  it('returns the same object when nothing changes', () => {
    const parsed = { instances: [rabbi('Rabbi Yochanan', 'רבי יוחנן')] };
    expect(repairYerushalmiRabbis(parsed, ['אמר רבי יוחנן'])).toBe(parsed);
  });
});

describe('a saved Yerushalmi rabbi mark is corrected when read', () => {
  it('serves Rabbi Yose bar Zevida on 1b without rewriting the saved mark', async () => {
    const def = CODE_MARKS.find((m) => m.id === 'rabbi');
    if (!def) throw new Error('expected the rabbi mark');
    const tractate = 'Jerusalem Talmud Berakhot';
    const parsed = {
      instances: [
        rabbi('Rabbi Yose', 'רִבִּי יוֹסֵי', {
          slug: 'rabbi-yose-b-chalafta',
          canonical: 'Rabbi Yose b. Chalafta',
          generation: 'tanna-4',
          genSource: 'unique',
        }),
      ],
    };
    const stored = JSON.stringify({ content: JSON.stringify(parsed), parsed, parse_error: null });
    const page = {
      page: '1b',
      fragments: [
        { ref: 'Jerusalem Talmud Berakhot 1:1:2', he: SEG_1B_YOSE },
        { ref: 'Jerusalem Talmud Berakhot 1:1:3', he: SEG_1B_YOSE_2 },
      ],
      commentaries: [],
    };
    const kv = new Map([
      [keyForMark(def, tractate, '1b'), stored],
      [keyForYerushalmiPage(tractate, '1b'), JSON.stringify(page)],
    ]);
    const writes: string[] = [];
    const env = {
      CACHE: {
        get: async (k: string) => kv.get(k) ?? null,
        put: async (k: string) => {
          writes.push(k);
        },
        delete: async () => {},
        getWithMetadata: async (k: string) => ({ value: kv.get(k) ?? null, metadata: null }),
      },
    } as unknown as Bindings;
    const read = await readCachedResult(env, keyForMark(def, tractate, '1b'));
    if (!read) throw new Error('expected the saved mark');
    const fields = (read.parsed as typeof parsed).instances[0].fields;
    expect(fields.name).toBe('Rabbi Yosei bar Zevida');
    expect(writes).toEqual([]);
  });
});
