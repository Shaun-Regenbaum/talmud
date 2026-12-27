import '@corpus/ui/usage.css';
import { type ContentLang, parseLang } from '@corpus/core/cache/lang';
import type { UsageEntry, UsageSummary } from '@corpus/core/telemetry/types';
import { createResource } from '@corpus/ui/resource';
import { StatusMessage } from '@corpus/ui/Study';
import { UsagePage as SharedUsagePage } from '@corpus/ui/UsagePage';
import type { RouteSectionProps } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createSignal, Show, untrack } from 'solid-js';
import { pageHref } from '../lib/routes.ts';
import { t } from './i18n';
import { goTo } from './navigate.ts';

interface UsageLedger {
  summary: UsageSummary;
  recent: UsageEntry[];
}
async function fetchUsage(): Promise<UsageLedger> {
  const response = await fetch('/api/usage');
  if (!response.ok) throw new Error('Usage unavailable');
  return response.json();
}
export default function TanachCosts(props: Partial<RouteSectionProps> = {}): JSX.Element {
  const search = untrack(() => props.location?.search) ?? window.location.search;
  const [lang, setLang] = createSignal<ContentLang>(
    parseLang(new URLSearchParams(search).get('lang')),
  );
  const changeLang = (value: ContentLang) => {
    setLang(value);
    const query = new URLSearchParams(window.location.search);
    query.set('lang', value);
    goTo(`${window.location.pathname}?${query}`, { replace: true, scroll: false });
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
            backHref={`${pageHref('usage', 'cost')}?lang=${lang()}`}
            backLabel={t('usage', lang())}
            lang={lang()}
            onLangChange={changeLang}
          />
        )}
      </Show>
    </>
  );
}
