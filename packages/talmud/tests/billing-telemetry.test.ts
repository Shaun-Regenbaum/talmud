import type { FinishedAttempt } from '@corpus/core/telemetry/billing';
import { describe, expect, it } from 'vitest';
import { attemptsToTelemetry } from '../src/worker/billing-telemetry';
import { telemetrySection } from '../src/worker/routes/usage';

// tanach.dev keeps no request log, so its Health tab is built from the paid
// calls in the billing database. These pin how a call becomes a log record,
// and that Talmud's own rollup then reads it without knowing the difference.

const call = (over: Partial<FinishedAttempt>): FinishedAttempt => ({
  startedAt: '2026-12-20T10:00:00.000Z',
  finishedAt: '2026-12-20T10:00:02.500Z',
  model: 'openrouter/deepseek/flash',
  producer: 'synthesis',
  kind: 'enrichment',
  work: 'Genesis 12:1',
  unit: null,
  status: 'succeeded',
  errorCode: null,
  gatewayHit: 0,
  ...over,
});

describe('paid calls as Health records', () => {
  it('times a call from start to finish and files it under its producer', () => {
    const [rec] = attemptsToTelemetry([call({})]);
    expect(rec).toMatchObject({
      endpoint: 'studio-enrichment',
      enrichment_id: 'synthesis',
      tractate: 'Genesis 12:1',
      ms: 2500,
      ok: true,
      cache_hit: false,
    });
    expect(rec.mark_id).toBeUndefined();
    expect(rec.ts).toBe(Date.parse('2026-12-20T10:00:02.500Z'));
  });

  it('keeps marks, enrichments and translations apart, as Talmud does', () => {
    const recs = attemptsToTelemetry([
      call({ kind: 'mark', producer: 'events' }),
      call({ kind: 'translate', producer: null, work: null }),
      call({ kind: null, producer: null }),
    ]);
    // Newest first in, oldest first out.
    expect(recs.map((r) => r.endpoint)).toEqual(['other', 'translate', 'studio-mark']);
    expect(recs[2].mark_id).toBe('events');
    expect(recs[1].mark_id ?? recs[1].enrichment_id).toBeUndefined();
  });

  it('marks a failed call as an error with the ledger’s code', () => {
    const [rec] = attemptsToTelemetry([call({ status: 'failed', errorCode: 'response-error' })]);
    expect(rec.ok).toBe(false);
    expect(rec.error_kind).toBe('response-error');
  });

  it('never reports a negative time when the clock stamps are out of order', () => {
    const [rec] = attemptsToTelemetry([call({ finishedAt: '2026-12-20T09:59:59.000Z' })]);
    expect(rec.ms).toBe(0);
  });

  it('feeds the same rollup the request log does', () => {
    const section = telemetrySection(
      attemptsToTelemetry([
        call({ status: 'failed', errorCode: 'response-error' }),
        call({ finishedAt: '2026-12-20T10:00:01.000Z' }),
        call({ kind: 'mark', producer: 'events', finishedAt: '2026-12-20T10:00:04.000Z' }),
      ]),
    );
    expect(section.totalCount).toBe(3);
    expect(section.perEnrichment.synthesis).toMatchObject({ count: 2, errorCount: 1 });
    expect(section.perMark.events).toMatchObject({ count: 1, p95Ms: 4000 });
    expect(section.perEndpoint['studio-enrichment'].count).toBe(2);
    expect(section.recentErrors).toHaveLength(1);
    expect(section.recentErrors[0]).toMatchObject({
      enrichment_id: 'synthesis',
      tractate: 'Genesis 12:1',
      error_kind: 'response-error',
    });
  });
});
