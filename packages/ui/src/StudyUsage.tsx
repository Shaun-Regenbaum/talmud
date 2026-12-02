import type { StudyCount } from '@corpus/core/telemetry/study';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { Select } from './Select';
import { outcomes, type Site, sites, studyReport, type View } from './studyReport';
import { type ReportLanguage, studyText } from './studyReportMessages';
import './studyReport.css';

export function StudyUsage(props: {
  rows: StudyCount[];
  lang: ReportLanguage;
  openMcp: () => void;
}) {
  const [site, setSite] = createSignal<Site>('both');
  const [view, setView] = createSignal<View>('ui');
  const report = createMemo(() => studyReport(props.rows, site(), view()));
  const t = (key: string, values?: Record<string, string | number>) =>
    studyText(props.lang, key, values);
  const number = (n: number) => n.toLocaleString(props.lang);
  const early = createMemo(() =>
    report().active.reduce<ReturnType<typeof report>['active'][number] | undefined>(
      (best, row) =>
        row.total.left > (best?.total.left ?? 0) && row.total.left <= row.total.attempts
          ? row
          : best,
      undefined,
    ),
  );
  const [leastFirst, setLeastFirst] = createSignal(false);
  const ordered = createMemo(() =>
    leastFirst() ? [...report().active].reverse() : report().active,
  );
  const [allPaths, setAllPaths] = createSignal(false);
  return (
    <section class="study-report">
      <header class="study-report-head">
        <h2>{t('heading')}</h2>
        <p>{t('window')}</p>
      </header>
      <div class="study-filters">
        <label for="study-app">{t('app')}</label>
        <Select
          id="study-app"
          value={site()}
          onChange={(e) => setSite(e.currentTarget.value as Site)}
        >
          <option value="both">{t('both')}</option>
          <For each={sites}>{(app) => <option value={app}>{app}.dev</option>}</For>
        </Select>
        <label for="study-layout">{t('layout')}</label>
        <Select
          id="study-layout"
          value={view()}
          onChange={(e) => setView(e.currentTarget.value as View)}
        >
          <For each={['ui', 'mobile', 'desktop', 'mcp']}>
            {(option) => <option value={option}>{t(option)}</option>}
          </For>
        </Select>
      </div>
      <Show when={report().hasData} fallback={<p>{t('noData')}</p>}>
        <Show when={early()}>
          {(row) => (
            <aside class="study-finding">
              <strong>
                {t('early')} · {t(row().feature)}
              </strong>
              <p>
                {t('leftSummary', {
                  n: number(row().total.left),
                  attempts: number(row().total.attempts),
                  pct: Math.round((100 * row().total.left) / row().total.attempts),
                })}
              </p>
            </aside>
          )}
        </Show>
        <h3>{t('features')}</h3>
        <p>{t('usesHint')}</p>
        <Show when={report().active.length}>
          <Show when={report().active.length > 1}>
            <label class="study-order" for="study-order">
              {t('order')}
              <Select
                id="study-order"
                value={leastFirst() ? 'least' : 'most'}
                onChange={(e) => setLeastFirst(e.currentTarget.value === 'least')}
              >
                <option value="most">{t('most')}</option>
                <option value="least">{t('least')}</option>
              </Select>
            </label>
          </Show>
          <table class="study-features">
            <thead>
              <tr>
                <th scope="col">{t('feature')}</th>
                <th scope="col">{t('count')}</th>
                <th scope="col">{t('whatHappened')}</th>
              </tr>
            </thead>
            <tbody>
              <For each={ordered()}>
                {(row) => (
                  <tr>
                    <th scope="row">
                      {t(row.feature)}
                      <Show when={site() === 'both' && row.apps.length === 1}>
                        <small>{row.apps.map((app) => app + '.dev').join(' · ')}</small>
                      </Show>
                    </th>
                    <td>
                      <b>{number(row.total.attempts)}</b>
                      <span class="study-mobile-count"> {t('count')}</span>
                      <Show when={site() === 'both' && row.apps.length > 1}>
                        <small>
                          {row.apps
                            .map((app) => app + '.dev ' + number(row.bySite[app].attempts))
                            .join(' · ')}
                        </small>
                      </Show>
                    </td>
                    <td>
                      <For each={outcomes.filter((k) => row.total[k] > 0)}>
                        {(k) => (
                          <span class="study-outcome">
                            {number(row.total[k])} {t(k)}
                          </span>
                        )}
                      </For>
                      <Show when={row.total.slow}>
                        <small>
                          {number(row.total.slow)} {t('slow')}
                        </small>
                      </Show>
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <Show when={report().active.some((row) => row.total.opened)}>
            <p>{t('openedHint')}</p>
          </Show>
        </Show>
        <Show when={report().unused.length}>
          <details>
            <summary>{t('unused', { n: report().unused.length })}</summary>
            <ul class="study-unused">
              <For each={report().unused}>
                {(row) => (
                  <li>
                    {t(row.feature)}
                    <Show when={site() === 'both'}>
                      {' '}
                      · {row.apps.map((app) => app + '.dev').join(' / ')}
                    </Show>
                  </li>
                )}
              </For>
            </ul>
          </details>
        </Show>
        <Show
          when={view() !== 'mcp'}
          fallback={
            <button class="ui-button" type="button" onClick={props.openMcp}>
              {t('mcpRoutes')}
            </button>
          }
        >
          <h3>{t('journeys')}</h3>
          <p>{t('pagesHint')}</p>
          <For each={report().journeys.map((journey) => journey.name)}>
            {(name) => {
              const steps = () =>
                report().journeys.find((journey) => journey.name === name)?.steps ?? [];
              return (
                <details class="study-journey">
                  <summary>
                    <strong>{t(name)}</strong>
                    <small>
                      {t('through', {
                        pages: number(steps()[0]?.count ?? 0),
                        n: number(steps().at(-1)?.count ?? 0),
                      })}
                    </small>
                  </summary>
                  <ol>
                    <For each={steps()}>
                      {(step) => (
                        <li>
                          <span>{t(step.key)}</span> <b>{number(step.count)}</b>
                        </li>
                      )}
                    </For>
                  </ol>
                </details>
              );
            }}
          </For>
          <Show when={report().paths.length}>
            <h3>{t('paths')}</h3>
            <ol class="study-paths">
              <For each={allPaths() ? report().paths : report().paths.slice(0, 8)}>
                {(path) => (
                  <li>
                    {t(path.from)} → {t(path.to)} <b>{number(path.count)}</b>
                  </li>
                )}
              </For>
            </ol>
            <Show when={report().paths.length > 8}>
              <button type="button" class="ui-button" onClick={() => setAllPaths(!allPaths())}>
                {t(allPaths() ? 'lessPaths' : 'morePaths')}
              </button>
            </Show>
          </Show>
        </Show>
      </Show>
    </section>
  );
}
