/**
 * Where a browser on an alias hostname should go.
 *
 * talmud.shaunregenbaum.com is an old name for the site and moves to the public
 * name unchanged. francais.talmud.dev was the French site before French became
 * a language of the main one, so it moves to the public name with French turned
 * on. The machine surfaces (/mcp, /api/*) and anything that is not a plain page
 * load keep answering on every hostname: a redirect would ask a client to
 * re-issue a POST, which not every client does.
 */

const LEGACY_HOSTS = new Set(['talmud.shaunregenbaum.com']);
const LANGUAGE_HOSTS = new Map([
  ['francais.talmud.dev', 'fr'],
  ['espanol.talmud.dev', 'es'],
  ['russkiy.talmud.dev', 'ru'],
  ['italiano.talmud.dev', 'it'],
]);

/** The URL to redirect to, or null to serve the request here. */
export function aliasRedirect(
  requestUrl: string,
  method: string,
  canonicalHost: string,
): string | null {
  const url = new URL(requestUrl);
  const legacy = LEGACY_HOSTS.has(url.hostname);
  const language = LANGUAGE_HOSTS.get(url.hostname);
  if (!legacy && !language) return null;
  if (url.pathname === '/mcp' || url.pathname.startsWith('/api/')) return null;
  // Language hosts only redirect page loads. Legacy hosts always have.
  if (language && method !== 'GET' && method !== 'HEAD') return null;
  url.hostname = canonicalHost;
  if (language && !url.searchParams.has('lang')) url.searchParams.set('lang', language);
  return url.toString();
}
