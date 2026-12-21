import { readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reservationNanos, reservationStatus } from '../src/llm/spend-reservations';
import {
  beginBillingAttempt,
  billingByDay,
  billingDay,
  billingSummary,
  dollarsToNanos,
  recentModelCalls,
} from '../src/telemetry/billing';
import gateway from './fixtures/billing-cache-responses.json';
import captured from './fixtures/billing-response.json';

// Replay a real paid response into a real local D1 database. No provider call
// occurs in this suite. Duplicate delivery must not create another charge.
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response(null, {status: 204}); } }',
  compatibilityDate: '2025-04-01',
  d1Databases: ['BILLING_DB'],
});
let db: D1Database;
beforeAll(async () => {
  db = await mf.getD1Database('BILLING_DB');
  for (const name of [
    '0001_billing.sql',
    '0002_billing_reconciliation.sql',
    '0003_spend_reservations.sql',
  ]) {
    const sql = readFileSync(new URL(`../../talmud/migrations/${name}`, import.meta.url), 'utf8');
    for (const statement of sql
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean))
      await db.prepare(statement).run();
  }
  const triggers = readFileSync(
    new URL('../../talmud/migrations/0004_reservation_rollout.sql', import.meta.url),
    'utf8',
  );
  for (const trigger of triggers
    .split('END;')
    .map((s) => s.trim())
    .filter(Boolean))
    await db.prepare(`${trigger} END;`).run();
  const guard = readFileSync(
    new URL('../../talmud/migrations/0005_reservation_admission_guard.sql', import.meta.url),
    'utf8',
  );
  for (const statement of guard.split('-- next statement')) await db.prepare(statement).run();
});
afterAll(() => mf.dispose());

const opts = {
  messages: captured.request.messages as Array<{ role: 'user'; content: string }>,
  max_tokens: captured.request.max_tokens,
  attribution: { tractate: 'Berakhot', page: '2a', kind: 'mark' as const },
};
const model = `openrouter/${captured.request.model}`;

describe('permanent billing records', () => {
  it('records concurrent attempts and counts the captured charge once', async () => {
    const attempts = await Promise.all(
      Array.from({ length: 12 }, () =>
        beginBillingAttempt({ BILLING_DB: db, BILLING_APP: 'talmud' }, model, opts),
      ),
    );
    for (const a of attempts) expect(a).not.toBeNull();
    await Promise.all(
      attempts.map(async (a) => {
        await a!.observe(captured.response.id, captured.response.usage);
        await a!.finish('succeeded');
        await a!.finish('succeeded');
      }),
    );
    const result = await db
      .prepare('SELECT COUNT(*) AS n FROM billing_attempts')
      .first<{ n: number }>();
    expect(result?.n).toBe(12);
    const charges = await db
      .prepare('SELECT COUNT(*) AS n, SUM(billed_nanos) AS total FROM billing_charges')
      .first<{ n: number; total: number }>();
    expect(charges?.n).toBe(1);
    expect(charges?.total).toBe(dollarsToNanos(captured.response.usage.cost));
  });
  it('keeps an interrupted request unresolved and separates applications', async () => {
    const a = await beginBillingAttempt({ BILLING_DB: db, BILLING_APP: 'tanach' }, model, opts);
    await a!.finish('failed', 'timeout');
    const today = new Date().toISOString().slice(0, 10);
    const summary = await billingSummary(db, 'tanach', today, today);
    expect(summary.totals).toMatchObject({ attempts: 1, unresolved: 1, failed: 1, billedNanos: 0 });
    expect(summary.byProducer).toHaveLength(1);
  });
  it('saves a receipt before completion and counts a charged response even after failure', async () => {
    const recorded = gateway.responses[0];
    const a = await beginBillingAttempt({ BILLING_DB: db, BILLING_APP: 'talmud' }, model, opts);
    await a!.received(new Response(null, { headers: recorded.headers }));
    await a!.observe(recorded.response.id);
    expect(
      await db
        .prepare('SELECT provider_id FROM billing_attempts WHERE id = ?')
        .bind(a!.id)
        .first('provider_id'),
    ).toBe(recorded.response.id);
    await a!.observe(recorded.response.id, recorded.response.usage);
    await a!.finish('failed', 'response-error');
    const charge = await db
      .prepare('SELECT billed_nanos FROM billing_charges WHERE attempt_id = ?')
      .bind(a!.id)
      .first('billed_nanos');
    expect(charge).toBe(dollarsToNanos(recorded.response.usage.cost));
  });
  it('admits only the reservations that fit under concurrent requests', async () => {
    const held = reservationNanos(model, opts);
    const env = {
      BILLING_DB: db,
      BILLING_APP: 'reservation-concurrency',
      DAILY_BUDGET_USD: String((held * 3) / 1e9),
    };
    const results = await Promise.allSettled(
      Array.from({ length: 40 }, () => beginBillingAttempt(env, model, opts)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(37);
    const state = await reservationStatus(env);
    expect(state.dailyHeld).toBe(held * 3);
    const admitted = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
    // The provider named this generation, so its cost can still be recovered.
    await admitted[0].observe(gateway.responses[1].response.id);
    await admitted[0].finish('failed', 'timeout');
    expect((await reservationStatus(env)).dailyHeld).toBe(held * 3);
    await expect(beginBillingAttempt(env, model, opts)).rejects.toThrow(
      'Not enough unreserved budget',
    );
    await admitted[0].observe(
      gateway.responses[1].response.id,
      gateway.responses[1].response.usage,
    );
    await admitted[0].finish('succeeded');
    await admitted[0].finish('succeeded');
    const after = await reservationStatus(env);
    expect(after.dailyHeld).toBe(held * 2);
    expect(after.dailySpent).toBe(dollarsToNanos(gateway.responses[1].response.usage.cost));
  });
  it('rejects an older worker inserting an attempt without a reservation', async () => {
    await expect(
      db
        .prepare(`INSERT INTO billing_attempts (id, app, key_hash, started_at, model)
      SELECT ?, app, key_hash, started_at, model FROM billing_attempts LIMIT 1`)
        .bind(crypto.randomUUID())
        .run(),
    ).rejects.toThrow('A spending reservation is required');
  });
  it('applies the custom-question limit without blocking ordinary requests', async () => {
    const held = reservationNanos(model, opts);
    const env = {
      BILLING_DB: db,
      BILLING_APP: 'custom-admission',
      DAILY_BUDGET_USD: String((held * 3) / 1e9),
      HOURLY_CUSTOM_BUDGET_USD: String(held / 1e9),
    };
    const customOpts = { ...opts, cost_class: 'custom-question' as const };
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => beginBillingAttempt(env, model, customOpts)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const ordinary = await beginBillingAttempt(env, model, opts);
    expect(ordinary).not.toBeNull();
    const state = await reservationStatus(env);
    expect(state.customHeld).toBe(held);
    expect(state.dailyHeld).toBe(held * 2);
    // An open hold stops counting after an hour, even on the same day.
    expect((await reservationStatus(env, Date.now() + 2 * 3_600_000)).dailyHeld).toBe(0);
  });
  it('gives the money back when a call fails before the provider names it', async () => {
    const held = reservationNanos(model, opts);
    const env = { BILLING_DB: db, BILLING_APP: 'release-on-failure' };
    const a = await beginBillingAttempt(env, model, opts);
    expect((await reservationStatus(env)).dailyHeld).toBe(held);
    await a!.finish('failed', 'timeout');
    expect((await reservationStatus(env)).dailyHeld).toBe(0);
    const row = await db
      .prepare('SELECT settled_nanos, basis FROM spend_reservations WHERE attempt_id = ?')
      .bind(a!.id)
      .first<{ settled_nanos: number; basis: string }>();
    expect(row).toEqual({ settled_nanos: 0, basis: 'released' });
  });
  it('lets new calls through when old holds never settled', async () => {
    const held = reservationNanos(model, opts);
    const env = {
      BILLING_DB: db,
      BILLING_APP: 'expired-holds',
      DAILY_BUDGET_USD: String(held / 1e9),
    };
    const old = new Date(Date.now() - 2 * 3_600_000).toISOString();
    await db
      .prepare(`INSERT INTO spend_reservations (attempt_id, app, started_at, custom, held_nanos)
      VALUES (?, ?, ?, 1, ?)`)
      .bind(crypto.randomUUID(), 'expired-holds', old, held)
      .run();
    expect(await beginBillingAttempt(env, model, opts)).not.toBeNull();
    await expect(beginBillingAttempt(env, model, opts)).rejects.toThrow(
      'Not enough unreserved budget',
    );
  });
});

// The Analytics page reads these two for a reader that keeps no log of its
// own: daily spend for the Cost chart, and the newest model calls for Health.
describe('reads for the Analytics page', () => {
  /** One paid call, written straight into the ledger. */
  async function record(
    app: string,
    call: {
      started: string;
      finished?: string;
      producer?: string;
      kind?: string;
      failed?: boolean;
      billedNanos?: number;
      /** The AI gateway answered from its cache: the model was never asked. */
      gatewayHit?: boolean;
      /** reconcileBilling has been at this record, so its finish time is late. */
      recovered?: boolean;
    },
  ) {
    const id = crypto.randomUUID();
    // A charged call carries its charge's id, as the real recorder leaves it.
    const chargeId = call.billedNanos != null ? crypto.randomUUID() : null;
    await db
      .prepare(`INSERT INTO spend_reservations (attempt_id, app, started_at, custom, held_nanos)
      VALUES (?, ?, ?, 0, 1)`)
      .bind(id, app, call.started)
      .run();
    await db
      .prepare(`INSERT INTO billing_attempts
      (id, app, key_hash, started_at, finished_at, model, producer, work, kind, status, error_code,
       gateway_hit, reconcile_after, charge_id)
      VALUES (?, ?, 'k', ?, ?, 'm', ?, 'Genesis 12:1', ?, ?, ?, ?, ?, ?)`)
      .bind(
        id,
        app,
        call.started,
        call.finished ?? null,
        call.producer ?? null,
        call.kind ?? null,
        call.failed ? 'failed' : call.finished ? 'succeeded' : 'started',
        call.failed ? 'response-error' : null,
        call.gatewayHit ? 1 : 0,
        call.recovered ? '2026-03-01T12:00:00.000Z' : null,
        chargeId,
      )
      .run();
    if (chargeId)
      await db
        .prepare(`INSERT INTO billing_charges (id, attempt_id, app, key_hash, charged_at, billed_nanos)
        VALUES (?, ?, ?, 'k', ?, ?)`)
        .bind(chargeId, id, app, call.finished ?? call.started, call.billedNanos)
        .run();
  }

  it('adds up each day’s known charges, for the one app and the days asked', async () => {
    const app = 'daily-chart';
    await record(app, {
      started: '2026-03-01T08:00:00.000Z',
      finished: '2026-03-01T08:00:01.000Z',
      billedNanos: 100,
    });
    await record(app, {
      started: '2026-03-01T23:59:00.000Z',
      finished: '2026-03-01T23:59:30.000Z',
      billedNanos: 50,
    });
    await record(app, {
      started: '2026-03-03T00:00:00.000Z',
      finished: '2026-03-03T00:00:01.000Z',
      billedNanos: 7,
    });
    // Outside the range, and another app's: neither may be counted.
    await record(app, {
      started: '2026-03-04T00:00:00.000Z',
      finished: '2026-03-04T00:00:01.000Z',
      billedNanos: 999,
    });
    await record('daily-chart-other', {
      started: '2026-03-01T08:00:00.000Z',
      finished: '2026-03-01T08:00:01.000Z',
      billedNanos: 999,
    });
    // A call with no known charge adds no row and no day.
    await record(app, {
      started: '2026-03-02T08:00:00.000Z',
      finished: '2026-03-02T08:00:01.000Z',
    });

    expect(await billingByDay(db, app, '2026-03-01', '2026-03-03')).toEqual([
      { day: '2026-03-01', charges: 2, billedNanos: 150 },
      { day: '2026-03-03', charges: 1, billedNanos: 7 },
    ]);
  });

  it('counts one day by producer, with each charge on the day its call started', async () => {
    const app = 'one-day';
    const at = (day: string, hour: string) => ({
      started: `${day}T${hour}:00:00.000Z`,
      finished: `${day}T${hour}:00:02.000Z`,
    });
    await record(app, { ...at('2026-04-02', '00'), producer: 'synthesis', billedNanos: 100 });
    await record(app, { ...at('2026-04-02', '23'), producer: 'synthesis', billedNanos: 40 });
    await record(app, {
      ...at('2026-04-02', '09'),
      producer: 'events',
      kind: 'mark',
      failed: true,
    });
    await record(app, { ...at('2026-04-02', '10'), kind: 'translate', gatewayHit: true });
    // Still running: no producer, no kind, no charge.
    await record(app, { started: '2026-04-02T11:00:00.000Z' });
    // The days either side, and another app, stay out.
    await record(app, { ...at('2026-04-01', '23'), producer: 'synthesis', billedNanos: 999 });
    await record(app, { ...at('2026-04-03', '00'), producer: 'synthesis', billedNanos: 999 });
    await record('one-day-other', {
      ...at('2026-04-02', '12'),
      producer: 'synthesis',
      billedNanos: 999,
    });

    const day = await billingDay(db, app, '2026-04-02');
    expect(day.day).toBe('2026-04-02');
    expect(day.firstAt).toBe('2026-04-02T00:00:00.000Z');
    const by = Object.fromEntries(day.producers.map((p) => [p.producer, p]));
    expect(by.synthesis).toMatchObject({ attempts: 2, billedNanos: 140, unresolved: 0, failed: 0 });
    // A failed call was never charged: it is counted, and its cost is unknown.
    expect(by.events).toMatchObject({ attempts: 1, billedNanos: 0, unresolved: 1, failed: 1 });
    // The cache answered this one, so there is no cost to be unknown.
    expect(by.translate).toMatchObject({ attempts: 1, gatewayHits: 1, unresolved: 0 });
    expect(by.unattributed).toMatchObject({ attempts: 1, unresolved: 1 });
    expect(await billingDay(db, app, '2026-05-01')).toEqual({
      day: '2026-05-01',
      firstAt: null,
      producers: [],
    });
  });

  it('returns the newest finished calls first and leaves out ones still running', async () => {
    const app = 'recent-calls';
    const at = (hour: string, seconds: number) => ({
      started: `2026-03-01T${hour}:00:00.000Z`,
      finished: `2026-03-01T${hour}:00:0${seconds}.000Z`,
    });
    await record(app, { ...at('08', 2), producer: 'events', kind: 'mark' });
    await record(app, { ...at('09', 5), producer: 'synthesis', kind: 'enrichment', failed: true });
    await record(app, { started: '2026-03-01T10:00:00.000Z', kind: 'translate' });
    await record('recent-calls-other', at('11', 1));

    const calls = await recentModelCalls(db, app);
    expect(calls.map((c) => c.producer)).toEqual(['synthesis', 'events']);
    expect(calls[0]).toEqual({
      startedAt: '2026-03-01T09:00:00.000Z',
      finishedAt: '2026-03-01T09:00:05.000Z',
      model: 'm',
      producer: 'synthesis',
      kind: 'enrichment',
      work: 'Genesis 12:1',
      unit: null,
      status: 'failed',
      errorCode: 'response-error',
    });
    expect(await recentModelCalls(db, app, 1)).toHaveLength(1);
  });

  it('leaves out records whose times are not a model call’s time', async () => {
    const app = 'model-calls-only';
    const call = { started: '2026-03-01T08:00:00.000Z', finished: '2026-03-01T08:00:02.000Z' };
    await record(app, { ...call, producer: 'asked-the-model' });
    // Answered by the gateway's cache in a fraction of a second.
    await record(app, { ...call, producer: 'gateway-cache', gatewayHit: true });
    // Finish time written by the recovery job, long after the call ended.
    await record(app, { ...call, producer: 'recovered-later', recovered: true });
    expect((await recentModelCalls(db, app)).map((c) => c.producer)).toEqual(['asked-the-model']);
  });
});
