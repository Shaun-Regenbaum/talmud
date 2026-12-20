import { startStudy } from '@corpus/ui/studyMetrics';
import { createEffect, createSignal, Match, Show, Switch } from 'solid-js';
import { yerushalmiOpenOnHost } from '../lib/yerushalmi-trial';
import { AboutPage } from './AboutPage';
import { AiPausedBanner } from './AiPausedBanner';
import { AlignPage } from './AlignPage';
import { ArgumentGraphPage } from './ArgumentGraphPage';
import { ChangelogPage } from './ChangelogPage';
import Compare from './Compare';
import { ConnectPage } from './ConnectPage';
import DafViewer from './DafViewer';
import { DataPage } from './DataPage';
import { HowItWorksPage } from './HowItWorksPage';
import { InitialReadingsPage } from './InitialReadingsPage';
import { NotFoundPage } from './NotFoundPage';
import PretextSpike from './PretextSpike';
import { SagesPage } from './SagesPage';
import SettingsPage from './SettingsPage';
import { SourcePersonPage } from './SourcePerson';
import { SpineCoveragePage } from './SpineCoveragePage';
import { StoryReadingsPage } from './StoryReadingsPage';
import { TopBar } from './TopBar';
import { TutorialPage } from './TutorialPage';
import { UsagePage } from './UsagePage';
import { tabFromHash } from './usageTabs';
import { chapterLinkAddress, chapterLinkUrl, yerushalmiReaderUrl } from './yerushalmiRoute';

const KNOWN_ROUTES = new Set([
  'daf',
  'tutorial',
  'align',
  'usage',
  'compare',
  'spike',
  'sages',
  'stories',
  'initial-readings',
  'settings',
  'about',
  'changelog',
  'connect',
  'spine',
  'howitworks',
  'argument',
  'data',
]);

function currentRoute() {
  // #sages/<slug> deep-links into SagesPage; treat the prefix as the route.
  // #admin-rabbis is a legacy alias — SagesPage absorbed the operator UI, so
  // old bookmarks redirect there. #experiment / #enrichment fold into the
  // daf view since the EnrichmentPage debug surface was removed alongside
  // the legacy enrichment routes. #help is now the interactive #tutorial.
  const raw = window.location.hash.replace(/^#/, '') || 'daf';
  if (raw === 'experiment' || raw === 'enrichment') {
    window.location.hash = 'daf';
    return 'daf';
  }
  if (raw === 'admin-rabbis') {
    window.location.hash = 'sages';
    return 'sages';
  }
  if (raw === 'mcp') {
    // The MCP guide is now one half of the Connect page; old links land there.
    window.location.hash = 'connect';
    return 'connect';
  }
  if (raw === 'help') {
    window.location.hash = 'tutorial';
    return 'tutorial';
  }
  if (raw === 'network' || raw.startsWith('network/')) {
    // The ego network moved into the sage page; old links land on #sages.
    const slug = raw.startsWith('network/') ? raw.slice('network/'.length) : '';
    window.location.hash = slug ? `sages/${slug}` : 'sages';
    return 'sages';
  }
  if (raw === 'voices' || raw.startsWith('voices/')) {
    // The voice graph grew into the argument graph; old links land there.
    window.location.hash = 'argument';
    return 'argument';
  }
  if (raw === 'yerushalmi' || raw.startsWith('yerushalmi/')) {
    if (!yerushalmiOpenOnHost(window.location.hostname)) return 'notfound';
    // The Yerushalmi opens in the same reader as the Bavli, addressed like a
    // Bavli page. Old #yerushalmi links land on the page they name, or on 1a.
    // A chapter link needs the page index first; nothing shows meanwhile.
    if (chapterLinkAddress(raw)) {
      void chapterLinkUrl(raw).then((url) => window.location.replace(url));
      return 'redirect';
    }
    window.location.replace(yerushalmiReaderUrl(raw));
    return 'redirect';
  }
  if (tabFromHash(window.location.hash)) return 'usage';
  if (raw === 'stories' || raw.startsWith('stories/')) return 'stories';
  if (raw.startsWith('source-person/')) return 'source-person';
  if (raw === 'sages' || raw.startsWith('sages/')) return 'sages';
  // #about/<section> deep-links into a section of the About page.
  if (raw === 'about' || raw.startsWith('about/')) return 'about';
  if (raw === 'spine' || raw.startsWith('spine/')) return 'spine';
  if (raw === 'argument' || raw.startsWith('argument/')) return 'argument';
  // Only a named page renders. Anything else is a page that does not exist, not
  // the reader with a second toolbar on top.
  return KNOWN_ROUTES.has(raw) ? raw : 'notfound';
}

export default function App() {
  const [route, setRoute] = createSignal(currentRoute());
  createEffect(
    () => route(),
    (page) => {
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
    },
  );
  window.addEventListener('hashchange', () => setRoute(currentRoute()));

  return (
    <>
      {/* AI-paused notice (out of credits / cost cap) — shared across both apps;
        shows above every route, including the daf reader. */}
      <AiPausedBanner />
      {/* The daf page folds the EN/HE toggle into its own header; the floating
        bar covers the other routes. #tutorial is fully self-contained (and its
        Help button would be a no-op there), so it owns the whole viewport. */}
      <Show when={route() !== 'daf' && route() !== 'tutorial' && route() !== 'redirect'}>
        <TopBar />
      </Show>
      <Switch fallback={<NotFoundPage />}>
        {/* Leaving for another address; nothing to show meanwhile. */}
        <Match when={route() === 'redirect'}>{null}</Match>
        <Match when={route() === 'daf'}>
          <DafViewer />
        </Match>
        <Match when={route() === 'tutorial'}>
          <TutorialPage />
        </Match>
        <Match when={route() === 'align'}>
          <AlignPage />
        </Match>
        <Match when={route() === 'usage'}>
          <UsagePage />
        </Match>
        <Match when={route() === 'compare'}>
          <Compare />
        </Match>
        <Match when={route() === 'spike'}>
          <PretextSpike />
        </Match>
        <Match when={route() === 'stories'}>
          <StoryReadingsPage />
        </Match>
        <Match when={route() === 'initial-readings'}>
          <InitialReadingsPage />
        </Match>
        <Match when={route() === 'source-person'}>
          <SourcePersonPage />
        </Match>
        <Match when={route() === 'sages'}>
          <SagesPage />
        </Match>
        <Match when={route() === 'settings'}>
          <SettingsPage />
        </Match>
        <Match when={route() === 'about'}>
          <AboutPage />
        </Match>
        <Match when={route() === 'changelog'}>
          <ChangelogPage />
        </Match>
        <Match when={route() === 'connect'}>
          <ConnectPage />
        </Match>
        <Match when={route() === 'spine'}>
          <SpineCoveragePage />
        </Match>
        <Match when={route() === 'howitworks'}>
          <HowItWorksPage />
        </Match>
        <Match when={route() === 'data'}>
          <DataPage />
        </Match>
        <Match when={route() === 'argument'}>
          <ArgumentGraphPage />
        </Match>
      </Switch>
    </>
  );
}
