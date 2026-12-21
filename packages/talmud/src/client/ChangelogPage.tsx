import { ChangelogPage as SharedChangelogPage } from '@corpus/ui/ChangelogPage';
import { pageHref } from '../lib/routes';
import { lang, t } from './i18n';
import { readerHref } from './navigate';

export function ChangelogPage() {
  return (
    <SharedChangelogPage
      lang={lang()}
      readerHref={readerHref()}
      links={[
        { href: pageHref('about'), label: t('dev.about') },
        { href: pageHref('howitworks'), label: t('dev.howItWorks') },
      ]}
    />
  );
}
