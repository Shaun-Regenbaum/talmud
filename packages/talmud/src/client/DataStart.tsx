/**
 * The "Start here" tab of #data. It walks one real daf through the pipeline:
 * what we make for it, how each note is pinned to the text, and what the notes
 * connect to. Every number comes from the daf-view and links endpoints for that
 * daf. Nothing is sample data.
 */
import { createResource, createSignal, For, type JSX, Show } from 'solid-js';
import { colorForGeneration } from './generations';
import { t } from './i18n';

interface Instance {
  startSegIdx?: number;
  segIdx?: number;
  excerpt?: string;
  fields?: Record<string, unknown>;
}
interface Piece {
  kind: 'mark' | 'enrichment';
  label: string;
  parsed?: { instances?: Instance[] };
}
interface DafView {
  complete?: boolean;
  pieces: Record<string, Piece>;
}

async function load(ref: { tractate: string; page: string }) {
  const q = `${encodeURIComponent(ref.tractate)}/${encodeURIComponent(ref.page)}`;
  const [view, links] = await Promise.all([
    fetch(`/api/daf-view/${q}`).then((r) => (r.ok ? (r.json() as Promise<DafView>) : null)),
    fetch(`/api/links/${q}`).then((r) => (r.ok ? (r.json() as Promise<{ count?: number }>) : null)),
  ]);
  return { view, links };
}

const SAMPLE_KEYS = ['title', 'topic', 'yerushalmiRef', 'verseRef', 'name', 'summary'];
function sampleText(inst: Instance | undefined): string {
  const f = inst?.fields ?? {};
  for (const k of SAMPLE_KEYS) {
    const v = f[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}
/** Exact words if the note quotes the text, a line range if it only has lines,
 *  otherwise the whole daf. */
function pinLevel(i: Instance): 'words' | 'lines' | 'daf' {
  if (i.excerpt || typeof i.fields?.excerpt === 'string') return 'words';
  if (typeof i.startSegIdx === 'number' || typeof i.segIdx === 'number') return 'lines';
  return 'daf';
}

const card = {
  border: '1px solid var(--line)',
  'border-radius': '6px',
  padding: '0.8rem 0.9rem',
  background: 'var(--bg)',
} as const;
const stepTitle = { margin: '1.6rem 0 0.2rem', 'font-size': '1.05rem' } as const;
const stepHint = {
  margin: '0 0 0.7rem',
  color: 'var(--muted)',
  'font-size': '0.85rem',
  'max-width': '62ch',
} as const;

export function DataStart(): JSX.Element {
  const params = new URLSearchParams(window.location.search);
  const [ref, setRef] = createSignal({
    tractate: params.get('tractate') ?? 'Berakhot',
    page: params.get('page') ?? '2a',
  });
  const [data] = createResource(ref, load);

  const marks = () =>
    Object.values(data()?.view?.pieces ?? {})
      .filter((p) => p.kind === 'mark')
      .map((p) => ({ label: p.label, n: p.parsed?.instances?.length ?? 0, p }))
      .filter((m) => m.n > 0);
  const total = () => marks().reduce((a, m) => a + m.n, 0);
  const pins = () => {
    const c = { words: 0, lines: 0, daf: 0 };
    for (const m of marks()) for (const i of m.p.parsed?.instances ?? []) c[pinLevel(i)]++;
    return c;
  };
  const sages = () => {
    const seen = new Map<string, { name: string; gen: string }>();
    for (const i of data()?.view?.pieces.rabbi?.parsed?.instances ?? []) {
      const f = i.fields ?? {};
      const key = String(f.slug ?? f.name ?? '');
      if (key && !seen.has(key))
        seen.set(key, { name: String(f.name ?? key), gen: String(f.generation ?? '') });
    }
    return [...seen.values()];
  };
  const daf = () => `${ref().tractate} ${ref().page}`;
  const q = () =>
    `?tractate=${encodeURIComponent(ref().tractate)}&page=${encodeURIComponent(ref().page)}`;

  return (
    <>
      <p style={{ ...stepHint, 'font-size': '0.9rem' }}>
        {t('data.start.intro', { daf: daf() })}{' '}
        <a
          href={`${q()}#data`}
          style={{ color: 'inherit' }}
          onClick={(e) => {
            e.preventDefault();
            const p = window.prompt(t('data.start.pick'), daf());
            const m = p?.trim().match(/^(.+?)\s+(\d+[ab])$/i);
            if (m) setRef({ tractate: m[1], page: m[2].toLowerCase() });
          }}
        >
          {t('data.start.change')}
        </a>
      </p>

      <Show when={!data.loading} fallback={<p style={stepHint}>{t('data.start.loading')}</p>}>
        <Show
          when={data()?.view && total() > 0}
          fallback={<p style={stepHint}>{t('data.start.cold', { daf: daf() })}</p>}
        >
          <h3 style={stepTitle}>1. {t('data.start.made.title')}</h3>
          <p style={stepHint}>
            {t('data.start.made.hint', { count: String(total()), daf: daf() })}
          </p>
          <ul
            style={{
              'list-style': 'none',
              padding: 0,
              margin: 0,
              display: 'grid',
              gap: '0.5rem',
              'grid-template-columns': 'repeat(auto-fit, minmax(260px, 1fr))',
            }}
          >
            <For each={marks()}>
              {(m) => (
                <li style={card}>
                  <strong>{m.label}</strong>{' '}
                  <span style={{ color: 'var(--muted)', 'font-size': '0.8rem' }}>× {m.n}</span>
                  <div
                    style={{
                      color: 'var(--muted)',
                      'font-size': '0.82rem',
                      'margin-top': '0.25rem',
                    }}
                  >
                    {sampleText(m.p.parsed?.instances?.[0]).slice(0, 140)}
                  </div>
                </li>
              )}
            </For>
          </ul>

          <h3 style={stepTitle}>2. {t('data.start.pin.title')}</h3>
          <p style={stepHint}>{t('data.start.pin.hint')}</p>
          <div
            style={{
              display: 'flex',
              height: '14px',
              'border-radius': '7px',
              overflow: 'hidden',
              border: '1px solid var(--line)',
              'max-width': '560px',
            }}
          >
            <div style={{ flex: pins().words, background: '#2f7d4f' }} />
            <div style={{ flex: pins().lines, background: '#6f8fd8' }} />
            <div style={{ flex: pins().daf, background: '#c9c4b8' }} />
          </div>
          <p style={{ ...stepHint, 'margin-top': '0.4rem' }}>
            <span style={{ color: '#2f7d4f' }}>■</span>{' '}
            {t('data.start.pin.words', { n: String(pins().words) })}
            {' · '}
            <span style={{ color: '#6f8fd8' }}>■</span>{' '}
            {t('data.start.pin.lines', { n: String(pins().lines) })}
            {' · '}
            <span style={{ color: '#a8a395' }}>■</span>{' '}
            {t('data.start.pin.daf', { n: String(pins().daf) })}
          </p>
          <a href={`${q()}#align`}>{t('data.align.name')} →</a>

          <h3 style={stepTitle}>3. {t('data.start.graph.title')}</h3>
          <p style={stepHint}>
            {t('data.start.graph.hint', {
              sages: String(sages().length),
              links: String(data()?.links?.count ?? 0),
            })}
          </p>
          <div
            style={{
              display: 'flex',
              'flex-wrap': 'wrap',
              gap: '0.4rem',
              'margin-bottom': '0.6rem',
            }}
          >
            <For each={sages()}>
              {(s) => (
                <span
                  style={{
                    border: `2px solid ${colorForGeneration(s.gen)}`,
                    'border-radius': '999px',
                    padding: '0.1rem 0.6rem',
                    'font-size': '0.82rem',
                  }}
                >
                  {s.name}
                </span>
              )}
            </For>
          </div>
          <a href="#sages">{t('data.people.name')} →</a>
          {' · '}
          <a href={`${q()}#argument`}>{t('data.passage.name')} →</a>
        </Show>
      </Show>
    </>
  );
}
