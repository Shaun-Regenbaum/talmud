/** Demo-only review exclusion, 2026-12-03. Berakhot 28b:8–9 identifies
 * Rabban Yochanan ben Zakkai, not Hanina ben Dosa before executioners.
 * Keep the valid same-motif citation; omit only the known-wrong generated prose.
 * Source: https://www.sefaria.org/Berakhot.28b.8-9. Upstream cache is untouched. */
export function reviewDemoResult(
  id: string,
  result: Record<string, unknown>,
): Record<string, unknown> {
  const deps = result.deps_resolved as Record<string, unknown> | undefined;
  if (deps?.['aggadata.parallels']) {
    const reviewed = reviewDemoResult('aggadata.parallels', { parsed: deps['aggadata.parallels'] });
    result = { ...result, deps_resolved: { ...deps, 'aggadata.parallels': reviewed.parsed } };
  }
  if (id !== 'aggadata.parallels') return result;
  const parsed = result.parsed as { prose?: unknown; parallels?: unknown } | undefined;
  if (
    typeof parsed?.prose !== 'string' ||
    !parsed.prose.includes('executioners') ||
    !parsed.prose.includes('חנינא בן דוסא')
  )
    return result;
  const clean = { ...parsed, prose: '' };
  return { ...result, parsed: clean, content: JSON.stringify(clean) };
}
