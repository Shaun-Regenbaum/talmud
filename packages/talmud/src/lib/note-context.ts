/**
 * Pure prompt-context helpers for Aggadata and Rishonim enrichments.
 *
 * Keeps the formatting logic deterministic and testable without KV or Hono:
 *   - `formatStorySages`: grounds `aggadata.background` on the sages actually
 *     present in the story's lines, using the repo's sage registry
 *     (`rabbi-places.json` + `rabbi-hierarchy.json`) instead of model memory.
 *   - `formatSectionContextForSegment`: gives `rishonim.synthesis` a one-line
 *     summary of the argument section the segment sits in.
 *   - `formatSegmentStudyAids`: pulls segment-anchored dafyomi study aids
 *     (Tosfos explanation, Insights, Background) already in the context pool.
 */

import type { ContextItem } from '@corpus/core/context/types';

export interface StorySageInstance {
  startSegIdx?: unknown;
  endSegIdx?: unknown;
  segIdx?: unknown;
  fields?: Record<string, unknown>;
}

export interface SageProfileLite {
  canonical: string;
  canonicalHe?: string | null;
  generation?: string | null;
  region?: 'israel' | 'bavel' | null;
  places?: string[];
  bio?: string | null;
}

export interface SageRelationshipsLite {
  teachers?: Array<{ name: string }>;
  students?: Array<{ name: string }>;
  family?: Array<{ name: string; relation: string }>;
}

export interface ArgumentSectionLite {
  startSegIdx?: unknown;
  endSegIdx?: unknown;
  fields?: Record<string, unknown>;
}

const cap = (s: string | undefined | null, max: number): string => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/**
 * Format grounded historical/biographical entries for the sages appearing in an
 * aggadic story's segment range (with a ±1 line margin). Deduplicates by sage
 * slug and caps at 6 sages so prompts stay compact.
 */
export function formatStorySages(
  rabbiInstances: readonly StorySageInstance[],
  range: { start: number; end: number } | null,
  resolve: (
    name: string,
    nameHe?: string | null,
  ) => { slug: string; entry: SageProfileLite } | null,
  lookupRel: (slug: string, displayName?: string) => { data: SageRelationshipsLite } | null,
): string {
  const matched: Array<{ name: string; nameHe: string }> = [];
  for (const inst of rabbiInstances) {
    const segStart =
      typeof inst.startSegIdx === 'number'
        ? inst.startSegIdx
        : typeof inst.segIdx === 'number'
          ? inst.segIdx
          : null;
    const segEnd = typeof inst.endSegIdx === 'number' ? inst.endSegIdx : segStart;
    if (
      range &&
      segStart !== null &&
      segEnd !== null &&
      (segEnd < range.start - 1 || segStart > range.end + 1)
    ) {
      continue;
    }
    const f = inst.fields ?? {};
    const name = typeof f.name === 'string' ? f.name.trim() : '';
    const nameHe = typeof f.nameHe === 'string' ? f.nameHe.trim() : '';
    if (name || nameHe) matched.push({ name, nameHe });
  }

  const seen = new Set<string>();
  const lines: string[] = [];
  for (const { name, nameHe } of matched) {
    const res = resolve(name, nameHe || undefined);
    if (!res || seen.has(res.slug)) continue;
    seen.add(res.slug);
    const e = res.entry;
    const region =
      e.region === 'israel' ? 'Eretz Yisrael' : e.region === 'bavel' ? 'Babylonia (Bavel)' : null;
    const places = (e.places ?? []).filter(Boolean).slice(0, 3).join(', ');
    const meta = [e.generation, region, places && `places: ${places}`].filter(Boolean).join(' · ');

    const rel = lookupRel(res.slug, e.canonical)?.data;
    const relBits: string[] = [];
    const teachers = (rel?.teachers ?? [])
      .map((t) => t.name)
      .filter(Boolean)
      .slice(0, 3);
    const students = (rel?.students ?? [])
      .map((s) => s.name)
      .filter(Boolean)
      .slice(0, 3);
    const family = (rel?.family ?? [])
      .filter((fm) => fm.name && fm.relation)
      .slice(0, 2)
      .map((fm) => `${fm.relation}: ${fm.name}`);
    if (teachers.length) relBits.push(`teachers: ${teachers.join(', ')}`);
    if (students.length) relBits.push(`students: ${students.join(', ')}`);
    if (family.length) relBits.push(family.join(', '));

    const header = e.canonicalHe ? `${e.canonical} (${e.canonicalHe})` : e.canonical;
    const details = [meta, relBits.join('; '), e.bio ? cap(e.bio, 180) : ''].filter(Boolean);
    lines.push(`- ${header}${details.length ? ` — ${details.join('. ')}` : ''}`);
    if (lines.length >= 6) break;
  }

  return lines.length ? lines.join('\n') : '(no sage registry entries matched these lines)';
}

/**
 * One-line summary of the argument section that contains `segIdx`, so
 * `rishonim.synthesis` knows where the segment sits in the sugya.
 */
export function formatSectionContextForSegment(
  sections: readonly ArgumentSectionLite[],
  segIdx: number | null,
): string {
  if (segIdx === null || !Number.isFinite(segIdx) || segIdx < 0) return '';
  for (const s of sections) {
    const start = typeof s.startSegIdx === 'number' ? s.startSegIdx : null;
    const end = typeof s.endSegIdx === 'number' ? s.endSegIdx : start;
    if (start === null || end === null || segIdx < start || segIdx > end) continue;
    const f = s.fields ?? {};
    const title = typeof f.title === 'string' ? f.title.trim() : '';
    const summary = typeof f.summary === 'string' ? cap(f.summary, 280) : '';
    if (!title && !summary) continue;
    return title && summary ? `Section "${title}": ${summary}` : title || summary;
  }
  return '';
}

/**
 * Pull segment-anchored study aids (for example, `dafyomi:tosfos`,
 * `dafyomi:insights`, or `dafyomi:background`) for a given set of 0-based
 * segment indices, capped tightly so prompts stay focused.
 */
export function formatSegmentStudyAids(
  items: readonly ContextItem[],
  segs: readonly number[],
  allowedSources: ReadonlySet<string>,
  opts: { perItemCap?: number; totalCap?: number } = {},
): string {
  if (!segs.length || !items.length) return '';
  const segSet = new Set(segs);
  const perItemCap = opts.perItemCap ?? 700;
  const totalCap = opts.totalCap ?? 2_200;

  const blocks: string[] = [];
  let used = 0;
  for (const it of items) {
    if (!allowedSources.has(it.source)) continue;
    if (!it.segs?.some((s) => segSet.has(s))) continue;
    const title = it.title?.en || it.title?.he || '';
    const body = it.body?.en || it.body?.he || '';
    if (!title && !body) continue;
    const head = `[${it.sourceLabel}${title ? `: ${cap(title, 90)}` : ''}]`;
    const block = body ? `${head}\n${cap(body, perItemCap)}` : head;
    if (used + block.length > totalCap && blocks.length > 0) break;
    blocks.push(block);
    used += block.length + 2;
  }
  return blocks.join('\n\n');
}
