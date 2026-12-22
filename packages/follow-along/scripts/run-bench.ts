/**
 * Run Follow-Along alignment benchmarks on cached Sofer.AI transcripts (or a custom
 * plain-text + transcript pair) and compare matchers (jev, gemini-flash-lite, frontier)
 * and real-time 1x replay.
 *
 * Usage:
 *   Export TYPESAFE_API_KEY, GEMINI_API_KEY, and/or OPENROUTER_API_KEY, then run:
 *   bun scripts/run-bench.ts --slug pirkei-avot-1-6-7 --matchers jev,frontier --max-clauses 40
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { LLMModelId } from '@corpus/core/llm/llm';
import { DEFAULT_GEMINI_FAST_MODEL, matchClauseWithGemini } from '../src/align/gemini-matcher.ts';
import { matchClauseWithJev } from '../src/align/jev-matcher.ts';
import { type AsyncPipelineEnv, runAsyncAlignment } from '../src/align/pipeline.ts';
import { replayTranscriptRealtime } from '../src/align/realtime.ts';
import { findBenchmarkShiur } from '../src/bench/corpus.ts';
import { compareTracks, scoreTrack } from '../src/bench/metrics.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { discoverSefariaSources } from '../src/loaders/sefaria-search.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import type { MatcherBackend, TimedTranscript, TrackOutput } from '../src/types.ts';

function resolveDataDir(): string {
  if (process.env.FOLLOW_ALONG_DATA_DIR) return process.env.FOLLOW_ALONG_DATA_DIR;
  const userData = '/Users/shaunie/data';
  if (existsSync(userData)) return path.join(userData, 'follow-along');
  return path.join(os.homedir(), 'data', 'follow-along');
}

function argValue(flag: string, fallback?: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

async function main() {
  const slug = argValue('--slug', 'pirkei-avot-1-6-7')!;
  const matcherList = (argValue('--matchers', 'jev,gemini-flash-lite') ?? 'jev')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean) as MatcherBackend[];
  const maxClauses = Number(argValue('--max-clauses', '30'));
  const geminiModel = argValue('--gemini-model', DEFAULT_GEMINI_FAST_MODEL)!;
  const frontierModel = argValue(
    '--frontier-model',
    'openrouter/deepseek/deepseek-v4.1-flash-1017',
  ) as LLMModelId;
  const runRealtime = process.argv.includes('--realtime');
  const discover = process.argv.includes('--discover');
  const includeRashi = !process.argv.includes('--no-rashi');

  const shiur = findBenchmarkShiur(slug);
  if (!shiur) {
    console.error(`Unknown benchmark slug: ${slug}`);
    process.exit(1);
    return;
  }

  const dataDir = resolveDataDir();
  const transcriptFile = path.join(dataDir, 'sofer', `${slug}.json`);
  if (!existsSync(transcriptFile)) {
    console.error(
      `Missing cached transcript at ${transcriptFile}. Run scripts/fetch-sofer.ts first.`,
    );
    process.exit(1);
  }

  const saved = JSON.parse(await readFile(transcriptFile, 'utf8')) as {
    transcript: TimedTranscript;
  };

  const env: AsyncPipelineEnv = {
    TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    AI_GATEWAY_ID: process.env.AI_GATEWAY_ID,
    AI_GATEWAY_DISABLE: process.env.AI_GATEWAY_DISABLE,
  };

  const useSearch = discover || shiur.knownRefs.length === 0;
  const docs = useSearch
    ? (await discoverSefariaSources(saved.transcript.text, { maxDocs: 4, includeRashi })).documents
    : await loadSefariaRefs(shiur.knownRefs, {
        includeRashi: includeRashi && Boolean(shiur.includeRashi),
      });

  if (docs.length === 0) {
    console.error('Failed to load any Sefaria documents for benchmark.');
    process.exit(1);
  }

  const index = buildSourceIndex(docs);
  console.log(
    `Shiur: ${shiur.title}\nSources: ${docs.map((d) => `${d.title} (${d.segments.length} segs)`).join(', ')}\nIndexed: ${index.segments.length} segments, ${index.phraseById.size} phrases, ${index.biasTerms.length} ASR bias terms\n`,
  );

  const outDir = path.join(dataDir, 'bench', slug);
  await mkdir(outDir, { recursive: true });

  const results = new Map<string, TrackOutput>();

  for (const matcher of matcherList) {
    console.log(`--- Running async [${matcher}] (maxClauses=${maxClauses}) ---`);
    const output = await runAsyncAlignment(env, {
      documents: docs,
      transcript: saved.transcript,
      audioUrl: shiur.audioUrl,
      matcher,
      geminiModel,
      frontierModel,
      geminiMode: 'per-clause',
      maxClauses,
    });
    results.set(matcher, output);
    const metrics = scoreTrack(output, index);
    await writeFile(
      path.join(outDir, `async-${matcher}.json`),
      JSON.stringify({ output, metrics }, null, 2),
    );
    console.log(JSON.stringify(metrics, null, 2));
    console.log('Sample clauses:');
    for (const c of output.clauses.slice(0, 8)) {
      console.log(
        `  [${c.id}] (${c.audioStart.toFixed(1)}s) ${c.kind}/${c.action} -> ${c.match?.ref ?? 'NONE'} :: "${(c.match?.quote ?? '').slice(0, 48)}" | speech="${c.raw.slice(0, 65)}"`,
      );
    }
    console.log('');
  }

  if (results.size >= 2) {
    const entries = [...results.entries()];
    const [refName, refOut] = entries[entries.length - 1];
    for (const [candName, candOut] of entries.slice(0, -1)) {
      const agree = compareTracks(candOut.clauses, refOut.clauses, index);
      console.log(`Agreement (${candName} vs ${refName}):`, JSON.stringify(agree));
    }
  }

  if (runRealtime) {
    console.log('\n--- Running realtime replay [jev] (first 150 words) ---');
    const rt = await replayTranscriptRealtime(
      saved.transcript,
      index,
      (idx, st, cl) => matchClauseWithJev(env, idx, st, cl),
      { matcherKind: 'jev', audioUrl: shiur.audioUrl, maxWordsToReplay: 150 },
    );
    const metrics = scoreTrack(rt.output, index);
    await writeFile(
      path.join(outDir, 'realtime-jev.json'),
      JSON.stringify({ output: rt.output, metrics }, null, 2),
    );
    console.log(JSON.stringify(metrics, null, 2));
  }

  // Keep reference to matchClauseWithGemini to support live Gemini replay when requested.
  void matchClauseWithGemini;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
