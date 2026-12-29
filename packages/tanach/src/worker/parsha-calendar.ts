import { localDay } from '@corpus/core/sefaria/local-day';
import { isBook } from '../lib/books.ts';
import {
  type Haftarah,
  type HaftarahCustom,
  parseParshaRef,
  type WeeklyParsha,
} from '../lib/parsha.ts';

interface CalendarItem {
  title?: { en?: string };
  displayValue?: { en?: string; he?: string };
  ref?: string;
  /** The calendar hands us the week's aliyot for free — seven refs plus
   *  maftir, which re-reads the tail of the seventh. */
  extraDetails?: { aliyot?: unknown };
}

/** The aliyah refs as strings, POSITIONS PRESERVED — a bad entry becomes an
 *  empty string rather than being spliced out, because position is what makes
 *  the fourth ref the fourth aliyah (and the eighth entry maftir). Anything
 *  unparseable is dropped later, per band, when the map is built. A cache
 *  entry written before aliyot were captured simply has none, which costs the
 *  map its aliyah rail until that day's entry is replaced. */
function normalizeAliyot(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).map((ref) => (typeof ref === 'string' ? ref : ''));
}

/** The haftarah in one community's calendar: its passages, in order. */
function haftarahRefs(items: CalendarItem[] | undefined): string[] {
  return (items ?? [])
    .filter((item) => item?.title?.en?.startsWith('Haftarah') && item.ref)
    .map((item) => item.ref as string)
    .filter((ref) => {
      const range = parseParshaRef(ref);
      return !!range && isBook(range.book);
    });
}

/** Both customs, joined into one entry when they read the same passages. */
export function haftarotOf(ashkenazi: string[], sephardi: string[]): Haftarah[] {
  if (ashkenazi.length && ashkenazi.join() === sephardi.join()) {
    return [{ custom: null, refs: ashkenazi }];
  }
  return (
    [
      { custom: 'ashkenazi', refs: ashkenazi },
      { custom: 'sephardi', refs: sephardi },
    ] as const
  ).filter(({ refs }) => refs.length > 0);
}

function normalizeHaftarot(value: unknown): Haftarah[] {
  if (!Array.isArray(value)) return [];
  return (value as Partial<Haftarah>[])
    .filter((h) => h && Array.isArray(h.refs) && h.refs.every((r) => typeof r === 'string'))
    .map((h) => ({
      custom: h.custom === 'ashkenazi' || h.custom === 'sephardi' ? h.custom : null,
      refs: h.refs as string[],
    }));
}

async function calendarFor(
  day: { year: number; month: number; day: number },
  israel: boolean,
  custom?: HaftarahCustom,
): Promise<{ calendar_items?: CalendarItem[] }> {
  const response = await fetch(
    `https://www.sefaria.org/api/calendars?diaspora=${israel ? 0 : 1}&year=${day.year}&month=${day.month}&day=${day.day}${custom ? `&custom=${custom}` : ''}`,
  );
  if (!response.ok) throw new Error(`Calendar fetch failed: HTTP ${response.status}`);
  return (await response.json()) as { calendar_items?: CalendarItem[] };
}

function normalizeParsha(value: unknown): WeeklyParsha | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<WeeklyParsha>;
  if (typeof raw.ref !== 'string') return null;
  const range = parseParshaRef(raw.ref);
  if (!range || !isBook(range.book)) return null;
  return {
    name: String(raw.name ?? 'Parsha'),
    heName: String(raw.heName ?? ''),
    ref: raw.ref,
    ...range,
    chapter: range.startChapter,
    aliyot: normalizeAliyot(raw.aliyot),
    haftarot: normalizeHaftarot(raw.haftarot),
  };
}

/** Who is asking for the weekly portion, and when. */
export interface ParshaAsk {
  /** Israel and the Diaspora occasionally read different portions. */
  israel: boolean;
  /** Whose calendar day counts as today. Unknown means UTC. */
  timeZone: string | undefined;
  now?: Date;
  waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * The weekly portion on the asker's own calendar day. A new week starts on
 * Sunday. The day is part of the saved key, so the portion changes at the
 * asker's midnight and never waits for an old answer to expire. Without a day,
 * Sefaria would answer for its own (Canadian) one.
 */
export async function currentParsha(
  cache: KVNamespace,
  { israel, timeZone, now = new Date(), waitUntil }: ParshaAsk,
): Promise<WeeklyParsha | null> {
  const { year, month, day } = localDay(now, timeZone);
  // day2: the entry gained the haftarah.
  const cacheKey = `parsha:day2:${israel ? 'il' : 'gola'}:${year}-${month}-${day}`;
  const cached = await cache.get(cacheKey);
  if (cached) {
    try {
      const parsed = normalizeParsha(JSON.parse(cached));
      if (parsed) return parsed;
    } catch {
      // A malformed calendar cache is a miss; the live calendar repairs it.
    }
  }

  // Sefaria answers with the Ashkenazi haftarah unless asked for another. The
  // second calendar is only for the Sephardi one, so losing it loses only that.
  const date = { year, month, day };
  const [calendar, sephardi] = await Promise.all([
    calendarFor(date, israel),
    calendarFor(date, israel, 'sephardi').catch(() => null),
  ]);
  const item = (calendar.calendar_items ?? []).find(
    (candidate) => candidate?.title?.en === 'Parashat Hashavua',
  );
  const range = item?.ref ? parseParshaRef(item.ref) : null;
  if (!item?.ref || !range || !isBook(range.book)) return null;

  const payload: WeeklyParsha = {
    name: item.displayValue?.en ?? item.title?.en ?? 'Parsha',
    heName: item.displayValue?.he ?? '',
    ref: item.ref,
    ...range,
    chapter: range.startChapter,
    aliyot: normalizeAliyot(item.extraDetails?.aliyot),
    haftarot: haftarotOf(
      haftarahRefs(calendar.calendar_items),
      haftarahRefs(sephardi?.calendar_items),
    ),
  };
  const write = cache.put(cacheKey, JSON.stringify(payload), { expirationTtl: 2 * 24 * 3600 });
  if (waitUntil) waitUntil(write);
  else await write;
  return payload;
}
