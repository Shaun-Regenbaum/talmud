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
