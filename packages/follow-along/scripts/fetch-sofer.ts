/**
 * Download the 20 Sofer.AI benchmark transcripts into ~/data/follow-along/sofer/
 * (kept outside git and worktrees).
 *
 * Usage:
 *   Export SOFER_API_KEY from Vault (reactions/dev/sofer-api-key), then run:
 *   bun scripts/fetch-sofer.ts
 */

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BENCHMARK_CORPUS } from '../src/bench/corpus.ts';
import { fetchSoferTranscription } from '../src/loaders/sofer.ts';

function resolveDataDir(): string {
  if (process.env.FOLLOW_ALONG_DATA_DIR) return process.env.FOLLOW_ALONG_DATA_DIR;
  const userData = '/Users/shaunie/data';
  if (existsSync(userData)) return path.join(userData, 'follow-along');
  return path.join(os.homedir(), 'data', 'follow-along');
}

async function main() {
  const apiKey = process.env.SOFER_API_KEY;
  if (!apiKey) {
    console.error('Set SOFER_API_KEY (e.g. from vault get reactions/dev/sofer-api-key).');
    process.exit(1);
  }

  const outDir = path.join(resolveDataDir(), 'sofer');
  await mkdir(outDir, { recursive: true });

  const targets = BENCHMARK_CORPUS.filter((s) => Boolean(s.soferId));
  const summary: Array<{
    slug: string;
    bucket: string;
    words: number;
    durationSec: number;
    cached: boolean;
  }> = [];

  for (const item of targets) {
    const outPath = path.join(outDir, `${item.slug}.json`);
    const force = process.argv.includes('--force');
    if (!force && existsSync(outPath)) {
      summary.push({
        slug: item.slug,
        bucket: item.bucket,
        words: -1,
        durationSec: -1,
        cached: true,
      });
      continue;
    }

    const { raw, transcript } = await fetchSoferTranscription(item.soferId!, apiKey);
    await writeFile(
      outPath,
      JSON.stringify(
        {
          slug: item.slug,
          title: item.title,
          bucket: item.bucket,
          soferId: item.soferId,
          audioUrl: item.audioUrl,
          knownRefs: item.knownRefs,
          transcript,
          raw,
        },
        null,
        2,
      ),
    );
    const dur = Math.round(transcript.duration ?? 0);
    summary.push({
      slug: item.slug,
      bucket: item.bucket,
      words: transcript.words.length,
      durationSec: dur,
      cached: false,
    });
    console.log(
      `[fetched] ${item.slug} (${item.bucket}): ${transcript.words.length} words, ${Math.floor(dur / 60)}m${String(dur % 60).padStart(2, '0')}s`,
    );
  }

  const manifestPath = path.join(outDir, 'index.json');
  await writeFile(
    manifestPath,
    JSON.stringify({ fetchedAt: new Date().toISOString(), items: summary }, null, 2),
  );
  console.log(`\nSaved ${targets.length} transcripts to ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
