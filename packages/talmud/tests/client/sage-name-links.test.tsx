import { describe, expect, it } from 'vitest';
import { GENERATION_BY_ID, type GenerationId } from '../../src/client/generations';
import {
  type GenerationRabbi,
  injectRabbiUnderlines,
  normalizeHebrew,
} from '../../src/client/injectRabbiUnderlines';
import { injectSegmentMarkers } from '../../src/client/injectSegmentMarkers';
import { tokenizeHebrewHtml } from '../../src/client/tokenize';
import fixture from '../fixtures/sage-name-links.json';
import shabbat55b from '../fixtures/shabbat-55b-rabbi-boundaries.json';

// Every case is one segment of a real daf: the printed Vilna words as the
// reader aligns them, Sefaria's text for the segment, and the daf's cached
// sage list. See `_source` in the fixture.
type CaseKey = keyof typeof fixture.cases;

const isGenerationId = (g: string): g is GenerationId => g in GENERATION_BY_ID;
function listOf(
  entries: Array<{ name: string; nameHe: string; generation: string; slug?: string }>,
) {
  return entries.map((r): GenerationRabbi => {
    if (!isGenerationId(r.generation)) throw new Error(`unknown generation: ${r.generation}`);
    return { ...r, generation: r.generation };
  });
}

interface Link {
  text: string;
  name: string | null;
  slug: string | null;
}
function linksIn(html: string): Link[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.querySelectorAll('.rabbi-underline')).map((el) => ({
    text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    name: el.getAttribute('data-rabbi'),
    slug: el.getAttribute('data-rabbi-slug'),
  }));
}
/** The links the reader draws on one captured segment. */
function links(key: CaseKey, sefaria?: string): Link[] {
  const c = fixture.cases[key];
  return linksIn(injectRabbiUnderlines(c.html, listOf(c.rabbis), [sefaria ?? c.sefaria]));
}
/** The same words with no Sefaria text beside them, as in Rashi and Tosafot. */
function linksWithoutSefaria(key: CaseKey): Link[] {
  const c = fixture.cases[key];
  return linksIn(injectRabbiUnderlines(c.html.replaceAll(' data-seg="0"', ''), listOf(c.rabbis)));
}
const texts = (found: Link[]) => found.map((l) => l.text);

describe('a bare title does not stand in for a longer name', () => {
  // The report: on Kiddushin 13b the print reads `רב אסי`, Sefaria and the
  // list read `רבי אסי`, and the word `רב` alone opened Rav's biography.
  it.each([
    ['kiddushin-13b', 'rabbi-assi'],
    ['kiddushin-13b-es', 'rabbi-assi-2'],
  ] as const)('links רב אסי as one name, never רב alone (%s)', (key, slug) => {
    const found = links(key);
    expect(found).toContainEqual(expect.objectContaining({ text: 'רב אסי', slug }));
    expect(found.filter((l) => l.slug === 'rav')).toEqual([]);
    expect(texts(found)).not.toContain('רב');
  });

  it('leaves the words unlinked when there is no Sefaria text to check the title against', () => {
    const found = linksWithoutSefaria('kiddushin-13b');
    expect(texts(found)).toEqual(['א"ר יוחנן']);
  });

  it('does not use the other title where Sefaria has the printed one too', () => {
    // The Sefaria segment is changed for this test: `רב אסי` is added to it, so
    // the two editions no longer disagree about the title at this spot.
    const sefaria = `${fixture.cases['kiddushin-13b'].sefaria} אָמַר רַב אַסִּי`;
    const found = links('kiddushin-13b', sefaria);
    expect(texts(found)).toEqual(['א"ר יוחנן']);
  });

  it('links רב אסי when the list has it with a prefix letter (Shabbat 50a)', () => {
    // The list has `ורב אסי`, not `רב אסי`.
    expect(links('shabbat-50a').map((l) => [l.text, l.name])).toEqual([
      ['רב', 'Rav'],
      ['ושמואל', 'Shmuel'],
      ['רב אסי', 'Rav Asi'],
    ]);
  });

  it('links nobody when the full name is not in Sefaria at that spot (Chullin 85a)', () => {
    // The print adds `[הקפר]`; Sefaria reads `רבי אלעזר ברבי` here.
    const found = links('chullin-85a');
    expect(texts(found)).toEqual(['א"ר אבא', 'רבי חייא']);
    expect(found.filter((l) => l.slug === 'rabbi-yehudah-hanasi')).toEqual([]);
  });
});

describe('a bare title that is the whole name keeps its link', () => {
  it('Rav speaks and the next word starts what he said (Shabbat 55b)', () => {
    const { hebrew, segments_he } = shabbat55b.cachedSource;
    const aligned = injectSegmentMarkers(tokenizeHebrewHtml(hebrew), segments_he);
    const list = listOf(shabbat55b.cachedResult.parsed.instances.map((i) => i.fields));
    const doc = new DOMParser().parseFromString(
      injectRabbiUnderlines(aligned.html, list, segments_he),
      'text/html',
    );
    // "רב: פנחס לא חטא". Not the name "רב פנחס".
    for (const seg of [12, 13]) {
      expect(doc.querySelector(`[data-rabbi="Rav"] [data-seg="${seg}"]`)?.textContent).toBe('רב');
    }
    expect(doc.querySelectorAll('[data-rabbi="Rav Pinchas"]')).toHaveLength(0);
  });

  it('Rav speaks to Kahana (Bava Kamma 117a)', () => {
    // Print: `א"ל רב כהנא עד האידנא`. Sefaria: `אמר ליה רב: כהנא, עד האידנא`.
    const found = links('bava-kamma-117a');
    expect(found).toContainEqual(expect.objectContaining({ text: 'רב', slug: 'rav' }));
    expect(texts(found)).not.toContain('רב כהנא');
  });

  it('Rabbi, then "bar" with a word that is not a father (Megillah 5b)', () => {
    // `רבי בר חמיסר הוה` and `רבי בר ארביסר הוה`.
    expect(links('megillah-5b')).toEqual([
      { text: 'רבי', name: 'Rabbi Yehuda HaNasi', slug: 'rabbi-yehudah-hanasi' },
      { text: 'רבי', name: 'Rabbi Yehuda HaNasi', slug: 'rabbi-yehudah-hanasi' },
    ]);
  });

  it('Rav, the nephew of Rabbi Chiyya (Pesachim 4a)', () => {
    // `רב בר אחוה דר' חייא`.
    expect(links('pesachim-4a')).toEqual([{ text: 'רב', name: 'Rav', slug: 'rav' }]);
  });

  it('Rava, then "a villager who ..." (Megillah 19a)', () => {
    // `ואמר רבא בן כפר שהלך לעיר`.
    expect(links('megillah-19a')).toEqual([{ text: 'רבא', name: 'Rava', slug: 'rava' }]);
  });

  it('Rabbi Meyasha, the grandson of Rabbi Yehoshua ben Levi (Chullin 106b)', () => {
    // `רבי מיישא בר בריה דרבי יהושע בן לוי`.
    expect(links('chullin-106b')).toContainEqual(
      expect.objectContaining({ text: 'רבי מיישא', name: 'Rabbi Meyasha' }),
    );
  });
});

describe('a full name is found in the spelling the print uses', () => {
  it('a prefix letter on רב (Niddah 36a)', () => {
    // `רבינא לרב אשי`. The list also has a one-word `לרב` for Rav.
    const found = links('niddah-36a');
    expect(found).toContainEqual({ text: 'לרב אשי', name: 'Rav Ashi', slug: 'rav-ashi' });
    expect(found.filter((l) => l.slug === 'rav')).toEqual([]);
  });

  it('brackets around a word of the name (Sanhedrin 106b, Moed Katan 8b)', () => {
    expect(links('sanhedrin-106b')).toContainEqual({
      text: 'רב (אשי)',
      name: 'Rav Ashi',
      slug: 'rav-ashi',
    });
    expect(links('moed-katan-8b')).toContainEqual({
      text: 'רבה בר [רב] הונא',
      name: 'Rabbah bar Rav Huna',
      slug: 'rabbah-b-rav-huna',
    });
  });

  it('a name listed with brackets of its own still matches them (Sanhedrin 6a)', () => {
    // The list, written from the print, has `ר' (אמי)` beside `רבי אמי`.
    expect(links('sanhedrin-6a')).toContainEqual(
      expect.objectContaining({ text: 'א"ר (אמי)', name: 'Rabbi Ammi' }),
    );
  });

  it('a name longer than five words (Chullin 54a, Chullin 12a)', () => {
    expect(links('chullin-54a').map((l) => [l.text, l.slug])).toEqual([
      ['רב יצחק בר שמואל בר מרתא', 'rav-yitzchak-b-shmuel-b-marta'],
      ['דרב נחמן', 'rav-nachman-b-yaakov'],
      ['רב', 'rav'],
    ]);
    // Seven words, once spelled out and once with `ר'` inside the name. The
    // word `רבי` alone used to open Rabbi Yehuda HaNasi at both.
    const found = links('chullin-12a');
    const slug = 'rabbi-hanina-b-rabbi-yosei-hagelili';
    expect(found.filter((l) => l.slug === slug).map((l) => l.text)).toEqual([
      'רבי חנינא בנו של רבי יוסי הגלילי',
      "רבי חנינא בנו של ר' יוסי הגלילי",
    ]);
  });

  it("the print's בר' for the list's ברבי (Berakhot 26b)", () => {
    // `ר' יוסי בר' חנינא` used to open Rabbi Yose b. Chalafta.
    expect(links('berakhot-26b')).toEqual([
      { text: "ר' יוסי בר' חנינא", name: 'Rabbi Yosei son of Rabbi Chanina', slug: null },
    ]);
  });

  it('a listed twin with a prefix letter does not cancel the plain name (Sanhedrin 14a)', () => {
    // The list has `ר' יהודה`, `רבי יהודה` and `ורבי יהודה`.
    expect(links('sanhedrin-14a')).toContainEqual(
      expect.objectContaining({ text: "ר' יהודה", slug: 'rabbi-yehudah-b-ilai' }),
    );
  });
});

describe('a short listed name does not stand in for "X bar Y"', () => {
  it('רבי יוחנן בן זכאי is not Rabbi Yochanan bar Nappacha (Berakhot 34b)', () => {
    const found = links('berakhot-34b');
    expect(texts(found)).toContain('רבי יוחנן בן זכאי');
    expect(new Set(found.map((l) => l.slug))).toEqual(new Set(['rabban-yochanan-b-zakkai']));
  });

  it("רבי יוסי בר' יהודה is not Rabbi Yose b. Chalafta (Keritot 2b)", () => {
    // The list, written from the print, has `ר' יוסי בר' יהודה` and `רבי יוסי`.
    // The first time the name is printed it is spelled `רבי יוסי בר' יהודה`,
    // on words the aligner left out of every segment.
    const found = links('keritot-2b');
    expect(found.filter((l) => l.name === 'Rabbi Yose b. Chalafta')).toEqual([]);
    expect(texts(found)).not.toContain('רבי יוסי');
    expect(found.filter((l) => l.name === 'Rabbi Yosei bar Yehuda').map((l) => l.text)).toEqual([
      "רבי יוסי בר' יהודה",
      "ר' יוסי בר' יהודה",
      "ר' יוסי בר' יהודה",
    ]);
  });
});

describe('normalizeHebrew, which place names and other callers share', () => {
  it('still keeps brackets', () => {
    expect(normalizeHebrew('רב (פפא) [אמר]')).toBe('רב (פפא) [אמר]');
  });
});
