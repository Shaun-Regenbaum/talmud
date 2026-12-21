/**
 * Health numbers for a reader that keeps no request log.
 *
 * tanach.dev logs nothing about its own requests. What it shares with Talmud
 * is the billing database, which records every paid model call: when it
 * started and finished, which producer asked, the chapter, and whether it
 * failed. This turns the newest of those calls into the records the Health tab
 * already shows for Talmud, so Tanach's Speed and Errors use the same screens.
 *
 * It is not the same measure as Talmud's log, and the page says so. Talmud
 * logs every request, including the ones answered from its own cache. A paid
 * call is never one of those, so nothing here can say how often the cache
 * helped: `cache_hit` only means the AI gateway answered from its cache.
 */

import type { FinishedAttempt } from '@corpus/core/telemetry/billing';
import type { TelemetryRecord } from './telemetry';

/** The ledger's `kind`, as the endpoint name Talmud's log uses for it. */
const ENDPOINT: Record<string, string> = { mark: 'studio-mark', enrichment: 'studio-enrichment' };

/** Paid calls, newest first as the ledger returns them, as log records,
 *  oldest first as the log keeps them. */
export function attemptsToTelemetry(attempts: FinishedAttempt[]): TelemetryRecord[] {
  return [...attempts].reverse().map((a) => {
    const kind = a.kind ?? 'other';
    const finished = Date.parse(a.finishedAt);
    return {
      ts: finished,
      endpoint: ENDPOINT[kind] ?? kind,
      tractate: a.work ?? undefined,
      page: a.unit ?? undefined,
      cache_hit: a.gatewayHit === 1,
      model: a.model,
      ms: Math.max(0, finished - Date.parse(a.startedAt)),
      ok: a.status !== 'failed',
      error_kind: a.errorCode ?? undefined,
      mark_id: kind === 'mark' ? (a.producer ?? undefined) : undefined,
      enrichment_id: kind === 'enrichment' ? (a.producer ?? undefined) : undefined,
    };
  });
}
