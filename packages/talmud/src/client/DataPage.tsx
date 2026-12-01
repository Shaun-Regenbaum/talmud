/**
 * #data: what we collect, what we make from it, and how it lines up with the
 * text. Tabs: the printed daf with our notes in its margins; how it's made (the
 * source map, with the full tables of what we read and write under it); the sage
 * map; and the names we have not matched yet.
 */
import { FilterChip } from '@corpus/ui/Study';
import { createSignal, For, type JSX, onMount, Show } from 'solid-js';
import './debug-controls.css';
import { DataFlow } from './DataFlow';
import { DataSky, loadSageNetwork } from './DataSky';
import { DataStart } from './DataStart';
import './data-page.css';
import { t } from './i18n';
import {
  type BacklogSectionData,
  type CacheStats,
  EntityGapsSection,
  fmtInt,
  NotesSection,
  SectionHeading,
  SectionShell,
  SourcesSection,
  sectionResource,
} from './UsagePage';

const TABS: Array<{ id: string; labelKey: string }> = [
  { id: 'overview', labelKey: 'data.tab.overview' },
  { id: 'flow', labelKey: 'data.tab.flow' },
  { id: 'sages', labelKey: 'data.tab.sages' },
  { id: 'gaps', labelKey: 'data.tab.gaps' },
];

export function DataPage(): JSX.Element {
  const [tab, setTab] = createSignal('overview');
  const stats = sectionResource<CacheStats>('/api/admin/cache-stats', 'usage.snap.cacheStats');
  const gaps = sectionResource<BacklogSectionData>('/api/usage/backlog', 'usage.snap.backlog');
  // Start the sage map's download now, so it is usually ready by the time its tab is opened.
  onMount(() => {
    void loadSageNetwork();
  });
  return (
    <main
      class="page-shell usage-page"
      style={{
        '--page-max': '1160px',
        'font-family': 'system-ui, -apple-system, sans-serif',
        color: 'var(--fg)',
      }}
    >
      <header class="responsive-row" style={{ 'margin-bottom': '1rem' }}>
        <h1 style={{ margin: 0, 'font-size': '1.4rem' }}>{t('data.title')}</h1>
        <a
          href="#daf"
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
        <DataStart />
      </Show>

      <Show when={tab() === 'flow'}>
        <SectionShell section={stats} skeletonRows={8}>
          {(cs) => (
            <>
              <DataFlow stats={cs} />
              <div class="data-full">
                <SectionHeading
                  title={t('data.full.read')}
                  hint={t('usage.sources.hint', { count: fmtInt(cs.total) })}
                />
                <SourcesSection stats={cs} />
                <NotesSection
                  stats={cs}
                  title={t('data.full.write')}
                  hint={t('data.full.writeHint')}
                />
              </div>
            </>
          )}
        </SectionShell>
      </Show>

      <Show when={tab() === 'sages'}>
        <DataSky />
      </Show>

      <Show when={tab() === 'gaps'}>
        <SectionShell section={gaps} skeletonRows={4}>
          {(b) => <EntityGapsSection rabbis={b.rabbis} places={b.places} concepts={b.concepts} />}
        </SectionShell>
      </Show>
    </main>
  );
}
