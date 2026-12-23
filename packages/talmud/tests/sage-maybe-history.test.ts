import { describe, expect, it } from 'vitest';
import {
  sageMaybeNameRefs,
  sageMaybePlacementRow,
  summarizeSageMaybe,
} from '../src/lib/sage-graph/sage-maybe';
import fixture from './fixtures/sage-maybe-assi-real.json';

const slug = 'rabbi-assi';
const people = new Map(fixture.people.map((r) => [r.record_id, JSON.parse(r.payload_json)]));
const readings = new Map(fixture.readings.map((r) => [r.record_id, JSON.parse(r.payload_json)]));
const rows = fixture.placements.map((r) => {
  const row = sageMaybePlacementRow(slug, 'bavli', r);
  row.refs = sageMaybeNameRefs(
    people.get(`checked_person:${row.readingPassageId}/${row.person}`),
    readings.get(`checked_reading:${row.readingPassageId}`),
  );
  return row;
});

describe('captured Assi placement history', () => {
  it('groups 37 saved records into ten people without losing records or release IDs', () => {
    const cases = summarizeSageMaybe(slug, rows);
    expect(cases).toHaveLength(10);
    expect(new Set(cases.flatMap((c) => c.history?.flatMap((h) => h.recordIds) ?? [])).size).toBe(
      37,
    );
    expect(cases.every((c) => c.history?.every((h) => h.releaseIds.length))).toBe(true);
    expect(cases.some((c) => c.history?.some((h) => h.recordIds.length > 1))).toBe(true);
    expect(cases.some((c) => c.conflicted)).toBe(true);
    expect(cases.some((c) => c.history?.some((h) => h.placedAs === slug))).toBe(true);
  });

  it('uses printed-name refs, including names on the preceding daf', () => {
    const cases = summarizeSageMaybe(slug, rows);
    expect(cases.some((c) => c.ref === 'Shabbat 22a:3')).toBe(true);
    expect(cases.some((c) => c.ref === 'Shabbat 12b:7')).toBe(true);
    expect(cases.find((c) => c.refs?.includes('Avodah Zarah 16b:11'))?.refs).toEqual([
      'Avodah Zarah 16b:11',
      'Avodah Zarah 16b:12',
    ]);
    expect(sageMaybeNameRefs(undefined, readings.values().next().value)).toEqual([]);
    // Actual person and a different actual reading must not produce an anchor.
    expect(sageMaybeNameRefs(people.values().next().value, [...readings.values()][1])).toEqual([]);
  });

  it('keeps order stable and canonicalizes the duplicate Assi identity', () => {
    expect(summarizeSageMaybe(slug, rows.slice().reverse())).toEqual(
      summarizeSageMaybe(slug, rows),
    );
    expect(summarizeSageMaybe('rabbi-assi-2', rows)).toEqual(summarizeSageMaybe(slug, rows));
  });

  it('keeps every saved model answer and reason', () => {
    const cases = summarizeSageMaybe(slug, rows);
    for (const row of rows) {
      const answer = cases
        .flatMap((c) => c.history ?? [])
        .find((h) => h.recordIds.includes(row.recordId!));
      expect(answer?.answers).toEqual(
        row.answers?.slice().sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      );
    }
  });
});

it('keeps the chosen explanation and all alternative reasons after alias folding', () => {
  const cases = summarizeSageMaybe(slug, rows);
  for (const raw of fixture.placements) {
    const payload = JSON.parse(raw.payload_json);
    const row = rows.find((r) => r.recordId === raw.record_id)!;
    const answer = cases
      .flatMap((c) => c.history ?? [])
      .find((h) => h.recordIds.includes(raw.record_id))!;
    expect(answer.otherReasons?.map((r) => r.why).sort()).toEqual(
      payload.others.map((r: { why: string }) => r.why).sort(),
    );
    if (payload.sage === slug || payload.sage === 'rabbi-assi-2')
      expect(row.why).toBe(payload.reason);
  }
});

it('does not call agreement strength or different alternatives an identity conflict', () => {
  for (const c of summarizeSageMaybe(slug, rows)) {
    const identities = new Set(
      c.history?.map((h) =>
        h.state === 'one_model' || h.state === 'ruled_out' ? `placed:${h.placedAs}` : h.state,
      ),
    );
    expect(c.conflicted).toBe(identities.size > 1);
  }
});
