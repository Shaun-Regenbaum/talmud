/**
 * The "How it's made" tab of #data. Texts we read on the left, the kinds of note
 * we write on the right, a line wherever a note is written from a text. Every
 * card opens to show its parts: the pieces of a source with their own counts, or
 * a note's English and Hebrew coverage and the deeper notes written inside it.
 * Counts and the solid lines come from /api/admin/cache-stats (each mark's
 * dependsOnSources and dependsOn). The dashed lines from "People, places and
 * verses" are drawn from REF_USE below: those lookups feed a note's deeper notes,
 * not the note itself, so the mark records do not list them.
 */

import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import { t } from './i18n';
import { type CacheStats, fmtInt } from './UsagePage';

/** The texts a note can be written from, keyed by the run-source id. `main` is the
 *  cache-stats row for the headline bar; `parts` are every row that belongs to it. */
const SOURCES: Array<{ id: string; main: string | null; parts: RegExp | null }> = [
  { id: 'gemara', main: 'hb', parts: /^(hb|gemara)$/ },
  { id: 'mishna', main: 'mishna', parts: /^mishna$/ },
  { id: 'commentaries', main: 'commentaries', parts: /^(commentaries|rishonim|commentary-works)$/ },
  { id: 'context', main: 'dy', parts: /^(dy\..*|daf-topics)$/ },
  { id: 'halacha-refs', main: 'halacha-refs', parts: /^halacha-refs$/ },
  { id: 'yerushalmi-text', main: 'yerushalmi', parts: /^(yerushalmi|yerushalmi-curated)$/ },
  { id: 'parallel-sources', main: 'talmud-parallels', parts: /^talmud-parallels$/ },
  { id: 'incoming', main: null, parts: null },
  { id: 'reference', main: null, parts: /^(pasuk|rabbi-.*|geo-coords|basemap)$/ },
];
/** Which notes the people/places/verses lookups feed (through their deeper notes). */
const REF_USE = ['rabbi', 'places', 'geography', 'pesukim'];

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

type Focus = { src: string } | { mark: string } | null;
type Row = NonNullable<CacheStats['sources']>[number];
type Line = { src: string; mark: string; d: string; dashed: boolean };

function Bar(props: { value: number; of: number; thin?: boolean; tone?: string }): JSX.Element {
  const pct = () => (props.of > 0 ? Math.min(100, (props.value / props.of) * 100) : 0);
  return (
    <div class={['made-bar', { thin: !!props.thin }]}>
      <i style={{ width: `${pct()}%`, background: props.tone }} />
    </div>
  );
}

export function DataFlow(props: { stats: CacheStats }): JSX.Element {
  const [focus, setFocus] = createSignal<Focus>(null);
  const [open, setOpen] = createSignal<Set<string>>(new Set());
  const [lines, setLines] = createSignal<Line[]>([]);
  const [arcs, setArcs] = createSignal<Array<{ from: string; d: string }>>([]);
  const [h, setH] = createSignal(0);
  let grid: HTMLDivElement | undefined;
  const cards: Record<string, HTMLElement> = {};

  const total = () => props.stats.total;
  const rows = () => props.stats.sources ?? [];
  const row = (id: string | null) => rows().find((r) => r.id === id);
  const marks = createMemo(() =>
    ORDER.map((id) => props.stats.marks.find((m) => m.id === id)).filter(
      (m): m is NonNullable<typeof m> => !!m,
    ),
  );
  const reads = (m: { dependsOnSources?: string[] }) => {
    const s = new Set((m.dependsOnSources ?? []).map(srcId));
    return SOURCES.filter((x) => s.has(x.id)).map((x) => x.id);
  };
  const builtOn = (m: { dependsOn?: string[] }) =>
    (m.dependsOn ?? []).filter((d) => ORDER.includes(d));
  const deeper = (id: string) => props.stats.enrichments.filter((e) => e.id.split('.')[0] === id);
  const deeperCount = (id: string) => deeper(id).reduce((a, e) => a + (e.count ?? 0), 0);
  const partsOf = (s: (typeof SOURCES)[number]): Row[] =>
    s.parts ? rows().filter((r) => r.id !== 'dy' && !!s.parts?.test(r.id)) : [];
  const usedBy = (src: string) =>
    src === 'reference'
      ? REF_USE
      : marks()
          .filter((m) => reads(m).includes(src))
          .map((m) => m.id);
  const markOf = (id: string) => marks().find((m) => m.id === id);

  const notes = () => marks().reduce((a, m) => a + m.count, 0);
  const deeperAll = () => marks().reduce((a, m) => a + deeperCount(m.id), 0);

  // What lights up for the card under the pointer: its lines and the cards at
  // their other ends. Everything else fades.
  const litSrc = (id: string) => {
    const f = focus();
    if (!f) return null;
    if ('src' in f) return f.src === id;
    const m = markOf(f.mark);
    return (!!m && reads(m).includes(id)) || (id === 'reference' && REF_USE.includes(f.mark));
  };
  const litMark = (id: string) => {
    const f = focus();
    if (!f) return null;
    if ('mark' in f) {
      if (f.mark === id) return true;
      const m = markOf(f.mark);
      return !!m && builtOn(m).includes(id);
    }
    return usedBy(f.src).includes(id);
  };
  const litLine = (src: string, mark: string) => {
    const f = focus();
    if (!f) return null;
    return 'src' in f ? f.src === src : f.mark === mark;
  };

  // Lines run between the measured edges of the cards, so they follow the cards
  // when one is opened or the window is resized.
  let raf = 0;
  const measure = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!grid) return;
      const g = grid.getBoundingClientRect();
      const box = (key: string) => cards[key]?.getBoundingClientRect();
      const pairs: Array<[string, string, boolean]> = [];
      for (const m of marks()) for (const s of reads(m)) pairs.push([s, m.id, false]);
      for (const m of REF_USE) pairs.push(['reference', m, true]);
      const out: Line[] = [];
      for (const [s, m, dashed] of pairs) {
        const a = box(`s:${s}`);
        const b = box(`m:${m}`);
        if (!a || !b) continue;
        const x1 = a.right - g.left;
        const y1 = a.top - g.top + Math.min(24, a.height / 2);
        const x2 = b.left - g.left;
        const y2 = b.top - g.top + Math.min(20, b.height / 2);
        const mx = (x1 + x2) / 2;
        out.push({
          src: s,
          mark: m,
          dashed,
          d: `M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`,
        });
      }
      setLines(out);
      const arcOut: Array<{ from: string; d: string }> = [];
      for (const m of marks()) {
        for (const d of builtOn(m)) {
          const a = box(`m:${m.id}`);
          const b = box(`m:${d}`);
          if (!a || !b) continue;
          const x = a.right - g.left;
          const y1 = a.top - g.top + Math.min(20, a.height / 2);
          const y2 = b.top - g.top + Math.min(20, b.height / 2);
          const bend = 16 + Math.min(50, Math.abs(y2 - y1) * 0.15);
          arcOut.push({
            from: m.id,
            d: `M${x} ${y1} C${x + bend} ${y1}, ${x + bend} ${y2}, ${x} ${y2}`,
          });
        }
      }
      setArcs(arcOut);
      setH(grid.offsetHeight);
    });
  };
  onSettled(() => {
    const ro = new ResizeObserver(measure);
    if (grid) ro.observe(grid);
    measure();
    return () => ro.disconnect();
  });

  const toggle = (key: string) =>
    setOpen((o) => {
      const c = new Set(o);
      if (c.has(key)) c.delete(key);
      else c.add(key);
      return c;
    });
  const pages = (n: number, of: number) => t('data.made.ofPages', { n: fmtInt(n), of: fmtInt(of) });

  return (
    <div class="made">
      <p class="data-lede">{t('data.made.lede')}</p>
      <div class="made-stats">
        <div>
          <b>{fmtInt(total())}</b>
          <span>{t('data.made.stat.pages')}</span>
        </div>
        <div>
          <b>{SOURCES.length}</b>
          <span>{t('data.made.stat.sources')}</span>
        </div>
        <div>
          <b>{fmtInt(notes())}</b>
          <span>{t('data.made.stat.notes', { kinds: String(marks().length) })}</span>
        </div>
        <div>
          <b>{fmtInt(deeperAll())}</b>
          <span>{t('data.made.stat.deeper')}</span>
        </div>
      </div>

      <div class="made-grid" ref={grid}>
        <svg class="made-lines" style={{ height: `${h()}px` }} aria-hidden="true">
          <For each={lines()}>
            {(l) => (
              <path
                d={l.d}
                class={[
                  'made-line',
                  {
                    on: litLine(l.src, l.mark) === true,
                    off: litLine(l.src, l.mark) === false,
                    dashed: l.dashed,
                  },
                ]}
              />
            )}
          </For>
          <For each={arcs()}>
            {(a) => (
              <path
                d={a.d}
                class={[
                  'made-arc',
                  {
                    on: (() => {
                      const f = focus();
                      return !!f && 'mark' in f && f.mark === a.from;
                    })(),
                  },
                ]}
              />
            )}
          </For>
        </svg>

        <div class="made-col">
          <h3>{t('data.flow.read')}</h3>
          <For each={SOURCES}>
            {(s) => {
              const key = `s:${s.id}`;
              const main = () => row(s.main);
              const parts = () => partsOf(s);
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: pointing only lights the lines; the card's button opens the same facts
                <section
                  ref={(el) => {
                    cards[key] = el;
                  }}
                  class={[
                    'made-card',
                    {
                      lit: litSrc(s.id) === true,
                      dim: litSrc(s.id) === false,
                      open: open().has(key),
                    },
                  ]}
                  onMouseEnter={() => setFocus({ src: s.id })}
                  onMouseLeave={() => setFocus(null)}
                >
                  <button type="button" class="made-head" onClick={() => toggle(key)}>
                    <span class="made-name">{t(`data.flow.src.${s.id}`)}</span>
                    <span class="made-from">{t(`data.flow.src.${s.id}.from`)}</span>
                  </button>
                  <Show when={main()}>
                    {(r) => (
                      <div class="made-cover">
                        <Bar value={r().count} of={r().denom} />
                        <span>
                          {s.id === 'context'
                            ? t('data.made.ofDafim', {
                                n: fmtInt(Math.min(r().count, r().denom)),
                                of: fmtInt(r().denom),
                              })
                            : pages(Math.min(r().count, r().denom), r().denom)}
                        </span>
                      </div>
                    )}
                  </Show>
                  <Show when={open().has(key)}>
                    <div class="made-more">
                      <p>{t(`data.flow.src.${s.id}.why`)}</p>
                      <Show when={parts().length > 0}>
                        <ul class="made-parts">
                          <For each={parts()}>
                            {(r) => (
                              <li>
                                <span>{t(`data.made.part.${r.id}`)}</span>
                                <Show
                                  when={r.scope !== 'entity' && r.denom > 0}
                                  fallback={
                                    <span class="n">
                                      {t(
                                        `data.made.unit.${(r.unit ?? 'items').replace(/\s+/g, '-')}`,
                                        {
                                          n: fmtInt(r.count),
                                        },
                                      )}
                                    </span>
                                  }
                                >
                                  <Bar value={r.count} of={r.denom} thin />
                                  <span class="n">
                                    {Math.min(100, Math.round((r.count / r.denom) * 100))}%
                                  </span>
                                </Show>
                              </li>
                            )}
                          </For>
                        </ul>
                      </Show>
                      <p class="made-uses">
                        <b>{t('data.flow.usedFor')}</b>{' '}
                        {usedBy(s.id)
                          .map((m) => t(`data.flow.mark.${m}`))
                          .join(', ')}
                      </p>
                    </div>
                  </Show>
                </section>
              );
            }}
          </For>
        </div>

        <div />

        <div class="made-col">
          <h3>{t('data.flow.write')}</h3>
          <For each={marks()}>
            {(m) => {
              const key = `m:${m.id}`;
              const extra = () => [...deeper(m.id)].sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: pointing only lights the lines; the card's button opens the same facts
                <section
                  ref={(el) => {
                    cards[key] = el;
                  }}
                  class={[
                    'made-card note',
                    {
                      lit: litMark(m.id) === true,
                      dim: litMark(m.id) === false,
                      open: open().has(key),
                    },
                  ]}
                  onMouseEnter={() => setFocus({ mark: m.id })}
                  onMouseLeave={() => setFocus(null)}
                >
                  <button type="button" class="made-head row" onClick={() => toggle(key)}>
                    <span class="made-name">{t(`data.flow.mark.${m.id}`)}</span>
                    <span class="made-pct">
                      {Math.min(100, Math.round((m.count / total()) * 100))}%
                    </span>
                  </button>
                  <div class="made-cover">
                    <Bar value={m.count} of={total()} tone="var(--fg)" />
                  </div>
                  <Show when={open().has(key)}>
                    <div class="made-more">
                      <p>{t(`data.flow.mark.${m.id}.desc`)}</p>
                      <ul class="made-parts">
                        <li>
                          <span>{t('data.made.english')}</span>
                          <Bar value={m.count} of={total()} thin tone="var(--fg)" />
                          <span class="n">{fmtInt(Math.min(m.count, total()))}</span>
                        </li>
                        <li>
                          <span>{t('data.made.hebrew')}</span>
                          <Bar value={m.heCount ?? 0} of={total()} thin tone="#3d6fa8" />
                          <span class="n">{fmtInt(m.heCount ?? 0)}</span>
                        </li>
                      </ul>
                      <Show when={builtOn(m).length > 0}>
                        <p class="made-uses">
                          <b>{t('data.flow.builtOn')}</b>{' '}
                          {builtOn(m)
                            .map((d) => t(`data.flow.mark.${d}`))
                            .join(', ')}
                        </p>
                      </Show>
                      <Show when={extra().length > 0}>
                        <p class="made-uses">
                          <b>{t('data.made.deeperTitle', { n: fmtInt(deeperCount(m.id)) })}</b>
                        </p>
                        <ul class="made-parts names">
                          <For each={extra()}>
                            {(e) => (
                              <li>
                                <span>{e.label}</span>
                                <span class="n">{fmtInt(e.count ?? 0)}</span>
                              </li>
                            )}
                          </For>
                        </ul>
                      </Show>
                    </div>
                  </Show>
                </section>
              );
            }}
          </For>
        </div>
      </div>
      <p class="data-muted made-foot">{t('data.made.foot')}</p>
    </div>
  );
}
