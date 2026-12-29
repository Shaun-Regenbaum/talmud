import { type ContentLang, isContentLang } from '../cache/lang';

/** Only these categories may leave the reader. Never include a reference or user text. */
export const detailFeatures = [
  'detail-argument',
  'detail-rabbi',
  'detail-place',
  'detail-halacha',
  'detail-aggadata',
  'detail-pesuk',
  'detail-rishonim',
] as const;
const markDetails: Record<string, (typeof detailFeatures)[number]> = {
  argument: 'detail-argument',
  'argument-move': 'detail-argument',
  rabbi: 'detail-rabbi',
  places: 'detail-place',
  halacha: 'detail-halacha',
  aggadata: 'detail-aggadata',
  pesukim: 'detail-pesuk',
  rishonim: 'detail-rishonim',
};
export function detailFeature(mark: string): Feature {
  return Object.hasOwn(markDetails, mark) ? markDetails[mark] : 'explanation';
}
export const commonFeatures = ['reader', 'next'] as const;
export const readerFeatures = {
  talmud: [
    ...commonFeatures,
    'argument',
    'halacha',
    'chart',
    'aggadata',
    'yerushalmi',
    'pesuk',
    'rabbi',
    'source-person',
    'place',
    'voice-group',
    'rishonim',
    'argument-overview',
    'daf-background',
    'tidbit',
    'questions',
    'biyun',
    'geography',
    'translation',
    'sages',
    'stories',
    'compare',
    'tutorial',
    'argument-map',
    'spine',
    ...detailFeatures,
    'explanation',
    'answer',
    'starter-answer',
    'typed-answer',
  ],
  tanach: [
    ...commonFeatures,
    'rishonim',
    'gemara',
    'midrash',
    'note',
    'translation',
    'chapter',
    'parsha',
    'dvar',
    'haftarah',
    'geography',
    'archaeology',
    'parallels',
    'return',
    'word-lens',
    'tutorial',
  ],
} as const;
export type StudyApp = keyof typeof readerFeatures;
export type Feature = (typeof readerFeatures)[StudyApp][number];
export const journeySteps = {
  talmud: [
    'page-shown',
    'mark-open',
    'mark-ready',
    'question-open',
    'answer-ready',
    'next-open',
    'next-ready',
  ],
  tanach: ['page-shown', 'source-open', 'source-ready', 'source-return', 'next-open', 'next-ready'],
} as const;
export type Step = (typeof journeySteps)[StudyApp][number];
export type Outcome = 'opened' | 'ready' | 'failed' | 'empty' | 'left';
export interface StudyEvent {
  feature: Feature | Step;
  previous: Feature | 'entry';
  layout: 'mobile' | 'desktop';
  outcome: Outcome | 'started';
  slow: boolean;
  /** Optional reader language (omitted by older cached clients). */
  lang?: ContentLang;
}

export function validStudyEvent(app: StudyApp, raw: unknown): raw is StudyEvent {
  if (!raw || typeof raw !== 'object') return false;
  const e = raw as Partial<StudyEvent>;
  const keys = Object.keys(e);
  const hasLang = 'lang' in e;
  if (keys.length !== (hasLang ? 6 : 5)) return false;
  if (hasLang && !isContentLang(e.lang)) return false;
  const features: readonly string[] = readerFeatures[app];
  return (
    (features.includes(e.feature ?? '') ||
      ((journeySteps[app] as readonly string[]).includes(e.feature ?? '') &&
        e.previous === 'entry' &&
        e.outcome === 'ready' &&
        !e.slow)) &&
    (e.previous === 'entry' || features.includes(e.previous ?? '')) &&
    (e.layout === 'mobile' || e.layout === 'desktop') &&
    ['started', 'opened', 'ready', 'failed', 'empty', 'left'].includes(e.outcome ?? '') &&
    typeof e.slow === 'boolean'
  );
}

export interface StudyCount {
  app: StudyApp;
  layout: StudyEvent['layout'] | 'mcp';
  feature: StudyEvent['feature'] | 'search' | 'execute';
  previous: StudyEvent['previous'];
  outcome: StudyEvent['outcome'] | 'timeout';
  count: number;
  slow: number;
}

export interface StudyLangCount {
  app: StudyApp;
  lang: ContentLang;
  layout: StudyEvent['layout'];
  opens: number;
  actions: number;
}
