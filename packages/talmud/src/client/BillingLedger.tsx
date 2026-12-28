import type { JSX } from '@solidjs/web';
import { lang, t } from './i18n';

/** What GET /api/billing returns: what one site's calls to the AI model cost
 *  over a span of days, from the record both sites keep of each call. */
export interface LedgerSummary {
  /** Which site's calls these are. */
  app?: string;
  from: string;
  through: string;
  totals: {
    /** Every call to the model, charged or not. */
    attempts: number;
    /** Calls whose charge was never learned. They are not in billedNanos. */
    unresolved: number;
    /** Calls a cache answered. Nothing was charged for them. */
    gatewayHits: number;
    billedNanos: number;
    firstRecordedAt: string | null;
  };
  byProducer: Array<{
    producer: string;
    attempts: number;
    billedCalls?: number;
    billedNanos: number;
  }>;
  /** Calls and spend grouped by content language. Absent on an older answer. */
  byLang?: Array<{
    lang: string;
    attempts: number;
    billedCalls?: number;
    billedNanos: number;
  }>;
  /** Each day's calls and spend, oldest first. Absent on an older answer. */
  byDay?: Array<{ day: string; attempts: number; billedNanos: number; pages?: number }>;
}

/** One line under the Cost cards: how many calls the spend covers, and which
 *  calls are not in it. It replaces a large "Recorded charges" box that said
 *  the same thing in a quarter of a page. */
export function LedgerFacts(props: { ledger: LedgerSummary }): JSX.Element {
  const count = (n: number) => new Intl.NumberFormat(lang()).format(n);
  const facts = (): string[] => {
    const totals = props.ledger.totals;
    const out = [t('usage.spend.calls', { count: count(totals.attempts) })];
    if (totals.gatewayHits > 0)
      out.push(t('usage.spend.cached', { count: count(totals.gatewayHits) }));
    if (totals.unresolved > 0)
      out.push(t('usage.spend.unknown', { count: count(totals.unresolved) }));
    return out;
  };
  return (
    <p style={{ color: 'var(--muted)', 'font-size': '0.85rem', margin: '0 0 1rem' }}>
      {facts().join(' · ')}
    </p>
  );
}
