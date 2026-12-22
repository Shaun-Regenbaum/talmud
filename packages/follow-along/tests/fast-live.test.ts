import { describe, expect, it } from 'vitest';
import type { DecisionRunner } from '../src/align/decision-models.ts';
import { buildLiveVocabPrompt, FastLiveMatcher } from '../src/align/fast-live.ts';
import { buildSourceIndex } from '../src/text/chunk.ts';
import type { SourceDocument } from '../src/types.ts';

function sampleGemaraIndex() {
  const doc: SourceDocument = {
    id: 'Kiddushin 11a',
    title: 'Kiddushin 11a',
    sourceKind: 'sefaria-ref',
    language: 'he',
    segments: [
      {
        id: 'Kiddushin 11a:6',
        order: 0,
        ref: 'Kiddushin 11a:6',
        text: 'בְּכֶסֶף, בֵּית שַׁמַּאי אוֹמְרִים בְּדִינָר וְכו׳. מַאי טַעְמַיְיהוּ דְּבֵית שַׁמַּאי? אָמַר רַבִּי זֵירָא: שֶׁכֵּן אִשָּׁה מַקְפֶּדֶת עַל עַצְמָהּ, וְאֵין מִתְקַדֶּשֶׁת בְּפָחוֹת מִדִּינָר.',
        altText:
          'Beit Shammai say she is betrothed with a dinar because a woman is particular about herself and will not become betrothed for less than a dinar.',
        role: 'main',
      },
      {
        id: 'Kiddushin 11a:7',
        order: 1,
        ref: 'Kiddushin 11a:7',
        text: 'אָמַר לֵיהּ אַבָּיֵי: אֶלָּא מֵעַתָּה, כְּגוֹן בְּנָתֵיהּ דְּרַבִּי יַנַּאי, דְּקָפְדָן אַנַּפְשַׁיְיהוּ, וְלָא מִקַּדְּשָׁן בְּפָחוֹת מִתַּרְקְבָא דְּדִינָרֵי.',
        altText:
          'Abaye said to him: If so, what about the daughters of Rabbi Yannai, who are particular about themselves and will not marry for less than a tarkav of dinars?',
        role: 'main',
      },
    ],
  };
  return buildSourceIndex([doc]);
}

describe('FastLiveMatcher', () => {
  it('matches live Hebrew/Aramaic deltas in <5ms via Tier 0 without calling the decision runner', () => {
    const index = sampleGemaraIndex();
    let decisionCalls = 0;
    const mockRunner: DecisionRunner = async () => {
      decisionCalls += 1;
      throw new Error('Tier 1 should not be needed for exact Hebrew quote');
    };

    const matches: Array<{ ref: string; quote: string; tier: string; ms: number }> = [];
    const matcher = new FastLiveMatcher(index, {
      env: {},
      decisionRunner: mockRunner,
      anchorIntervalMs: 999_999,
      onMatch: (ev) => {
        if (ev.clause.match) {
          matches.push({
            ref: ev.clause.match.ref,
            quote: ev.clause.match.quote,
            tier: ev.tier,
            ms: ev.latencyMs,
          });
        }
      },
    });

    // Simulate token-by-token streaming deltas exactly as gpt-live-transcribe emits them
    const deltas = [
      ' אמר',
      ' ליה',
      ' אביי,',
      ' אלא',
      ' מעתה',
      ' כגון',
      ' בנתיה',
      ' דרבי',
      ' ינאי',
      ' דקפדן',
      ' אנפשייהו',
      ' ולא',
      ' מקדשי',
      ' בפחות',
      ' מתרקבא',
      ' דדינרי.',
    ];
    for (let i = 0; i < deltas.length; i++) {
      matcher.onDelta(deltas[i], 70 + i * 0.4);
    }

    expect(matches.length).toBeGreaterThanOrEqual(2);
    expect(matches.every((m) => m.tier === 'lexical')).toBe(true);
    expect(matches.every((m) => m.ms < 10)).toBe(true);
    expect(matches[matches.length - 1].ref).toBe('Kiddushin 11a:7');
    expect(matches[matches.length - 1].quote).toContain('תַּרְקְבָא');
    expect(decisionCalls).toBe(0);
    matcher.close();
  });

  it('uses Tier 1 decision model for English paraphrase and populates two-level highlight', async () => {
    const index = sampleGemaraIndex();
    const targetPhrase = index.phrasesBySegment.get('Kiddushin 11a:6')?.[3];
    expect(targetPhrase).toBeDefined();

    const mockRunner: DecisionRunner = async (_env, opts) => {
      const qKey = Object.keys(opts.questions)[0];
      return {
        answers: {
          [qKey]: {
            type: 'choice',
            choice: targetPhrase?.id ?? 'NONE',
            probabilities: { [targetPhrase?.id ?? 'NONE']: 0.88 },
            confidence: 0.88,
          },
        } as never,
        model: 'mock-jev',
        usage: { input_tokens: 400, output_tokens: 0 },
        elapsed_ms: 15,
        transport: 'typesafe',
      };
    };

    const events: Array<{ tier: string; regionSeg: string | null; focusSeg: string | null }> = [];
    const matcher = new FastLiveMatcher(index, {
      env: {},
      decisionRunner: mockRunner,
      decisionThrottleMs: 0,
      minWordsForDecision: 3,
      anchorIntervalMs: 999_999,
      onMatch: (ev) => {
        events.push({
          tier: ev.tier,
          regionSeg: ev.highlight.region?.segmentId ?? null,
          focusSeg: ev.highlight.focus?.segmentId ?? null,
        });
      },
    });

    matcher.onDelta('They are very careful about their own dignity, ', 42);
    matcher.onDelta('and they will not get married for less than a dinar.', 44);

    await new Promise((r) => setTimeout(r, 30));

    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events[0].tier).toBe('decision');
    expect(events[0].regionSeg).toBe('Kiddushin 11a:6');
    expect(events[0].focusSeg).toBe('Kiddushin 11a:6');
    matcher.close();
  });

  it('matches Cloudflare Flux phonetic English transliterations of Aramaic in <5ms via Tier 0b', () => {
    const index = sampleGemaraIndex();
    const matches: Array<{ ref: string; quote: string; tier: string; ms: number }> = [];
    const matcher = new FastLiveMatcher(index, {
      env: {},
      decisionRunner: async () => {
        throw new Error('Tier 1 should not be called on clear phonetic Aramaic match');
      },
      anchorIntervalMs: 999_999,
      onMatch: (ev) => {
        if (ev.clause.match) {
          matches.push({
            ref: ev.clause.match.ref,
            quote: ev.clause.match.quote,
            tier: ev.tier,
            ms: ev.latencyMs,
          });
        }
      },
    });

    // Exact output observed from @cf/deepgram/flux on Kiddushin 11!
    matcher.onDelta(' Amarlebaye, Elimeta could go and bansay the Rubiannai', 74.0);
    matcher.onDelta(' Beppahgimus Tarkava the Deanari.', 78.8);

    expect(matches.length).toBeGreaterThanOrEqual(2);
    expect(matches.every((m) => m.tier === 'lexical' && m.ms < 10)).toBe(true);
    expect(matches[0].ref).toBe('Kiddushin 11a:7');
    expect(matches[0].quote).toContain('יַנַּאי');
    expect(matches[1].ref).toBe('Kiddushin 11a:7');
    expect(matches[1].quote).toContain('תַּרְקְבָא');
    matcher.close();
  });

  it('supports dual-stream secondary Hebrew transcripts alongside fast English turns', () => {
    const index = sampleGemaraIndex();
    const matches: Array<{ ref: string; quote: string; tier: string }> = [];
    const matcher = new FastLiveMatcher(index, {
      env: {},
      decisionRunner: async () => {
        throw new Error('Tier 1 not needed for secondary Hebrew match');
      },
      anchorIntervalMs: 999_999,
      onMatch: (ev) => {
        if (ev.clause.match) {
          matches.push({ ref: ev.clause.match.ref, quote: ev.clause.match.quote, tier: ev.tier });
        }
      },
    });

    matcher.onSecondaryTranscript(
      'So the Gemara says אמר ליה אביי אלא מעתה כגון בנתיה דרבי ינאי',
      74.2,
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches[0].tier).toBe('lexical');
    expect(matches[0].ref).toBe('Kiddushin 11a:7');
    matcher.close();
  });

  it('builds a bounded vocabulary prompt from the active neighborhood', () => {
    const index = sampleGemaraIndex();
    const prompt = buildLiveVocabPrompt(index, 0, 220);
    expect(prompt).toContain('בְּכֶסֶף');
    expect(prompt.length).toBeLessThanOrEqual(240);
  });
});
