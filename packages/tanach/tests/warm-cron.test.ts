import { describe, expect, it } from 'vitest';
import { BOOKS } from '../src/lib/books';
import { CORPUS_WARM_ORDER, classifyWarmError } from '../src/worker/warm-cron';

describe('warm-cron resilience and corpus order', () => {
  it('treats AI credit pauses, rate limits, and 503/502 outages as transient', () => {
    expect(classifyWarmError(new Error('OpenRouter HTTP 402 insufficient credits'))).toBe(
      'transient',
    );
    expect(classifyWarmError(new Error('HTTP 429 rate limit exceeded'))).toBe('transient');
    expect(classifyWarmError(new Error('HTTP 503 service unavailable'))).toBe('transient');
    expect(classifyWarmError(new Error('Request aborted due to timeout'))).toBe('transient');
  });

  it('treats non-transient schema or source errors as per-entry failures', () => {
    expect(classifyWarmError(new Error('Not enough commentary to synthesize'))).toBe('failed');
    expect(classifyWarmError(new Error('Unexpected token in JSON'))).toBe('failed');
  });

  it('covers every Tanach book exactly once with high-traffic books first', () => {
    expect(CORPUS_WARM_ORDER.slice(0, 4)).toEqual(['Genesis', 'Exodus', 'Psalms', 'Isaiah']);
    expect(new Set(CORPUS_WARM_ORDER).size).toBe(BOOKS.length);
    expect(CORPUS_WARM_ORDER.length).toBe(BOOKS.length);
  });
});
