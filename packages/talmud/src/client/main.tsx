import { reloadOnStaleBuild } from '@corpus/ui/staleBuild';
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
import { lang, loadLangPack } from './i18n';
import { installGlobalErrorLogger } from './missLog';
import { Router } from './router';
import { revealReaderLater } from './serverDaf';
import {
  chapterLinkAddress,
  chapterLinkUrl,
  isYerushalmiLink,
  yerushalmiReaderUrl,
} from './yerushalmiRoute';

installGlobalErrorLogger();
reloadOnStaleBuild();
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
  // A reader who chose French or Spanish waits for that language's text, one
  // small file, instead of seeing English first. Other readers start at once.
  void loadLangPack(lang()).then(() => {
    render(() => <Router>{(props) => <App {...props} />}</Router>, root);
    // A daf the server drew stays until the reader has drawn its own.
    revealReaderLater();
  });
}
