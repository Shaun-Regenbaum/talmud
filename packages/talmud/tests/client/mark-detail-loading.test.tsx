import { instanceIdOf } from '@corpus/core/cache/keys';
import { cleanup, render, waitFor } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDafView } from '../../src/client/dafViewStore';
import { runCacheKey, runResultCache } from '../../src/client/enrichmentQueue';
import MarkEnrichmentCards from '../../src/client/MarkEnrichmentCards';
import { runProducer } from '../../src/client/runProducer';
import { CODE_ENRICHMENTS } from '../../src/worker/code-marks';

vi.mock('@corpus/core/cache/keys', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  instanceIdOf: vi.fn(),
}));
vi.mock('../../src/client/runProducer', () => ({ runProducer: vi.fn() }));

// Transport-only test doubles: empty instances/results, no invented study content.
const emptyResult = { content: '', parsed: null, parse_error: null, model: '', total_ms: 0 };
const definition = CODE_ENRICHMENTS.find((d) => d.id === 'rabbi.synthesis')!;
const definitions = CODE_ENRICHMENTS.filter((d) => d.mode === 'aggregate' && d.status !== 'draft');

beforeEach(() => {
  runResultCache.clear();
  vi.mocked(instanceIdOf).mockImplementation(() => new Promise(() => {}));
  vi.mocked(runProducer).mockImplementation(
    (_req, opts) =>
      new Promise((_resolve, reject) => {
        opts?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        );
      }),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ enrichments: definitions.map((d) => ({ ...d, mark: d.target_mark })) }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function card(page: string, instance: unknown = {}) {
  return render(() => (
    <MarkEnrichmentCards
      markId="rabbi"
      instance={instance}
      instanceKey="detail"
      tractate="Berakhot"
      page={page}
    />
  ));
}

describe('focused rabbi loading', () => {
  it('requests details before the shared view or instance hash settles', async () => {
    card('10a');
    await waitFor(() => expect(runProducer).toHaveBeenCalled());
    expect(vi.mocked(runProducer).mock.calls[0][0]).toMatchObject({
      enrichment_id: 'rabbi.synthesis',
      tractate: 'Berakhot',
      page: '10a',
      mark_input: {},
    });
  });

  it('keeps the focused request running when the shared view updates', async () => {
    card('10b');
    await waitFor(() => expect(runProducer).toHaveBeenCalledTimes(1));
    const firstSignal = vi.mocked(runProducer).mock.calls[0][1]?.signal;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ complete: true, pieces: {} })),
    );
    await loadDafView('Berakhot', '10b', 'en');
    expect(runProducer).toHaveBeenCalledTimes(1);
    expect(firstSignal?.aborted).toBe(false);
    expect(vi.mocked(runProducer).mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(false);
  });

  it('shows the shared instance first and then accepts the completed direct response', async () => {
    let hash: (id: string) => void = () => {};
    let finish: (result: typeof emptyResult) => void = () => {};
    vi.mocked(runProducer).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    vi.mocked(instanceIdOf).mockImplementation(
      () =>
        new Promise((resolve) => {
          hash = resolve;
        }),
    );
    card('12b');
    await waitFor(() => expect(runProducer).toHaveBeenCalledTimes(1));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          complete: true,
          pieces: {
            'rabbi.synthesis::matching': {
              producerId: 'rabbi.synthesis',
              kind: 'enrichment',
              label: definition.label,
              parsed: {},
            },
          },
        }),
      ),
    );
    await loadDafView('Berakhot', '12b', 'en');
    expect(runResultCache.size).toBe(0);
    hash('matching');
    await waitFor(() => expect(runResultCache.size).toBe(1));
    expect(runProducer).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runProducer).mock.calls[0][1]?.signal?.aborted).toBe(false);
    finish(emptyResult);
    await Promise.resolve();
    await Promise.resolve();
    await waitFor(() =>
      expect(
        runResultCache.get(runCacheKey('rabbi.synthesis', 'Berakhot', '12b', 'detail', 'en')),
      ).toEqual(emptyResult),
    );
  });

  it('does not replace a fresh shared result with a late stale answer', async () => {
    let finish: (result: typeof emptyResult & { stale?: boolean }) => void = () => {};
    vi.mocked(runProducer).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    vi.mocked(instanceIdOf).mockResolvedValue('matching');
    card('16a');
    await waitFor(() => expect(runProducer).toHaveBeenCalledTimes(1));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          complete: true,
          pieces: {
            'rabbi.synthesis::matching': {
              producerId: 'rabbi.synthesis',
              kind: 'enrichment',
              label: definition.label,
              parsed: {},
            },
          },
        }),
      ),
    );
    await loadDafView('Berakhot', '16a', 'en');
    const key = runCacheKey('rabbi.synthesis', 'Berakhot', '16a', 'detail', 'en');
    await waitFor(() => expect(runResultCache.has(key)).toBe(true));
    const fresh = runResultCache.get(key);
    finish({ ...emptyResult, stale: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runResultCache.get(key)).toBe(fresh);
  });

  it('ignores an old instance hash that resolves after the new instance hash', async () => {
    const hashes: Array<(id: string) => void> = [];
    vi.mocked(instanceIdOf).mockImplementation(
      () => new Promise((resolve) => hashes.push(resolve)),
    );
    const [instance, setInstance] = createSignal<unknown>({});
    render(() => (
      <MarkEnrichmentCards
        markId="rabbi"
        instance={instance()}
        instanceKey="detail"
        tractate="Berakhot"
        page="11a"
      />
    ));
    await waitFor(() => expect(runProducer).toHaveBeenCalledTimes(1));
    setInstance({ fields: {} });
    flush();
    hashes[1]('current-instance');
    await waitFor(() => expect(runProducer).toHaveBeenCalledTimes(2));
    hashes[0]('obsolete-instance');
    await Promise.resolve();
    await Promise.resolve();
    expect(runProducer).toHaveBeenCalledTimes(2);
  });

  it('does not cache a superseded response under the next instance', async () => {
    let finish: (result: typeof emptyResult) => void = () => {};
    vi.mocked(runProducer).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const [key, setKey] = createSignal('first');
    render(() => (
      <MarkEnrichmentCards
        markId="rabbi"
        instance={{}}
        instanceKey={key()}
        tractate="Berakhot"
        page="11b"
      />
    ));
    await waitFor(() => expect(runProducer).toHaveBeenCalledTimes(1));
    setKey('second');
    await waitFor(() => expect(runProducer).toHaveBeenCalledTimes(2));
    finish(emptyResult);
    await Promise.resolve();
    await Promise.resolve();
    expect(runResultCache.size).toBe(0);
  });
});

describe('all visible cards load independently', () => {
  it.each([
    'halacha',
    'pesukim',
    'places',
    'rishonim',
    'aggadata',
    'argument',
    'argument-move',
    'daf-background',
    'tidbit',
  ])('%s does not wait for the shared page', async (markId) => {
    render(() => (
      <MarkEnrichmentCards
        markId={markId}
        instance={{}}
        instanceKey="detail"
        tractate="Berakhot"
        page="15a"
      />
    ));
    await waitFor(() => expect(runProducer).toHaveBeenCalled());
    const first = vi.mocked(runProducer).mock.calls[0][1]?.signal;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ complete: true, pieces: {} })),
    );
    await loadDafView('Berakhot', '15a', 'en');
    expect(first?.aborted).toBe(false);
  });
});
