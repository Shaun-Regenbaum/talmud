import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type LLMEnv, runLLM } from '../src/llm/llm';
import { refusingHost } from '../src/llm/llm-error';

// The body OpenRouter returned for Yevamot 35b on 2026-12-21.
const refusal = JSON.stringify({
  error: {
    message: 'Upstream error from Alibaba: Output data may contain inappropriate content.',
    code: 403,
    metadata: { provider_name: 'Alibaba', provider_error_code: 'data_inspection_failed' },
  },
});
const answer = JSON.stringify({
  id: 'gen-1',
  choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
});

const env: LLMEnv = {
  OPENROUTER_API_KEY: 'k',
  CLOUDFLARE_ACCOUNT_ID: 'a',
  AI_GATEWAY_ID: 'g',
};
const call = () =>
  runLLM(env, {
    model: 'openrouter/deepseek/deepseek-v4.1-flash-1017',
    messages: [{ role: 'user', content: 'x' }],
    max_tokens: 10,
  });

const fetchMock = vi.fn();
const sentProvider = (n: number) => JSON.parse(fetchMock.mock.calls[n][1].body).provider;

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a host whose content filter refuses a passage', () => {
  it('is skipped on the next try, keeping the rest of the routing', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(refusal, { status: 403 }))
      .mockResolvedValueOnce(new Response(answer));
    const p = call();
    await vi.runAllTimersAsync();
    expect((await p).content).toBe('ok');
    expect(sentProvider(0).ignore).toBeUndefined();
    expect(sentProvider(1)).toEqual({ ...sentProvider(0), ignore: ['alibaba'] });
  });

  it('is not retried forever when skipping it changes nothing', async () => {
    fetchMock.mockImplementation(async () => new Response(refusal, { status: 403 }));
    const p = call();
    const failed = expect(p).rejects.toThrow('OpenRouter HTTP 403');
    await vi.runAllTimersAsync();
    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is told apart from every other failure', () => {
    expect(refusingHost(403, refusal)).toBe('alibaba');
    expect(refusingHost(500, refusal)).toBeNull();
    expect(refusingHost(403, '{"error":{"message":"Key limit exceeded"}}')).toBeNull();
    expect(refusingHost(403, 'not json')).toBeNull();
  });
});
