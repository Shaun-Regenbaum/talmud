import type { TourSeen, TourStep } from '@corpus/ui/TourCoach';
import { createSignal } from 'solid-js';

export type { TourSeen, TourStep } from '@corpus/ui/TourCoach';

/**
 * Tutorial data + persistence. The walkthrough (#tutorial) renders the REAL
 * reader pinned to a fixed daf, and a coach (TutorialCoach.tsx) walks you
 * around it. Most steps ask the reader to do the thing on the real page: tap a
 * word, open a margin note, open the Overview, tap a rabbi's name. The coach
 * watches what the reader has open (`tutorialSeen`) and moves a step from
 * "asking" to "done" when they do it. This file carries the featured daf, the
 * ordered step list, the events the coach drives the reader with, and two
 * localStorage flags. Step copy lives in the i18n catalogs (tutorial.*).
 *
 * What the browser remembers about the tour (finished, bar dismissed) is in
 * @corpus/ui/TourBanner.
 */

/** The daf the tutorial features — pinned so the marks/notes are warm and the
 *  coach always points at the same, known content. Berakhot 8a: a rich early
 *  daf (the "time of favour", the worth of the synagogue, shnayim mikra) with
 *  argument, halacha, aggada, quoted verses, and many named rabbis — so every
 *  note type is represented. */
export const FEATURED_DAF = { tractate: 'Berakhot', page: '8a' } as const;

/** Which real note "Show me" opens. The coach asks the embedded DafViewer to
 *  open it; the reader sees the genuine panel / drawer. */
export type TourNote = 'overview' | 'argument';

/** A small legend drawn inside the coach card: the kinds of margin note, or
 *  the colours of the rabbis' names. */
export type TourSupplement = 'icons' | 'spectrum';

/** What "Show me" does for a step (a step's `tryIt.demo`). */
export type TourDemo = 'word' | 'pod' | 'overview' | 'name';

/** Button names the tour's copy mentions, as `{placeholder}` → the catalog key
 *  of the real button. The coach fills them in from the live interface, so the
 *  tour cannot fall out of step with a renamed button. */
export const TOUR_LABEL_KEYS = {
  overview: 'overview.chip',
  menu: 'header.drawer.expand',
  more: 'header.more',
  help: 'tutorial.help',
  today: 'header.todaysDaf',
  report: 'bugreport.open',
  profile: 'translation.seeProfile',
} as const;

/** The word the tour suggests, and the one "Show me" translates: a plain word
 *  a bit past the opening of the main text, never part of a name or a place
 *  (those open a different popup on a phone). */
export function tutorialDemoWord(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let words = Array.from(document.querySelectorAll<HTMLElement>('.daf-main .daf-text .daf-word'));
  if (words.length < 4) words = Array.from(document.querySelectorAll<HTMLElement>('.daf-word'));
  if (words.length < 4) return null;
  const start = Math.floor(words.length * 0.4);
  for (let i = start; i < words.length; i++) {
    if (!words[i].closest('.rabbi-underline, .city-marker')) return words[i];
  }
  return words[start];
}

/** The rabbi's name the tour points at: one from the middle of the main text,
 *  so it is not crammed against the top of the page. A name the reader has a
 *  full page for is preferred over one known only from an unchecked machine
 *  reading (those carry a `local:` / `reading:` / `proposal:` id and open a
 *  much thinner card). */
export function tutorialDemoName(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const pick = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel));
  let names = pick('.daf-main span.rabbi-underline[data-rabbi]');
  if (!names.length) names = pick('span.rabbi-underline[data-rabbi]');
  const known = names.filter((el) => {
    const slug = el.getAttribute('data-rabbi-slug');
    return !!slug && !/^(local|reading|proposal):/.test(slug);
  });
  const pool = known.length ? known : names;
  return pool[Math.floor(pool.length / 2)] ?? null;
}

/** The first margin icons on the page. At rest the ring goes around the
 *  icons; once they spread open it goes around the pod they spread into, not
 *  the wider forgiving edge around it. */
export function tutorialDemoPod(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const hit = document.querySelector<HTMLElement>('[data-tour="gutter"]');
  const pod = hit?.closest<HTMLElement>('.margin-pod');
  if (!pod?.classList.contains('is-open')) return hit;
  return pod.querySelector<HTMLElement>('.margin-pod-bg') ?? hit;
}

/**
 * The ordered walk. Four steps are done by the reader on the real page; the
 * header step only points, because choosing another page would leave the tour.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    titleKey: 'tutorial.welcome.title',
    bodyKey: 'tutorial.welcome.body',
  },
  {
    id: 'word',
    titleKey: 'tutorial.word.title',
    titleKeyMobile: 'tutorial.word.titleMobile',
    bodyKey: 'tutorial.word.body',
    ring: tutorialDemoWord,
    place: 'low',
    cardBelow: true,
    tryIt: {
      open: '.daf-surface',
      done: (seen) => seen.popup === 'word',
      demo: 'word',
      doneTitleKey: 'tutorial.word.doneTitle',
      doneBodyKey: 'tutorial.word.doneBody',
      doneBodyKeyMobile: 'tutorial.word.doneBodyMobile',
    },
  },
  {
    id: 'note',
    titleKey: 'tutorial.note.title',
    bodyKey: 'tutorial.note.body',
    bodyKeyMobile: 'tutorial.note.bodyMobile',
    ring: tutorialDemoPod,
    place: 'roomy',
    tryIt: {
      done: (seen) => seen.note !== null,
      demo: 'pod',
      doneTitleKey: 'tutorial.note.doneTitle',
      doneBodyKey: 'tutorial.note.doneBody',
      doneSupplement: 'icons',
    },
  },
  {
    id: 'overview',
    titleKey: 'tutorial.overview.title',
    bodyKey: 'tutorial.overview.body',
    bodyKeyMobile: 'tutorial.overview.bodyMobile',
    ring: '[data-tour="chip-overview"]',
    tryIt: {
      done: (seen) => seen.note === 'argument-overview',
      demo: 'overview',
      doneTitleKey: 'tutorial.overview.doneTitle',
      doneBodyKey: 'tutorial.overview.doneBody',
      doneBodyKeyMobile: 'tutorial.overview.doneBodyMobile',
    },
  },
  {
    id: 'names',
    titleKey: 'tutorial.names.title',
    bodyKey: 'tutorial.names.body',
    bodyKeyMobile: 'tutorial.names.bodyMobile',
    ring: tutorialDemoName,
    place: 'low',
    supplement: 'spectrum',
    tryIt: {
      // A phone shows a small popup with the name; a computer opens the card
      // (a thinner one for a name known only from a machine reading).
      done: (seen) =>
        seen.popup === 'rabbi' || seen.note === 'rabbi' || seen.note === 'source-person',
      demo: 'name',
      doneTitleKey: 'tutorial.names.doneTitle',
      doneBodyKey: 'tutorial.names.doneBody',
      doneBodyKeyMobile: 'tutorial.names.doneBodyMobile',
    },
  },
  {
    id: 'nav',
    titleKey: 'tutorial.nav.title',
    bodyKey: 'tutorial.nav.body',
    bodyKeyMobile: 'tutorial.nav.bodyMobile',
    ring: '.ui-reader-header',
    header: true,
  },
  {
    id: 'finish',
    titleKey: 'tutorial.finish.title',
    bodyKey: 'tutorial.finish.body',
    bodyKeyMobile: 'tutorial.finish.bodyMobile',
  },
];

/** Custom events the embedded DafViewer listens for. "Show me" opens a real
 *  note — a side panel on desktop, a drawer on mobile — and the coach closes
 *  it again when the step changes or the tour ends. The header events
 *  open/collapse the mobile top drawer (no-op on desktop). */
export const TUTORIAL_OPEN_NOTE_EVENT = 'tutorial-open-note'; // detail: { note: TourNote }
export const TUTORIAL_CLOSE_NOTE_EVENT = 'tutorial-close-note';
export const TUTORIAL_HEADER_EVENT = 'tutorial-header'; // detail: { open: boolean }
/** Ask the embedded DafViewer to act as if the reader had tapped the suggested
 *  word or the suggested name, or to clear whatever popup is open. */
export const TUTORIAL_TAP_EVENT = 'tutorial-tap'; // detail: { kind: 'word'|'name'|'clear' }

export function triggerTutorialTap(kind: 'word' | 'name' | 'clear'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TUTORIAL_TAP_EVENT, { detail: { kind } }));
}

/** Ask the embedded DafViewer to open a real note of the given kind. */
export function openTutorialNote(note: TourNote): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TUTORIAL_OPEN_NOTE_EVENT, { detail: { note } }));
}

/** Close the note opened for the tour. */
export function closeTutorialNote(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TUTORIAL_CLOSE_NOTE_EVENT));
}

/** Open or collapse the mobile top header drawer (tractate / nav / language). */
export function setTutorialHeader(open: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TUTORIAL_HEADER_EVENT, { detail: { open } }));
}

/** What the reader has open right now. The embedded DafViewer writes it; the
 *  coach reads it to tell when a step has been done. */
const [tutorialSeen, setTutorialSeen] = createSignal<TourSeen>({ popup: null, note: null });

export { setTutorialSeen, tutorialSeen };

/** While the tour is running, QAPanels pre-fetch a few of their suggested
 *  answers in the background so a question in an open note clicks through
 *  instantly instead of generating on demand. The coach toggles this. */
const [tutorialPrefetch, setTutorialPrefetch] = createSignal(false);

export { setTutorialPrefetch, tutorialPrefetch };

/** While the tour is running, an open note panel / drawer is lifted above the
 *  coach's click-shield so the reader can scroll and explore it (the shield
 *  otherwise swallows all interaction). The coach toggles this. */
const [tutorialNoteInteractive, setTutorialNoteInteractive] = createSignal(false);

// What this browser remembers about the tour is shared with Tanach's reader
// (each site keeps its own copy). The names below are Talmud's older ones.
export {
  markTourBannerDismissed as markBannerDismissed,
  markTourCompleted as markCompleted,
  tourBannerDismissed as hasDismissedBanner,
  tourCompleted as hasCompletedTutorial,
} from '@corpus/ui/TourBanner';
export { setTutorialNoteInteractive, tutorialNoteInteractive };
