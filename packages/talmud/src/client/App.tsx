import { startStudy } from '@corpus/ui/studyMetrics';
import { type RouteSectionProps, useNavigate } from '@solidjs/router';
import { createEffect, createMemo, Show } from 'solid-js';
import { parseDafPath } from '../lib/routes';
import { AiPausedBanner } from './AiPausedBanner';
import { lang } from './i18n';
import { goTo, rememberDaf, setNavigator } from './navigate';
import { revealReader } from './serverDaf';
import { TopBar } from './TopBar';

/**
 * The layout around every page. The router (router.tsx) picks the page;
 * this adds the AI-paused notice and the top bar, and records which study
 * tool was opened.
 */
export default function App(props: RouteSectionProps) {
  setNavigator(useNavigate());
  // The first part of the path names the page: "" and "daf" are the reader.
  const section = createMemo(() => props.location.pathname.split('/')[1] || 'daf');
  // A daf the server drew only stands in for the reader on a daf page.
  createEffect(section, (page) => {
    if (page !== 'daf') revealReader();
  });
  // Remember the daf on screen, so "back to the daf" from another page returns to it.
  createEffect(
    () => props.location.pathname,
    (path) => {
      if (parseDafPath(path)) rememberDaf(path);
    },
  );
  // Every address carries the language in use (?lang=he), so a copied link
  // opens in it. Links inside the app leave it out, so it is added here after
  // each move, replacing the entry rather than adding one.
  createEffect(
    () => [props.location.pathname, props.location.search, props.location.hash, lang()] as const,
    ([path, search, hash, current]) => {
      const params = new URLSearchParams(search);
      if (params.get('lang') === current) return;
      params.set('lang', current);
      goTo(`${path}?${params.toString()}${hash}`, { replace: true, scroll: false });
    },
  );
  createEffect(section, (page) => {
    switch (page) {
      case 'sages':
      case 'stories':
      case 'compare':
      case 'tutorial':
      case 'spine':
        startStudy(page)('opened');
        break;
      case 'argument':
        startStudy('argument-map')('opened');
        break;
    }
  });

  return (
    <>
      {/* AI-paused notice (out of credits / cost cap) — shared across both apps;
        shows above every page, including the daf reader. */}
      <AiPausedBanner />
      {/* The reader folds the EN/HE toggle into its own header; the floating
        bar covers the other pages. /tutorial is fully self-contained (and its
        Help button would do nothing there), so it owns the whole viewport. */}
      <Show when={section() !== 'daf' && section() !== 'tutorial'}>
        <TopBar />
      </Show>
      {props.children}
    </>
  );
}
