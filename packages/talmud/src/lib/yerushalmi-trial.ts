/**
 * The Yerushalmi is a trial. Every Vilna page of a supported tractate can be
 * read, on staging and on talmud.dev, but notes are only written for the pages
 * listed here, so a reader paging through the tractate cannot run up a budget.
 * Notes are written and kept like any Bavli page's (production keeps them for
 * good; staging reads production's). The menu link shows on staging only for
 * now. Add pages here to widen the trial.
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

/** Whether the reader's menu links to the Yerushalmi: staging or a local machine. */
export function yerushalmiInMenuOnHost(hostname: string): boolean {
  return isStagingOrLocalHost(hostname);
}

/**
 * Why no notes may be written for this page, or null when they may. Every
 * entrance that can start notes asks this: a Yerushalmi page must be a trial
 * page, and a name that only looks like a Yerushalmi tractate is refused
 * outright. Bavli pages always get null.
 */
export function notesRefusal(tractate: string, page: string): string | null {
  if (isYerushalmiTractate(tractate)) {
    return notesAllowedOn(tractate, page) ? null : `no notes are written for ${tractate} ${page}`;
  }
  return looksLikeYerushalmi(tractate) ? `unknown tractate: ${tractate}` : null;
}
