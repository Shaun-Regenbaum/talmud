import { DashboardRequest } from '../../../talmud/src/client/dashboardRequest';
import { lang, t } from '../../../talmud/src/client/i18n';
import { TopBar } from '../../../talmud/src/client/TopBar';
import { UsagePage as Analytics } from '../../../talmud/src/client/UsagePage';
import '@corpus/ui/worldbubblemap.css';
import '@corpus/ui/page-layout.css';

export default function UsagePage() {
  const readerLang = () => (lang() === 'he' ? 'he' : 'en');
  const talmudHost = location.hostname.startsWith('staging.') ? 'staging.talmud.dev' : 'talmud.dev';
  return (
    <DashboardRequest.Provider
      value={(path, init) => {
        if (path === '/api/usage/tanach-cost') return fetch('/api/usage', init);
        return fetch(path === '/api/usage/study' ? path : `/usage/data${path}`, init);
      }}
    >
      <TopBar helpHref={`https://${talmudHost}/?lang=${lang()}#tutorial`} />
      <Analytics
        backHref={`/?lang=${readerLang()}`}
        backLabel={t('usage.tanach.back')}
        reader="tanach"
      />
    </DashboardRequest.Provider>
  );
}
