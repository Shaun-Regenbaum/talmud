import type { StudyApp, StudyCount } from '@corpus/core/telemetry/study';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { Select } from './Select';
import {
  type FeatureKey,
  orderedReaders,
  outcomes,
  type Site,
  studyReport,
  type View,
} from './studyReport';
import { hasStudyText, type ReportLanguage, studyText } from './studyReportMessages';
import './studyReport.css';

export { orderedReaders } from './studyReport';

export function StudyUsage(props: {
  rows: StudyCount[];
  reader?: StudyApp;
  /** When the page already has a site switch, pass its value. The report then
   *  shows that one site and its own site picker is hidden. */
  site?: StudyApp;
  lang: ReportLanguage;
  openMcp: () => void;
}) {
  const [picked, setSite] = createSignal<Site>('both');
  const site = (): Site => props.site ?? picked();
  const [view, setView] = createSignal<View>('ui');
  const report = createMemo(() => studyReport(props.rows, site(), view(), props.reader));
  const t = (key: string, values?: Record<string, string | number>) =>
    studyText(props.lang, key, values);
  // A feature is named in the site's own words when one site is shown: a
  // "daf" on talmud.dev, a "chapter" on tanach.dev.
  const name = (feature: string) => {
    const own = `${feature}.${site()}`;
    return t(hasStudyText(own) ? own : feature);
  };
  const number = (n: number) => n.toLocaleString(props.lang);
  let resultCard: HTMLDivElement | undefined;
  const [chosen, setChosen] = createSignal<FeatureKey>();
  const selected = createMemo(
    () => report().active.find((row) => row.feature === chosen()) ?? report().active[0],
  );
  const mostLeft = createMemo(() =>
    report().active.reduce<ReturnType<typeof report>['active'][number] | undefined>(
      (best, row) => (row.total.left > (best?.total.left ?? 0) ? row : best),
      undefined,
    ),
  );
  const maxAttempts = () => Math.max(1, report().active[0]?.total.attempts ?? 0);
  const share = (n: number, max: number) => `${(n / Math.max(max, 1)) * 100}%`;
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
        <Show when={!props.site}>
          <label for="study-app">{t('app')}</label>
          <Select
            id="study-app"
            value={site()}
            onChange={(e) => setSite(e.currentTarget.value as Site)}
          >
            <option value="both">{t('both')}</option>
            <For each={orderedReaders(props.reader)}>
              {(app) => <option value={app}>{app}.dev</option>}
            </For>
          </Select>
        </Show>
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
        <div class="study-chart-grid">
          <div class="study-card">
            <h3>{t(view() === 'mcp' ? 'tools' : 'features')}</h3>
            <p>{t(view() === 'mcp' ? 'selectTool' : 'selectFeature')}</p>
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
            <div class="study-feature-list">
              <For each={ordered().map((row) => row.feature)}>
                {(feature) => {
                  const row = () => report().active.find((r) => r.feature === feature)!;
                  return (
                    <button
                      type="button"
                      class="study-feature"
                      aria-pressed={selected()?.feature === feature ? 'true' : 'false'}
                      onClick={() => {
                        setChosen(feature);
                        if (window.matchMedia('(max-width: 650px)').matches)
                          resultCard?.scrollIntoView({ block: 'nearest' });
                      }}
                    >
                      <span class="study-line">
                        <span>
                          {name(feature)}{' '}
                          <Show when={mostLeft()?.feature === feature}>
                            <small class="study-early">{t('early')}</small>
                          </Show>
                        </span>
                        <strong>{number(row().total.attempts)}</strong>
                      </span>
                      <span class="study-track" aria-hidden="true">
                        <For each={row().apps}>
                          {(app) => (
                            <i
                              data-reader={app}
                              style={{ width: share(row().bySite[app].attempts, maxAttempts()) }}
                            />
                          )}
                        </For>
                      </span>
                    </button>
                  );
                }}
              </For>
            </div>
            <div class="study-legend">
              <For
                each={orderedReaders(props.reader).filter(
                  (app) => site() === 'both' || site() === app,
                )}
              >
                {(app) => (
                  <span>
                    <i data-reader={app} />
                    {app}.dev
                  </span>
                )}
              </For>
            </div>
          </div>
          <Show when={selected()}>
            {(item) => {
              const parts = () => outcomes.filter((k) => item().total[k] > 0);
              const recorded = () => parts().reduce((sum, k) => sum + item().total[k], 0);
              return (
                <div ref={resultCard} class="study-card study-result" aria-live="polite">
                  <h3>{name(item().feature)}</h3>
                  <div class="study-metric">
                    <strong>{number(item().total.attempts)}</strong> {t('count')}
                  </div>
                  <div class="study-legend">
                    <For each={item().apps}>
                      {(app) => (
                        <span>
                          <i data-reader={app} />
                          {app}.dev · {number(item().bySite[app].attempts)}
                        </span>
                      )}
                    </For>
                  </div>
                  <h4>{t('whatHappened')}</h4>
                  <div class="study-stack" aria-hidden="true">
                    <For each={parts()}>
                      {(k) => (
                        <i data-outcome={k} style={{ width: share(item().total[k], recorded()) }} />
                      )}
                    </For>
                  </div>
                  <ul class="study-outcomes">
                    <For each={parts()}>
                      {(k) => (
                        <li>
                          <span>
                            <i data-outcome={k} />
                            {t(k)}
                          </span>
                          <b>
                            {number(item().total[k])}{' '}
                            <Show when={recorded() === item().total.attempts}>
                              <small>{Math.round((item().total[k] / recorded()) * 100)}%</small>
                            </Show>
                          </b>
                        </li>
                      )}
                    </For>
                  </ul>
                  <Show when={item().total.left}>
                    <p>{t('leftHint')}</p>
                  </Show>
                  <Show when={item().total.opened}>
                    <p>{t('openedHint')}</p>
                  </Show>
                  <Show when={item().total.slow}>
                    <p>
                      {number(item().total.slow)} {t('slow')}
                    </p>
                  </Show>
                </div>
              );
            }}
          </Show>
        </div>
        <Show when={report().unused.length}>
          <details>
            <summary>{t('unused', { n: report().unused.length })}</summary>
            <ul class="study-unused">
              <For each={report().unused}>
                {(row) => (
                  <li>
                    {name(row.feature)}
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
          <div class="study-journeys">
            <For each={report().journeys}>
              {(journey) => (
                <div class="study-card">
                  <h4>{name(journey.name)}</h4>
                  <ol class="study-bars">
                    <For each={journey.steps}>
                      {(step) => (
                        <li>
                          <span class="study-line">
                            <span>{name(step.key)}</span>
                            <b>{number(step.count)}</b>
                          </span>
                          <span class="study-track" aria-hidden="true">
                            <i
                              style={{
                                width: share(
                                  step.count,
                                  Math.max(...journey.steps.map((s) => s.count)),
                                ),
                              }}
                            />
                          </span>
                        </li>
                      )}
                    </For>
                  </ol>
                </div>
              )}
            </For>
          </div>
          <Show when={report().paths.length}>
            <h3>{t('paths')}</h3>
            <p>{t('pairsHint')}</p>
            <ul class="study-bars study-pairs">
              <For each={allPaths() ? report().paths : report().paths.slice(0, 5)}>
                {(path) => (
                  <li>
                    <span class="study-line">
                      <span>
                        {name(path.from)} → {name(path.to)}
                      </span>
                      <b>{number(path.count)}</b>
                    </span>
                    <span class="study-track" aria-hidden="true">
                      <i style={{ width: share(path.count, report().paths[0].count) }} />
                    </span>
                  </li>
                )}
              </For>
            </ul>
            <Show when={report().paths.length > 5}>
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
