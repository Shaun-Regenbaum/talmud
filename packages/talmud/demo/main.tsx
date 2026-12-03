import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/talmud.css';
import '@corpus/ui/geomap.css';
import '@corpus/ui/worldbubblemap.css';
import '@corpus/ui/loadprogress.css';
import '@corpus/ui/components.css';
import '../src/client/styles.css';
import { ErrorBoundary } from 'solid-js';
import { render } from 'solid-js/web';
import { t } from '../src/client/i18n';
import { ShiurDemo } from '../src/client/shiur-demo/ShiurDemo';
import '../src/client/shiur-demo/demo.css';

const root = document.getElementById('root');
if (root)
  render(
    () => (
      <ErrorBoundary fallback={<p role="alert">{t('shiur.error')}</p>}>
        <ShiurDemo />
      </ErrorBoundary>
    ),
    root,
  );
