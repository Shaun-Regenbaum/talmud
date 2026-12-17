/**
 * The Yerushalmi reader is a staging trial. Every Vilna page of a supported
 * tractate can be read, but notes are only written for the pages listed here,
 * so a reader paging through the tractate cannot run up the staging budget.
 * Production shows no Yerushalmi at all. Add pages here to widen the trial.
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

/** Whether this worker may serve a Yerushalmi tractate at all: staging or a local machine. */
export function yerushalmiOpenInEnv(env: { APP_ENV?: string }): boolean {
  return env.APP_ENV === 'staging' || env.APP_ENV === 'local';
}

/** The client-side twin of yerushalmiOpenInEnv, decided from the page's host. */
export function yerushalmiOpenOnHost(hostname: string): boolean {
  return isStagingOrLocalHost(hostname);
}

/**
 * Why no notes may be written for this page, or null when they may. Every
 * entrance that can start notes asks this: a Yerushalmi page needs staging and
 * a trial page, and a name that only looks like a Yerushalmi tractate is
 * refused outright. Bavli pages always get null.
 */
export function notesRefusal(
  env: { APP_ENV?: string },
  tractate: string,
  page: string,
): string | null {
  if (isYerushalmiTractate(tractate)) {
    if (!yerushalmiOpenInEnv(env)) return 'not available here';
    if (!notesAllowedOn(tractate, page)) return `no notes are written for ${tractate} ${page}`;
    return null;
  }
  return looksLikeYerushalmi(tractate) ? `unknown tractate: ${tractate}` : null;
}
