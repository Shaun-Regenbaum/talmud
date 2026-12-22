import '@corpus/ui/tokens.css';
import '@corpus/ui/themes/talmud.css';
import '@corpus/ui/geomap.css';
import '@corpus/ui/worldbubblemap.css';
import '@corpus/ui/loadprogress.css';
import '@corpus/ui/components.css';
import '../src/client/styles.css';
import { render } from '@solidjs/web';
import { Errored } from 'solid-js';
import { t } from '../src/client/i18n';
import { FollowAlongHub } from '../src/client/shiur-demo/FollowAlongHub';
import { SampleShowcase } from '../src/client/shiur-demo/SampleShowcase';
import '../src/client/shiur-demo/demo.css';
import '../src/client/shiur-demo/hub.css';

const isSampleHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'sample.talmud.dev' ||
    new URLSearchParams(window.location.search).get('view') === 'sample');

const root = document.getElementById('root');
if (root)
  render(
    () => (
      <Errored fallback={<p role="alert">{t('shiur.error')}</p>}>
        {isSampleHost ? <SampleShowcase /> : <FollowAlongHub />}
      </Errored>
    ),
    root,
  );
