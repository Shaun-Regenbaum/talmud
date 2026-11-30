/**
 * #data: what we collect, what we make from it, and how it lines up with the
 * text. First draft. It holds the three tables that used to sit in Analytics
 * (sources we read, notes we make, names we have not matched) and links out to
 * the pages that show the data up close.
 */
import { FilterChip } from '@corpus/ui/Study';
import { createSignal, For, type JSX, Show } from 'solid-js';
import './debug-controls.css';
import { DataFlow } from './DataFlow';
import { DataSky } from './DataSky';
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

const LINKS: Array<{ href: string; name: string; desc: string }> = [
  { href: '#sages', name: 'data.people.name', desc: 'data.people.desc' },
  { href: '#argument', name: 'data.passage.name', desc: 'data.passage.desc' },
  { href: '#align', name: 'data.align.name', desc: 'data.align.desc' },
  { href: '#howitworks', name: 'data.how.name', desc: 'data.how.desc' },
  { href: '#changelog', name: 'data.changelog.name', desc: 'data.changelog.desc' },
];

const TABS: Array<{ id: string; labelKey: string }> = [
  { id: 'overview', labelKey: 'data.tab.overview' },
  { id: 'flow', labelKey: 'data.tab.flow' },
  { id: 'sages', labelKey: 'data.tab.sages' },
  { id: 'read', labelKey: 'data.tab.read' },
  { id: 'made', labelKey: 'data.tab.made' },
  { id: 'gaps', labelKey: 'data.tab.gaps' },
];

export function DataPage(): JSX.Element {
  const [tab, setTab] = createSignal('overview');
  const stats = sectionResource<CacheStats>('/api/admin/cache-stats', 'usage.snap.cacheStats');
  const gaps = sectionResource<BacklogSectionData>('/api/usage/backlog', 'usage.snap.backlog');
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
        <SectionHeading title={t('data.explore')} />
        <ul style={{ margin: '0 0 1.5rem', padding: '0 0 0 1.1rem', 'font-size': '0.92rem' }}>
          <For each={LINKS}>
            {(l) => (
              <li style={{ margin: '0 0 0.35rem' }}>
                <a href={l.href} style={{ 'font-weight': 600 }}>
                  {t(l.name)}
                </a>
                <span style={{ color: 'var(--muted)' }}> — {t(l.desc)}</span>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <Show when={tab() === 'flow'}>
        <SectionShell section={stats} skeletonRows={8}>
          {(cs) => <DataFlow stats={cs} />}
        </SectionShell>
      </Show>

      <Show when={tab() === 'sages'}>
        <DataSky />
      </Show>

      <Show when={tab() === 'read'}>
        <SectionShell section={stats} skeletonRows={5}>
          {(cs) => (
            <>
              <SectionHeading
                title={t('data.sources.title')}
                hint={t('usage.sources.hint', { count: fmtInt(cs.total) })}
              />
              <SourcesSection stats={cs} />
            </>
          )}
        </SectionShell>
      </Show>

      <Show when={tab() === 'made'}>
        <SectionShell section={stats} skeletonRows={8}>
          {(cs) => <NotesSection stats={cs} />}
        </SectionShell>
      </Show>

      <Show when={tab() === 'gaps'}>
        <SectionShell section={gaps} skeletonRows={4}>
          {(b) => <EntityGapsSection rabbis={b.rabbis} places={b.places} concepts={b.concepts} />}
        </SectionShell>
      </Show>
    </main>
  );
}
