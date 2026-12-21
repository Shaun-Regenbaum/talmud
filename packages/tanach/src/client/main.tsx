import { reloadOnStaleBuild } from '@corpus/ui/staleBuild';
import { setStudyApp } from '@corpus/ui/studyMetrics';
import { render } from '@solidjs/web';
// Shared reader theme and corpus-specific Hebrew font.
import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/tanach.css';
import '@corpus/ui/components.css';
import '@corpus/ui/geomap.css';
import '@corpus/ui/loadprogress.css';
import '@corpus/ui/inspector.css';
import { scrubBacklogSnapshot } from '../../../talmud/src/client/backlogSnapshot';
import { legacyPath } from '../lib/routes';
import { Layout, Router } from './router.tsx';
import './styles.css';

setStudyApp('tanach');
reloadOnStaleBuild();
// tanach.dev/usage once had a Reports tab that saved reader bug reports here.
scrubBacklogSnapshot();
const root = document.getElementById('root');

// Old addresses (/?book=&chapter=, /usage#usage/cost) move to their current
// form before the router reads the address. The Worker already sends the old
// chapter address on; this covers a page served without it (the dev server).
const moved = legacyPath(new URL(window.location.href));
if (moved) window.history.replaceState(null, '', moved);

if (root) render(() => <Router>{(props) => <Layout {...props} />}</Router>, root);
