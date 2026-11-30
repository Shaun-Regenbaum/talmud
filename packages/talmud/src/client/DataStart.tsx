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

const stripTags = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

async function load(ref: { tractate: string; page: string }) {
  const q = `${encodeURIComponent(ref.tractate)}/${encodeURIComponent(ref.page)}`;
  const [view, links, text] = await Promise.all([
    fetch(`/api/daf-view/${q}`).then((r) => (r.ok ? (r.json() as Promise<DafView>) : null)),
    fetch(`/api/links/${q}`).then((r) => (r.ok ? (r.json() as Promise<{ count?: number }>) : null)),
    fetch(`/api/daf/${q}`).then((r) =>
      r.ok ? (r.json() as Promise<{ mainSegmentsHe?: string[] }>) : null,
    ),
  ]);
  return { view, links, segments: (text?.mainSegmentsHe ?? []).map(stripTags) };
}

/** Exact words if the note quotes the text, a line range if it only has lines,
 *  otherwise the whole daf. */
function pinLevel(i: Instance): 'words' | 'lines' | 'daf' {
  if (i.excerpt || typeof i.fields?.excerpt === 'string') return 'words';
  if (typeof i.startSegIdx === 'number' || typeof i.segIdx === 'number') return 'lines';
  return 'daf';
}

interface Note {
  id: string;
  kind: string;
  label: string;
  color: string;
  title: string;
  summary: string;
  start?: number;
  end?: number;
  excerpt?: string;
}
const KIND_COLORS: Record<string, string> = {
  argument: '#8b2a2a',
  halacha: '#1f6f8b',
  pesukim: '#2f7d4f',
  aggadata: '#a8651d',
  yerushalmi: '#6b4fa0',
  rabbi: '#b0457a',
  rishonim: '#7a7a2a',
  'argument-move': '#999999',
};
const NOTE_FALLBACK = '#6a7a8a';
const DEFAULT_OFF = new Set(['rishonim', 'argument-move']);
const TITLE_KEYS = ['title', 'topic', 'name', 'verseRef', 'yerushalmiRef'];
const NIQQUD = /[֑-ׇ]/g;

function notesFrom(pieces: Record<string, Piece & { producerId?: string }>): Note[] {
  const out: Note[] = [];
  for (const [key, p] of Object.entries(pieces)) {
    if (p.kind !== 'mark') continue;
    const kind = (p as { producerId?: string }).producerId ?? key;
    const insts = p.parsed?.instances ?? [];
    insts.forEach((i, n) => {
      const f = i.fields ?? {};
      const start = typeof i.startSegIdx === 'number' ? i.startSegIdx : i.segIdx;
      const end =
        typeof (i as { endSegIdx?: number }).endSegIdx === 'number'
          ? (i as { endSegIdx?: number }).endSegIdx
          : start;
      let title = '';
      for (const k of TITLE_KEYS) {
        const v = f[k];
        if (typeof v === 'string' && v.trim()) {
          title = v.trim();
          break;
        }
      }
      const summary = typeof f.summary === 'string' ? f.summary : '';
      const ex = i.excerpt ?? (typeof f.excerpt === 'string' ? f.excerpt : undefined);
      if (!title && !summary && start === undefined && !ex) return;
      out.push({
        id: `${key}:${n}`,
        kind,
        label: p.label,
        color: KIND_COLORS[kind] ?? NOTE_FALLBACK,
        title: title || p.label,
        summary,
        start,
        end,
        excerpt: ex,
      });
    });
  }
  return out;
}

/** Where an excerpt sits in a segment, ignoring vowel marks. Returns offsets in the original string. */
function findExcerpt(seg: string, excerpt: string): [number, number] | null {
  const map: number[] = [];
  let norm = '';
  for (let i = 0; i < seg.length; i++) {
    if (NIQQUD.test(seg[i])) continue;
    NIQQUD.lastIndex = 0;
    norm += seg[i];
    map.push(i);
  }
  const want = excerpt.replace(NIQQUD, '').trim();
  if (!want) return null;
  const at = norm.indexOf(want);
  if (at < 0) return null;
  return [map[at], map[at + want.length - 1] + 1];
}

function DafNotes(props: { segments: string[]; notes: Note[] }): JSX.Element {
  const kinds = () => {
    const m = new Map<string, { label: string; color: string; n: number }>();
    for (const n of props.notes) {
      const k = m.get(n.kind) ?? { label: n.label, color: n.color, n: 0 };
      k.n++;
      m.set(n.kind, k);
    }
    return [...m.entries()];
  };
  const [off, setOff] = createSignal<Set<string>>(new Set(DEFAULT_OFF));
  const [active, setActive] = createSignal<string | null>(null);
  const shown = () => props.notes.filter((n) => !off().has(n.kind));
  const noteById = (id: string | null) => props.notes.find((n) => n.id === id);
  const lanes = () =>
    kinds()
      .map(([k]) => k)
      .filter((k) => !off().has(k));

  // Place exact-word notes inside lines. A note with no line number is found by searching.
  const marksByLine = () => {
    const by = new Map<number, Array<{ a: number; b: number; note: Note }>>();
    for (const n of shown()) {
      if (!n.excerpt) continue;
      const tryLines =
        n.start !== undefined
          ? [n.start, ...(n.end !== undefined ? range(n.start, n.end) : [])]
          : props.segments.map((_, i) => i);
      for (const li of tryLines) {
        const seg = props.segments[li];
        if (!seg) continue;
        const hit = findExcerpt(seg, n.excerpt);
        if (hit) {
          const arr = by.get(li) ?? [];
          arr.push({ a: hit[0], b: hit[1], note: n });
          by.set(li, arr);
          break;
        }
      }
    }
    return by;
  };
  const covers = (n: Note, li: number) =>
    n.start !== undefined && li >= n.start && li <= (n.end ?? n.start);
  const wholeDaf = () => shown().filter((n) => n.start === undefined && !n.excerpt);
  const cur = () => noteById(active());

  const toggle = (k: string) =>
    setOff((o) => {
      const c = new Set(o);
      if (c.has(k)) c.delete(k);
      else c.add(k);
      return c;
    });

  function renderLine(li: number): JSX.Element {
    const seg = props.segments[li] ?? '';
    const ms = (marksByLine().get(li) ?? []).sort((x, y) => x.a - y.a);
    const parts: JSX.Element[] = [];
    let at = 0;
    for (const m of ms) {
      if (m.a < at) continue;
      if (m.a > at) parts.push(seg.slice(at, m.a));
      const on = active() === m.note.id;
      parts.push(
        // biome-ignore lint/a11y/noStaticElementInteractions: hover-only reading aid on a diagram; the notes are also listed as plain text on the reader page
        <span
          role="presentation"
          onMouseEnter={() => setActive(m.note.id)}
          style={{
            'border-bottom': `3px solid ${m.note.color}`,
            background: `color-mix(in srgb, ${m.note.color} ${on ? 38 : 14}%, transparent)`,
            cursor: 'pointer',
          }}
        >
          {seg.slice(m.a, m.b)}
        </span>,
      );
      at = m.b;
    }
    parts.push(seg.slice(at));
    return <>{parts}</>;
  }

  return (
    <div>
      <div
        style={{ display: 'flex', 'flex-wrap': 'wrap', gap: '0.4rem', 'margin-bottom': '0.8rem' }}
      >
        <For each={kinds()}>
          {([k, v]) => (
            <button
              type="button"
              onClick={() => toggle(k)}
              style={{
                border: `2px solid ${v.color}`,
                background: off().has(k) ? 'transparent' : v.color,
                color: off().has(k) ? 'var(--fg)' : '#fff',
                'border-radius': '999px',
                padding: '0.1rem 0.7rem',
                'font-size': '0.8rem',
                cursor: 'pointer',
              }}
            >
              {v.label} · {v.n}
            </button>
          )}
        </For>
      </div>

      <Show when={wholeDaf().length > 0}>
        <div style={{ 'font-size': '0.8rem', color: 'var(--muted)', 'margin-bottom': '0.6rem' }}>
          {t('data.start.wholeDaf')}{' '}
          <For each={wholeDaf()}>
            {(n) => (
              // biome-ignore lint/a11y/noStaticElementInteractions: hover-only reading aid on a diagram; the notes are also listed as plain text on the reader page
              <span
                role="presentation"
                onMouseEnter={() => setActive(n.id)}
                style={{
                  border: `1px dashed ${n.color}`,
                  'border-radius': '4px',
                  padding: '0 0.4rem',
                  'margin-right': '0.3rem',
                  cursor: 'pointer',
                  color: 'var(--fg)',
                }}
              >
                {n.label}
              </span>
            )}
          </For>
        </div>
      </Show>

      <div
        style={{
          display: 'grid',
          'grid-template-columns': 'minmax(0, 1.5fr) minmax(220px, 1fr)',
          gap: '1.2rem',
          'align-items': 'start',
        }}
      >
        <div
          style={{
            border: '1px solid var(--line)',
            'border-radius': '6px',
            background: '#fff',
            padding: '0.6rem 0.4rem',
          }}
        >
          <For each={props.segments}>
            {(_, li) => (
              <div
                style={{
                  display: 'grid',
                  'grid-template-columns': `${Math.max(lanes().length, 1) * 9}px 1fr`,
                  gap: '6px',
                  background:
                    cur() && covers(cur() as Note, li())
                      ? 'color-mix(in srgb, #000 4%, transparent)'
                      : 'transparent',
                }}
              >
                <div style={{ display: 'flex', gap: '1px' }}>
                  <For each={lanes()}>
                    {(k) => {
                      const hit = () => shown().find((n) => n.kind === k && covers(n, li()));
                      return (
                        // biome-ignore lint/a11y/noStaticElementInteractions: hover-only reading aid on a diagram; the notes are also listed as plain text on the reader page
                        <div
                          role="presentation"
                          onMouseEnter={() => hit() && setActive((hit() as Note).id)}
                          style={{
                            width: '8px',
                            background: hit() ? (hit() as Note).color : 'transparent',
                            opacity: hit() && cur() && (hit() as Note).id !== cur()?.id ? 0.35 : 1,
                          }}
                        />
                      );
                    }}
                  </For>
                </div>
                <div
                  dir="rtl"
                  style={{
                    'font-family': 'var(--font-hebrew, serif)',
                    'font-size': '1.05rem',
                    'line-height': '1.9',
                    padding: '0 0.4rem',
                  }}
                >
                  {renderLine(li())}
                </div>
              </div>
            )}
          </For>
        </div>

        <aside
          style={{
            position: 'sticky',
            top: '1rem',
            border: '1px solid var(--line)',
            'border-radius': '6px',
            padding: '0.8rem 0.9rem',
            'min-height': '9rem',
          }}
        >
          <Show
            when={cur()}
            fallback={
              <p style={{ margin: 0, color: 'var(--muted)', 'font-size': '0.85rem' }}>
                {t('data.start.hover')}
              </p>
            }
          >
            {(n) => (
              <>
                <span
                  style={{
                    background: n().color,
                    color: '#fff',
                    'border-radius': '999px',
                    padding: '0.05rem 0.6rem',
                    'font-size': '0.75rem',
                  }}
                >
                  {n().label}
                </span>
                <h4 style={{ margin: '0.5rem 0 0.3rem' }}>{n().title}</h4>
                <p style={{ margin: '0 0 0.6rem', 'font-size': '0.85rem' }}>{n().summary}</p>
                <p style={{ margin: 0, color: 'var(--muted)', 'font-size': '0.78rem' }}>
                  {n().excerpt
                    ? t('data.start.pinnedWords')
                    : n().start !== undefined
                      ? t('data.start.pinnedLines', {
                          a: String((n().start ?? 0) + 1),
                          b: String((n().end ?? n().start ?? 0) + 1),
                        })
                      : t('data.start.pinnedDaf')}
                </p>
              </>
            )}
          </Show>
        </aside>
      </div>
    </div>
  );
}
function range(a: number, b: number): number[] {
  const r: number[] = [];
  for (let i = a; i <= b; i++) r.push(i);
  return r;
}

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
          <h3 style={stepTitle}>1. {t('data.start.daf.title')}</h3>
          <p style={stepHint}>
            {t('data.start.daf.hint', {
              count: String(total()),
              words: String(pins().words),
              lines: String(pins().lines),
              daf: String(pins().daf),
            })}
          </p>
          <DafNotes
            segments={data()?.segments ?? []}
            notes={notesFrom((data()?.view?.pieces ?? {}) as Record<string, Piece>)}
          />
          <p style={{ ...stepHint, 'margin-top': '0.6rem' }}>
            <a href={`${q()}#align`}>{t('data.align.name')} →</a>
          </p>

          <h3 style={stepTitle}>2. {t('data.start.graph.title')}</h3>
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
