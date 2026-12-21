/**
 * First-visit nudge on the reader: the shared tour bar with Talmud's words.
 * See @corpus/ui/TourBanner for when it shows.
 */

import { TourBanner } from '@corpus/ui/TourBanner';
import type { JSX } from '@solidjs/web';
import { pageHref } from '../lib/routes';
import { t } from './i18n';
import { goTo } from './navigate';

export function TutorialBanner(): JSX.Element {
  return (
    <TourBanner
      text={t('tutorial.banner.text')}
      action={t('tutorial.banner.action')}
      dismissLabel={t('tutorial.banner.dismiss')}
      onStart={() => goTo(pageHref('tutorial'))}
    />
  );
}
