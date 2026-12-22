import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// Both readers turn saved prose into the text on screen in one place each, and
// both of those call formatProse. This stops a second, competing way creeping
// in: a component with its own rewrite, or a server route that rewrites text
// after it has been drawn.

const packages = fileURLToPath(new URL('../../', import.meta.url));
const FORMATTERS = ['talmud/src/client/prose.ts', 'tanach/src/lib/prose.ts'];

function sources(dir: string): string[] {
  return readdirSync(join(packages, dir), { recursive: true })
    .filter((f): f is string => typeof f === 'string' && /\.tsx?$/.test(f))
    .map((f) => relative(packages, join(packages, dir, f)));
}

it('only the two reader files format prose', () => {
  const steps =
    /\b(?:formatProse|hebrewFirst|dictionaryHebrew|dropEchoes|dropStrayParens|hebrewInsideQuotes|dropRepeatedGlosses)\s*\(/;
  const users = ['talmud/src', 'tanach/src', 'ui/src']
    .flatMap(sources)
    .filter((f) => steps.test(readFileSync(join(packages, f), 'utf8')));
  expect(users.sort()).toEqual(FORMATTERS);
});
