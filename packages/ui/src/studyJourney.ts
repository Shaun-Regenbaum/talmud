import type { Feature, Outcome, Step } from '@corpus/core/telemetry/study';

// A page contributes at most once to each ordered step. The captured state
// belongs to this page even if an old request settles after navigation.
export function studyJourney(report: (step: Step, layout: 'mobile' | 'desktop') => void) {
  let page: { seen: Set<Step>; layout: 'mobile' | 'desktop' } | undefined;
  return (feature: Feature, layout: 'mobile' | 'desktop', app: 'talmud' | 'tanach') => {
    const current = page;
    const reach = (step: Step, requires: Step) => {
      if (!current?.seen.has(requires) || current.seen.has(step)) return;
      current.seen.add(step);
      report(step, current.layout);
    };
    const source = app === 'tanach' && ['rishonim', 'gemara', 'midrash'].includes(feature);
    const mark =
      app === 'talmud' &&
      [
        'argument',
        'argument-overview',
        'halacha',
        'pesuk',
        'aggadata',
        'rabbi',
        'place',
        'yerushalmi',
        'rishonim',
      ].includes(feature);
    if (source) reach('source-open', 'page-shown');
    if (mark) reach('mark-open', 'page-shown');
    if (feature === 'answer') reach('question-open', 'mark-ready');
    if (feature === 'next') reach('next-open', 'page-shown');
    if (feature === 'reader' || feature === 'next') page = undefined;
    return (outcome: Outcome) => {
      if (outcome !== 'ready') return;
      if (feature === 'next') reach('next-ready', 'next-open');
      if (feature === 'reader' || feature === 'next') {
        page = { seen: new Set(['page-shown']), layout };
        report('page-shown', layout);
      } else if (current && page === current) {
        if (source) reach('source-ready', 'source-open');
        if (feature === 'return') reach('source-return', 'source-ready');
        if (feature.startsWith('detail-')) reach('mark-ready', 'mark-open');
        if (feature === 'answer') reach('answer-ready', 'question-open');
      }
    };
  };
}
