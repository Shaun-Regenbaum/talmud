/**
 * Marks and producers that are kept off production on purpose.
 *
 * Shared by the worker (registry lists, /api/run, and the generation chokepoint)
 * and the client (the per-card Q&A box). Production has no APP_ENV set, so
 * "hidden" means "not staging and not a local machine". Remove an id from the
 * list to ship it.
 *
 * - questions: the Questions chip, still being worked on.
 * - every `*.qa` and `*.suggested-questions` producer: the per-card "ask a
 *   question" box and its suggested questions, same reason.
 * - biyun, chart, yerushalmi: archived marks; not shown or run on production.
 */

/** Mark ids and enrichment ids (including their dotted children) kept off production. */
export const STAGING_ONLY_IDS: readonly string[] = ['questions', 'biyun', 'chart', 'yerushalmi'];

export function isStagingOnlyId(id: string | undefined | null): boolean {
  if (!id) return false;
  if (id.endsWith('.qa') || id.endsWith('.suggested-questions')) return true;
  return STAGING_ONLY_IDS.some((s) => id === s || id.startsWith(`${s}.`));
}

/** True when the host is staging or a local machine, where staging-only things show. */
export function isStagingOrLocalHost(hostname: string): boolean {
  return (
    hostname.startsWith('staging.') ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]'
  );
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

/** The generation chokepoint has no reader URL (queue and workflow jobs run with
 *  an internal one), so it decides from APP_ENV alone: staging-only producers
 *  generate only on staging, or locally when `.dev.vars` sets APP_ENV=local. */
export function stagingOnlyBlockedInRun(env: { APP_ENV?: string }): boolean {
  return env.APP_ENV !== 'staging' && env.APP_ENV !== 'local';
}

/** Thrown when production is asked to generate a staging-only producer. */
export class StagingOnlyProducerError extends Error {
  constructor(id: string) {
    super(`${id} is not available on production`);
    this.name = 'StagingOnlyProducerError';
  }
}
