import { ChangelogPage as SharedChangelogPage } from '@corpus/ui/ChangelogPage';
import { lang, t } from './i18n';

export function ChangelogPage() {
  return (
    <SharedChangelogPage
      lang={lang()}
      readerHref="#daf"
      links={[
        { href: '#about', label: t('dev.about') },
        { href: '#howitworks', label: t('dev.howItWorks') },
      ]}
    />
  );
}
