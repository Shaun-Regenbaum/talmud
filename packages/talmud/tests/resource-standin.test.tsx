import { createResource } from '@corpus/ui/resource';
import { createRoot, createSignal, flush } from 'solid-js';
import { describe, expect, it } from 'vitest';

// The Solid 1 createResource stand-in, run on the real Solid 2 runtime.
// Solid 2 shows a write only after its batch flushes, so each check below
// waits a tick (or calls flush) before reading.
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('createResource stand-in on Solid 2', () => {
  it('reads as loading from the very first render', () => {
    createRoot((dispose) => {
      const [res] = createResource(
        () => 1,
        () => new Promise<number>(() => {}),
      );
      expect(res.loading).toBe(true);
      expect(res.state).toBe('pending');
      expect(res()).toBeUndefined();
      dispose();
    });
  });

  it('loads, then refetches when its source changes, keeping the old value meanwhile', async () => {
    const calls: number[] = [];
    let setId!: (n: number) => void;
    let res!: ReturnType<typeof createResource<number, number>>[0];
    const dispose = createRoot((d) => {
      const [id, set] = createSignal(1);
      setId = set;
      [res] = createResource(id, async (n) => {
        calls.push(n);
        return n * 10;
      });
      return d;
    });
    await tick();
    flush();
    expect(res()).toBe(10);
    expect(res.loading).toBe(false);

    setId(2);
    flush();
    expect(calls).toEqual([1, 2]);
    expect(res.loading).toBe(true);
    expect(res()).toBe(10);

    await tick();
    flush();
    expect(res()).toBe(20);
    expect(res.state).toBe('ready');
    dispose();
  });

  it('does not fetch while the source is false, and starts when it turns on', async () => {
    const calls: string[] = [];
    let setOn!: (v: boolean) => void;
    let res!: ReturnType<typeof createResource<string, string>>[0];
    const dispose = createRoot((d) => {
      const [on, set] = createSignal(false);
      setOn = set;
      [res] = createResource(
        () => on() && 'x',
        async (s) => {
          calls.push(s);
          return s.toUpperCase();
        },
      );
      return d;
    });
    expect(res.state).toBe('unresolved');
    expect(calls).toEqual([]);
    setOn(true);
    flush();
    await tick();
    flush();
    expect(calls).toEqual(['x']);
    expect(res()).toBe('X');
    dispose();
  });

  it('supports refetch and mutate', async () => {
    let n = 0;
    let res!: ReturnType<typeof createResource<number>>[0];
    let actions!: ReturnType<typeof createResource<number>>[1];
    const dispose = createRoot((d) => {
      [res, actions] = createResource(async () => ++n);
      return d;
    });
    await tick();
    flush();
    expect(res()).toBe(1);

    await actions.refetch();
    await tick();
    flush();
    expect(res()).toBe(2);

    actions.mutate((prev) => (prev ?? 0) + 100);
    flush();
    expect(res()).toBe(102);
    dispose();
  });

  it('drops a slow answer that a newer fetch has replaced', async () => {
    const resolvers: Array<(v: string) => void> = [];
    let setId!: (n: number) => void;
    let res!: ReturnType<typeof createResource<string, number>>[0];
    const dispose = createRoot((d) => {
      const [id, set] = createSignal(1);
      setId = set;
      [res] = createResource(id, () => new Promise<string>((r) => resolvers.push(r)));
      return d;
    });
    setId(2);
    flush();
    resolvers[1]('second');
    await tick();
    resolvers[0]('first, but stale');
    await tick();
    flush();
    expect(res()).toBe('second');
    dispose();
  });

  it('lets a fetcher set a signal before its first await', async () => {
    let failed!: () => boolean;
    let res!: ReturnType<typeof createResource<number>>[0];
    const dispose = createRoot((d) => {
      const [f, setFailed] = createSignal(true);
      failed = f;
      [res] = createResource(async () => {
        setFailed(false);
        return 1;
      });
      return d;
    });
    await tick();
    flush();
    expect(failed()).toBe(false);
    expect(res()).toBe(1);
    dispose();
  });

  it('reports a failed fetch through .error and throws when read, as Solid 1 did', async () => {
    let res!: ReturnType<typeof createResource<number>>[0];
    const dispose = createRoot((d) => {
      [res] = createResource(async () => {
        throw new Error('boom');
      });
      return d;
    });
    await tick();
    flush();
    expect(res.state).toBe('errored');
    expect(res.error).toBeInstanceOf(Error);
    expect(() => res()).toThrow('boom');
    dispose();
  });
});
