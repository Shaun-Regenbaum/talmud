import { describe, expect, it } from 'vitest';
import { defaultDeepseekProviderPrefs } from '../src/llm/llm';

describe('defaultDeepseekProviderPrefs', () => {
  it('prefers first-party deterministically for v4-pro', () => {
    const p = defaultDeepseekProviderPrefs('deepseek/deepseek-v4-pro');
    expect(p).toEqual({
      order: ['deepseek'],
      sort: 'price',
      allow_fallbacks: true,
      require_parameters: true,
    });
  });

  it('prefers first-party for flash too (cache reads beat cheaper uncached hosts)', () => {
    const p = defaultDeepseekProviderPrefs('deepseek/deepseek-v4-flash');
    expect(p).toEqual({
      order: ['deepseek'],
      sort: 'price',
      allow_fallbacks: true,
      require_parameters: true,
    });
  });

  it('covers other deepseek slugs with the first-party preference', () => {
    expect(defaultDeepseekProviderPrefs('deepseek/deepseek-v3.2-exp')?.order).toEqual(['deepseek']);
  });

  it('sends v4.1 flash to the cheapest host that runs at 8 bit or better', () => {
    expect(defaultDeepseekProviderPrefs('deepseek/deepseek-v4.1-flash-1017')).toEqual({
      sort: 'price',
      allow_fallbacks: true,
      require_parameters: true,
      quantizations: ['fp8', 'fp16', 'bf16'],
    });
  });

  it('never lets v4.1 flash run at 4 bit or on a host that does not say how it runs', () => {
    const q =
      defaultDeepseekProviderPrefs('deepseek/deepseek-v4.1-flash-1017')?.quantizations ?? [];
    expect(q.length).toBeGreaterThan(0);
    for (const bad of ['fp4', 'int4', 'fp6', 'unknown']) expect(q).not.toContain(bad);
  });

  it('returns undefined for non-deepseek slugs', () => {
    expect(defaultDeepseekProviderPrefs('anthropic/claude-sonnet-4.5')).toBeUndefined();
    expect(defaultDeepseekProviderPrefs('openai/gpt-5.5')).toBeUndefined();
    expect(defaultDeepseekProviderPrefs('z-ai/glm-4.6')).toBeUndefined();
  });
});
