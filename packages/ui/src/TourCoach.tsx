/**
 * The guided tour's coach, shared by both readers. It walks a reader around
 * the REAL page rendered behind it. Most steps ask them to do something on the
 * page and wait for them to do it:
 *
 *   • Asking: the page is dimmed except for what to tap, which gets a ring.
 *     Taps reach the ringed control (or, for a step with `open`, a whole area
 *     of the page); everything else is covered by a transparent shield. "Show
 *     me" does the step for the reader.
 *   • Done: the lights come back on, the ring goes, and the card says what the
 *     reader is now looking at. The popup or note they opened stays usable.
 *
 * A step with no `tryIt` only points: ring, dimming, nothing tappable.
 *
 * The app owns its page. It tells the coach what the reader has open (`seen`),
 * clears the page when a step begins (`onStep`), does a step on request
 * (`onShowMe`), and supplies every word on the card (`say`, `labels`). The
 * coach sets `tour-on` and `data-tour-step` on <html>, so an app's stylesheet
 * can decide what each step lets through.
 *
 * Placement:
 *   • Desktop: the card sits on whichever side of the ring has the most room
 *     (bottom → top → right → left), or centres when there is no ring. It
 *     stays put once the reader has done the step, so it never jumps away from
 *     under the pointer.
 *   • Mobile: the card is a sheet at the bottom of the screen for every step,
 *     so the thumb always finds it in the same place. The ring's target is
 *     scrolled into the free area above it. A note opens from the bottom too;
 *     it is padded by the card's height so the two do not overlap.
 */

import { type JSX, Portal } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import './tourcoach.css';

/** What the reader has open, as the app reports it. */
export interface TourSeen {
  /** The kind of popup over the text (a translation, a name), or null. */
  popup: string | null;
  /** The kind of the open note or panel, or null. */
  note: string | null;
}

/** The part of a step the reader does themselves. */
export interface TourTryIt {
  /** CSS selector of the area that takes taps while the step is up. Without
   *  it, only the ringed control takes taps, and nothing does once done. */
  open?: string;
  /** True once the reader has done it. */
  done: (seen: TourSeen) => boolean;
  /** Names what "Show me" does. The app reads it in `onShowMe`. */
  demo: string;
  doneTitleKey: string;
  doneBodyKey: string;
  /** Phone copy, when the gesture differs from a computer's. */
  doneBodyKeyMobile?: string;
  doneSupplement?: string;
}

export interface TourStep {
  id: string;
  titleKey: string;
  /** Phone copy, when the gesture differs from a computer's. */
  titleKeyMobile?: string;
  bodyKey: string;
  bodyKeyMobile?: string;
  /** What the ring goes around: a CSS selector, or a function for content
   *  picked at run time (a suggested word, a name). */
  ring?: string | (() => HTMLElement | null);
  /** Where the ring's target goes on a phone. 'low': just above the card,
   *  because a popup opens above the target. 'roomy': with air above it,
   *  because it grows when tapped. Default: the top of the free area. */
  place?: 'low' | 'roomy';
  /** On a computer, put the card below the target when there is room,
   *  because the page's own popup opens above it. */
  cardBelow?: boolean;
  /** Show this step on one kind of screen only. */
  only?: 'phone' | 'computer';
  /** Pass over this step when it returns true, asked as the reader arrives:
   *  the thing it points at is not on this page (a margin too narrow for its
   *  titles, say). */
  skip?: () => boolean;
  /** The step's target is inside the app's header. The app reads it in
   *  `onStep` (Talmud opens its phone header drawer). */
  header?: boolean;
  /** Names a legend the app draws under the body (`supplement`). */
  supplement?: string;
  tryIt?: TourTryIt;
}

/** The card's own words, already in the reader's language. */
export interface TourLabels {
  next: string;
  back: string;
  start: string;
  showMe: string;
  /** Leaves the tour from any card. */
  end: string;
  /** The last card's button. */
  finish: string;
  /** The card's accessible name. */
  dialog: string;
  progress: (n: number, total: number) => string;
}

export interface TourCoachProps {
  steps: TourStep[];
  seen: TourSeen;
  /** The text for a copy key, in the reader's language. */
  say: (key: string) => string;
  labels: TourLabels;
  /** The interface reads right to left, so the arrow keys swap. */
  rtl?: boolean;
  /** A step begins: clear whatever the last one left open. */
  onStep: (step: TourStep) => void;
  /** Do the step for the reader. */
  onShowMe: (step: TourStep) => void;
  /** A note opened or closed. The app lifts it above the shield. */
  onNoteOpen?: (open: boolean) => void;
  /** The reader finished or left: remember it and go back to the reader. */
  onEnd: () => void;
  /** The coach is taken down: restore the page. */
  onLeave?: () => void;
  /** Draws a step's legend. */
  supplement?: (kind: string) => JSX.Element;
  /** Extra content on the last card. */
  closing?: JSX.Element;
  /** Selector for headers pinned over the text. Taps never reach under them. */
  pinned?: string;
  /** Selector for controls that would take the reader off the tour's page (a
   *  book picker, next-chapter buttons). The keyboard cannot reach them while
   *  the tour is up. Default: the pinned headers. */
  locked?: string;
  /** Selector for a bar stuck to the top of a phone screen. */
  phoneBar?: string;
  /** Selector for a popup the reader opened and the word it belongs to. On a
   *  computer the card moves beside it, so it is never covered. */
  popup?: string;
  /** Selector for the panel a note opens in. On a computer the card moves to
   *  the corner on the other side of the screen from it. */
  panel?: string;
}

const GAP = 14;
const PAD = 12;
const RING_PAD = 6;
const RING_EDGE = 6; // the ring's own stroke is 5px wide
const SPREAD_PAD = 22;
const MIN_VERT = 200;
const MIN_HORIZ = 320;
const MOBILE_BAR = 12; // gap left below the mobile sheet
const MOBILE_POD_ROOM = 64; // headroom a stack of margin icons needs to spread open
const SETTLE_MS = 300; // how long a target must hold still before the ring shows
const SHOW_ME_WAIT_MS = 3000; // how long "Show me" may take before the card offers Next
const FINGER = 48; // a ringed control smaller than this gets a stand-in under a finger

type Pos =
  | { mode: 'center' }
  | {
      mode: 'anchor';
      top: number;
      left: number;
      maxH: number;
      side: 'top' | 'bottom' | 'left' | 'right';
    };

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const grow = (r: Box, by: number): Box => ({
  top: r.top - by,
  left: r.left - by,
  width: r.width + by * 2,
  height: r.height + by * 2,
});
const px = (n: number) => `${Math.round(n)}px`;
const boxStyle = (b: Box): JSX.CSSProperties => ({
  top: px(b.top),
  left: px(b.left),
  width: px(b.width),
  height: px(b.height),
});

export function TourCoach(props: TourCoachProps): JSX.Element {
  const [i, setI] = createSignal(0);

  const [isMobile, setIsMobile] = createSignal(
    typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 767px)').matches,
  );
  onSettled(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  });

  // A finger, whatever the screen's width: a tablet shows the wide layout but
  // is still tapped, not clicked.
  const coarse =
    typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

  // The steps this screen gets. Index, progress and "last step" all derive
  // from this, so a step for the other kind of screen never appears or counts.
  const steps = createMemo(() =>
    props.steps.filter((s) => !s.only || s.only === (isMobile() ? 'phone' : 'computer')),
  );
  const total = () => steps().length;
  const step = () => steps()[Math.min(i(), total() - 1)] ?? props.steps[0];
  const isFirst = () => i() === 0;
  const isLast = () => i() >= total() - 1;
  // If the screen changes kind mid-tour and the list shrinks, keep the index
  // in range.
  createEffect(
    () => [i(), total() - 1] as const,
    ([cur, max]) => {
      if (cur > max) setI(max);
    },
  );

  // A try-it step is "asking" until the reader does it. `done` then holds for
  // the rest of this visit to the step, even if they close what they opened.
  // `armed` waits one tick after a step begins, so what was open on the
  // previous step is cleared before we start looking.
  const [done, setDone] = createSignal(false);
  const [armed, setArmed] = createSignal(false);
  const asking = () => !!step().tryIt && !done();
  // "Show me" was pressed and nothing opened (the page's notes failed to load,
  // say). The card then offers Next, so the reader is never left without a way
  // forward.
  const [stuck, setStuck] = createSignal(false);
  // On a computer, once a step has opened a note the card moves to the corner
  // away from it, so it covers neither the note nor the lines the note is
  // about. It stays there for the rest of the step.
  const [docked, setDocked] = createSignal(false);
  // The corner is the one across the screen from the open panel. Until the
  // panel has been found it is the corner where the interface's lines start.
  const [dockSide, setDockSide] = createSignal<'left' | 'right' | null>(null);
  const findDockSide = () => {
    if (!props.panel) return;
    const panel = Array.from(document.querySelectorAll<HTMLElement>(props.panel)).find(
      (el) => el.getBoundingClientRect().height > 40,
    );
    if (!panel) return;
    const r = panel.getBoundingClientRect();
    setDockSide(r.left + r.width / 2 > window.innerWidth / 2 ? 'left' : 'right');
  };
  createEffect(
    () => !isMobile() && done() && props.seen.note !== null,
    (noteOpened) => {
      if (!noteOpened) return;
      setDocked(true);
      // The panel is drawn a moment after the note opens.
      requestAnimationFrame(findDockSide);
    },
  );

  const [rect, setRectRaw] = createSignal<DOMRect | null>(null);
  const [openRect, setOpenRect] = createSignal<DOMRect | null>(null);
  // A stack of margin icons the reader has spread open: its icons are now
  // finger-sized and take taps themselves.
  const [spread, setSpread] = createSignal(false);
  // The ring appears only once its target has held still for SETTLE_MS (the
  // scroll has landed and the page has finished loading around it). Until then
  // the page is dimmed evenly, so the ring never chases a moving target. Once
  // shown for a step it stays, and later size changes animate.
  const [settled, setSettled] = createSignal(false);
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  const setRect = (r: DOMRect | null) => {
    const prev = rect();
    const moved =
      !r ||
      !prev ||
      Math.abs(r.top - prev.top) > 1 ||
      Math.abs(r.left - prev.left) > 1 ||
      Math.abs(r.width - prev.width) > 1 ||
      Math.abs(r.height - prev.height) > 1;
    setRectRaw(r);
    if (!r) {
      clearTimeout(settleTimer);
      return;
    }
    if (moved && !settled()) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => setSettled(true), SETTLE_MS);
    }
  };
  // While the page scrolls, the ring follows its target frame by frame with
  // no easing; easing would make it trail behind and drift.
  const [scrolling, setScrolling] = createSignal(false);
  let scrollTimer: ReturnType<typeof setTimeout> | undefined;
  const [pos, setPos] = createSignal<Pos | null>(null);
  // The visible band of the (possibly pinch-zoomed / URL-bar-shifted) viewport.
  // On mobile, `position:fixed` paints relative to the layout viewport, so when
  // the user has zoomed or the browser chrome has slid the visual viewport, we
  // pin the sheet to this band instead — otherwise it drifts off-screen.
  const [vp, setVp] = createSignal({
    top: 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
    scale: 1,
  });
  const readVp = () => {
    const v = typeof window !== 'undefined' ? window.visualViewport : null;
    setVp(
      v
        ? { top: v.offsetTop, height: v.height, scale: v.scale }
        : { top: 0, height: window.innerHeight, scale: 1 },
    );
  };
  let cardEl: HTMLDivElement | undefined;
  const [cardH, setCardH] = createSignal(0);
  const cardRo =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => setCardH(cardEl?.offsetHeight ?? 0))
      : null;
  let cardWatched = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  // Set when the tour is taken down. A frame or timer queued before that must
  // not measure, retry or scroll the ordinary reader afterwards.
  let gone = false;
  const stepTimers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      stepTimers.delete(id);
      fn();
    }, ms);
    stepTimers.add(id);
  };

  const finish = () => props.onEnd();
  const next = () => {
    let n = i() + 1;
    while (n < total() && steps()[n].skip?.()) n++;
    if (n >= total()) finish();
    else setI(n);
  };
  const back = () => {
    let n = i() - 1;
    while (n > 0 && steps()[n].skip?.()) n--;
    setI(Math.max(0, n));
  };

  /** The elements the ring goes around for the current step. */
  const ringEls = (): HTMLElement[] => {
    const ring = step().ring;
    if (!ring) return [];
    if (typeof ring === 'function') {
      const el = ring();
      return el ? [el] : [];
    }
    return Array.from(document.querySelectorAll<HTMLElement>(ring));
  };

  // An app may keep a bar stuck to the very top of a phone screen (Talmud's
  // "Menu" handle). Anything scrolled to y=0 hides *behind* it. This returns
  // the viewport y below which a ringed element is genuinely visible (the
  // bar's bottom + air).
  const mobileTopInset = () => {
    const bar = props.phoneBar ? document.querySelector<HTMLElement>(props.phoneBar) : null;
    return (bar ? bar.getBoundingClientRect().bottom : 0) + GAP;
  };

  // Watch the ringed element for size changes (a stack of margin icons spreads
  // out when tapped) and re-measure, so the ring grows with it.
  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => requestAnimationFrame(() => measure(0, true)))
      : null;
  let observed: Element | null = null;

  // The page's own header when it is pinned over the text (a phone's menu bar;
  // a wide header once the page has scrolled). Returns where it ends, so the
  // area opened to taps never reaches up under it.
  const pinnedSelector = () => props.pinned ?? '.ui-reader-header';
  const lockedSelector = () => props.locked ?? pinnedSelector();
  // Where the pinned header ended at the last measure.
  const [guard, setGuard] = createSignal(0);
  const pinnedHeaderBottom = () => {
    let bottom = 0;
    for (const el of document.querySelectorAll<HTMLElement>(pinnedSelector())) {
      const position = getComputedStyle(el).position;
      if (position !== 'sticky' && position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top < 40) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  };

  // True while the card is placed beside a popup the reader opened, not held
  // where it was.
  let besidePopup = false;

  const measure = (attempt = 0, passive = false) => {
    if (gone) return;
    if (cardEl && !cardWatched) {
      cardRo?.observe(cardEl);
      cardWatched = true;
    }
    // The shield stops taps, not the Tab key. Controls that would change the
    // page under the tour (book and page pickers, language) are taken out of
    // the keyboard's reach as well.
    for (const el of document.querySelectorAll<HTMLElement>(lockedSelector())) {
      if (!el.inert) el.inert = true;
    }
    setGuard(pinnedHeaderBottom());
    if (docked()) findDockSide();
    if (!passive) clearTimeout(retryTimer);
    const s = step();
    const open = s.tryIt?.open ? document.querySelector<HTMLElement>(s.tryIt.open) : null;
    if (open) {
      const r = open.getBoundingClientRect();
      const top = Math.max(r.top, pinnedHeaderBottom());
      setOpenRect(new DOMRect(r.left, top, r.width, Math.max(0, r.bottom - top)));
    } else setOpenRect(null);
    if (!s.ring) {
      setRect(null);
      reposition(null);
      return;
    }
    let targets = ringEls();
    // On a computer the card sits beside its target, and a popup the reader
    // opened may land under it (they can click any word, not only the ringed
    // one). Once the step is done the card is placed beside the popup instead.
    besidePopup = false;
    if (done() && !isMobile() && props.popup) {
      const popup = Array.from(document.querySelectorAll<HTMLElement>(props.popup));
      if (popup.length) {
        targets = popup;
        besidePopup = true;
      }
    }
    if (!targets.length) {
      setRect(null);
      reposition(null);
      // Marks / notes load async — keep looking for a few seconds, then settle
      // into the centered fallback if the target genuinely never appears.
      if (!passive && attempt < 40) retryTimer = setTimeout(() => measure(attempt + 1), 150);
      return;
    }
    const lead = targets[0];
    setSpread(!!lead.closest('.margin-pod.is-open'));
    if (observed !== lead) {
      if (observed) ro?.unobserve(observed);
      ro?.observe(lead);
      observed = lead;
    }
    // Scroll the target into the area the card won't cover. Not on a passive
    // re-measure (that would fight the reader's own scrolling), and not once
    // the step is done (the page should stay where the reader left it).
    if (!passive && !done()) {
      if (isMobile()) {
        const lr = lead.getBoundingClientRect();
        const sheetTop = cardEl
          ? cardEl.getBoundingClientRect().top
          : Math.round(window.innerHeight * 0.7);
        // A translation or name popup opens ABOVE its word, so those targets
        // go low in the free strip, just above the card, with room over them.
        // On a short screen there is no room for both: staying above the card
        // wins, and the popup makes its own room.
        // Everything else goes to the top of the strip, clear of the sticky
        // header handle (a plain scrollIntoView would tuck it underneath). A
        // stack of margin icons spreads upward as well as down when tapped, so
        // it gets some air above it too.
        const desired =
          s.place === 'low'
            ? Math.max(mobileTopInset() + GAP, sheetTop - lr.height - GAP - 24)
            : mobileTopInset() + (s.place === 'roomy' ? MOBILE_POD_ROOM : GAP);
        const y = window.scrollY + lr.top - desired;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      } else {
        lead.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      }
    }
    const rs = targets.map((el) => el.getBoundingClientRect());
    const left = Math.min(...rs.map((r) => r.left));
    const top = Math.min(...rs.map((r) => r.top));
    const right = Math.max(...rs.map((r) => r.right));
    const bottom = Math.max(...rs.map((r) => r.bottom));
    const measured = new DOMRect(left, top, right - left, bottom - top);
    setRect(measured);
    reposition(measured);
  };

  // Takes the rect just written by setRect: rect() would still return the
  // previous value until the write is flushed.
  const reposition = (r: DOMRect | null) => {
    if (isMobile()) {
      setPos(null);
      return;
    } // mobile uses a fixed sheet, not side math
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cw = cardEl?.offsetWidth || 380;
    const ch = cardEl?.offsetHeight || 240;
    const clampLeft = (x: number) => Math.max(PAD, Math.min(x, vw - cw - PAD));
    const clampTop = (y: number) =>
      Math.max(PAD, Math.min(y, vh - Math.min(ch, vh - 2 * PAD) - PAD));
    // Once the reader has done the step the card holds its place, so it never
    // jumps out from under the pointer. It is still kept on screen if the
    // window shrinks.
    const held = pos();
    if (done() && held && !besidePopup) {
      if (held.mode === 'anchor') {
        const top = clampTop(held.top);
        const left = clampLeft(held.left);
        if (top !== held.top || left !== held.left) setPos({ ...held, top, left });
      }
      return;
    }
    if (!r || !cardEl) {
      setPos(r ? null : { mode: 'center' });
      return;
    }
    const below = vh - r.bottom - GAP - PAD;
    const above = r.top - GAP - PAD;
    const right = vw - r.right - GAP - PAD;
    const left = r.left - GAP - PAD;
    // A popup opens above its word, so that step's card goes below whenever
    // there is room.
    const preferBelow = !!step().cardBelow && below >= MIN_VERT;
    const vside = preferBelow || below >= above ? 'bottom' : 'top';
    const vspace = vside === 'bottom' ? below : above;
    if (vspace >= MIN_VERT) {
      const top = vside === 'bottom' ? r.bottom + GAP : r.top - GAP - Math.min(ch, vspace);
      setPos({
        mode: 'anchor',
        side: vside,
        top: clampTop(top),
        left: clampLeft(r.left + r.width / 2 - cw / 2),
        maxH: vspace,
      });
      return;
    }
    const hside = right >= left ? 'right' : 'left';
    const hspace = Math.max(right, left);
    if (hspace >= MIN_HORIZ) {
      const leftX = hside === 'right' ? r.right + GAP : r.left - GAP - cw;
      setPos({
        mode: 'anchor',
        side: hside,
        top: clampTop(r.top + r.height / 2 - ch / 2),
        left: leftX,
        maxH: vh - 2 * PAD,
      });
      return;
    }
    setPos({ mode: 'center' });
  };

  // Set the page up for each step: the app clears whatever the last step left
  // open, then we measure once layout settles.
  createEffect(
    () => step(),
    (s) => {
      for (const id of stepTimers) clearTimeout(id);
      stepTimers.clear();
      setDone(false);
      setStuck(false);
      setDocked(false);
      setDockSide(null);
      setArmed(false);
      props.onStep(s);
      document.documentElement.setAttribute('data-tour-step', s.id);
      setPos(null);
      setSettled(false);
      clearTimeout(settleTimer);
      later(() => setArmed(true), 0);
      requestAnimationFrame(() => requestAnimationFrame(() => measure()));
      // Content and the autoscroll settle async — re-measure a few times so
      // the ring lands on the settled target.
      for (const ms of [250, 600, 1200, 2200]) later(() => measure(0, true), ms);
    },
  );

  // The reader did what the step asked.
  createEffect(
    () => {
      const tryIt = step().tryIt;
      return !!tryIt && armed() && !done() && tryIt.done(props.seen);
    },
    (didIt) => {
      if (didIt) setDone(true);
    },
  );

  // An open note is lifted above the shield so it can be scrolled and used,
  // and on a phone it is told how tall the card is so it can stay clear of it.
  createEffect(
    () => ({ noteOpen: props.seen.note !== null, phone: isMobile(), height: cardH() }),
    ({ noteOpen, phone, height }) => {
      props.onNoteOpen?.(noteOpen);
      document.documentElement.classList.toggle('tour-note-open', noteOpen);
      document.documentElement.style.setProperty(
        '--tour-card-h',
        noteOpen && phone ? `${height + MOBILE_BAR + 8}px` : '0px',
      );
    },
  );

  // Set up and torn down in onSettled: a signal write in the component body or
  // in an onCleanup callback throws in dev.
  onSettled(() => {
    document.documentElement.classList.add('tour-on');

    // Keep the cutout + sheet glued to the target through scroll / resize — and,
    // on mobile, through pinch-zoom and the URL-bar show/hide, which fire on the
    // visualViewport (not window) and move where "fixed" actually paints.
    // Re-measure only. Asking the page to scroll again from inside a scroll
    // event restarts the smooth scroll every frame, which made it crawl.
    const onMove = () => {
      setScrolling(true);
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => setScrolling(false), 150);
      requestAnimationFrame(() => {
        if (gone) return;
        readVp();
        measure(0, true);
      });
    };
    readVp();
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    const v = typeof window !== 'undefined' ? window.visualViewport : null;
    v?.addEventListener('resize', onMove);
    v?.addEventListener('scroll', onMove);

    // The page can shift under a ring with no scroll or resize to announce it
    // (a note panel opening beside the text moves every word). A slow passive
    // re-measure keeps the ring on its target through that.
    const follow = setInterval(() => measure(0, true), 500);

    // Capture phase, and stopped here: the reader behind the tour turns the
    // page on the same arrow keys.
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const rtl = !!props.rtl;
      if (e.key === 'ArrowRight') rtl ? back() : next();
      else if (e.key === 'ArrowLeft') rtl ? next() : back();
      else if (e.key === 'Escape') finish();
      else return;
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);

    return () => {
      // A frame or timer queued before this must do nothing afterwards.
      gone = true;
      clearTimeout(retryTimer);
      clearTimeout(settleTimer);
      clearTimeout(scrollTimer);
      for (const id of stepTimers) clearTimeout(id);
      clearInterval(follow);
      ro?.disconnect();
      cardRo?.disconnect();
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
      v?.removeEventListener('resize', onMove);
      v?.removeEventListener('scroll', onMove);
      window.removeEventListener('keydown', onKey, true);

      for (const el of document.querySelectorAll<HTMLElement>(lockedSelector())) el.inert = false;
      props.onNoteOpen?.(false);
      props.onLeave?.();
      const root = document.documentElement;
      root.classList.remove('tour-on', 'tour-note-open');
      root.removeAttribute('data-tour-step');
      root.style.removeProperty('--tour-card-h');
    };
  });

  // ── What is lit, what takes taps ──────────────────────────────────────────
  const ringShown = () => settled() && !!rect() && (asking() || !step().tryIt);
  const ringBox = (): Box => {
    // Kept a few pixels inside the screen, so a target flush with an edge
    // (the header) still shows its whole ring.
    const b = grow(rect() as DOMRect, RING_PAD);
    const top = Math.max(RING_EDGE, b.top);
    const left = Math.max(RING_EDGE, b.left);
    return {
      top,
      left,
      width: Math.min(b.left + b.width, window.innerWidth - RING_EDGE) - left,
      height: Math.min(b.top + b.height, window.innerHeight - RING_EDGE) - top,
    };
  };
  /** Under a finger, a ringed control too small to aim at gets a stand-in
   *  button over the whole ring, so a near miss still counts. */
  const proxyOn = () => {
    const r = rect();
    return (
      (isMobile() || coarse) &&
      asking() &&
      ringShown() &&
      !step().tryIt?.open &&
      !spread() &&
      !!r &&
      (r.width < FINGER || r.height < FINGER)
    );
  };
  /** The area left bright while the rest of the page is dimmed. */
  const lit = (): Box | null => {
    if (step().tryIt?.open) return openRect();
    return ringShown() ? ringBox() : null;
  };
  /** The area of the page that takes taps. Null: the whole page is covered. */
  const hole = (): Box | null => {
    const tryIt = step().tryIt;
    if (!tryIt) return null;
    if (tryIt.open) return openRect();
    if (!asking() || !ringShown() || proxyOn()) return null;
    // Around spread-open icons the opening is wider than the ring: a tap on
    // the shield would close them again, so a near miss should land inside.
    const box = spread() ? grow(rect() as DOMRect, SPREAD_PAD) : ringBox();
    // A target the reader has scrolled under the pinned header: the opening
    // stops at the header's edge, so no tap reaches the header's controls.
    const top = Math.max(box.top, guard());
    const height = box.top + box.height - top;
    return height > 0 ? { ...box, top, height } : null;
  };
  const dimmed = () => !step().tryIt || asking();

  /** Whether an element sits in the part of the screen the card leaves free. */
  const inFreeArea = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const top = isMobile() ? mobileTopInset() : PAD;
    const bottom =
      isMobile() && cardEl ? cardEl.getBoundingClientRect().top - GAP : window.innerHeight - PAD;
    return r.top >= top && r.bottom <= bottom;
  };

  /** Does the step for the reader. */
  const showMe = () => {
    const s = step();
    // The reader may have scrolled away; bring the target back before a popup
    // opens beside it.
    const el = ringEls()[0];
    if (el && !inFreeArea(el)) el.scrollIntoView({ block: 'center', inline: 'center' });
    props.onShowMe(s);
    later(() => {
      if (!done()) setStuck(true);
    }, SHOW_ME_WAIT_MS);
  };
  /** A tap on the stand-in: what a tap on the real control would do. */
  const tapRing = () => {
    // Margin icons get a real click on the first icon: a stack spreads out, a
    // lone icon opens.
    const pod = ringEls()[0]?.closest('.margin-pod');
    if (pod) pod.querySelector<HTMLButtonElement>('.margin-pod-icon')?.click();
    else showMe();
  };
  const proxyBox = (): Box => {
    const r = ringBox();
    const w = Math.max(r.width, 44);
    const h = Math.max(r.height, 44);
    return {
      top: r.top - (h - r.height) / 2,
      left: r.left - (w - r.width) / 2,
      width: w,
      height: h,
    };
  };

  // ── Copy ──────────────────────────────────────────────────────────────────
  const say = (key: string, mobileKey?: string) => props.say((isMobile() && mobileKey) || key);
  const title = () => {
    const s = step();
    return s.tryIt && done() ? say(s.tryIt.doneTitleKey) : say(s.titleKey, s.titleKeyMobile);
  };
  const body = () => {
    const s = step();
    return s.tryIt && done()
      ? say(s.tryIt.doneBodyKey, s.tryIt.doneBodyKeyMobile)
      : say(s.bodyKey, s.bodyKeyMobile);
  };
  const supplement = (): string | undefined =>
    step().tryIt && done() ? step().tryIt?.doneSupplement : step().supplement;

  const cardStyle = (): JSX.CSSProperties => {
    if (isMobile()) {
      const v = vp();
      // When the visual viewport is zoomed or shifted away from the layout
      // viewport, "fixed" no longer lines up with what the user sees, so pin
      // the sheet to the visible band explicitly. Otherwise keep the simple
      // CSS anchoring (which honours the safe-area insets).
      const shifted = v.scale > 1.01 || Math.abs(v.top) > 1;
      if (shifted) {
        return {
          top: `${Math.round(v.top + v.height - MOBILE_BAR)}px`,
          transform: 'translateY(-100%)',
          'max-height': `${Math.round(v.height * 0.6)}px`,
        };
      }
      return {
        bottom: `calc(${MOBILE_BAR}px + env(safe-area-inset-bottom))`,
        'max-height': '60vh',
      };
    }
    if (docked()) {
      const side = dockSide();
      return {
        ...(side ? { [side]: '16px' } : { 'inset-inline-start': '16px' }),
        bottom: '16px',
        'max-height': 'calc(100vh - 32px)',
      };
    }
    const p = pos();
    const anchored = p?.mode === 'anchor' ? p : null;
    return {
      ...(anchored
        ? {
            top: `${anchored.top}px`,
            left: `${anchored.left}px`,
            'max-height': `${Math.max(MIN_VERT, anchored.maxH)}px`,
          }
        : {
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            'max-height': 'calc(100vh - 24px)',
          }),
      opacity: pos() ? '1' : '0',
      transition: 'opacity 0.15s ease, top 0.2s ease, left 0.2s ease',
    };
  };

  return (
    <Portal>
      {/* Shield — transparent, and under everything else the tour draws. It
          swallows every tap on the page except inside the hole, so a stray tap
          can't open an unrelated note or leave the tour. */}
      <Show when={hole()} fallback={<div class="tour-shield" style={{ inset: '0' }} />}>
        {(h) => (
          <>
            <div
              class="tour-shield"
              style={{ top: '0', left: '0', right: '0', height: px(Math.max(0, h().top)) }}
            />
            <div
              class="tour-shield"
              style={{ top: px(h().top + h().height), left: '0', right: '0', bottom: '0' }}
            />
            <div
              class="tour-shield"
              style={{
                top: px(h().top),
                left: '0',
                width: px(Math.max(0, h().left)),
                height: px(h().height),
              }}
            />
            <div
              class="tour-shield"
              style={{
                top: px(h().top),
                left: px(h().left + h().width),
                right: '0',
                height: px(h().height),
              }}
            />
          </>
        )}
      </Show>

      {/* Dimming, with the lit area cut out of it. Visual only. */}
      <Show when={dimmed()}>
        <Show when={lit()} fallback={<div class="tour-dim" aria-hidden="true" />}>
          {(b) => (
            <div
              class={['tour-cutout', { 'is-moving': !scrolling() }]}
              aria-hidden="true"
              style={boxStyle(b())}
            />
          )}
        </Show>
      </Show>

      <Show when={ringShown()}>
        <div
          class={['tour-ring', { 'is-moving': !scrolling(), 'is-inviting': asking() }]}
          aria-hidden="true"
          style={boxStyle(ringBox())}
        />
      </Show>

      <Show when={proxyOn()}>
        <button
          type="button"
          class="tour-proxy"
          aria-label={title()}
          style={boxStyle(proxyBox())}
          onClick={tapRing}
        />
      </Show>

      <div
        ref={cardEl}
        class={['tour-card', { 'is-sheet': isMobile() }]}
        role="dialog"
        aria-label={props.labels.dialog}
        style={cardStyle()}
      >
        <div class="tour-top">
          <div
            class="tour-progress"
            role="img"
            aria-label={props.labels.progress(i() + 1, total())}
          >
            <For each={steps()}>{(_, idx) => <span class={{ 'is-past': idx() <= i() }} />}</For>
          </div>
          {/* In words, not ×: an open note has two × buttons of its own. */}
          <button type="button" class="tour-exit" onClick={finish}>
            {props.labels.end}
          </button>
        </div>

        <div class="tour-text" aria-live="polite">
          <h2 class="tour-title">
            <Show when={step().tryIt && done()}>
              <span class="tour-check" aria-hidden="true">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 6.2 5 8.6l4.5-5"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </span>
            </Show>
            <span>{title()}</span>
          </h2>
          <p class="tour-body">{body()}</p>
          <Show when={supplement()}>
            {(kind) => <div class="tour-extra">{props.supplement?.(kind())}</div>}
          </Show>
          <Show when={isLast() && props.closing}>
            <div class="tour-foot">{props.closing}</div>
          </Show>
        </div>

        <div class="tour-actions">
          <Show when={!isFirst()} fallback={<span />}>
            <button type="button" class="tour-btn is-quiet" onClick={back}>
              {props.labels.back}
            </button>
          </Show>
          <Show
            when={asking() && !stuck()}
            fallback={
              <button type="button" class="tour-btn is-primary" onClick={next}>
                {isFirst()
                  ? props.labels.start
                  : isLast()
                    ? props.labels.finish
                    : props.labels.next}
              </button>
            }
          >
            <button type="button" class="tour-btn" onClick={showMe}>
              {props.labels.showMe}
            </button>
          </Show>
        </div>
      </div>
    </Portal>
  );
}
