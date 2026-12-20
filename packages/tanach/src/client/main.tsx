import { setStudyApp } from '@corpus/ui/studyMetrics';
import { render } from 'solid-js/web';
// Shared reader theme and corpus-specific Hebrew font.
import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/tanach.css';
import '@corpus/ui/components.css';
import '@corpus/ui/geomap.css';
import '@corpus/ui/loadprogress.css';
import '@corpus/ui/inspector.css';
import { lazy } from 'solid-js';
import { scrubBacklogSnapshot } from '../../../talmud/src/client/backlogSnapshot';
import { AlignPage } from './AlignPage.tsx';
import { App } from './App.tsx';
import { ConnectPage } from './ConnectPage.tsx';
import './styles.css';

const TanachCosts = lazy(() => import('./TanachCosts'));
const UsagePage = lazy(() => import('./UsagePage'));
const ChangelogPage = lazy(() =>
  import('@corpus/ui/ChangelogPage').then((m) => ({ default: m.ChangelogPage })),
);

setStudyApp('tanach');
// tanach.dev/usage once had a Reports tab that saved reader bug reports here.
scrubBacklogSnapshot();
const root = document.getElementById('root');
const path = window.location.pathname.replace(/\/+$/, '');
const page = () => {
  if (path === '/usage') {
    return new URLSearchParams(location.search).get('view') === 'cost' ? (
      <TanachCosts />
    ) : (
      <UsagePage />
    );
  }
  if (path === '/changelog')
    return (
      <ChangelogPage
        lang={new URLSearchParams(location.search).get('lang') ?? 'en'}
        readerHref={`/${location.search}`}
      />
    );
  if (path === '/align') return <AlignPage />;
  if (path === '/connect') return <ConnectPage />;
  return <App />;
};
if (root) render(page, root);
