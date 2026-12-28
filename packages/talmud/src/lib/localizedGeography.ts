/**
 * The geography piece in French and Spanish.
 *
 * It is computed once, in English, and served to every language. Its sage names
 * are bare labels on a map, so they only need the language's spelling. Its
 * `detail` lines ("Yeshiva of Pumbedita · youth onward") exist in English
 * alone, so they are dropped instead of shown in English; Hebrew ones stay.
 *
 * Everything else in a page view is served as saved. The reader formats prose
 * when it draws it (@corpus/core/text/prose).
 */
import { respell } from '@corpus/core/text/prose';

type MapLang = 'fr' | 'es' | 'ru' | 'it';
const HAS_HEBREW = /[֐-׿]/;

export function localizedGeographyModel<T>(model: T, lang: MapLang): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (k === 'detail' && typeof x === 'string') out[k] = HAS_HEBREW.test(x) ? x : '';
        else if (k === 'name' && typeof x === 'string') out[k] = respell(x, lang);
        else out[k] = walk(x);
      }
      return out;
    }
    return v;
  };
  return walk(model) as T;
}

/** The pieces of a page view, with the geography piece put into `lang`. */
export function localizeGeography<P extends { producerId?: string; parsed?: unknown }>(
  pieces: Record<string, P>,
  lang: MapLang,
): Record<string, P> {
  return Object.fromEntries(
    Object.entries(pieces).map(([k, p]) => [
      k,
      p?.producerId === 'geography' ? { ...p, parsed: localizedGeographyModel(p.parsed, lang) } : p,
    ]),
  );
}
