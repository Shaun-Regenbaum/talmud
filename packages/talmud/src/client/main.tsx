import { render } from '@solidjs/web';
// Shared reader theme and corpus-specific Hebrew font.
import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/talmud.css';
import '@corpus/ui/geomap.css';
import '@corpus/ui/worldbubblemap.css';
import '@corpus/ui/loadprogress.css';
import '@corpus/ui/components.css';
import { legacyPath } from '../lib/routes';
import App from './App';
import { scrubBacklogSnapshot } from './backlogSnapshot';
import { installGlobalErrorLogger } from './missLog';
import { Router } from './router';
import {
  chapterLinkAddress,
  chapterLinkUrl,
  isYerushalmiLink,
  yerushalmiReaderUrl,
} from './yerushalmiRoute';

installGlobalErrorLogger();
scrubBacklogSnapshot();

const root = document.getElementById('root');
if (!root) throw new Error('#root not found');

// Old addresses (?tractate=&page=, #sages/...) move to their current form
// before the router reads the address. The oldest Yerushalmi chapter links
// need the Vilna page index first, so they load the page they name instead.
const here = new URL(window.location.href);
if (isYerushalmiLink(here.hash) && chapterLinkAddress(here.hash)) {
  void chapterLinkUrl(here.hash).then((url) => window.location.replace(url));
} else {
  const moved = isYerushalmiLink(here.hash) ? yerushalmiReaderUrl(here.hash) : legacyPath(here);
  if (moved) window.history.replaceState(null, '', moved);
  render(() => <Router>{(props) => <App {...props} />}</Router>, root);
}
