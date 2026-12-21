// @vitest-environment jsdom
import { cleanup, render } from '@solidjs/testing-library';
import { createEffect, createRoot, createSignal, flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t, UI_LANGS } from '../../src/client/i18n';
import { FR } from '../../src/client/i18n-fr';
import { TutorialCoach } from '../../src/client/TutorialCoach';
import {
  hasCompletedTutorial,
  setTutorialSeen,
  TOUR_LABEL_KEYS,
  TOUR_STEPS,
  type TourSeen,
  TUTORIAL_CLOSE_NOTE_EVENT,
  TUTORIAL_OPEN_NOTE_EVENT,
  TUTORIAL_TAP_EVENT,
  tutorialSeen,
} from '../../src/client/tutorial';

/** Stands in for the embedded reader. Like DafViewer, it keeps its own state,
 *  changes it when the coach asks, and reports what is open from an effect, so
 *  the report lands a beat after the request, as it does in the real reader. */
function fakeReader(): { stop: () => void; open: (seen: Partial<TourSeen>) => void } {
  const [popup, setPopup] = createSignal<TourSeen['popup']>(null);
  const [note, setNote] = createSignal<string | null>(null);
  const dispose = createRoot((d) => {
    createEffect(
      (): TourSeen => ({ popup: popup(), note: note() }),
      (seen) => {
        setTutorialSeen(seen);
      },
    );
    return d;
  });
  const onTap = (e: Event) => {
    const kind = (e as CustomEvent<{ kind: string }>).detail.kind;
    setPopup(kind === 'clear' ? null : kind === 'name' ? 'rabbi' : 'word');
  };
  // Both a section's argument and the Overview button open the same kind of note.
  const onOpen = () => setNote('argument-overview');
  const onClose = () => setNote(null);
  window.addEventListener(TUTORIAL_TAP_EVENT, onTap);
  window.addEventListener(TUTORIAL_OPEN_NOTE_EVENT, onOpen);
  window.addEventListener(TUTORIAL_CLOSE_NOTE_EVENT, onClose);
  return {
    stop: () => {
      window.removeEventListener(TUTORIAL_TAP_EVENT, onTap);
      window.removeEventListener(TUTORIAL_OPEN_NOTE_EVENT, onOpen);
      window.removeEventListener(TUTORIAL_CLOSE_NOTE_EVENT, onClose);
      dispose();
    },
    /** The reader does something on the page themselves. */
    open: (seen) => {
      if ('popup' in seen) setPopup(seen.popup ?? null);
      if ('note' in seen) setNote(seen.note ?? null);
      settle();
    },
  };
}

/** Let every queued change land: the reader's report reaches the coach one
 *  flush after the reader's own state changes. */
function settle(): void {
  for (let n = 0; n < 4; n++) flush();
}

const card = () => document.querySelector('.tour-card') as HTMLElement;
const title = () => card().querySelector('.tour-title')?.textContent;
const button = (label: string) =>
  Array.from(card().querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
const press = (label: string) => {
  const b = button(label);
  if (!b) throw new Error(`no "${label}" button; the card shows: ${card().textContent}`);
  b.click();
  settle();
  // The coach starts watching one tick after a step begins.
  vi.advanceTimersByTime(1);
  settle();
};
const stepId = () => document.documentElement.getAttribute('data-tour-step');

describe('the guided tour', () => {
  let reader: ReturnType<typeof fakeReader>;
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/tutorial');
    reader = fakeReader();
    render(() => <TutorialCoach />);
    settle();
    vi.advanceTimersByTime(1);
    settle();
  });
  afterEach(() => {
    cleanup();
    reader.stop();
    vi.useRealTimers();
  });

  it('opens on a welcome card that only offers to start', () => {
    expect(stepId()).toBe('welcome');
    expect(button(t('tutorial.start'))).toBeTruthy();
    expect(button(t('tutorial.back'))).toBeUndefined();
  });

  it('asks the reader to do the step, and offers Next only once they have', () => {
    press(t('tutorial.start'));
    expect(stepId()).toBe('word');
    expect(title()).toBe(t('tutorial.word.title'));
    expect(button(t('tutorial.showMe'))).toBeTruthy();
    expect(button(t('tutorial.next'))).toBeUndefined();

    // The reader taps a word on the page: a translation popup opens.
    reader.open({ popup: 'word' });
    expect(title()).toBe(t('tutorial.word.doneTitle'));
    expect(button(t('tutorial.next'))).toBeTruthy();
    expect(button(t('tutorial.showMe'))).toBeUndefined();
  });

  it('stays done for the rest of the step when the reader closes what they opened', () => {
    press(t('tutorial.start'));
    reader.open({ popup: 'word' });
    reader.open({ popup: null });
    expect(title()).toBe(t('tutorial.word.doneTitle'));
  });

  it('does the step for the reader on Show me', () => {
    press(t('tutorial.start'));
    press(t('tutorial.showMe'));
    expect(tutorialSeen().popup).toBe('word');
    expect(title()).toBe(t('tutorial.word.doneTitle'));
  });

  it('offers Next when Show me cannot do the step, so the reader is never stuck', () => {
    press(t('tutorial.start'));
    // The page's notes never loaded: the reader has nothing to open.
    reader.stop();
    press(t('tutorial.showMe'));
    expect(button(t('tutorial.next'))).toBeUndefined();
    vi.advanceTimersByTime(3000);
    settle();
    expect(title()).toBe(t('tutorial.word.title'));
    expect(button(t('tutorial.next'))).toBeTruthy();
    reader = fakeReader();
  });

  it('does not count the wrong thing: a name popup is not a translation', () => {
    press(t('tutorial.start'));
    reader.open({ popup: 'rabbi' });
    expect(title()).toBe(t('tutorial.word.title'));
  });

  it('clears what one step opened before the next step starts watching', () => {
    press(t('tutorial.start'));
    press(t('tutorial.showMe'));
    press(t('tutorial.next'));
    expect(stepId()).toBe('note');
    press(t('tutorial.showMe'));
    expect(tutorialSeen().note).toBe('argument-overview');
    expect(title()).toBe(t('tutorial.note.doneTitle'));

    // The open note is exactly what the next step asks for. It must be closed
    // and asked for again, not counted as already done.
    press(t('tutorial.next'));
    expect(stepId()).toBe('overview');
    expect(tutorialSeen().note).toBeNull();
    expect(title()).toBe(t('tutorial.overview.title'));
    expect(button(t('tutorial.showMe'))).toBeTruthy();
  });

  it('goes back to asking when the reader steps back', () => {
    press(t('tutorial.start'));
    press(t('tutorial.showMe'));
    press(t('tutorial.next'));
    press(t('tutorial.back'));
    expect(stepId()).toBe('word');
    expect(tutorialSeen().popup).toBeNull();
    expect(title()).toBe(t('tutorial.word.title'));
  });

  it('moves on the arrow keys without letting the page behind turn', () => {
    // The reader behind the tour turns the page on the same keys.
    const pageTurn = vi.fn();
    window.addEventListener('keydown', pageTurn);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    window.removeEventListener('keydown', pageTurn);
    settle();
    expect(stepId()).toBe('word');
    expect(pageTurn).not.toHaveBeenCalled();
  });

  it('leaves arrow keys alone while the reader types in a note', () => {
    const input = document.body.appendChild(document.createElement('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    input.remove();
    settle();
    expect(stepId()).toBe('welcome');
  });

  it('walks every step to the end, then returns to the reader and remembers', () => {
    press(t('tutorial.start'));
    for (const step of TOUR_STEPS.slice(1, -1)) {
      expect(stepId()).toBe(step.id);
      if (step.tryIt) press(t('tutorial.showMe'));
      press(t('tutorial.next'));
    }
    expect(stepId()).toBe('finish');
    expect(hasCompletedTutorial()).toBe(false);
    press(t('tutorial.finish.action'));
    expect(hasCompletedTutorial()).toBe(true);
    expect(window.location.pathname).toBe('/');
  });

  it('ends early from any step', () => {
    press(t('tutorial.start'));
    press(t('tutorial.close'));
    expect(hasCompletedTutorial()).toBe(true);
    expect(window.location.pathname).toBe('/');
  });
});

describe('the tour copy', () => {
  afterEach(() => {
    setLang('en');
    flush();
  });

  // The French file lists every catalog key (tests/i18n-french-parity.test.ts).
  const tourKeys = Object.keys(FR).filter(
    (k) => k.startsWith('tutorial.') && !k.startsWith('tutorial.banner.'),
  );

  it('has text for every title and body a step can show', () => {
    const keys = TOUR_STEPS.flatMap((s) => [
      s.titleKey,
      s.titleKeyMobile,
      s.bodyKey,
      s.bodyKeyMobile,
      s.tryIt?.doneTitleKey,
      s.tryIt?.doneBodyKey,
      s.tryIt?.doneBodyKeyMobile,
    ]).filter((k): k is string => !!k);
    // t() hands back the key itself when the catalog has no entry.
    expect(keys.filter((k) => t(k) === k)).toEqual([]);
  });

  it('names real buttons: every label it points at exists in the interface', () => {
    const labelKeys = Object.values(TOUR_LABEL_KEYS);
    expect(labelKeys.filter((k) => t(k) === k)).toEqual([]);
  });

  it.each(UI_LANGS)('only uses button names the coach fills in (%s)', (language) => {
    // A misspelt {placeholder} would reach the reader as raw braces.
    const known = new Set([...Object.keys(TOUR_LABEL_KEYS), 'n', 'total']);
    setLang(language);
    flush();
    const used = tourKeys.flatMap((k) => [...t(k).matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1]));
    expect(tourKeys.length).toBeGreaterThan(30);
    expect(used.length).toBeGreaterThan(5);
    expect([...new Set(used)].filter((name) => !known.has(name))).toEqual([]);
  });
});
