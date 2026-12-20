import { startStudy } from '@corpus/ui/studyMetrics';
import { type RouteSectionProps, useNavigate } from '@solidjs/router';
import { createEffect, createMemo, Show } from 'solid-js';
import { AiPausedBanner } from './AiPausedBanner';
import { setNavigator } from './navigate';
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
