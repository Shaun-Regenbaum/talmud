import { describe, expect, it, vi } from 'vitest';
import { type EnrichmentRunDef, type RunProducerPorts, runProducer } from '../src/run/run-producer';

// What happens to a model answer that cannot be read: one fresh try, then an
// uncached error. Everything around the model call is a stub.

const def: EnrichmentRunDef = {
  id: 'pesukim.synthesis',
  cache_version: '1',
  mark: 'pesukim',
  system_prompt: 'system',
  user_prompt_template: 'user',
  output_schema: {
    type: 'object',
    properties: { synthesis: { type: 'string' } },
    required: ['synthesis'],
  },
};

function setup(answers: string[]) {
  const writes: unknown[] = [];
  const recorded: Array<string | null | undefined> = [];
  const calls: Array<{ userPrompt: string; bypassCache: boolean }> = [];
  const ports = {
    cacheRead: async () => null,
    cacheWrite: async (_ctx: unknown, _key: string, value: unknown) => {
      writes.push(value);
    },
    enrichmentKey: () => 'key',
    enrichmentRecipeHash: async () => 'recipe',
    sectionRange: () => null,
    resolveInputs: async () => ({ vars: {}, depends: {}, anchors: {} }),
    renderTemplate: (tpl: string) => tpl,
    enrichmentLLM: async (_ctx: unknown, a: { userPrompt: string; bypassCache: boolean }) => {
      calls.push({ userPrompt: a.userPrompt, bypassCache: a.bypassCache });
      return {
        content: answers[calls.length - 1],
        usage: null,
        prompt_chars: 1,
        elapsed_ms: 1,
        model: 'm',
        transport: 'openrouter-gateway',
        attempts: 1,
      };
    },
    costStamp: () => ({}),
    recordUsage: (_ctx: unknown, a: { result: { parse_error?: string | null } }) => {
      recorded.push(a.result.parse_error);
    },
    hooks: {
      enrichmentPreResolve: async () => null,
      enrichmentPostResolve: async () => ({}),
      enrichmentPostParse: vi.fn(),
    },
  } as unknown as RunProducerPorts<unknown>;
  const run = () =>
    runProducer(ports, {}, 'enrich', def, 'Arakhin', '33a', {}, { bypassCache: false, lang: 'en' });
  return { run, writes, recorded, calls };
}

const good = '{"synthesis":"ok"}';
const broken = '{"synthesis":"the clause "ends" here"}';

describe('an answer that cannot be read', () => {
  it('is asked for once more, past the gateway cache, and the good answer is saved', async () => {
    const t = setup([broken, good]);
    const out = await t.run();
    expect(out.parsed).toEqual({ synthesis: 'ok' });
    expect(out.parse_error).toBeNull();
    expect(t.writes).toHaveLength(1);
    // The first call may be answered from the gateway's cache. The second must
    // not be: that is how one bad answer kept coming back for seven days.
    expect(t.calls.map((c) => c.bypassCache)).toEqual([false, true]);
    expect(t.calls[1].userPrompt).toContain('SyntaxError');
    // Both answers were paid for, so both are recorded.
    expect(t.recorded).toEqual([expect.stringContaining('SyntaxError'), null]);
  });

  it('is an error, and is not saved, when the second answer is broken too', async () => {
    const t = setup([broken, broken]);
    const out = await t.run();
    expect(out.parsed).toBeNull();
    expect(out.parse_error).toMatch(/SyntaxError/);
    expect(t.writes).toHaveLength(0);
    expect(t.calls).toHaveLength(2);
  });

  it('is not asked for again when the slip can be read past', async () => {
    const t = setup([`\`\`\`json\n${good}\n\`\`\``]);
    const out = await t.run();
    expect(out.parsed).toEqual({ synthesis: 'ok' });
    expect(t.writes).toHaveLength(1);
    expect(t.calls).toHaveLength(1);
  });
});
