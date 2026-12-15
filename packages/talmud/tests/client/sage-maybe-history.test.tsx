import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLang } from '../../src/client/i18n';
import { SageMaybeInText } from '../../src/client/SageMaybeInText';
import { readSageMaybe } from '../../src/client/sageTextResponses';
import {
  sageMaybeNameRefs,
  sageMaybePlacementRow,
  summarizeSageMaybe,
} from '../../src/lib/sage-graph/sage-maybe';
import fixture from '../fixtures/sage-maybe-assi-real.json';

const people = new Map(fixture.people.map((r) => [r.record_id, JSON.parse(r.payload_json)]));
const readings = new Map(fixture.readings.map((r) => [r.record_id, JSON.parse(r.payload_json)]));
const rows = fixture.placements.map((raw) => {
  const row = sageMaybePlacementRow('rabbi-assi', 'bavli', raw);
  return {
    ...row,
    refs: sageMaybeNameRefs(
      people.get(`checked_person:${row.readingPassageId}/${row.person}`),
      readings.get(`checked_reading:${row.readingPassageId}`),
    ),
  };
});
const cases = summarizeSageMaybe('rabbi-assi', rows);
beforeEach(() => setLang('en'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('renders one case per person, exact source links and expandable saved answers', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ maybe: cases, truncated: false })),
  );
  render(() => <SageMaybeInText slug="rabbi-assi" nameFor={(s) => s} onSelect={() => {}} />);
  await waitFor(() => expect(document.querySelectorAll('.sage-seen-list > li')).toHaveLength(10));
  expect(screen.getByRole('link', { name: 'Shabbat 12b:7' }).getAttribute('href')).toBe(
    'https://www.sefaria.org/Shabbat.12b.7',
  );
  expect(screen.queryByRole('link', { name: 'Shabbat 13a:1' })).toBeNull();
  const summary = [...document.querySelectorAll('summary')].find((s) =>
    s.textContent?.includes('saved answers'),
  )!;
  fireEvent.click(summary);
  expect(summary.parentElement?.hasAttribute('open')).toBe(true);
  expect(document.body.textContent).toContain(cases[0].history![0].why);
});

it('rejects damaged history and source-link arrays', () => {
  expect(readSageMaybe({ maybe: cases })).not.toBeNull();
  expect(readSageMaybe({ maybe: [{ ...cases[0], history: [null] }] })).toBeNull();
  expect(readSageMaybe({ maybe: [{ ...cases[0], refs: [null] }] })).toBeNull();
});
