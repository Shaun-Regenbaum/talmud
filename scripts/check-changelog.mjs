// Fails when a change to the app has no changelog entry.
//
//   node scripts/check-changelog.mjs <base-ref> [<head-ref>]
//
// Compares <head-ref> (default HEAD) with <base-ref>. If any file that ships to
// readers changed, the changelog file must have changed too. Used twice:
//   - on every pull request, against the branch it merges into, and
//   - before the Production job promotes anything, against master, so the
//     whole release (all the pull requests since master) is covered.
import { execFileSync } from 'node:child_process';

const CHANGELOG = 'packages/talmud/src/lib/changelog.ts';

// Paths whose change reaches readers or API callers.
const SHIPPED = [
  /^packages\/[^/]+\/src\//,
  /^packages\/[^/]+\/wrangler[^/]*\.toml$/,
  /^packages\/[^/]+\/migrations[^/]*\//,
  /^packages\/[^/]+\/static\//,
  /^packages\/[^/]+\/public\//,
];
// Inside those paths, files that never reach a reader.
const NOT_SHIPPED = [/\.test\.[cm]?[jt]sx?$/, /\/__tests__\//, /\.md$/];

export function needsEntry(files) {
  const shipped = files.filter(
    (f) => f !== CHANGELOG && SHIPPED.some((r) => r.test(f)) && !NOT_SHIPPED.some((r) => r.test(f)),
  );
  return { shipped, changelogTouched: files.includes(CHANGELOG) };
}

function main() {
  const [base, head = 'HEAD'] = process.argv.slice(2);
  if (!base) {
    console.error('usage: check-changelog.mjs <base-ref> [<head-ref>]');
    process.exit(2);
  }
  const out = execFileSync('git', ['diff', '--name-only', `${base}...${head}`], {
    encoding: 'utf8',
  });
  const { shipped, changelogTouched } = needsEntry(out.split('\n').filter(Boolean));
  if (shipped.length === 0) {
    console.log('No shipped files changed, so no changelog entry is needed.');
    return;
  }
  if (changelogTouched) {
    console.log(`Changelog updated for ${shipped.length} shipped file(s).`);
    return;
  }
  console.error(
    `This change touches ${shipped.length} file(s) that reach readers, but ${CHANGELOG} was not changed.`,
  );
  console.error(
    'Add an entry at the top of CHANGELOG in that file, in plain words, then push again.',
  );
  for (const f of shipped.slice(0, 10)) console.error(`  ${f}`);
  if (shipped.length > 10) console.error(`  ...and ${shipped.length - 10} more`);
  process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
