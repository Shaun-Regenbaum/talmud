import type { StudyCount } from '@corpus/core/telemetry/study';
import type { UsageEntry, UsageSummary } from '@corpus/core/telemetry/types';
import { LangToggle } from '@corpus/ui/LangToggle';
import { StatusMessage } from '@corpus/ui/Study';
import { StudyUsage } from '@corpus/ui/StudyUsage';
import { UsagePage as SharedUsagePage } from '@corpus/ui/UsagePage';
import { createResource, createSignal, type JSX, onCleanup, Show } from 'solid-js';
import { t } from './i18n';

interface UsageLedger {
  summary: UsageSummary;
  recent: UsageEntry[];
}
async function fetchUsage(): Promise<UsageLedger> {
  const response = await fetch('/api/usage');
  if (!response.ok) throw new Error('Usage unavailable');
  return response.json();
}
export function UsagePage(): JSX.Element {
  const [lang, setLang] = createSignal<'en' | 'he'>(
    new URLSearchParams(window.location.search).get('lang') === 'he' ? 'he' : 'en',
  );
  const costs = new URLSearchParams(location.search).get('view') === 'cost';
  const changeLang = (value: 'en' | 'he') => {
    setLang(value);
    const url = new URL(location.href);
    url.searchParams.set('lang', value);
    history.replaceState(null, '', url);
  };
  if (!costs) {
    const [rows, { refetch }] = createResource(async () => {
      const response = await fetch('/api/usage/study');
      if (!response.ok) throw new Error('Study counts unavailable');
      return (await response.json()) as StudyCount[];
    });
    const refresh = setInterval(() => void refetch(), 30000);
    onCleanup(() => clearInterval(refresh));
    const dashboardUrl = (tab: 'traffic' | 'mcp') => {
      const host = location.hostname.startsWith('staging.') ? 'staging.talmud.dev' : 'talmud.dev';
      return `https://${host}/?lang=${lang()}#usage/${tab}`;
    };
    return (
      <main class="usage-page" dir={lang() === 'he' ? 'rtl' : 'ltr'}>
        <header class="usage-head">
          <h1 class="usage-title">{t('usage', lang())}</h1>
          <a href={`/?lang=${lang()}`}>{t('backReader', lang())}</a>
          <LangToggle lang={lang()} onChange={changeLang} />
        </header>
        <nav class="usage-tabs">
          <a class="ui-button" href={dashboardUrl('traffic')}>
            {t('trafficReport', lang())}
          </a>
          <a class="ui-button" href={`/usage?view=cost&lang=${lang()}`}>
            {t('costReport', lang())}
          </a>
        </nav>
        <Show
          when={!rows.error}
          fallback={
            <StatusMessage
              tone="error"
              onRetry={() => void refetch()}
              retryLabel={t('retry', lang())}
            >
              {t('unavailable', lang())}
            </StatusMessage>
          }
        >
          <Show
            when={rows.latest}
            fallback={<StatusMessage tone="loading">{t('loading', lang())}</StatusMessage>}
          >
            {(data) => (
              <StudyUsage
                rows={data()}
                lang={lang()}
                openMcp={() => location.assign(dashboardUrl('mcp'))}
              />
            )}
          </Show>
        </Show>
      </main>
    );
  }
  const [ledger, { refetch }] = createResource(fetchUsage);
  return (
    <>
      <Show when={ledger.loading || ledger.error}>
        <div class="usage-page" dir={lang() === 'he' ? 'rtl' : 'ltr'}>
          <Show when={ledger.loading}>
            <StatusMessage tone="loading">{t('loading', lang())}</StatusMessage>
          </Show>
          <Show when={ledger.error}>
            <StatusMessage
              tone="error"
              onRetry={() => void refetch()}
              retryLabel={t('retry', lang())}
            >
              {t('unavailable', lang())}
            </StatusMessage>
          </Show>
        </div>
      </Show>
      <Show when={!ledger.error && ledger()}>
        {(data) => (
          <SharedUsagePage
            summary={data().summary}
            recent={data().recent}
            title={t('costReport', lang())}
            backHref={`/usage?lang=${lang()}`}
            backLabel={t('usage', lang())}
            lang={lang()}
            onLangChange={changeLang}
          />
        )}
      </Show>
    </>
  );
}
