import { describe, expect, it } from 'vitest';
import {
  createLiveFollowAlong,
  edgeAudioProxyUrl,
  float32ToPcm16,
  type LiveDocument,
  type LiveMatchEvent,
  resolveLiveEngine,
} from '../src/browser/index.ts';

const ENGLISH_DOCS: LiveDocument[] = [
  {
    id: 'doc-1',
    title: 'Gettysburg Address',
    language: 'en',
    sourceKind: 'plain',
    segments: [
      {
        id: 'doc-1:1',
        order: 0,
        ref: 'Paragraph 1',
        role: 'main',
        text: 'Four score and seven years ago our fathers brought forth on this continent a new nation.',
      },
      {
        id: 'doc-1:2',
        order: 1,
        ref: 'Paragraph 2',
        role: 'main',
        text: 'Now we are engaged in a great civil war testing whether that nation can long endure.',
      },
    ],
  },
];

const HEBREW_DOCS: LiveDocument[] = [
  {
    id: 'Berakhot 2a',
    title: 'Berakhot 2a',
    language: 'he',
    sourceKind: 'sefaria-ref',
    segments: [
      {
        id: 'Berakhot 2a:1',
        order: 0,
        ref: 'Berakhot 2a:1',
        role: 'main',
        text: 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בָּעֲרָבִין? מִשָּׁעָה שֶׁהַכֹּהֲנִים נִכְנָסִים לֶאֱכוֹל בִּתְרוּמָתָן.',
        altText:
          'From when may one recite Shema in the evening? From the time the priests enter to eat their terumah.',
      },
      {
        id: 'Berakhot 2a:2',
        order: 1,
        ref: 'Berakhot 2a:2',
        role: 'main',
        text: 'עַד סוֹף הָאַשְׁמוּרָה הָרִאשׁוֹנָה, דִּבְרֵי רַבִּי אֱלִיעֶזֶר.',
        altText: 'Until the end of the first watch, the statement of Rabbi Eliezer.',
      },
    ],
  },
  {
    id: 'Berakhot 2b',
    title: 'Berakhot 2b',
    language: 'he',
    sourceKind: 'sefaria-ref',
    segments: [
      {
        id: 'Berakhot 2b:1',
        order: 0,
        ref: 'Berakhot 2b:1',
        role: 'main',
        text: 'מִכָּאן שֶׁהַכֹּהֲנִים אוֹכְלִים בִּתְרוּמָתָן מִשְּׁעַת צֵאת הַכּוֹכָבִים.',
        altText: 'From here we learn that priests eat terumah from the emergence of the stars.',
      },
    ],
  },
];

describe('@corpus/follow-along/browser', () => {
  it('auto-selects cf-flux for English-only docs and soniox-v4 for Hebrew docs', () => {
    expect(resolveLiveEngine('auto', ENGLISH_DOCS)).toBe('cf-flux');
    expect(resolveLiveEngine('auto', HEBREW_DOCS)).toBe('soniox-v4');
    expect(resolveLiveEngine('soniox-v4', ENGLISH_DOCS)).toBe('soniox-v4');
    expect(resolveLiveEngine('cf-flux', HEBREW_DOCS)).toBe('cf-flux');
  });

  it('downsamples Float32 audio to 16kHz PCM16 bytes', () => {
    const input = new Float32Array(4800).fill(0.5); // 100ms @ 48kHz
    const pcm = float32ToPcm16(input, 48000, 16000);
    expect(pcm.byteLength).toBe(1600 * 2); // 100ms @ 16kHz * 2 bytes
  });

  it('proxies remote audio URLs while preserving local/blob URLs', () => {
    expect(edgeAudioProxyUrl('https://edge.example', 'blob:https://x/1')).toBe('blob:https://x/1');
    expect(edgeAudioProxyUrl('https://edge.example', '/local.mp3')).toBe('/local.mp3');
    expect(edgeAudioProxyUrl('https://edge.example/', 'https://media.ou.org/a.mp3')).toBe(
      'https://edge.example/api/audio-proxy?url=https%3A%2F%2Fmedia.ou.org%2Fa.mp3',
    );
  });

  it('matches spoken English immediately via Tier 0 on English-only documents', async () => {
    const matches: LiveMatchEvent[] = [];
    const session = createLiveFollowAlong({
      documents: ENGLISH_DOCS,
      anchorSensitivity: 'off',
      onMatch: (ev) => matches.push(ev),
    });
    expect(session.activeEngine).toBe('cf-flux');

    await session.decideSpokenOnce('we are engaged in a great civil war');
    expect(matches.length).toBe(1);
    expect(matches[0].tier).toBe('tier0');
    expect(matches[0].ref).toBe('Paragraph 2');
    session.close();
  });

  it('matches short Hebrew quotes and English explanations immediately on Hebrew documents', async () => {
    const matches: LiveMatchEvent[] = [];
    const session = createLiveFollowAlong({
      documents: HEBREW_DOCS,
      initialPageHint: 'Berakhot 2a',
      anchorSensitivity: 'off',
      onMatch: (ev) => matches.push(ev),
    });
    expect(session.activeEngine).toBe('soniox-v4');

    await session.decideSpokenOnce('מאימתי קורין את שמע');
    expect(matches[0]?.ref).toBe('Berakhot 2a:1');

    await session.decideSpokenOnce('until the end of the first watch Rabbi Eliezer');
    expect(matches[1]?.ref).toBe('Berakhot 2a:2');

    // Cross-page Hebrew flip (3+ content words on Berakhot 2b)
    await session.decideSpokenOnce('שהכהנים אוכלים בתרומתן משעת צאת הכוכבים');
    expect(matches[2]?.ref).toBe('Berakhot 2b:1');
    expect(matches[2]?.flippedPage).toBe('Berakhot 2b');
    session.close();
  });
});
