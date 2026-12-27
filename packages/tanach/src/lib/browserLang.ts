/**
 * Pick the site language from the browser's language list, so a visitor whose
 * browser is set to a supported language opens the site in it. The list is in the
 * visitor's order of preference, so the first language the site has wins, and a
 * browser that prefers English first stays on English.
 */
import { type ContentLang, isContentLang } from '@corpus/core/cache/lang';

export function detectBrowserLang(
  languages: readonly (string | undefined)[] | undefined,
): ContentLang | null {
  for (const raw of languages ?? []) {
    if (typeof raw !== 'string' || !raw) continue;
    // "fr-CA" -> "fr"; "iw" is the old code for Hebrew.
    const base = raw.toLowerCase().split('-')[0];
    if (base === 'iw') return 'he';
    if (isContentLang(base)) return base;
  }
  return null;
}
