/** Shared verse-source model (used by the scroll reader and Mikraot Gedolot). */

export type SourceKind = 'rishonim' | 'gemara' | 'midrash';

export interface SourceVerse {
  verse: number;
  rishonim: number;
  rich: boolean;
  gemara: number;
  midrash: number;
}

/** A verse gets a gemara icon at >=2 Talmud citations, a midrash icon at >=5
 *  (a verse can have dozens; the icon flags the synthesis-worthy ones). */
export const GEMARA_MIN = 2;
export const MIDRASH_MIN = 5;

/** Which gutter icons a verse gets, in display order (rishonim, gemara, midrash). */
export function verseKinds(v: SourceVerse): SourceKind[] {
  const k: SourceKind[] = [];
  if (v.rich) k.push('rishonim');
  if (v.gemara >= GEMARA_MIN) k.push('gemara');
  if (v.midrash >= MIDRASH_MIN) k.push('midrash');
  return k;
}

/** Every kind of source a verse has at all, for the buttons in a tapped word's
 *  box. Commentary is always offered: nearly every verse has some, and the list
 *  of counts may not have arrived yet. */
export function availableKinds(v: SourceVerse | undefined): SourceKind[] {
  const kinds: SourceKind[] = ['rishonim'];
  if (v && v.gemara > 0) kinds.push('gemara');
  if (v && v.midrash > 0) kinds.push('midrash');
  return kinds;
}

/**
 * Pick only the standout verses in a chapter for margin icons so the margin
 * stays calm instead of stamping a purple dot on every line. Clicking any
 * verse number still opens Commentary, In the Talmud, and Midrash via tabs.
 */
export function standoutMarginIcons(
  verses: readonly SourceVerse[],
  maxVerses = 6,
): Map<number, SourceKind[]> {
  const scored = verses
    .map((v) => {
      const kinds = verseKinds(v);
      const score =
        (v.rich ? 2 : 0) +
        (v.gemara >= GEMARA_MIN ? v.gemara * 1.5 : 0) +
        (v.midrash >= MIDRASH_MIN ? v.midrash * 0.4 : 0);
      return { verse: v.verse, kinds, score };
    })
    .filter((entry) => entry.kinds.length > 0);

  const cap = Math.min(maxVerses, Math.max(3, Math.ceil(verses.length / 4)));
  const top = scored
    .slice()
    .sort((a, b) => b.score - a.score || a.verse - b.verse)
    .slice(0, cap);

  const out = new Map<number, SourceKind[]>();
  for (const entry of top) out.set(entry.verse, entry.kinds);
  return out;
}

/** Known Bavli tractate names as Sefaria formats them, used to link Talmud
 *  citations straight to talmud.dev instead of bouncing out to Sefaria. */
const BAVLI_TRACTATES = new Set([
  'Berakhot',
  'Shabbat',
  'Eruvin',
  'Pesachim',
  'Rosh Hashanah',
  'Yoma',
  'Sukkah',
  'Beitzah',
  'Taanit',
  'Megillah',
  'Moed Katan',
  'Chagigah',
  'Yevamot',
  'Ketubot',
  'Nedarim',
  'Nazir',
  'Sotah',
  'Gittin',
  'Kiddushin',
  'Bava Kamma',
  'Bava Metzia',
  'Bava Batra',
  'Sanhedrin',
  'Makkot',
  'Shevuot',
  'Avodah Zarah',
  'Horayot',
  'Zevachim',
  'Menachot',
  'Chullin',
  'Bekhorot',
  'Arakhin',
  'Temurah',
  'Keritot',
  'Meilah',
  'Tamid',
  'Niddah',
]);

/** Direct link to talmud.dev for a Bavli reference (e.g. "Sotah 11b:4" ->
 *  "https://talmud.dev/daf/Sotah/11b"), or Sefaria for anything else. */
export function passageHref(ref: string): string {
  const match = ref.trim().match(/^(.+?)\s+(\d+[ab])(?::\d+)?(?:[-–].*)?$/);
  if (match && BAVLI_TRACTATES.has(match[1])) {
    const slug = encodeURIComponent(match[1].replace(/ /g, '_'));
    return `https://talmud.dev/daf/${slug}/${match[2]}`;
  }
  return `https://www.sefaria.org/${ref.replace(/ /g, '.').replace(/:/g, '.')}`;
}

/** Sefaria's page for any reference, whatever punctuation its title holds. */
export function sefariaHref(ref: string): string {
  return `https://www.sefaria.org/${encodeURIComponent(ref.replace(/ /g, '_')).replace(/%3A/g, '.').replace(/%2C/g, ',').replace(/%3B/g, ';')}`;
}

export const KIND_GLYPH: Record<SourceKind, string> = { rishonim: 'ר', gemara: 'ג', midrash: 'מ' };
