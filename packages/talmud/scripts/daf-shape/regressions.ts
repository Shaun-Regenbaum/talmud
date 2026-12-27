export interface LayoutCounts {
  tractate: string;
  page: string;
  before: number;
  overlaps: number;
  openings: number;
}

// Compare the same page in the same browser. A fix elsewhere cannot cancel a failure.
export function regressions(baseline: LayoutCounts[], results: LayoutCounts[]) {
  const problems = [];
  function index(rows: LayoutCounts[]) {
    const pages = new Map<string, LayoutCounts>();
    for (const row of rows) {
      const key = `${row.tractate} ${row.page}`;
      if (
        !row.tractate ||
        !row.page ||
        ![row.before, row.overlaps, row.openings].every((n) => Number.isInteger(n) && n >= 0)
      )
        throw new Error(`Invalid layout report for ${key}`);
      if (pages.has(key)) throw new Error(`Duplicate page: ${key}`);
      pages.set(key, row);
    }
    if (!pages.size) throw new Error('No printed pages checked');
    return pages;
  }
  const previous = index(baseline);
  const current = index(results);
  for (const key of previous.keys()) {
    if (!current.has(key)) problems.push(`${key}: missing printed page`);
  }
  for (const [key, row] of current) {
    const old = previous.get(key);
    if (row.openings > 1 || (old?.openings === 1 && !row.openings))
      problems.push(`${key}: ${row.openings} opening boxes`);
    for (const field of ['before', 'overlaps'] as const) {
      const limit = old?.[field] ?? 0;
      if (row[field] > limit)
        problems.push(
          `${key}: ${field === 'before' ? 'first drawing' : 'after squeezing'} overlaps ${limit} → ${row[field]}`,
        );
    }
  }
  return problems;
}
