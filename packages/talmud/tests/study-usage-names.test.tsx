import { readerFeatures, type StudyCount } from '@corpus/core/telemetry/study';
import { StudyUsage } from '@corpus/ui/StudyUsage';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { afterEach, describe, expect, it } from 'vitest';
import { hasStudyText, type ReportLanguage, studyText } from '../../ui/src/studyReportMessages';

afterEach(cleanup);

const row = (
  app: StudyCount['app'],
  feature: StudyCount['feature'],
  count: number,
  layout: StudyCount['layout'] = 'desktop',
): StudyCount => ({
  app,
  layout,
  feature,
  previous: 'entry',
  outcome: layout === 'mcp' ? 'ready' : 'started',
  count,
  slow: 0,
});

const rows: StudyCount[] = [
  row('talmud', 'reader', 50),
  row('talmud', 'translation', 40),
  row('talmud', 'detail-argument', 30),
  row('talmud', 'argument-overview', 20),
  row('talmud', 'tidbit', 12),
  row('talmud', 'geography', 9),
  row('talmud', 'rabbi', 8),
  row('talmud', 'detail-rabbi', 7),
  row('tanach', 'reader', 33),
  row('tanach', 'geography', 6),
  row('talmud', 'execute', 5, 'mcp'),
  row('talmud', 'search', 2, 'mcp'),
];

describe('feature names on the study report', () => {
  it('names each row by what the reader did, in the site’s own words', () => {
    const view = render(() => (
      <StudyUsage rows={rows} site="talmud" lang="en" openMcp={() => {}} />
    ));
    for (const name of [
      'Daf opened',
      'Translation of a word or phrase',
      // Counted for the argument and again for each step, so the name says so.
      'Argument explanation (the argument and each step)',
      'Argument overview opened',
      'Tidbit opened',
      // The button is called this on talmud.dev.
      'Bavel & Israel opened',
      'Sage card opened',
      'Sage biography',
    ]) {
      expect(view.getAllByText(name).length, name).toBeGreaterThan(0);
    }
    for (const old of ['Open the text', 'Did you know?', 'Word translation', 'Sage']) {
      expect(view.queryByText(old), old).toBeNull();
    }
  });

  it('calls a page a chapter on tanach.dev, and a page when both sites show', () => {
    const tanach = render(() => (
      <StudyUsage rows={rows} site="tanach" lang="en" openMcp={() => {}} />
    ));
    expect(tanach.getAllByText('Chapter opened').length).toBeGreaterThan(0);
    expect(tanach.getAllByText('Geography opened').length).toBeGreaterThan(0);
    expect(tanach.queryByText('Daf opened')).toBeNull();
    cleanup();
    const both = render(() => <StudyUsage rows={rows} lang="en" openMcp={() => {}} />);
    expect(both.getAllByText('Page opened').length).toBeGreaterThan(0);
  });

  it('says what the MCP’s two tools do', () => {
    const view = render(() => (
      <StudyUsage rows={rows} site="talmud" lang="en" openMcp={() => {}} />
    ));
    fireEvent.change(view.getByLabelText('View'), { target: { value: 'mcp' } });
    expect(view.getByText('Which tools did assistants call?')).toBeTruthy();
    expect(view.getAllByText('Ran code that asks the API for data').length).toBeGreaterThan(0);
    expect(view.getAllByText('Searched the list of routes').length).toBeGreaterThan(0);
    expect(view.getByText('See what that code asked the API for')).toBeTruthy();
    expect(view.queryByText('Which features did people use?')).toBeNull();
  });

  it('has a name for every feature in every language', () => {
    const features = [
      ...new Set([...readerFeatures.talmud, ...readerFeatures.tanach, 'search', 'execute']),
    ];
    for (const lang of ['en', 'he', 'fr', 'es'] as ReportLanguage[]) {
      for (const feature of features) {
        expect(studyText(lang, feature), `${lang} ${feature}`).not.toBe(feature);
        for (const site of ['talmud', 'tanach']) {
          const own = `${feature}.${site}`;
          if (hasStudyText(own)) expect(studyText(lang, own), `${lang} ${own}`).toBeTruthy();
        }
      }
    }
  });

  it('gives no two features of one site the same English name', () => {
    for (const site of ['talmud', 'tanach'] as const) {
      const names = readerFeatures[site].map((feature) => {
        const own = `${feature}.${site}`;
        return studyText('en', hasStudyText(own) ? own : feature);
      });
      expect(
        names.filter((name, i) => names.indexOf(name) !== i),
        site,
      ).toEqual([]);
    }
  });
});
