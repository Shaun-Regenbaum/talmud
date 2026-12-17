/**
 * The Yerushalmi reader is a staging trial. Every Vilna page of a supported
 * tractate can be read, but notes are only written for the pages listed here,
 * so a reader paging through the tractate cannot run up the staging budget.
 * Production shows no Yerushalmi at all. Add pages here to widen the trial.
 */
import { isYerushalmiTractate } from './sefref/tractates';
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
