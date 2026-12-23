import {
  readerFeatures,
  type Step,
  type StudyApp,
  type StudyCount,
} from '@corpus/core/telemetry/study';

const talmudFirst = ['talmud', 'tanach'] as const;
const tanachFirst = ['tanach', 'talmud'] as const;
export function orderedReaders(first: StudyApp = 'talmud'): readonly StudyApp[] {
  return first === 'tanach' ? tanachFirst : talmudFirst;
}
export type Site = StudyApp | 'both';
export type View = StudyCount['layout'] | 'ui';
export const outcomes = [
  'ready',
  'opened',
  'left',
  'failed',
  'timeout',
  'empty',
  'unknown',
] as const;
export type FeatureKey = (typeof readerFeatures)[StudyApp][number] | 'search' | 'execute';

function tally() {
  return {
    attempts: 0,
    ready: 0,
    opened: 0,
    left: 0,
    failed: 0,
    timeout: 0,
    empty: 0,
    unknown: 0,
    slow: 0,
  };
}
export function studyReport(rows: StudyCount[], site: Site, view: View, first?: StudyApp) {
  const apps = orderedReaders(first).filter((app) => site === 'both' || app === site);
  const selected = rows.filter(
    (r) => apps.includes(r.app) && (view === 'ui' ? r.layout !== 'mcp' : r.layout === view),
  );
  const available = (app: StudyApp): readonly FeatureKey[] =>
    view === 'mcp' ? ['search', 'execute'] : readerFeatures[app];
  const features = [...new Set(apps.flatMap((app) => [...available(app)]))]
    .map((feature) => {
      const bySite = { talmud: tally(), tanach: tally() };
      for (const row of selected) {
        if (row.feature !== feature) continue;
        const n = bySite[row.app];
        if (row.layout === 'mcp' || row.outcome === 'started') n.attempts += row.count;
        if (row.outcome !== 'started') n[row.outcome] += row.count;
        n.slow += row.slow;
      }
      const total = tally();
      for (const app of apps) {
        const n = bySite[app];
        n.unknown = Math.max(
          0,
          n.attempts - n.opened - n.ready - n.left - n.failed - n.timeout - n.empty,
        );
        for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += n[k];
      }
      return {
        feature,
        total,
        bySite,
        apps: apps.filter((app) => available(app).includes(feature)),
      };
    })
    .sort((a, b) => b.total.attempts - a.total.attempts);
  const active = features.filter((f) => f.total.attempts || outcomes.some((k) => f.total[k]));
  const paths = new Map<
    string,
    { from: StudyCount['previous']; to: StudyCount['feature']; count: number }
  >();
  for (const r of selected) {
    if (r.previous === 'entry' || r.outcome !== 'started') continue;
    const key = `${r.previous}/${r.feature}`;
    const path = paths.get(key) ?? { from: r.previous, to: r.feature, count: 0 };
    path.count += r.count;
    paths.set(key, path);
  }
  function steps(keys: readonly Step[], app?: StudyApp) {
    return keys.map((key) => ({
      key,
      count: selected.reduce(
        (n, r) => n + (r.feature === key && (!app || r.app === app) ? r.count : 0),
        0,
      ),
    }));
  }
  return {
    active,
    unused: features.filter((f) => !active.includes(f)),
    hasData: selected.length > 0,
    paths: [...paths.values()].sort((a, b) => b.count - a.count),
    journeys: [
      ...apps.map((app) =>
        app === 'talmud'
          ? {
              name: 'talmudPath',
              steps: steps(
                ['page-shown', 'mark-open', 'mark-ready', 'question-open', 'answer-ready'],
                app,
              ),
            }
          : {
              name: 'tanachPath',
              steps: steps(['page-shown', 'source-open', 'source-ready', 'source-return'], app),
            },
      ),
      { name: 'nextPath', steps: steps(['page-shown', 'next-open', 'next-ready']) },
    ] as const,
  };
}
