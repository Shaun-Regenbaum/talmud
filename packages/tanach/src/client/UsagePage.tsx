import { type RouteSectionProps, useNavigate } from '@solidjs/router';
import { DashboardRequest } from '../../../talmud/src/client/dashboardRequest';
import { lang, t } from '../../../talmud/src/client/i18n';
import { setNavigator as setDashboardNavigator } from '../../../talmud/src/client/navigate';
import { TopBar } from '../../../talmud/src/client/TopBar';
import { UsagePage as Analytics } from '../../../talmud/src/client/UsagePage';
import { pageHref as talmudPageHref } from '../../../talmud/src/lib/routes';
import '@corpus/ui/worldbubblemap.css';
import '@corpus/ui/page-layout.css';

export default function UsagePage(props: Partial<RouteSectionProps>) {
  // The dashboard is the Talmud app's page: it moves between its tabs
  // (/usage/cost) through that app's goTo, which has to drive this router.
  setDashboardNavigator(useNavigate());
  const readerLang = () => lang();
  const talmudHost = location.hostname.startsWith('staging.') ? 'staging.talmud.dev' : 'talmud.dev';
  return (
    <DashboardRequest
      value={(path, init) => {
        if (path === '/api/usage/tanach-cost') return fetch('/api/usage', init);
        // Tanach answers the study counts itself. On staging the page may ask
        // for staging's own with `?own=1`, so match the path, not the address.
        const pathOnly = path.split('?')[0];
        const own = pathOnly === '/api/usage/study' || pathOnly === '/api/usage/study-langs';
        return fetch(own ? path : `/usage/data${path}`, init);
      }}
    >
      <TopBar helpHref={`https://${talmudHost}${talmudPageHref('tutorial')}?lang=${lang()}`} />
      <Analytics
        {...props}
        backHref={`/?lang=${readerLang()}`}
        backLabel={t('usage.tanach.back')}
        reader="tanach"
      />
    </DashboardRequest>
  );
}
