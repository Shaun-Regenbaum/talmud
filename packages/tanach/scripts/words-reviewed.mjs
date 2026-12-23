/** Verse-specific decisions, checked against both complete word lists before use. */
import reviewed from './words-reviewed.json' with { type: 'json' };

export function reviewedPlacements(ref, source, reader, strict = true) {
  const row = reviewed[ref];
  if (!row) return new Map();
  if (
    row.source !== source.map((w) => w.cons).join(' ') ||
    row.text !== reader.map((w) => w.letters).join(' ')
  ) {
    if (!strict) return new Map();
    throw new Error(`Reviewed placement text changed: ${ref}`);
  }
  for (const p of row.placements) {
    if (
      source[p.source]?.cons !== p.letters ||
      source[p.source]?.key !== p.key ||
      p.w.some((letters, offset) => reader[p.p + offset]?.letters !== letters)
    ) {
      throw new Error(`Invalid reviewed placement: ${ref} source word ${p.source}`);
    }
  }
  return new Map(row.placements.map((p) => [p.source, p]));
}
