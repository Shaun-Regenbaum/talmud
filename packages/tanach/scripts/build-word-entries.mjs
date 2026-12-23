#!/usr/bin/env node
/** Add approved entries to the concordance after running build-words.mjs. */
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { entryBucket } from '../src/lib/wordLens.ts';

const kinds = ['rare-root', 'common-root', 'variant', 'name', 'unclear'];
const certainties = ['plain', 'likely', 'uncertain'];

function writeJson(file, data) {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(data));
  renameSync(temp, file);
}

function publicChecks(checks, key) {
  // Older exports list the individual readers. Only their count belongs in a bucket.
  const readers = Array.isArray(checks?.readers) ? checks.readers.length : checks?.readers;
  const strength = checks?.strength;
  if (
    !Number.isSafeInteger(readers) ||
    readers < 0 ||
    !Number.isSafeInteger(strength) ||
    strength < 0
  ) {
    throw new Error(`Invalid reader count or check strength for ${key}`);
  }
  return { readers, strength };
}

export function buildWordEntries(entriesFile, wordsDir) {
  // Read once. The outside runner can publish a newer export during this build.
  const snapshot = readFileSync(entriesFile);
  const entries = JSON.parse(snapshot);
  const indexFile = join(wordsDir, 'index.json');
  const index = JSON.parse(readFileSync(indexFile, 'utf8'));
  const buckets = new Map();
  const skipped = [];
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    throw new Error('Expected an object keyed by dictionary word.');
  }
  for (const row of Object.values(index)) {
    delete row.e;
    delete row.k;
    delete row.rel;
    delete row.u;
  }
  for (const [key, entry] of Object.entries(entries)) {
    if (!Object.hasOwn(index, key)) {
      skipped.push(key);
      continue;
    }
    const { meaning, kind, related, checks, ...detail } = entry;
    if (
      !meaning?.trim() ||
      !kinds.includes(kind) ||
      !certainties.includes(detail.certainty) ||
      !detail.summary?.trim() ||
      !Array.isArray(detail.sources) ||
      !detail.sources.length ||
      !detail.sources.every(({ ref, quote, says }) => ref?.trim() && quote?.trim() && says?.trim())
    ) {
      throw new Error(`Incomplete checked entry for ${key}`);
    }
    const row = index[key];
    row.e = meaning;
    row.k = kind;
    if (related) row.rel = related;
    if (detail.certainty === 'uncertain') row.u = 1;
    const bucket = entryBucket(key);
    if (!buckets.has(bucket)) buckets.set(bucket, {});
    buckets.get(bucket)[key] = { ...detail, checks: publicChecks(checks, key) };
  }

  const dir = join(wordsDir, 'entries');
  mkdirSync(dir, { recursive: true });
  for (const [bucket, details] of buckets) writeJson(join(dir, `${bucket}.json`), details);
  writeJson(indexFile, index);
  // A later export can withdraw a word, including the last word in a bucket.
  for (const file of readdirSync(dir)) {
    if (/^\d+\.json$/.test(file) && !buckets.has(file.slice(0, -5))) unlinkSync(join(dir, file));
  }
  const buildDir = join(wordsDir, 'build');
  mkdirSync(buildDir, { recursive: true });
  const result = {
    exportSha256: createHash('sha256').update(snapshot).digest('hex'),
    listed: Object.keys(entries).length - skipped.length,
    skipped,
  };
  writeJson(join(buildDir, 'entries.json'), result);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('usage: build-word-entries.mjs <entries.json>');
  const wordsDir = join(dirname(fileURLToPath(import.meta.url)), '../static/words');
  const { listed, skipped } = buildWordEntries(process.argv[2], wordsDir);
  console.log(`Added ${listed} checked entries. Skipped ${skipped.length} unlisted words.`);
}
