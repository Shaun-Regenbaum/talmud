import { clientHash } from '@corpus/core/telemetry/surface';
import { describe, expect, it } from 'vitest';
import {
  assistantHashMap,
  classifyCaller,
  distinctAddresses,
  GENERIC_UA,
  groupCallers,
  parseKnownCallers,
} from '../src/worker/caller-labels';

describe('assistantHashMap', () => {
  it('holds one hash per address in the range, and matches a real address', async () => {
    const m = await assistantHashMap();
    expect(m.size).toBe(2048);
    // An address seen in the 2026-11-12 burst, with the User-Agent it sent.
    const h = await clientHash('160.79.106.226', 'curl/8.5.0');
    expect(m.get(h)).toBe('AI assistant (Anthropic network)');
  });

  it('does not match the same address with another User-Agent, or another address', async () => {
    const m = await assistantHashMap();
    expect(m.has(await clientHash('160.79.106.226', 'curl/8.4.0'))).toBe(false);
    expect(m.has(await clientHash('8.8.8.8', 'curl/8.5.0'))).toBe(false);
  });
});

describe('classifyCaller', () => {
  const none = new Map<string, string>();
  it('trusts a declared app name over everything else', () => {
    expect(classifyCaller({ app: 'Safran', ua: 'curl', client: 'x' }, none)).toEqual({
      label: 'Safran',
      kind: 'declared',
    });
  });
  it('uses a User-Agent that names the app', () => {
    expect(classifyCaller({ app: '', ua: 'havruta', client: 'x' }, none)).toEqual({
      label: 'havruta',
      kind: 'named',
    });
  });
  it('recognises an assistant by address when the User-Agent is generic', () => {
    const m = new Map([['abc', 'AI assistant (Anthropic network)']]);
    expect(classifyCaller({ app: '', ua: 'curl', client: 'abc' }, m).kind).toBe('assistant');
  });
  it('says what it does not know instead of guessing', () => {
    expect(classifyCaller({ app: '', ua: 'curl', client: 'q' }, none)).toEqual({
      label: 'curl (unnamed)',
      kind: 'unlabeled',
    });
    expect(classifyCaller({ app: '', ua: 'none', client: 'q' }, none).kind).toBe('silent');
    expect(classifyCaller({ app: '', ua: 'browser', client: 'q' }, none).kind).toBe('browser');
  });
  it('treats every generic tool name as unnamed', () => {
    for (const ua of GENERIC_UA) {
      expect(classifyCaller({ app: '', ua, client: 'q' }, none).kind).toBe('unlabeled');
    }
  });
});

describe('where a caller came from', () => {
  const none = new Map<string, string>();

  it('gives each website its own line once the site is on record', () => {
    expect(
      classifyCaller({ app: '', ua: 'browser', client: 'q', site: 'study.example.org' }, none),
    ).toEqual({ label: 'study.example.org', kind: 'site' });
    // Calls from before sites were kept stay together.
    for (const site of ['', undefined])
      expect(classifyCaller({ app: '', ua: 'browser', client: 'q', site }, none)).toEqual({
        label: 'Browser on another site',
        kind: 'browser',
      });
    // Pages on private networks share one row: only 'private' was kept.
    expect(classifyCaller({ app: '', ua: 'browser', client: 'q', site: 'private' }, none)).toEqual({
      label: 'private',
      kind: 'site',
    });
  });

  it('counts an address once though it appears under two callers', () => {
    expect(
      distinctAddresses([{ client: 'a' }, { client: 'a' }, { client: 'b' }, { client: 'c' }]),
    ).toBe(3);
  });

  it('knows an AI company’s machine by its network, whatever tool it names', () => {
    expect(
      classifyCaller({ app: '', ua: 'node', client: 'q', network: 'Anthropic, PBC' }, none),
    ).toEqual({ label: 'AI assistant (Anthropic network)', kind: 'assistant' });
    expect(
      classifyCaller({ app: '', ua: 'curl', client: 'q', network: 'OpenAI, LLC' }, none).label,
    ).toBe('AI assistant (OpenAI network)');
    // A name that only contains the letters is not a match.
    expect(
      classifyCaller({ app: '', ua: 'curl', client: 'q', network: 'Misanthropical Hosting' }, none)
        .kind,
    ).toBe('unlabeled');
    // A caller that says who it is keeps its own name.
    expect(
      classifyCaller({ app: 'Safran', ua: 'curl', client: 'q', network: 'Anthropic, PBC' }, none)
        .kind,
    ).toBe('declared');
  });

  it('lists the three networks most of a caller’s calls came from', () => {
    const row = (client: string, network: string, hits: number) => ({
      app: '',
      ua: 'curl',
      client,
      network,
      hits,
      first: '2026-12-01 00:00:00',
      last: '2026-12-02 00:00:00',
    });
    const [curl] = groupCallers(
      [
        row('a', 'Hetzner Online GmbH', 50),
        row('b', 'Hetzner Online GmbH', 25),
        row('c', 'DigitalOcean, LLC', 40),
        row('d', 'Comcast Cable', 5),
        row('e', 'OVH SAS', 1),
        row('f', '', 900),
      ],
      none,
    );
    expect(curl.calls).toBe(1021);
    expect(curl.networks).toEqual([
      { name: 'Hetzner Online GmbH', calls: 75 },
      { name: 'DigitalOcean, LLC', calls: 40 },
      { name: 'Comcast Cable', calls: 5 },
    ]);
  });
});

describe('groupCallers', () => {
  it('folds many addresses of one assistant into one line and counts addresses', () => {
    const m = new Map([
      ['a1', 'AI assistant (Anthropic network)'],
      ['a2', 'AI assistant (Anthropic network)'],
    ]);
    const out = groupCallers(
      [
        {
          app: '',
          ua: 'curl',
          client: 'a1',
          hits: 300,
          first: '2026-11-12 20:00:00',
          last: '2026-11-12 21:00:00',
        },
        {
          app: '',
          ua: 'curl',
          client: 'a2',
          hits: 200,
          first: '2026-11-05 02:00:00',
          last: '2026-11-12 22:00:00',
        },
        {
          app: '',
          ua: 'curl',
          client: 'zz',
          hits: 9,
          first: '2026-11-20 00:00:00',
          last: '2026-11-20 00:00:00',
        },
      ],
      m,
    );
    expect(out[0]).toMatchObject({
      label: 'AI assistant (Anthropic network)',
      kind: 'assistant',
      calls: 500,
      clients: 2,
      first: '2026-11-05 02:00:00',
      last: '2026-11-12 22:00:00',
    });
    expect(out[1]).toMatchObject({ label: 'curl (unnamed)', calls: 9, clients: 1 });
  });
});

describe('confirmed callers', () => {
  const none = new Map<string, string>();
  const known = { cbe5cfdf7c21: { label: 'Internal job (owner)', kind: 'internal' as const } };

  it('a confirmed caller wins over every rule', () => {
    expect(classifyCaller({ app: '', ua: 'none', client: 'cbe5cfdf7c21' }, none, known)).toEqual({
      label: 'Internal job (owner)',
      kind: 'internal',
    });
    expect(
      classifyCaller({ app: 'Safran', ua: 'curl', client: 'cbe5cfdf7c21' }, none, known).kind,
    ).toBe('internal');
  });

  it('an unconfirmed silent caller still says it sent no User-Agent', () => {
    expect(classifyCaller({ app: '', ua: 'none', client: 'ffffffffffff' }, none, known).kind).toBe(
      'silent',
    );
  });

  it('parseKnownCallers keeps good entries and drops bad ones without throwing', () => {
    expect(
      parseKnownCallers({
        cbe5cfdf7c21: { label: 'Internal job (owner)', kind: 'internal' },
        'not-a-hash': { label: 'x', kind: 'internal' },
        aaaaaaaaaaaa: { label: '', kind: 'internal' },
        bbbbbbbbbbbb: { label: 'x', kind: 'wizard' },
        cccccccccccc: 'nope',
      }),
    ).toEqual({ cbe5cfdf7c21: { label: 'Internal job (owner)', kind: 'internal' } });
    expect(parseKnownCallers(null)).toEqual({});
    expect(parseKnownCallers('text')).toEqual({});
  });

  it('groupCallers folds the confirmed hashes into one internal line', () => {
    const out = groupCallers(
      [
        {
          app: '',
          ua: 'none',
          client: 'cbe5cfdf7c21',
          hits: 3000,
          first: '2026-11-01 00:00:00',
          last: '2026-11-30 00:00:00',
        },
        {
          app: '',
          ua: 'none',
          client: 'ffffffffffff',
          hits: 5,
          first: '2026-11-02 00:00:00',
          last: '2026-11-02 00:00:00',
        },
      ],
      none,
      known,
    );
    expect(out[0]).toMatchObject({ kind: 'internal', calls: 3000 });
    expect(out[1]).toMatchObject({ kind: 'silent', calls: 5 });
  });
});
