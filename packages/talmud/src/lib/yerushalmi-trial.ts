/**
 * The Yerushalmi reader is a staging trial. Every Vilna page of a supported
 * tractate can be read on staging, but notes are only written for the pages
 * listed here, so a reader paging through the tractate cannot run up a budget.
 *
 * The notes themselves are written and kept on production, because staging
 * deletes what it saves after a day and reads production's notes instead.
 * Production still shows no Yerushalmi to the public: only an admin request
 * (the studio secret) reaches a Yerushalmi route there. Add pages here to
 * widen the trial.
 */
import { isYerushalmiTractate, looksLikeYerushalmi } from './sefref/tractates';
import { isStagingOrLocalHost } from './stagingOnly';

export const YERUSHALMI_NOTE_PAGES: Readonly<Record<string, readonly string[]>> = {
  'Jerusalem Talmud Berakhot': ['1a', '1b', '2a', '2b'],
};

/** Whether notes may be written for this page. True for every Bavli page. */
export function notesAllowedOn(tractate: string, page: string): boolean {
  if (!isYerushalmiTractate(tractate)) return true;
  return YERUSHALMI_NOTE_PAGES[tractate]?.includes(page) ?? false;
}

/** Whether this worker serves a Yerushalmi tractate to anyone: staging or a local
 *  machine. On production only an admin request gets through (see index.ts). */
export function yerushalmiOpenInEnv(env: { APP_ENV?: string }): boolean {
  return env.APP_ENV === 'staging' || env.APP_ENV === 'local';
}

/** The client-side twin of yerushalmiOpenInEnv, decided from the page's host. */
export function yerushalmiOpenOnHost(hostname: string): boolean {
  return isStagingOrLocalHost(hostname);
}

/**
 * Why no notes may be written for this page, or null when they may. Every
 * entrance that can start notes asks this: a Yerushalmi page must be a trial
 * page, and a name that only looks like a Yerushalmi tractate is refused
 * outright. Bavli pages always get null. Who may start the notes is decided at
 * the door: on production only an admin request reaches a Yerushalmi route.
 */
export function notesRefusal(tractate: string, page: string): string | null {
  if (isYerushalmiTractate(tractate)) {
    return notesAllowedOn(tractate, page) ? null : `no notes are written for ${tractate} ${page}`;
  }
  return looksLikeYerushalmi(tractate) ? `unknown tractate: ${tractate}` : null;
}
