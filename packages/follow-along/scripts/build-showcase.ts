/**
 * Build a multi-recording, multi-matcher Follow-Along showcase bundle and render
 * it into a single interactive HTML page (table catalog -> full demo.talmud.dev-style player).
 *
 * Writes the bundle JSON and rendered HTML to ~/data/follow-along/demo/ (outside git).
 *
 * Usage:
 *   Export TYPESAFE_API_KEY, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID,
 *   OPENROUTER_API_KEY, AI_GATEWAY_ID, then run:
 *   bun scripts/build-showcase.ts
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { LLMModelId } from '@corpus/core/llm/llm';
import { type AsyncPipelineEnv, runAsyncAlignment } from '../src/align/pipeline.ts';
import { findBenchmarkShiur } from '../src/bench/corpus.ts';
import { compareTracks, scoreTrack } from '../src/bench/metrics.ts';
import {
  renderDemoHtml,
  type ShowcaseBundle,
  type ShowcaseItem,
  type ShowcaseTrackEntry,
} from '../src/demo/render-html.ts';
import { loadSefariaRefs } from '../src/loaders/sefaria.ts';
import { discoverSefariaSources } from '../src/loaders/sefaria-search.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import type { MatcherBackend, SourceDocument, TimedTranscript } from '../src/types.ts';

function resolveDataDir(): string {
  if (process.env.FOLLOW_ALONG_DATA_DIR) return process.env.FOLLOW_ALONG_DATA_DIR;
  const userData = '/Users/shaunie/data';
  if (existsSync(userData)) return path.join(userData, 'follow-along');
  return path.join(os.homedir(), 'data', 'follow-along');
}

interface ShowcaseSpec {
  slug: string;
  maxClauses: number;
  matchers: MatcherBackend[];
  discover?: boolean;
  smartNotesOnFrontier?: boolean;
}

const SHOWCASE_SPECS: ShowcaseSpec[] = [
  // Gemara Dafim (including two speakers on Kiddushin 11!)
  {
    slug: 'kiddushin-11-levin',
    maxClauses: 60,
    matchers: ['frontier', 'jev', 'clef-2'],
    smartNotesOnFrontier: true,
  },
  {
    slug: 'kiddushin-11-wolf',
    maxClauses: 50,
    matchers: ['frontier', 'jev', 'clef-2'],
    smartNotesOnFrontier: true,
  },
  {
    slug: 'kiddushin-4b-lebowitz',
    maxClauses: 60,
    matchers: ['frontier', 'jev', 'clef-2'],
    smartNotesOnFrontier: true,
  },
  {
    slug: 'berakhot-2-ou',
    maxClauses: 45,
    matchers: ['frontier', 'jev'],
    smartNotesOnFrontier: true,
  },
  // Mishnah & Chumash + Rashi
  {
    slug: 'pirkei-avot-1-6-7',
    maxClauses: 90,
    matchers: ['frontier', 'jev', 'clef-2'],
    smartNotesOnFrontier: true,
  },
  {
    slug: 'mishnah-berakhot-1-1-2',
    maxClauses: 60,
    matchers: ['frontier', 'jev'],
    smartNotesOnFrontier: true,
  },
  {
    slug: 'chumash-rashi-shemini-chamishi',
    maxClauses: 55,
    matchers: ['frontier', 'jev'],
    smartNotesOnFrontier: true,
  },
  // Topical Search-First (zero sources supplied up front!)
  {
    slug: 'coming-late-to-shul-schachter',
    maxClauses: 80,
    matchers: ['frontier', 'jev', 'clef-2'],
    discover: true,
    smartNotesOnFrontier: true,
  },
  {
    slug: 'tzedaka-and-challa-schreiber',
    maxClauses: 80,
    matchers: ['frontier', 'jev'],
    discover: true,
    smartNotesOnFrontier: true,
  },
];

function labelForMatcher(m: MatcherBackend): { label: string; shortLabel: string; badge: string } {
  switch (m) {
    case 'frontier':
      return { label: 'Async · Gemini 3.8 Flash', shortLabel: 'Gemini 3.8', badge: 'async' };
    case 'jev':
      return { label: 'Fast · TypeSafe Jev', shortLabel: 'Jev', badge: 'system-1' };
    case 'clef-2':
    case 'edge-clef-2':
      return { label: 'Fast · Cloudflare Clef-2', shortLabel: 'Clef-2', badge: 'system-1' };
    case 'clef-flash':
      return { label: 'Fast · Cloudflare Clef-flash', shortLabel: 'Clef-flash', badge: 'system-1' };
    case 'gemini-decision-2':
      return { label: 'Fast · Gemini Decision 2', shortLabel: 'GemDec-2', badge: 'system-1' };
    case 'gemini-flash-lite':
      return { label: 'Fast · Gemini Flash-Lite', shortLabel: 'Flash-Lite', badge: 'fast' };
  }
}

async function main() {
  const dataDir = resolveDataDir();
  const demoDir = path.join(dataDir, 'demo');
  const cacheDir = path.join(demoDir, 'cache');
  await mkdir(cacheDir, { recursive: true });

  const env: AsyncPipelineEnv = {
    TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    AI_GATEWAY_ID: process.env.AI_GATEWAY_ID ?? 'talmud',
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };

  const frontierModel = (process.env.FRONTIER_MODEL ??
    'openrouter/google/gemini-3.8-flash') as LLMModelId;
  const force = process.argv.includes('--force');

  const items: ShowcaseItem[] = [];

  for (const spec of SHOWCASE_SPECS) {
    const shiur = findBenchmarkShiur(spec.slug);
    if (!shiur) continue;

    const transcriptPath = path.join(dataDir, 'sofer', `${spec.slug}.json`);
    if (!existsSync(transcriptPath)) {
      console.warn(`[skip] Missing transcript for ${spec.slug}`);
      continue;
    }

    const saved = JSON.parse(await readFile(transcriptPath, 'utf8')) as {
      transcript: TimedTranscript;
    };

    const useSearch = Boolean(spec.discover || shiur.knownRefs.length === 0);
    console.log(
      `\n=== Building showcase item: ${shiur.title} (${useSearch ? 'search-first' : 'given'}) ===`,
    );

    const docsCachePath = path.join(cacheDir, `${spec.slug}.docs.json`);
    let docs: SourceDocument[];
    let discoveredRefs: string[] | undefined;

    if (!force && existsSync(docsCachePath)) {
      const cachedDocs = JSON.parse(await readFile(docsCachePath, 'utf8')) as {
        documents: Awaited<ReturnType<typeof loadSefariaRefs>>;
        discoveredRefs?: string[];
      };
      docs = cachedDocs.documents;
      discoveredRefs = cachedDocs.discoveredRefs;
    } else if (useSearch) {
      const disc = await discoverSefariaSources(saved.transcript.text, {
        maxDocs: 4,
        maxSegmentsPerDoc: 25,
        includeRashi: false,
      });
      docs = disc.documents;
      discoveredRefs = disc.candidates.slice(0, 4).map((c) => c.sectionRef);
      await writeFile(docsCachePath, JSON.stringify({ documents: docs, discoveredRefs }, null, 2));
    } else {
      docs = await loadSefariaRefs(shiur.knownRefs, { includeRashi: Boolean(shiur.includeRashi) });
      await writeFile(docsCachePath, JSON.stringify({ documents: docs }, null, 2));
    }

    if (!docs.length) {
      console.warn(`[skip] No docs loaded for ${spec.slug}`);
      continue;
    }

    const index = buildSourceIndex(docs);
    const tracks: ShowcaseTrackEntry[] = [];

    for (const matcher of spec.matchers) {
      const trackCachePath = path.join(cacheDir, `${spec.slug}.${matcher}.json`);
      let entry: ShowcaseTrackEntry | null = null;

      if (!force && existsSync(trackCachePath)) {
        entry = JSON.parse(await readFile(trackCachePath, 'utf8')) as ShowcaseTrackEntry;
        console.log(
          `  [cached] ${matcher}: ${entry.metrics.matchedCount}/${entry.metrics.clauseCount} matched`,
        );
      } else {
        try {
          const output = await runAsyncAlignment(env, {
            documents: docs,
            transcript: saved.transcript,
            audioUrl: shiur.audioUrl,
            matcher,
            frontierModel,
            batchSize: 25,
            maxClauses: spec.maxClauses,
            smartNotes: matcher === 'frontier' && Boolean(spec.smartNotesOnFrontier),
          });
          const metrics = scoreTrack(output, index);
          const meta = labelForMatcher(matcher);
          entry = { id: matcher, ...meta, output, metrics };
          await writeFile(trackCachePath, JSON.stringify(entry, null, 2));
          console.log(
            `  [built] ${matcher}: ${metrics.matchedCount}/${metrics.clauseCount} (${Math.round(metrics.matchedRate * 100)}%), p50=${metrics.latencyP50Ms}ms, notes=${output.smartNotes.length}, $${metrics.estimatedCostUsd.toFixed(4)}`,
          );
        } catch (err) {
          console.warn(`  [warn] ${matcher} failed on ${spec.slug}:`, (err as Error).message);
        }
      }

      if (entry) tracks.push(entry);
    }

    if (!tracks.length) continue;

    // Score agreement against the async frontier track when present.
    const refTrack = tracks.find((t) => t.id === 'frontier');
    if (refTrack) {
      for (const tr of tracks) {
        if (tr.id !== 'frontier') {
          tr.agreementVsBest = compareTracks(tr.output.clauses, refTrack.output.clauses, index);
        }
      }
    }

    const trackedDurationSec = Math.max(
      ...tracks.map((t) =>
        t.output.clauses.length ? t.output.clauses[t.output.clauses.length - 1].audioEnd : 0,
      ),
    );

    const defaultTrack =
      tracks.find((t) => t.id === 'frontier' && t.metrics.matchedCount > 0) ??
      [...tracks].sort((a, b) => b.metrics.matchedCount - a.metrics.matchedCount)[0];

    items.push({
      slug: shiur.slug,
      title: shiur.title,
      speaker: shiur.speaker,
      bucket: shiur.bucket,
      sourceMode: useSearch ? 'search-first' : 'given',
      audioUrl: shiur.audioUrl,
      fullDurationSec: Math.round(saved.transcript.duration ?? trackedDurationSec),
      trackedDurationSec: Math.round(trackedDurationSec),
      discoveredRefs,
      documents: docs,
      tracks,
      defaultTrackId: defaultTrack.id,
    });
  }

  const bundle: ShowcaseBundle = {
    generatedAt: new Date().toISOString(),
    title: 'Follow-Along Demo',
    subtitle:
      'Async & real-time audio-to-text tracking across Gemara, Mishnah, Chumash + Rashi, and Sefaria search-first talks',
    items,
  };

  await writeFile(path.join(demoDir, 'bundle.json'), JSON.stringify(bundle, null, 2));
  const html = renderDemoHtml(bundle);
  const htmlPath = path.join(demoDir, 'index.html');
  await writeFile(htmlPath, html);
  console.log(
    `\nWrote interactive showcase (${items.length} recordings, ${Math.round(html.length / 1024)} KB) to ${htmlPath}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
