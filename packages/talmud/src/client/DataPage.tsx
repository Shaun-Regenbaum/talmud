/**
 * /data: what we collect, what we make from it, and how it lines up with the
 * text. Tabs: the printed daf with our notes in its margins; how it's made (the
 * texts we read and the notes we write, as cards joined by lines); the sage
 * explorer; and the names we have not matched yet.
 */
import { FilterChip } from '@corpus/ui/Study';
import type { RouteSectionProps } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createSignal, For, onSettled, Show } from 'solid-js';
import './debug-controls.css';
import { DataFlow } from './DataFlow';
import { DataSky, loadSageNetwork } from './DataSky';
import { DataStart } from './DataStart';
import './data-page.css';
import { t } from './i18n';
import { readerHref } from './navigate';
import {
  type BacklogSectionData,
  type CacheStats,
  EntityGapsSection,
  keepBacklogSnapshot,
  SectionShell,
  sectionResource,
} from './UsagePage';

const TABS: Array<{ id: string; labelKey: string }> = [
  { id: 'overview', labelKey: 'data.tab.overview' },
  { id: 'flow', labelKey: 'data.tab.flow' },
  { id: 'sages', labelKey: 'data.tab.sages' },
  { id: 'gaps', labelKey: 'data.tab.gaps' },
];

export function DataPage(props: Partial<RouteSectionProps>): JSX.Element {
  const [tab, setTab] = createSignal('overview');
  const stats = sectionResource<CacheStats>('/api/admin/cache-stats', 'usage.snap.cacheStats');
  // Only the unknown names are shown here, so no studio secret is sent and the
  // shared snapshot is written without reports.
  const gaps = sectionResource<BacklogSectionData>('/api/usage/backlog', 'usage.snap.backlog', {
    keep: keepBacklogSnapshot,
  });
  // Start the sage map's download now, so it is usually ready by the time its tab is opened.
  onSettled(() => {
    void loadSageNetwork();
  });
  return (
    <main
      class="page-shell usage-page"
      style={{
        '--page-max': 'none',
        'font-family': 'system-ui, -apple-system, sans-serif',
        color: 'var(--fg)',
      }}
    >
      <header class="responsive-row" style={{ 'margin-bottom': '1rem' }}>
        <h1 style={{ margin: 0, 'font-size': '1.4rem' }}>{t('data.title')}</h1>
        <a
          href={readerHref()}
          style={{ color: 'var(--muted)', 'font-size': '0.85rem', 'text-decoration': 'none' }}
        >
          {t('data.back')}
        </a>
      </header>
      <p style={{ color: 'var(--muted)', 'font-size': '0.9rem', 'max-width': '60ch' }}>
        {t('data.intro')}
      </p>

      <div class="usage-tabs">
        <For each={TABS}>
          {(tb) => (
            <FilterChip active={tab() === tb.id} onClick={() => setTab(tb.id)}>
              {t(tb.labelKey)}
            </FilterChip>
          )}
        </For>
      </div>

      <Show when={tab() === 'overview'}>
        <DataStart search={props.location?.search} />
      </Show>

      <Show when={tab() === 'flow'}>
        <SectionShell section={stats} skeletonRows={8}>
          {(cs) => <DataFlow stats={cs()} />}
        </SectionShell>
      </Show>

      <Show when={tab() === 'sages'}>
        <DataSky />
      </Show>

      <Show when={tab() === 'gaps'}>
        <SectionShell section={gaps} skeletonRows={4}>
          {(b) => (
            <EntityGapsSection rabbis={b().rabbis} places={b().places} concepts={b().concepts} />
          )}
        </SectionShell>
      </Show>
    </main>
  );
}
