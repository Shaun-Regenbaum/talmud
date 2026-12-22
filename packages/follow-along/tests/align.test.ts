import type { JevCallOptions, JevQuestion, JevResult } from '@corpus/core/llm/jev';
import type { LLMEnv } from '@corpus/core/llm/llm';
import { describe, expect, it } from 'vitest';
import { matchClauseWithJev } from '../src/align/jev-matcher.ts';
import {
  collectAnchorOpportunities,
  extractChapters,
  postprocessTrack,
} from '../src/align/postprocess.ts';
import { replayTranscriptRealtime } from '../src/align/realtime.ts';
import { createTrackerState } from '../src/align/state.ts';
import { compareTracks, scoreTrack } from '../src/bench/metrics.ts';
import { loadStructuredDocument } from '../src/loaders/plain.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import { createFollowAlongApp } from '../src/worker/app.ts';

function sampleIndex() {
  const doc = loadStructuredDocument({
    id: 'avos-1',
    title: 'Pirkei Avot 1:6-7',
    segments: [
      {
        id: 'Pirkei Avot 1:6',
        ref: 'Pirkei Avot 1:6',
        text: 'יהושע בן פרחיה אומר עשה לך רב וקנה לך חבר והוי דן את כל האדם לכף זכות.',
        altText:
          'Yehoshua ben Perachyah says: make for yourself a teacher, acquire for yourself a friend, and judge every person favorably.',
      },
      {
        id: 'Pirkei Avot 1:7',
        ref: 'Pirkei Avot 1:7',
        text: 'נתאי הארבלי אומר הרחק משכן רע ואל תתחבר לרשע ואל תתיאש מן הפורענות.',
        altText:
          'Nitai haArbeli says: distance yourself from a bad neighbor, do not associate with the wicked, and do not despair of retribution.',
      },
    ],
  });
  return buildSourceIndex([doc]);
}

function makeFakeJevRunner(index: ReturnType<typeof sampleIndex>) {
  let callCount = 0;
  const runner = async <Q extends Record<string, JevQuestion>>(
    _env: LLMEnv,
    opts: JevCallOptions<Q>,
  ): Promise<JevResult<Q>> => {
    callCount += 1;
    const st = opts.state as { spoken_clause?: string };
    const text = (st.spoken_clause ?? '').toLowerCase();
    const answers: Record<string, unknown> = {};

    for (const [key, q] of Object.entries(opts.questions)) {
      if (q.type === 'noul') {
        answers[key] = {
          type: 'noul',
          noul: text.includes('teacher') || text.includes('neighbor') ? 0.86 : 0.12,
        };
        continue;
      }
      if (q.type !== 'choice') continue;
      const keys = Object.keys(q.criteria);
      let chosen = keys[0];
      if (key === 'kind') {
        chosen = text.includes('welcome') ? 'unrelated' : 'paraphrase';
      } else if (key === 'segment') {
        if (text.includes('welcome')) chosen = 'NONE';
        else if (text.includes('neighbor') || text.includes('נתאי')) chosen = 'Pirkei Avot 1:7';
        else chosen = 'Pirkei Avot 1:6';
      } else if (key === 'context_kind') {
        chosen = text.includes('teacher') || text.includes('neighbor') ? 'concept' : 'none';
      } else if (key === 'phrase' || key === 'phrase_here') {
        const phrIds = keys.filter((k) => k !== 'WHOLE_SEGMENT');
        chosen = phrIds[0] ?? 'WHOLE_SEGMENT';
      }
      const probabilities: Record<string, number> = {};
      for (const k of keys)
        probabilities[k] = k === chosen ? 0.92 : 0.08 / Math.max(1, keys.length - 1);
      answers[key] = { type: 'choice', choice: chosen, probabilities, confidence: 0.92 };
    }

    return {
      answers: answers as JevResult<Q>['answers'],
      model: 'jev-test',
      usage: { input_tokens: 400, output_tokens: 0 },
      elapsed_ms: 180,
      transport: 'typesafe',
    };
  };
  return { runner, getCallCount: () => callCount, index };
}

describe('Jev fast decision matcher, postprocessing, and realtime replay', () => {
  it('uses 2 calls when entering a new segment and only 1 call when staying on the same segment', async () => {
    const index = sampleIndex();
    const state = createTrackerState();
    const fake = makeFakeJevRunner(index);

    const r1 = await matchClauseWithJev(
      {},
      index,
      state,
      {
        id: 0,
        text: 'Make for yourself a teacher',
        start: 0,
        end: 2.5,
        wordStartIndex: 0,
        wordEndIndex: 4,
      },
      { jevRunner: fake.runner },
    );
    expect(r1.clause.match?.segmentId).toBe('Pirkei Avot 1:6');
    expect(r1.clause.validation).toBe('verified_exact');
    expect(r1.clause.anchorOpportunity?.kind).toBe('concept');
    expect(r1.clause.anchorOpportunity?.score).toBe(0.86);
    expect(r1.clause.anchorOpportunity?.attachedNoteId).toBeNull();
    expect(r1.usage.calls).toBe(2);

    // Staying on Pirkei Avot 1:6 packs phrase_here into Call 1 -> only 1 call!
    const r2 = await matchClauseWithJev(
      {},
      index,
      state,
      {
        id: 1,
        text: 'And acquire for yourself a friend',
        start: 2.6,
        end: 5.0,
        wordStartIndex: 5,
        wordEndIndex: 10,
      },
      { jevRunner: fake.runner },
    );
    expect(r2.clause.match?.segmentId).toBe('Pirkei Avot 1:6');
    expect(r2.clause.anchorOpportunity).toBeNull();
    expect(r2.usage.calls).toBe(1);

    // Deduplication keeps the highest-scoring anchor within a cooldown window.
    const deduped = collectAnchorOpportunities([r1.clause, r2.clause]);
    expect(deduped.length).toBe(1);
    expect(deduped[0].clauseId).toBe(0);

    // Unrelated speech clears cleanly.
    const r3 = await matchClauseWithJev(
      {},
      index,
      state,
      {
        id: 2,
        text: 'Welcome everyone to tonight class',
        start: 5.1,
        end: 7.0,
        wordStartIndex: 11,
        wordEndIndex: 15,
      },
      { jevRunner: fake.runner },
    );
    expect(r3.clause.match).toBeNull();
    expect(r3.clause.action).toBe('clear');
  });

  it('smooths isolated low-confidence flickers and builds chapters', () => {
    const doc = loadStructuredDocument({
      id: 'd1',
      title: 'Test Doc',
      segments: Array.from({ length: 6 }, (_, i) => ({
        id: `seg:${i}`,
        ref: `Seg ${i}`,
        text: `Segment number ${i} text content here.`,
      })),
    });
    const index = buildSourceIndex([doc]);
    const mk = (id: number, segIdx: number, conf: number, start: number) => ({
      id,
      raw: `clause ${id}`,
      kind: 'paraphrase' as const,
      action: 'stay' as const,
      audioStart: start,
      audioEnd: start + 2,
      match: {
        docId: 'd1',
        segmentId: `seg:${segIdx}`,
        ref: `Seg ${segIdx}`,
        quote: `Segment number ${segIdx} text content here.`,
        wordRange: [0, 6] as [number, number],
        charRange: [0, 38] as [number, number],
        confidence: conf,
        reason: 'test',
      },
      validation: 'verified_exact' as const,
    });

    const polished = postprocessTrack(
      [mk(0, 0, 0.9, 0), mk(1, 5, 0.45, 3), mk(2, 0, 0.9, 6), mk(3, 4, 0.9, 120)],
      index,
    );
    // Middle isolated distant low-conf jump smoothed back to seg:0.
    expect(polished[1].match?.segmentId).toBe('seg:0');
    const chapters = extractChapters(polished, index);
    expect(chapters.length).toBe(2);
    expect(chapters[1].segmentId).toBe('seg:4');
  });

  it('replays a transcript in realtime mode and scores track + agreement metrics', async () => {
    const index = sampleIndex();
    const fake = makeFakeJevRunner(index);

    const words = [
      { text: 'Make', start: 0.0, end: 0.3 },
      { text: 'for', start: 0.3, end: 0.5 },
      { text: 'yourself', start: 0.5, end: 0.9 },
      { text: 'a', start: 0.9, end: 1.0 },
      { text: 'teacher.', start: 1.0, end: 1.4 },
      { text: 'Distance', start: 2.5, end: 2.9 },
      { text: 'from', start: 2.9, end: 3.1 },
      { text: 'a', start: 3.1, end: 3.2 },
      { text: 'bad', start: 3.2, end: 3.5 },
      { text: 'neighbor.', start: 3.5, end: 4.0 },
    ];

    const rt = await replayTranscriptRealtime(
      { text: words.map((w) => w.text).join(' '), words, provider: 'sofer' },
      index,
      (idx, st, cl) => matchClauseWithJev({}, idx, st, cl, { jevRunner: fake.runner }),
      { matcherKind: 'jev' },
    );

    expect(rt.output.mode).toBe('realtime');
    // 2 highlight events + 2 anchor_opportunity events
    expect(rt.events.filter((e) => e.type === 'highlight').length).toBe(2);
    expect(rt.events.filter((e) => e.type === 'anchor_opportunity').length).toBe(2);
    expect(rt.output.anchorOpportunities.length).toBe(2);
    expect(rt.output.clauses[0].match?.segmentId).toBe('Pirkei Avot 1:6');
    expect(rt.output.clauses[1].match?.segmentId).toBe('Pirkei Avot 1:7');

    const metrics = scoreTrack(rt.output, index);
    expect(metrics.matchedRate).toBe(1);
    expect(metrics.verifiedPhraseCount).toBe(2);

    const selfAgree = compareTracks(rt.output.clauses, rt.output.clauses, index);
    expect(selfAgree.segmentExactAgreement).toBe(1);
  });

  it('serves health, corpus, and plain-text source loading through the Hono worker API', async () => {
    const app = createFollowAlongApp();
    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    const hJson = (await health.json()) as { ok: boolean; service: string };
    expect(hJson.ok).toBe(true);
    expect(hJson.service).toBe('follow-along');

    const corpus = await app.request('/api/corpus');
    const cJson = (await corpus.json()) as { count: number };
    expect(cJson.count).toBe(21);

    const loadRes = await app.request('/api/sources/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plainTexts: [{ title: 'Essay', text: 'First paragraph here.\n\nSecond paragraph here.' }],
      }),
    });
    expect(loadRes.status).toBe(200);
    const lJson = (await loadRes.json()) as { segmentCount: number; phraseCount: number };
    expect(lJson.segmentCount).toBe(2);
    expect(lJson.phraseCount).toBe(2);
  });
});
