import { createRouter, type RouteSectionProps } from '@solidjs/router';
import { lazy } from 'solid-js';
import { tractateFromSlug } from '../lib/routes';
import DafViewer from './DafViewer';

// Only the reader is in the first download. Every other page is its own file,
// fetched the first time someone opens it, so a reader on a phone does not
// wait for the Compare samples, the usage dashboard or the sages pages.
const AboutPage = lazy(() => import('./AboutPage').then((m) => ({ default: m.AboutPage })));
const AlignPage = lazy(() => import('./AlignPage').then((m) => ({ default: m.AlignPage })));
const ArgumentGraphPage = lazy(() =>
  import('./ArgumentGraphPage').then((m) => ({ default: m.ArgumentGraphPage })),
);
const ChangelogPage = lazy(() =>
  import('./ChangelogPage').then((m) => ({ default: m.ChangelogPage })),
);
const Compare = lazy(() => import('./Compare'));
const ConnectPage = lazy(() => import('./ConnectPage').then((m) => ({ default: m.ConnectPage })));
const DataPage = lazy(() => import('./DataPage').then((m) => ({ default: m.DataPage })));
const HowItWorksPage = lazy(() =>
  import('./HowItWorksPage').then((m) => ({ default: m.HowItWorksPage })),
);
const InitialReadingsPage = lazy(() =>
  import('./InitialReadingsPage').then((m) => ({ default: m.InitialReadingsPage })),
);
const NotFoundPage = lazy(() =>
  import('./NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);
const PretextSpike = lazy(() => import('./PretextSpike'));
const SagesPage = lazy(() => import('./SagesPage').then((m) => ({ default: m.SagesPage })));
const SettingsPage = lazy(() => import('./SettingsPage'));
const SourcePersonPage = lazy(() =>
  import('./SourcePerson').then((m) => ({ default: m.SourcePersonPage })),
);
const SpineCoveragePage = lazy(() =>
  import('./SpineCoveragePage').then((m) => ({ default: m.SpineCoveragePage })),
);
const StoryReadingsPage = lazy(() =>
  import('./StoryReadingsPage').then((m) => ({ default: m.StoryReadingsPage })),
);
const TutorialPage = lazy(() =>
  import('./TutorialPage').then((m) => ({ default: m.TutorialPage })),
);
const UsagePage = lazy(() => import('./UsagePage').then((m) => ({ default: m.UsagePage })));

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
