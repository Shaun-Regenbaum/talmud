import { render } from '@solidjs/web';
import { createEffect, createRoot, createSignal, flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type MessageKey, t } from '../src/client/i18n';
import { TutorialCoach } from '../src/client/TutorialCoach';
import {
  setTourReader,
  setTourSeen,
  TOUR_LABEL_KEYS,
  TOUR_STEPS,
  type TourReader,
} from '../src/client/tutorial';

/** Stands in for the reader on the tour page. Like App, it keeps its own
 *  state and reports what is open from an effect, so the report lands a beat
 *  after the change. "Show me" clicks real controls, so the page gets the
 *  three the tour clicks: a rare word, a verse number and the map button. */
function fakeReader() {
  const [popup, setPopup] = createSignal<string | null>(null);
  const [note, setNote] = createSignal<string | null>(null);
  const dispose = createRoot((d) => {
    createEffect(
      () => ({ popup: popup(), note: note() }),
      (seen) => {
        setTourSeen(seen);
      },
    );
    return d;
  });
  const page = document.createElement('div');
  page.innerHTML = `
    <button data-tour="pill-geography" type="button">Geography</button>
    <div class="scroll-band">
      <span class="vtext" data-vn="1"><span class="vnum">א</span>
        <span class="rw rw-n">ומקללך</span></span>
    </div>
    <button class="evt-margin" type="button">The Call of Abram</button>`;
  document.body.appendChild(page);
  const on = (selector: string, act: () => void) =>
    page.querySelector(selector)?.addEventListener('click', act);
  on('.rw', () => setPopup('word'));
  on('.vnum', () => setNote('rishonim'));
  on('.evt-margin', () => setNote('section'));
  on('[data-tour="pill-geography"]', () => setNote('geography'));
  const reader: TourReader = {
    clear: () => {
      setPopup(null);
      setNote(null);
    },
  };
  setTourReader(reader);
  return {
    stop: () => {
      setTourReader(null);
      page.remove();
      dispose();
    },
    open: (seen: { popup?: string | null; note?: string | null }) => {
      if ('popup' in seen) setPopup(seen.popup ?? null);
      if ('note' in seen) setNote(seen.note ?? null);
      settle();
    },
    popup,
    note,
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
const en = (key: MessageKey) => t(key, 'en');

describe('the Tanach guided tour', () => {
  let reader: ReturnType<typeof fakeReader>;
  let dispose: () => void;
  const mount = (width: number) => {
    // The coach asks the browser whether this is a phone-width screen.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px') ? width <= 767 : false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const root = document.body.appendChild(document.createElement('div'));
    const stop = render(() => <TutorialCoach lang="en" />, root);
    dispose = () => {
      stop();
      root.remove();
    };
    settle();
    vi.advanceTimersByTime(1);
    settle();
  };
  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom lays nothing out and cannot scroll. The coach scrolls its target
    // into view before a step, which is not what these tests are about.
    Element.prototype.scrollIntoView = () => {};
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    window.localStorage.clear();
    window.history.replaceState(null, '', '/tutorial');
    reader = fakeReader();
  });
  afterEach(() => {
    dispose();
    reader.stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Take every step with "Show me" and return the ids met on the way. */
  const walk = () => {
    const met: (string | null)[] = [stepId()];
    press(en('tour.start'));
    while (stepId() !== 'finish') {
      met.push(stepId());
      if (button(en('tour.showMe'))) press(en('tour.showMe'));
      press(en('tour.next'));
    }
    met.push(stepId());
    return met;
  };

  it('is six cards on a phone, with no step for the margin titles a phone does not have', () => {
    mount(390);
    expect(walk()).toEqual(['welcome', 'word', 'verse', 'map', 'nav', 'finish']);
  });

  it('adds the passage note on a computer', () => {
    mount(1280);
    expect(walk()).toEqual(['welcome', 'word', 'verse', 'section', 'map', 'nav', 'finish']);
  });

  it('passes over the passage note when the window is too narrow for margin titles', () => {
    // Between a phone and a full-width window the reader drops its margin titles.
    document.querySelector('.evt-margin')?.remove();
    mount(900);
    expect(walk()).toEqual(['welcome', 'word', 'verse', 'map', 'nav', 'finish']);
  });

  it('keeps the keyboard off the book picker while the tour is up, and gives it back', () => {
    const header = document.body.appendChild(document.createElement('header'));
    header.className = 'ui-reader-header';
    mount(1280);
    // The coach measures (and locks) on the frame after a step begins.
    vi.advanceTimersByTime(300);
    expect(header.inert).toBe(true);
    dispose();
    dispose = () => {};
    expect(header.inert).toBe(false);
    header.remove();
  });

  it('asks for a tap, and offers Next only once the reader has done it', () => {
    mount(390);
    press(en('tour.start'));
    expect(title()).toBe(en('tour.word.titleMobile'));
    expect(button(en('tour.next'))).toBeUndefined();
    // The reader taps a rare word on the page: its card opens.
    reader.open({ popup: 'word' });
    expect(title()).toBe(en('tour.word.doneTitle'));
    expect(button(en('tour.next'))).toBeTruthy();
  });

  it('does not count a translation as the rare-word card', () => {
    mount(1280);
    press(en('tour.start'));
    reader.open({ popup: 'translation' });
    expect(title()).toBe(en('tour.word.title'));
  });

  it('clears the page before each step, so an open panel is not counted twice', () => {
    mount(390);
    press(en('tour.start'));
    press(en('tour.showMe'));
    press(en('tour.next'));
    press(en('tour.showMe'));
    expect(reader.note()).toBe('rishonim');
    press(en('tour.next'));
    expect(stepId()).toBe('map');
    expect(reader.note()).toBeNull();
    expect(title()).toBe(en('tour.map.title'));
  });

  it('names real buttons in its text', () => {
    mount(390);
    press(en('tour.start'));
    press(en('tour.showMe'));
    press(en('tour.next'));
    press(en('tour.showMe'));
    press(en('tour.next'));
    expect(card().textContent).toContain(en('placesAndFinds'));
    expect(card().textContent).not.toMatch(/[{}]/);
  });

  it('ends on the reader and remembers the tour was taken', () => {
    mount(390);
    walk();
    press(en('tour.finish'));
    expect(window.localStorage.getItem('tutorial:completed')).not.toBeNull();
    expect(window.location.pathname).toBe('/');
  });
});

describe('the Tanach tour copy', () => {
  it.each(['en', 'he'] as const)('fills every button name it mentions (%s)', (lang) => {
    // A misspelt {placeholder} would reach the reader as raw braces.
    const known = new Set([...Object.keys(TOUR_LABEL_KEYS), 'n', 'total']);
    const keys = TOUR_STEPS.flatMap((s) => [
      s.titleKey,
      s.titleKeyMobile,
      s.bodyKey,
      s.bodyKeyMobile,
      s.tryIt?.doneTitleKey,
      s.tryIt?.doneBodyKey,
      s.tryIt?.doneBodyKeyMobile,
      'tour.progress',
    ]).filter((k): k is string => !!k);
    const used = keys.flatMap((k) =>
      [...t(k as MessageKey, lang).matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1]),
    );
    expect(keys.every((k) => t(k as MessageKey, lang))).toBe(true);
    expect([...new Set(used)].filter((name) => !known.has(name))).toEqual([]);
  });
});
