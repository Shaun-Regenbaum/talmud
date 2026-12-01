/**
 * Marks and producers that are kept off production on purpose.
 *
 * The Questions chip is being worked on in the open on staging. Until the owner
 * says otherwise it must not appear on talmud.dev, and it must not be able to
 * start paid AI work there. Production has no APP_ENV set, so "hidden" means
 * "not staging and not a local machine". Remove an id from the list to ship it.
 */

/** Mark ids and enrichment ids (including their dotted children) kept off production. */
export const STAGING_ONLY_IDS: readonly string[] = ['questions'];

export function isStagingOnlyId(id: string | undefined | null): boolean {
  if (!id) return false;
  return STAGING_ONLY_IDS.some((s) => id === s || id.startsWith(`${s}.`));
}

/** True when staging-only things must be hidden: production, or any host that is
 *  not staging and not a local machine. */
export function stagingOnlyHidden(env: { APP_ENV?: string }, requestUrl: string): boolean {
  if (env.APP_ENV === 'staging') return false;
  try {
    const host = new URL(requestUrl).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return false;
  } catch {
    /* an unreadable URL is treated as production: hide */
  }
  return true;
}
