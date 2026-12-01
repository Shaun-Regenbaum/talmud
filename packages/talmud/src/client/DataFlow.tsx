/**
 * The "How it's made" tab of #data: the texts we read on the left, the kinds
 * of notes we write on the right, a line wherever a note is written from a
 * text. Point at either side to follow it. Every count and every line comes
 * from /api/admin/cache-stats (each mark's dependsOnSources / dependsOn).
 */
import { createEffect, createSignal, For, type JSX, onCleanup, Show } from 'solid-js';
import { t } from './i18n';
import { type CacheStats, fmtInt } from './UsagePage';

/** The texts a note can be written from, keyed by the run-source id, with the
 *  cache-stats source row that counts how many pages we hold. */
const SOURCES: Array<{ id: string; stat: string | null; rows: RegExp | null }> = [
  { id: 'gemara', stat: 'gemara', rows: /^(hb|gemara)$/ },
  { id: 'mishna', stat: 'mishna', rows: /^mishna$/ },
  { id: 'commentaries', stat: 'commentaries', rows: /^(commentaries|rishonim|commentary-works)$/ },
  { id: 'context', stat: 'dy', rows: /^(dy\..*|daf-topics)$/ },
  { id: 'halacha-refs', stat: 'halacha-refs', rows: /^halacha-refs$/ },
  { id: 'yerushalmi-text', stat: 'yerushalmi', rows: /^yerushalmi$/ },
  { id: 'parallel-sources', stat: 'talmud-parallels', rows: /^talmud-parallels$/ },
  { id: 'incoming', stat: null, rows: null },
];

/** The rows in the full tables under the diagram that belong to a source or a note. */
function rowsFor(f: { src?: string; mark?: string } | null): HTMLElement[] {
  if (!f) return [];
  if (f.mark)
    return Array.from(document.querySelectorAll<HTMLElement>(`tr[data-mark="${f.mark}"]`));
  const re = SOURCES.find((s) => s.id === f.src)?.rows;
  if (!re) return [];
  return Array.from(document.querySelectorAll<HTMLElement>('tr[data-src]')).filter((r) =>
    re.test(r.dataset.src ?? ''),
  );
}
const ORDER = [
  'argument-move',
  'argument',
  'argument-overview',
  'rabbi',
  'pesukim',
  'halacha',
  'aggadata',
  'yerushalmi',
  'rishonim',
  'places',
  'geography',
  'daf-background',
  'tidbit',
  'biyun',
  'chart',
  'questions',
];
const srcId = (d: string) => (d === 'context-light' ? 'context' : d);

const W = 900;
const SX = 250;
const MX = 560;

export function DataFlow(props: { stats: CacheStats }): JSX.Element {
  const [focus, setFocus] = createSignal<{ src?: string; mark?: string } | null>(null);
  // Light the matching rows in the full tables below while a node is pointed at.
  createEffect(() => {
    const rows = rowsFor(focus());
    for (const r of rows) r.classList.add('data-row-hot');
    onCleanup(() => {
      for (const r of rows) r.classList.remove('data-row-hot');
    });
  });
  const jump = (f: { src?: string; mark?: string }) => {
    const first = rowsFor(f)[0];
    if (!first) return;
    first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const rows = rowsFor(f);
    for (const r of rows) r.classList.add('data-row-flash');
    setTimeout(() => {
      for (const r of rows) r.classList.remove('data-row-flash');
    }, 1600);
  };
  const stat = (id: string | null) => props.stats.sources?.find((s) => s.id === id);
  const marks = () =>
    ORDER.map((id) => props.stats.marks.find((m) => m.id === id)).filter(
      (m): m is NonNullable<typeof m> => !!m,
    );
  const deps = (m: { dependsOnSources?: string[] }) => [
    ...new Set((m.dependsOnSources ?? []).map(srcId)),
  ];
  const enrichFor = (id: string) =>
    props.stats.enrichments
      .filter((e) => e.id.split('.')[0] === id)
      .reduce((a, e) => a + (e.count ?? 0), 0);
  const H = () => Math.max(SOURCES.length, marks().length) * 46 + 40;
  const sy = (i: number) => 44 + i * ((H() - 80) / (SOURCES.length - 1));
  const my = (i: number) => 34 + i * ((H() - 60) / Math.max(marks().length - 1, 1));
  const total = () => props.stats.total;
  const lit = (src: string, mark: string) => {
    const f = focus();
    if (!f) return null;
    return f.src === src || f.mark === mark;
  };

  const panel = (): JSX.Element => {
    const f = focus();
    if (f?.mark) {
      const m = props.stats.marks.find((x) => x.id === f.mark);
      if (!m) return null;
      const reads = deps(m).filter((d) => SOURCES.some((s) => s.id === d));
      const built = (m.dependsOn ?? []).filter((d) => ORDER.includes(d));
      const extra = enrichFor(m.id);
      return (
        <>
          <h3>{t(`data.flow.mark.${m.id}`)}</h3>
          <p>{t(`data.flow.mark.${m.id}.desc`)}</p>
          <div class="num">{fmtInt(m.count)}</div>
          <div class="data-muted">{t('data.flow.pagesHave', { total: fmtInt(total()) })}</div>
          <div class="bar">
            <i style={{ width: `${Math.min(100, (m.count / total()) * 100)}%` }} />
          </div>
          <Show when={extra > 0}>
            <p class="data-muted">{t('data.flow.deeper', { n: fmtInt(extra) })}</p>
          </Show>
          <p>
            <b>{t('data.flow.readsFrom')}</b>{' '}
            {reads.map((d) => t(`data.flow.src.${d}`)).join(', ') || t('data.flow.onlyNotes')}
          </p>
          <Show when={built.length > 0}>
            <p>
              <b>{t('data.flow.builtOn')}</b>{' '}
              {built.map((d) => t(`data.flow.mark.${d}`)).join(', ')}
            </p>
          </Show>
        </>
      );
    }
    if (f?.src) {
      const s = SOURCES.find((x) => x.id === f.src);
      const st = stat(s?.stat ?? null);
      const used = marks().filter((m) => deps(m).includes(f.src ?? ''));
      return (
        <>
          <h3>{t(`data.flow.src.${f.src}`)}</h3>
          <p class="data-muted">{t(`data.flow.src.${f.src}.from`)}</p>
          <p>{t(`data.flow.src.${f.src}.why`)}</p>
          <Show when={st}>
            {(row) => (
              <>
                <div class="num">{fmtInt(row().count)}</div>
                <div class="data-muted">
                  {row().aligned
                    ? t('data.flow.pagesReadAligned', { pct: String(row().aligned?.pct) })
                    : t('data.flow.pagesRead')}
                </div>
                <div class="bar">
                  <i style={{ width: `${Math.min(100, (row().count / row().denom) * 100)}%` }} />
                </div>
              </>
            )}
          </Show>
          <p>
            <b>{t('data.flow.usedFor')}</b>{' '}
            {used.map((m) => t(`data.flow.mark.${m.id}`)).join(', ')}
          </p>
        </>
      );
    }
    const notes = marks().reduce((a, m) => a + m.count, 0);
    const deeper = marks().reduce((a, m) => a + enrichFor(m.id), 0);
    return (
      <>
        <h3>{t('data.flow.idle.title')}</h3>
        <p>{t('data.flow.idle.body', { kinds: String(marks().length) })}</p>
        <p class="data-muted">
          {t('data.flow.idle.count', { notes: fmtInt(notes), deeper: fmtInt(deeper) })}
        </p>
      </>
    );
  };

  return (
    <div>
      <p class="data-lede">{t('data.flow.lede', { total: fmtInt(total()) })}</p>
      <div class="data-flow">
        <svg
          viewBox={`0 0 ${W} ${H()}`}
          class="data-flow-svg"
          role="img"
          aria-label={t('data.flow.title')}
        >
          <text class="h" x="0" y="14">
            {t('data.flow.read')}
          </text>
          <text class="h" x={MX + 16} y="14">
            {t('data.flow.write')}
          </text>
          <For each={marks()}>
            {(m, mi) => (
              <For each={deps(m)}>
                {(d) => {
                  const si = SOURCES.findIndex((s) => s.id === d);
                  if (si < 0) return null;
                  const a = sy(si);
                  const b = my(mi());
                  const on = () => lit(d, m.id);
                  return (
                    <path
                      d={`M${SX} ${a} C${(SX + MX) / 2} ${a}, ${(SX + MX) / 2} ${b}, ${MX} ${b}`}
                      fill="none"
                      stroke="var(--accent, #8b2a2a)"
                      stroke-opacity={on() === null ? 0.18 : on() ? 0.85 : 0.05}
                      stroke-width={on() ? 3 : 2}
                    />
                  );
                }}
              </For>
            )}
          </For>
          <For each={marks()}>
            {(m, mi) => (
              <For each={(m.dependsOn ?? []).filter((d) => ORDER.includes(d))}>
                {(d) => {
                  const di = marks().findIndex((x) => x.id === d);
                  if (di < 0) return null;
                  const y1 = my(mi());
                  const y2 = my(di);
                  const r = Math.abs(y2 - y1) / 2;
                  return (
                    <path
                      d={`M${W - 14} ${y1} A${r * 0.55} ${r} 0 0 ${y2 > y1 ? 1 : 0} ${W - 14} ${y2}`}
                      fill="none"
                      stroke="#1f6f8b"
                      stroke-width="1.6"
                      stroke-opacity={focus()?.mark === m.id ? 0.9 : 0}
                    />
                  );
                }}
              </For>
            )}
          </For>
          <For each={SOURCES}>
            {(s, i) => {
              const st = stat(s.stat);
              const pct = st ? Math.min(1, st.count / st.denom) : null;
              const y = sy(i());
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: hover lights the lines and click scrolls to the same row in the tables below, which hold every fact shown here
                <g
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setFocus({ src: s.id })}
                  onMouseLeave={() => setFocus(null)}
                  onClick={() => jump({ src: s.id })}
                >
                  <rect x="0" y={y - 24} width={SX} height="44" fill="transparent" />
                  <text x="0" y={y - 6} font-weight="600">
                    {t(`data.flow.src.${s.id}`)}
                  </text>
                  <text x="0" y={y + 10} class="sub">
                    {t(`data.flow.src.${s.id}.from`)}
                  </text>
                  <Show when={pct !== null}>
                    <rect x="0" y={y + 15} width={SX - 10} height="3" fill="var(--line)" />
                    <rect
                      x="0"
                      y={y + 15}
                      width={(SX - 10) * (pct ?? 0)}
                      height="3"
                      fill="var(--accent, #8b2a2a)"
                    />
                  </Show>
                  <circle cx={SX} cy={y} r="5" fill="var(--accent, #8b2a2a)" />
                </g>
              );
            }}
          </For>
          <For each={marks()}>
            {(m, i) => {
              const pct = Math.min(1, m.count / total());
              const y = my(i());
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: hover lights the lines and click scrolls to the same row in the tables below, which hold every fact shown here
                <g
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setFocus({ mark: m.id })}
                  onMouseLeave={() => setFocus(null)}
                  onClick={() => jump({ mark: m.id })}
                >
                  <rect x={MX} y={y - 18} width={W - MX - 20} height="36" fill="transparent" />
                  <circle cx={MX} cy={y} r="5" fill="var(--fg)" />
                  <text x={MX + 14} y={y - 2} font-weight="600">
                    {t(`data.flow.mark.${m.id}`)}
                  </text>
                  <rect x={MX + 14} y={y + 6} width="200" height="3" fill="var(--line)" />
                  <rect x={MX + 14} y={y + 6} width={200 * pct} height="3" fill="var(--fg)" />
                  <text x={MX + 222} y={y + 10} class="sub">
                    {Math.round(pct * 100)}%
                  </text>
                </g>
              );
            }}
          </For>
        </svg>
        <div class="data-panel">{panel()}</div>
      </div>
    </div>
  );
}
