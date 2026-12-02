/**
 * Pick the site language from the browser's language list, so a visitor whose
 * browser is set to French or Hebrew opens the site in it. The list is in the
 * visitor's order of preference, so the first language the site has wins, and a
 * browser that prefers English first stays on English.
 */
export type SiteLang = 'en' | 'he' | 'fr';

export function detectBrowserLang(languages: readonly string[] | undefined): SiteLang | null {
  for (const raw of languages ?? []) {
    // "fr-CA" -> "fr"; "iw" is the old code for Hebrew.
    const base = raw.toLowerCase().split('-')[0];
    if (base === 'fr') return 'fr';
    if (base === 'he' || base === 'iw') return 'he';
    if (base === 'en') return 'en';
  }
  return null;
}
