/**
 * The modern essay for each parsha: Rabbi Jonathan Sacks's Covenant &
 * Conversation, from Sefaria.
 *
 * Its licence is CC BY-NC, which lets anyone show it, whole or in part, when the
 * author is credited and the use is not commercial. So the site shows it word
 * for word, says whose it is and under what licence, and never edits, shortens
 * or translates it. The licence is read from Sefaria with every fetch. If it is
 * ever something else, the essay is not shown and the reader gets a link. If
 * tanach.dev ever starts charging or carrying ads, this has to be looked at
 * again.
 */

import type { Essay } from '../lib/essay.ts';
import { splitFootnotes } from '../lib/footnotes.ts';
import type { Parsha } from '../lib/parshiyot.ts';

/** Licences that allow showing the whole text on a free site, with credit. */
const MAY_SHOW: ReadonlySet<string> = new Set(['CC-BY-NC', 'CC-BY', 'CC0', 'Public Domain']);
const SAVED_FOR_SECONDS = 30 * 24 * 3600;

interface SefariaVersion {
  license?: string;
  text?: unknown;
}

export function readEssay(parsha: Parsha, versions: SefariaVersion[] | undefined): Essay | null {
  const version = versions?.find((v) => MAY_SHOW.has(v.license ?? '') && Array.isArray(v.text));
  if (!version) return null;
  const notes: string[] = [];
  const plain = (html: string) =>
    html
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const paragraphs = (version.text as unknown[])
    .filter((p): p is string => typeof p === 'string' && plain(p) !== '')
    .map((p) => {
      const split = splitFootnotes(p);
      notes.push(...split.notes);
      return split.text.trim();
    });
  // The first line repeats the title, which is shown above the essay.
  if (plain(paragraphs[0] ?? '').toLowerCase() === parsha.essay.title.toLowerCase()) {
    paragraphs.shift();
  }
  if (paragraphs.length === 0) return null;
  return {
    parsha: parsha.section,
    title: parsha.essay.title,
    ref: parsha.essay.ref,
    licence: version.license ?? '',
    paragraphs,
    notes,
  };
}

/** The essay, saved for a month. Null when it may not be shown. */
export async function parshaEssay(
  cache: KVNamespace,
  parsha: Parsha,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<Essay | null> {
  const key = `essay:v1:${parsha.section}`;
  const saved = await cache.get(key);
  if (saved) {
    try {
      return JSON.parse(saved) as Essay;
    } catch {
      // A damaged copy is fetched again.
    }
  }
  const res = await fetch(
    `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(parsha.essay.ref)}?version=english`,
  );
  if (!res.ok) throw new Error(`Sefaria answered ${res.status}`);
  const essay = readEssay(parsha, ((await res.json()) as { versions?: SefariaVersion[] }).versions);
  if (essay) waitUntil(cache.put(key, JSON.stringify(essay), { expirationTtl: SAVED_FOR_SECONDS }));
  return essay;
}
