import type { Step } from '@corpus/core/telemetry/study';
import { expect, it } from 'vitest';
import { studyJourney } from '../../ui/src/studyJourney';

it('counts each reached step once, in order, even when another source is opened', () => {
  const steps: Step[] = [];
  const begin = studyJourney((step) => steps.push(step));
  begin('reader', 'mobile', 'tanach')('ready');
  begin('midrash', 'mobile', 'tanach')('empty');
  begin('return', 'mobile', 'tanach')('ready');
  expect(steps).toEqual(['page-shown', 'source-open']);
  begin('gemara', 'mobile', 'tanach')('ready');
  begin('return', 'mobile', 'tanach')('ready');
  begin('next', 'mobile', 'tanach')('ready');
  expect(steps).toEqual([
    'page-shown',
    'source-open',
    'source-ready',
    'source-return',
    'next-open',
    'next-ready',
    'page-shown',
  ]);
});

it('does not credit unrelated or late explanations to the current page', () => {
  const steps: Step[] = [];
  const begin = studyJourney((step) => steps.push(step));
  begin('reader', 'desktop', 'talmud')('ready');
  begin('halacha', 'desktop', 'talmud')('opened');
  begin('explanation', 'desktop', 'talmud')('ready');
  const late = begin('detail-halacha', 'desktop', 'talmud');
  begin('next', 'desktop', 'talmud')('ready');
  late('ready');
  expect(steps).not.toContain('mark-ready');
});
