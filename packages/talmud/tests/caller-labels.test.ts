import { clientHash } from '@corpus/core/telemetry/surface';
import { describe, expect, it } from 'vitest';
import {
  assistantHashMap,
  classifyCaller,
  GENERIC_UA,
  groupCallers,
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
