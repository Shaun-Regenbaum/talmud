import '@corpus/ui/usage.css';
import type { UsageEntry, UsageSummary } from '@corpus/core/telemetry/types';
import { StatusMessage } from '@corpus/ui/Study';
import { UsagePage as SharedUsagePage } from '@corpus/ui/UsagePage';
import { createSignal, Show } from 'solid-js';
import { createResource } from '@corpus/ui/resource';
import type { JSX } from '@solidjs/web';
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
export default function TanachCosts(): JSX.Element {
  const [lang, setLang] = createSignal<'en' | 'he'>(
    new URLSearchParams(window.location.search).get('lang') === 'he' ? 'he' : 'en',
  );
  const changeLang = (value: 'en' | 'he') => {
    setLang(value);
    const url = new URL(location.href);
    url.searchParams.set('lang', value);
    history.replaceState(null, '', url);
  };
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
            backHref={`/usage?lang=${lang()}#usage/cost`}
            backLabel={t('usage', lang())}
            lang={lang()}
            onLangChange={changeLang}
          />
        )}
      </Show>
    </>
  );
}
