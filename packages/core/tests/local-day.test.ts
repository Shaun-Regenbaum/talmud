import { describe, expect, it } from 'vitest';
import { localDay } from '../src/sefaria/local-day';

describe('localDay', () => {
  it('uses the visitor timezone', () => {
    const t = new Date('2026-11-05T23:30:00Z');
    expect(localDay(t, 'UTC')).toEqual({ year: 2026, month: 11, day: 5 });
    expect(localDay(t, 'Asia/Jerusalem')).toEqual({ year: 2026, month: 11, day: 6 });
  });
  it('falls back to UTC on a bad zone', () => {
    expect(localDay(new Date('2026-11-05T12:00:00Z'), 'Nope/Zone').day).toBe(5);
  });
});
