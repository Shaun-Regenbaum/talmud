import {
  journeySteps,
  readerFeatures,
  type Step,
  type StudyApp,
  type StudyCount,
} from '@corpus/core/telemetry/study';
import { Select } from '@corpus/ui/Select';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { type Column, DataTable } from './DataTable';
import { t } from './i18n';

export function StudyUsage(props: { rows: StudyCount[]; openMcp: () => void }) {
  const [app, setApp] = createSignal<StudyApp>('talmud');
  const [layout, setLayout] = createSignal<'ui' | StudyCount['layout']>('ui');
  const selected = createMemo(() =>
    props.rows.filter(
      (r) => r.app === app() && (layout() === 'ui' ? r.layout !== 'mcp' : r.layout === layout()),
    ),
  );
  const features = () =>
    layout() === 'mcp' ? (['search', 'execute'] as const) : readerFeatures[app()];
  const steps = () => journeySteps[app()];
  const label = (key: string) => t(`study.${key}`);
  const counts = createMemo(() =>
    features().map((feature) => {
      const result = {
        feature,
        count: 0,
        started: 0,
        opened: 0,
        unknown: 0,
        ready: 0,
        empty: 0,
        failed: 0,
        timeout: 0,
        left: 0,
        slow: 0,
      };
      for (const r of selected()) {
        if (r.feature !== feature) continue;
        if (r.layout === 'mcp' || r.outcome === 'started') result.count += r.count;
        result[r.outcome] += r.count;
        result.slow += r.slow;
      }
      result.unknown = Math.max(
        0,
        result.count -
          result.opened -
          result.ready -
          result.empty -
          result.failed -
          result.left -
          result.timeout,
      );
      return result;
    }),
  );
  type Totals = ReturnType<typeof counts>[number];
  const numberColumn = (key: Exclude<keyof Totals, 'feature'>): Column<Totals> => ({
    key,
    header: label(key),
    align: 'right',
    sortValue: (r) => r[key],
    cell: (r) => r[key].toLocaleString(),
  });
  const columns = (): Column<Totals>[] => [
    {
      key: 'feature',
      header: label('feature'),
      cell: (r) => label(r.feature),
      sortValue: (r) => label(r.feature),
    },
    numberColumn('count'),
    ...(layout() === 'mcp' ? [] : [numberColumn('opened')]),
    numberColumn('ready'),
    numberColumn('failed'),
    ...(layout() === 'mcp'
      ? [numberColumn('timeout')]
      : [numberColumn('empty'), numberColumn('left'), numberColumn('unknown')]),
    numberColumn('slow'),
  ];
  const paths = createMemo(() => {
    const paths = new Map<string, number>();
    for (const r of selected()) {
      if (r.previous === 'entry' || r.outcome !== 'started') continue;
      const path = `${label(r.previous)} → ${label(r.feature)}`;
      paths.set(path, (paths.get(path) ?? 0) + r.count);
    }
    return Array.from(paths, ([path, count]) => ({ path, count }));
  });
  const stepCount = (step: Step) =>
    selected()
      .filter((r) => r.feature === step)
      .reduce((sum, r) => sum + r.count, 0);
  const funnels = () => [
    steps().filter((s) => s !== 'next-open' && s !== 'next-ready'),
    ['page-shown', 'next-open', 'next-ready'] as Step[],
  ];
  return (
    <section>
      <h2>{label('title')}</h2>
      <p>{label('window')}</p>
      <div class="usage-tabs">
        <label for="study-app">
          {label('app')}{' '}
          <Select
            id="study-app"
            value={app()}
            onChange={(e) => setApp(e.currentTarget.value as StudyApp)}
          >
            <option value="talmud">talmud.dev</option>
            <option value="tanach">tanach.dev</option>
          </Select>
        </label>
        <label for="study-layout">
          {label('layout')}{' '}
          <Select
            id="study-layout"
            value={layout()}
            onChange={(e) => setLayout(e.currentTarget.value as ReturnType<typeof layout>)}
          >
            <For each={['ui', 'mobile', 'desktop', 'mcp']}>
              {(l) => <option value={l}>{label(l)}</option>}
            </For>
          </Select>
        </label>
      </div>
      <Show when={selected().length} fallback={<p>{label('noData')}</p>}>
        <h3>{label('features')}</h3>
        <p>{label('definitions')}</p>
        <div style={{ 'overflow-x': 'auto' }}>
          <DataTable
            rows={counts()}
            columns={columns()}
            initialSort={{ key: 'count', dir: 'desc' }}
            maxRows={12}
          />
        </div>
        <Show
          when={layout() !== 'mcp'}
          fallback={
            <button type="button" class="ui-button" onClick={props.openMcp}>
              {label('mcpRoutes')}
            </button>
          }
        >
          <h3>{label('funnels')}</h3>
          <p>{label('funnelHint')}</p>
          <For each={funnels()}>
            {(steps) => (
              <ol>
                {steps.map((step, index) => {
                  const n = () => stepCount(step),
                    previous = () => (index ? stepCount(steps[index - 1]) : 0);
                  return (
                    <li>
                      {label(step)} · <strong>{n().toLocaleString()}</strong>{' '}
                      <Show when={previous() > 0}>({Math.round((100 * n()) / previous())}%)</Show>
                    </li>
                  );
                })}
              </ol>
            )}
          </For>
          <h3>{label('paths')}</h3>
          <DataTable
            rows={paths()}
            columns={[
              { key: 'path', header: label('path'), cell: (r) => r.path },
              {
                key: 'count',
                header: label('count'),
                cell: (r) => r.count,
                sortValue: (r) => r.count,
                align: 'right',
              },
            ]}
            initialSort={{ key: 'count', dir: 'desc' }}
            maxRows={8}
          />
        </Show>
      </Show>
    </section>
  );
}
