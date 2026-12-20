import { createRouter, type RouteSectionProps } from '@solidjs/router';
import { tractateFromSlug } from '../lib/routes';
import { AboutPage } from './AboutPage';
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
import { TutorialPage } from './TutorialPage';
import { UsagePage } from './UsagePage';

/** The reader. On "/" it opens today's Daf Yomi; on /daf/... the daf named. */
function DafRoute(props: RouteSectionProps) {
  return (
    <DafViewer
      routeTractate={props.params.tractate ? tractateFromSlug(props.params.tractate) : undefined}
      routePage={props.params.page}
      routeSearch={props.location.search}
    />
  );
}

/**
 * Every page and its address. src/lib/routes.ts builds the links to them.
 * "*rest" passes everything after a page's name to that page (/sages/abaye
 * gives the sages page "abaye"). Both "/" and /daf/... are the reader, so
 * moving between dafs keeps the same reader on screen.
 */
export const Router = createRouter({
  routes: [
    { path: ['/', '/daf/:tractate/:page?'], component: DafRoute },
    { path: '/tutorial', component: TutorialPage },
    { path: '/align', component: AlignPage },
    { path: '/usage/*rest', component: UsagePage },
    { path: '/compare', component: Compare },
    { path: '/spike', component: PretextSpike },
    { path: '/stories/*rest', component: StoryReadingsPage },
    { path: '/initial-readings', component: InitialReadingsPage },
    { path: '/source-person/*rest', component: SourcePersonPage },
    { path: '/sages/*rest', component: SagesPage },
    { path: '/settings', component: SettingsPage },
    { path: '/about/*rest', component: AboutPage },
    { path: '/changelog', component: ChangelogPage },
    { path: '/connect', component: ConnectPage },
    { path: '/spine/*rest', component: SpineCoveragePage },
    { path: '/howitworks', component: HowItWorksPage },
    { path: '/data', component: DataPage },
    { path: '/argument/*rest', component: ArgumentGraphPage },
    { path: '*404', component: NotFoundPage },
  ],
});
