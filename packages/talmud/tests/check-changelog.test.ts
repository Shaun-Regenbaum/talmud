import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script, no types
import { needsEntry } from '../../../scripts/check-changelog.mjs';

const CL = 'packages/ui/src/changelog.ts';

describe('check-changelog', () => {
  it('asks for an entry when app code changed', () => {
    const r = needsEntry(['packages/talmud/src/client/App.tsx']);
    expect(r.shipped).toHaveLength(1);
    expect(r.changelogTouched).toBe(false);
  });
  it('is satisfied when the changelog changed too', () => {
    expect(needsEntry(['packages/talmud/src/client/App.tsx', CL]).changelogTouched).toBe(true);
  });
  it('requires the shared history for Tanach changes too', () => {
    expect(needsEntry(['packages/tanach/src/client/App.tsx', CL]).changelogTouched).toBe(true);
    expect(
      needsEntry(['packages/tanach/src/client/App.tsx', 'packages/talmud/src/lib/changelog.ts'])
        .changelogTouched,
    ).toBe(false);
  });
  it('ignores tests, docs, CI and research', () => {
    const r = needsEntry([
      'packages/talmud/tests/a.test.ts',
      'packages/talmud/src/lib/a.test.ts',
      'docs/framework.md',
      '.github/workflows/release.yml',
      'research/sage-network/x.py',
      'scripts/check-changelog.mjs',
    ]);
    expect(r.shipped).toHaveLength(0);
  });
  it('does not count the changelog itself as a shipped change', () => {
    expect(needsEntry([CL]).shipped).toHaveLength(0);
  });
  it('covers wrangler config and migrations', () => {
    expect(needsEntry(['packages/talmud/wrangler.toml']).shipped).toHaveLength(1);
    expect(needsEntry(['packages/talmud/migrations/0001.sql']).shipped).toHaveLength(1);
  });
});
