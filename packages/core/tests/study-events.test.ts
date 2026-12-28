import { describe, expect, it } from 'vitest';
import { readerFeatures, validStudyEvent } from '../src/telemetry/study';

describe('study event vocabulary', () => {
  for (const app of ['talmud', 'tanach'] as const) {
    it(`accepts only bounded ${app} reader events`, () => {
      for (const feature of readerFeatures[app]) {
        const event = {
          feature,
          previous: 'entry',
          outcome: 'started',
          layout: 'mobile',
          slow: false,
        };
        expect(validStudyEvent(app, event)).toBe(true);
        expect(validStudyEvent(app, { ...event, lang: 'ru' })).toBe(true);
        expect(validStudyEvent(app, { ...event, lang: 'it' })).toBe(true);
        expect(validStudyEvent(app, { ...event, lang: 'xx' })).toBe(false);
        expect(validStudyEvent(app, { ...event, url: '' })).toBe(false);
        expect(validStudyEvent(app, { ...event, previous: 123 })).toBe(false);
        expect(validStudyEvent(app, { ...event, feature: 'execute' })).toBe(false);
      }
    });
  }
});
