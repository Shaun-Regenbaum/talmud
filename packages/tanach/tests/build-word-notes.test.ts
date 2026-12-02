import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BookNotes } from '../src/lib/wordLens';

// Use the shipped Genesis notes and their citations, without inventing note content.
const original = readFileSync(
  new URL('../static/words/notes/Genesis.json', import.meta.url),
  'utf8',
);
const book: BookNotes = JSON.parse(original);
const chapter = 1;
const notes = Object.entries(book.notes)
  .filter(([key]) => key.startsWith(`${chapter}:`))
  .flatMap(([key, entries]) =>
    entries.map((note) => ({ ...note, verse: Number(key.split(':')[1]) })),
  );
// These deliberately incomplete audit inputs contain only addresses from the saved notes.
const addresses = notes.map(({ verse, letters }) => ({ verse, letters }));

describe('build word notes', () => {
  let root: string;
  let target: string;
  let script: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'word-notes-'));
    for (const dir of ['scripts', 'static/words/notes', 'out', 'audit']) {
      mkdirSync(join(root, dir), { recursive: true });
    }
    script = join(root, 'scripts/build-word-notes.mjs');
    copyFileSync(new URL('../scripts/build-word-notes.mjs', import.meta.url), script);
    target = join(root, 'static/words/notes/Genesis.json');
    writeFileSync(target, original);
    writeFileSync(
      join(root, 'out/Genesis_1.verified.json'),
      JSON.stringify({ book: book.book, chapter, notes }),
    );
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function run() {
    return spawnSync(process.execPath, [script, root], { encoding: 'utf8', timeout: 10_000 });
  }

  it('fails on empty verdicts and leaves existing notes byte-for-byte unchanged', () => {
    expect(notes.length).toBeGreaterThan(0);
    writeFileSync(join(root, 'audit/Genesis_1.json'), JSON.stringify({ verdicts: [] }));

    const result = run();

    expect(readFileSync(target, 'utf8')).toBe(original);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Incomplete audit for Genesis 1');
    expect(result.stderr).toContain(`expected ${notes.length} verdicts, got 0`);
  });

  it.each([
    ['missing verdicts', undefined],
    ['null verdicts', null],
    ['non-array verdicts', {}],
    ['too few verdicts', addresses.slice(0, -1)],
    ['extra verdicts', [...addresses, addresses[0]]],
  ])('fails on %s without rewriting the existing book', (_name, verdicts) => {
    writeFileSync(join(root, 'audit/Genesis_1.json'), JSON.stringify({ verdicts }));

    const result = run();

    expect(readFileSync(target, 'utf8')).toBe(original);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Incomplete audit for Genesis 1');
    expect(result.stderr).toContain('audit/Genesis_1.json');
    expect(result.stderr).toContain(`expected ${notes.length} verdicts`);
  });

  it.each([
    ['a missing verdict entry', addresses.map((v, i) => (i === addresses.length - 1 ? null : v))],
    ['reordered verdicts', [...addresses].reverse()],
    [
      'a mismatched verse',
      addresses.map((v, i) => (i === 0 ? { ...v, verse: addresses[1].verse } : v)),
    ],
    [
      'mismatched letters',
      addresses.map((v, i) => (i === 0 ? { ...v, letters: addresses[1].letters } : v)),
    ],
  ])('fails on %s before replacing the chapter', (_name, verdicts) => {
    writeFileSync(join(root, 'audit/Genesis_1.json'), JSON.stringify({ verdicts }));

    const result = run();

    expect(readFileSync(target, 'utf8')).toBe(original);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Incomplete audit for Genesis 1');
    expect(result.stderr).toContain('audit/Genesis_1.json');
    expect(result.stderr).toContain('must match verse');
  });

  it('requires decisions as well as matching note addresses', () => {
    writeFileSync(join(root, 'audit/Genesis_1.json'), JSON.stringify({ verdicts: addresses }));

    const result = run();

    expect(readFileSync(target, 'utf8')).toBe(original);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Incomplete audit for Genesis 1');
    expect(result.stderr).toContain('must include about_word, supports, and a numeric strength');
  });

  it('skips a chapter with no audit file', () => {
    const result = run();

    expect(result.status).toBe(0);
    expect(readFileSync(target, 'utf8')).toBe(original);
  });

  it('replaces an audited empty chapter while keeping the other chapters', () => {
    writeFileSync(
      join(root, 'out/Genesis_1.verified.json'),
      JSON.stringify({ book: book.book, chapter, notes: [] }),
    );
    writeFileSync(join(root, 'audit/Genesis_1.json'), JSON.stringify({ verdicts: [] }));

    const result = run();
    const expected = Object.fromEntries(
      Object.entries(book.notes).filter(([key]) => !key.startsWith(`${chapter}:`)),
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual({ book: book.book, notes: expected });
  });
});
