/** A calendar day, in the numbers Sefaria's calendar API takes. */
export interface LocalDay {
  year: number;
  month: number;
  day: number;
}

/** The calendar day it is in a time zone. Falls back to UTC. */
export function localDay(now: Date, timeZone: string | undefined): LocalDay {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return { year: get('year'), month: get('month'), day: get('day') };
  } catch {
    return localDay(now, 'UTC');
  }
}

/** The visitor's time zone, which Cloudflare works out from their connection. */
export function visitorTimeZone(req: Request): string | undefined {
  return (req as Request & { cf?: { timezone?: string } }).cf?.timezone;
}
