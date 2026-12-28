import { type ContentLang, isContentLang } from '@corpus/core/cache/lang';
import type { Feature, Outcome, StudyEvent } from '@corpus/core/telemetry/study';
import { createEffect, onCleanup } from 'solid-js';
import type { Resource } from './resource';
import { studyJourney } from './studyJourney';

const preference = 'reader:skip-study-counts';
let disabled = false;
let previous: StudyEvent['previous'] = 'entry';
const pending = new Set<() => void>();
let listening = false;
function currentLang(): ContentLang | undefined {
  if (typeof document === 'undefined') return undefined;
  const raw = document.documentElement?.lang;
  return isContentLang(raw) ? raw : undefined;
}
function send(event: StudyEvent) {
  const lang = event.lang ?? currentLang();
  const payload: StudyEvent = lang ? { ...event, lang } : event;
  void fetch('/api/study-event', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  }).catch(() => {});
}
function newJourney() {
  return studyJourney((feature, layout) =>
    send({ feature, layout, previous: 'entry', outcome: 'ready', slow: false }),
  );
}
let journey = newJourney();
let app: 'talmud' | 'tanach' = 'talmud';
export function setStudyApp(value: typeof app) {
  app = value;
}

export function countsEnabled() {
  if (
    typeof window === 'undefined' ||
    navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
  )
    return false;
  try {
    return !disabled && localStorage.getItem(preference) !== '1';
  } catch {
    return !disabled;
  }
}

export function setCountsEnabled(enabled: boolean) {
  disabled = !enabled;
  previous = 'entry';
  pending.clear();
  journey = newJourney();
  try {
    if (enabled) localStorage.removeItem(preference);
    else localStorage.setItem(preference, '1');
  } catch {
    /* The choice still applies to this page. */
  }
}

// Keep the preceding action in this document only. Send the start independently
// so an abrupt exit can leave an attempt with an unknown outcome.
// Leaving before a result arrives is observable when cleanup or pagehide runs.
export function startStudy(feature: Feature): (outcome: Outcome) => void {
  if (
    !countsEnabled() ||
    // Taps made on the guided tour are practice, not study.
    (/^\/tutorial\/?$/i.test(window.location.pathname) && feature !== 'tutorial')
  )
    return () => {};
  if (!listening) {
    window.addEventListener('pagehide', () => {
      for (const leave of pending) leave();
      previous = 'entry';
    });
    listening = true;
  }
  const before = previous;
  previous = feature;
  const layout = window.innerWidth <= 767 ? 'mobile' : 'desktop';
  send({ previous: before, feature, layout, outcome: 'started', slow: false });
  const endJourney = journey(feature, layout, app);
  const started = performance.now();
  const leave = () => finish('left');
  const finish = (outcome: Outcome) => {
    if (!pending.delete(leave) || !countsEnabled()) return;
    const event: StudyEvent = {
      previous: before,
      feature,
      layout,
      outcome,
      slow: performance.now() - started >= 3000,
    };
    send(event);
    endJourney(outcome);
  };
  pending.add(leave);
  return finish;
}

/** The key stays local. Observe only the active view, including a cached result. */
export function watchStudy<K>(
  key: () => K | false | null | undefined,
  feature: (key: K) => Feature,
  outcome: () => Outcome | undefined,
) {
  // One study per active key. The outcome is only watched while a key is active.
  let session:
    | { key: K; name: Feature; finish: (outcome: Outcome) => void; reported: boolean }
    | undefined;
  const leave = () => {
    session?.finish('left');
    session = undefined;
  };
  onCleanup(leave);
  createEffect(
    () => {
      const active = key();
      return { active, result: active ? outcome() : undefined };
    },
    ({ active, result }) => {
      if (!session || session.key !== active) {
        leave();
        if (!active) return;
        const name = feature(active);
        session = { key: active, name, finish: startStudy(name), reported: false };
      }
      if (result) {
        session.finish(result);
        session.reported = true;
      } else if (session.reported) {
        session.finish = startStudy(session.name);
        session.reported = false;
      }
    },
  );
}

export function resourceOutcome<T>(
  resource: Resource<T>,
  hasContent: (value: NonNullable<T>) => boolean = () => true,
): Outcome | undefined {
  if (resource.loading || resource.state === 'unresolved') return;
  if (resource.error || resource() == null) return 'failed';
  return hasContent(resource()!) ? 'ready' : 'empty';
}
