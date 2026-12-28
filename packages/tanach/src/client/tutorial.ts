import type { TourSeen, TourStep } from '@corpus/ui/TourCoach';
import { createSignal } from 'solid-js';

/**
 * The guided tour's data. The tour (/tutorial) renders the REAL reader pinned
 * to one chapter, and the coach both readers share (@corpus/ui/TourCoach)
 * walks the reader around it. Most steps ask them to do the thing on the real
 * page: tap a rare word, tap a verse number, open the map. The reader reports
 * what is open (`tourSeen`), and the coach moves a step from "asking" to
 * "done" when they do it. Step copy lives in i18n.ts (tour.*).
 */

/** The chapter the tour features. Genesis 12, Abram's call: a short, famous
 *  chapter with rare words the commentators discuss, a full set of
 *  commentaries on every verse, six named passages, and a journey across
 *  seven places for the map. */
export const FEATURED_CHAPTER = { book: 'Genesis', chapter: 12 } as const;

/** The rare word the tour suggests: the first one the commentators say
 *  something about (a solid underline), or failing that the first rare word. */
export function tourDemoWord(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return (
    document.querySelector<HTMLElement>('.scroll-band .rw.rw-n') ??
    document.querySelector<HTMLElement>('.scroll-band .rw')
  );
}

/** The verse number the tour points at: the chapter's first. */
export function tourDemoVerse(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('.scroll-band .vtext .vnum');
}

/** The passage title in the margin the tour points at: the chapter's first. */
export function tourDemoSection(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('.evt-margin');
}

/** Button names the tour's copy mentions, as `{placeholder}` → the i18n key of
 *  the real button. The coach fills them in from the live interface, so the
 *  tour cannot fall out of step with a renamed button. */
export const TOUR_LABEL_KEYS = {
  geography: 'placesAndFinds',
  parsha: 'parsha',
  more: 'more',
  help: 'tour.help',
} as const;

/**
 * The ordered walk. On a phone it is six cards. A computer adds one, because
 * only a wide screen has room for the passage titles in the margin.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    titleKey: 'tour.welcome.title',
    bodyKey: 'tour.welcome.body',
  },
  {
    id: 'word',
    titleKey: 'tour.word.title',
    titleKeyMobile: 'tour.word.titleMobile',
    bodyKey: 'tour.word.body',
    // The word's card opens below it, so the word goes to the top of the free
    // area (the default) and the card has the room underneath.
    ring: tourDemoWord,
    tryIt: {
      // Any rare word in the text will do, not only the ringed one.
      open: '.scroll-band',
      done: (seen) => seen.popup === 'word',
      demo: 'word',
      doneTitleKey: 'tour.word.doneTitle',
      doneBodyKey: 'tour.word.doneBody',
      doneBodyKeyMobile: 'tour.word.doneBodyMobile',
    },
  },
  {
    id: 'verse',
    titleKey: 'tour.verse.title',
    titleKeyMobile: 'tour.verse.titleMobile',
    bodyKey: 'tour.verse.body',
    bodyKeyMobile: 'tour.verse.bodyMobile',
    ring: tourDemoVerse,
    tryIt: {
      done: (seen) => seen.note === 'rishonim',
      demo: 'verse',
      doneTitleKey: 'tour.verse.doneTitle',
      doneBodyKey: 'tour.verse.doneBody',
      doneBodyKeyMobile: 'tour.verse.doneBodyMobile',
    },
  },
  {
    id: 'section',
    only: 'computer',
    // A window too narrow for its margins shows no passage titles.
    skip: () => !tourDemoSection(),
    titleKey: 'tour.section.title',
    bodyKey: 'tour.section.body',
    ring: tourDemoSection,
    tryIt: {
      done: (seen) => seen.note === 'section',
      demo: 'section',
      doneTitleKey: 'tour.section.doneTitle',
      doneBodyKey: 'tour.section.doneBody',
    },
  },
  {
    id: 'map',
    titleKey: 'tour.map.title',
    bodyKey: 'tour.map.body',
    bodyKeyMobile: 'tour.map.bodyMobile',
    ring: '[data-tour="pill-geography"]',
    tryIt: {
      done: (seen) => seen.note === 'geography',
      demo: 'map',
      doneTitleKey: 'tour.map.doneTitle',
      doneBodyKey: 'tour.map.doneBody',
    },
  },
  {
    id: 'nav',
    titleKey: 'tour.nav.title',
    bodyKey: 'tour.nav.body',
    ring: '.ui-reader-header',
    header: true,
  },
  {
    id: 'finish',
    titleKey: 'tour.finish.title',
    bodyKey: 'tour.finish.body',
  },
];

/** What the reader has open right now. The reader on the tour page writes it;
 *  the coach reads it to tell when a step has been done. */
const [tourSeen, setTourSeen] = createSignal<TourSeen>({ popup: null, note: null });

export { setTourSeen, tourSeen };

/** What the coach may ask of the reader behind it. */
export interface TourReader {
  /** Close every popup and panel and return to the featured chapter. */
  clear: () => void;
}

// The reader on the tour page registers itself here. A plain variable, not a
// signal: the coach only ever calls it from a step change or a button.
let reader: TourReader | null = null;

export function setTourReader(next: TourReader | null): void {
  reader = next;
}

export function tourReader(): TourReader | null {
  return reader;
}
