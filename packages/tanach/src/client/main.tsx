import { setStudyApp } from '@corpus/ui/studyMetrics';
import { render } from 'solid-js/web';
// Shared reader theme and corpus-specific Hebrew font.
import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/tanach.css';
import '@corpus/ui/components.css';
import '@corpus/ui/geomap.css';
import '@corpus/ui/loadprogress.css';
import '@corpus/ui/inspector.css';
import '@corpus/ui/usage.css';
import { AlignPage } from './AlignPage.tsx';
import { App } from './App.tsx';
import { ConnectPage } from './ConnectPage.tsx';
import { UsagePage } from './UsagePage.tsx';
import './styles.css';

setStudyApp('tanach');
const root = document.getElementById('root');
const path = window.location.pathname.replace(/\/+$/, '');
const page = () => {
  if (path === '/usage') return <UsagePage />;
  if (path === '/align') return <AlignPage />;
  if (path === '/connect') return <ConnectPage />;
  return <App />;
};
if (root) render(page, root);
