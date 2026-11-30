/**
 * #data: what we collect, what we make from it, and how it lines up with the
 * text. First draft. It holds the three tables that used to sit in Analytics
 * (sources we read, notes we make, names we have not matched) and links out to
 * the pages that show the data up close.
 */
import { For, type JSX } from 'solid-js';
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

export function DataPage(): JSX.Element {
  const stats = sectionResource<CacheStats>('/api/admin/cache-stats', 'usage.snap.cacheStats');
  const gaps = sectionResource<BacklogSectionData>('/api/usage/backlog', 'usage.snap.backlog');
  return (
    <main
      class="page-shell usage-page"
      style={{
        '--page-max': '960px',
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

      <SectionHeading title={t('data.explore')} />
      <ul
        style={{
          'list-style': 'none',
          padding: 0,
          margin: '0 0 1.5rem',
          display: 'grid',
          'grid-template-columns': 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.6rem',
        }}
      >
        <For each={LINKS}>
          {(l) => (
            <li>
              <a
                href={l.href}
                style={{
                  display: 'block',
                  height: '100%',
                  padding: '0.7rem 0.8rem',
                  border: '1px solid var(--line)',
                  'border-radius': '6px',
                  color: 'var(--fg)',
                  'text-decoration': 'none',
                }}
              >
                <strong style={{ display: 'block', 'margin-bottom': '0.2rem' }}>{t(l.name)}</strong>
                <span style={{ color: 'var(--muted)', 'font-size': '0.82rem' }}>{t(l.desc)}</span>
              </a>
            </li>
          )}
        </For>
      </ul>

      <SectionShell section={stats} skeletonRows={5}>
        {(cs) => (
          <>
            <SectionHeading
              title={t('data.sources.title')}
              hint={t('usage.sources.hint', { count: fmtInt(cs.total) })}
            />
            <SourcesSection stats={cs} />
            <div style={{ height: '1.5rem' }} />
            <SectionHeading title={t('data.notes.title')} />
            <NotesSection stats={cs} />
          </>
        )}
      </SectionShell>

      <div style={{ height: '1.5rem' }} />
      <SectionHeading title={t('data.gaps.title')} />
      <SectionShell section={gaps} skeletonRows={4}>
        {(b) => <EntityGapsSection rabbis={b.rabbis} places={b.places} concepts={b.concepts} />}
      </SectionShell>
    </main>
  );
}
