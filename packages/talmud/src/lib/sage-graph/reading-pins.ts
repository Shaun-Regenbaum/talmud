import { pageHref } from '../routes';

/**
 * The exact graph and source-store revisions a page read. Every card and link opened from that page
 * sends them back, so it reads the same data even after a new release. `none` means the page read no
 * revision of that store; the server then skips the store instead of reading its newest revision.
 */
export interface ReadingPins {
  revision: string;
  bavliRevision: string;
  otherRevision: string;
}
export const NO_STORE_REVISION = 'none';

export function readingPins(
  revision: string | undefined,
  sourceRevisions: Record<'bavli' | 'other', string | null> | undefined,
): ReadingPins | undefined {
  if (!revision || !sourceRevisions) return undefined;
  return {
    revision,
    bavliRevision: sourceRevisions.bavli ?? NO_STORE_REVISION,
    otherRevision: sourceRevisions.other ?? NO_STORE_REVISION,
  };
}

/**
 * Pins for a link to a card that only reads the graph, such as a `local:` person: the graph revision
 * the link came from, and no store revision, so the card never reads the newest store.
 */
export function graphPins(revision: string | undefined): ReadingPins | undefined {
  return revision
    ? { revision, bavliRevision: NO_STORE_REVISION, otherRevision: NO_STORE_REVISION }
    : undefined;
}

export function pinQuery(pins: ReadingPins | undefined): string {
  if (!pins) return '';
  return new URLSearchParams({
    revision: pins.revision,
    bavliRevision: pins.bavliRevision,
    otherRevision: pins.otherRevision,
  }).toString();
}

/** A person card's address: /source-person/<id>, with the pins in the query. */
export function sourcePersonHref(id: string, pins?: ReadingPins): string {
  const query = pinQuery(pins);
  return `${pageHref('source-person', id)}${query ? `?${query}` : ''}`;
}

export interface SourcePersonTarget {
  id: string;
  pins?: ReadingPins;
  malformed?: true;
}

/**
 * Reads a person card's address back from its id (the decoded part of the path after
 * /source-person/) and its query (`?revision=..`, or '' for none). A link with no query is unpinned. A
 * link with some pins but not all three, or an empty one, is malformed: the card shows an error and
 * reads nothing, rather than read the newest revisions in place of the ones it was given.
 */
export function parseSourcePerson(id: string, query: string): SourcePersonTarget {
  if (!query) return { id };
  const params = new URLSearchParams(query);
  const names = ['revision', 'bavliRevision', 'otherRevision'] as const;
  const [revision, bavliRevision, otherRevision] = names.map((name) => params.get(name));
  if (
    !id ||
    !revision ||
    !bavliRevision ||
    !otherRevision ||
    [...params.keys()].some((key) => !(names as readonly string[]).includes(key)) ||
    names.some((name) => params.getAll(name).length !== 1)
  )
    return { id, malformed: true };
  return { id, pins: { revision, bavliRevision, otherRevision } };
}

/** parseSourcePerson for a whole link, as sourcePersonHref writes it. */
export function parseSourcePersonHref(href: string): SourcePersonTarget {
  const raw = href.replace(/^\/source-person\//, '');
  const at = raw.indexOf('?');
  const [encoded, query] = at < 0 ? [raw, ''] : [raw.slice(0, at), raw.slice(at)];
  try {
    return parseSourcePerson(decodeURIComponent(encoded), query);
  } catch {
    return { id: '', malformed: true };
  }
}
