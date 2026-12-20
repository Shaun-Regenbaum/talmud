/**
 * Solid 1's `createResource`, rebuilt on Solid 2 signals.
 *
 * Solid 2 removed `createResource`. Its replacement, an async `createMemo`,
 * changes when the screen updates: a changed input holds the whole update
 * until the new answer arrives. Solid's migration guide says to run on Solid 2
 * with fetching unchanged first, then convert one fetch at a time. This file is
 * that first step. It keeps the Solid 1 shape and timing: the old value stays
 * readable, `.loading` is true while a fetch is in flight, and each resource
 * updates on its own schedule.
 *
 * What callers can see that differs from Solid 1:
 * - After `mutate()`, reads see the new value only once Solid flushes its
 *   batch (a microtask later). Every Solid 2 write behaves this way.
 * - There is no Suspense or `Loading` integration. This app never used it.
 */
import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  runWithOwner,
  untrack,
} from 'solid-js';

export type ResourceState = 'unresolved' | 'pending' | 'ready' | 'refreshing' | 'errored';

export type Resource<T> = Accessor<T | undefined> & {
  readonly state: ResourceState;
  readonly loading: boolean;
  // biome-ignore lint/suspicious/noExplicitAny: Solid 1 typed this as any and callers rely on it.
  readonly error: any;
  readonly latest: T | undefined;
};

export interface ResourceFetcherInfo<T, R = unknown> {
  value: T | undefined;
  refetching: R | boolean;
}

export type ResourceFetcher<S, T, R = unknown> = (
  source: S,
  info: ResourceFetcherInfo<T, R>,
) => T | Promise<T>;

export type ResourceSource<S> = S | false | null | undefined | (() => S | false | null | undefined);

export interface ResourceOptions {
  name?: string;
}

export interface ResourceActions<T, R = unknown> {
  mutate: (value: T | undefined | ((prev: T | undefined) => T | undefined)) => T | undefined;
  refetch: (info?: R) => T | Promise<T> | undefined;
}

export type ResourceReturn<T, R = unknown> = [Resource<T>, ResourceActions<T, R>];

// The (source, fetcher) form must come first. A function has a `name`
// property, so with the other order TypeScript reads the fetcher as the
// `{ name }` options object and leaves its parameter untyped.
export function createResource<T, S, R = unknown>(
  source: ResourceSource<S>,
  fetcher: ResourceFetcher<S, T, R>,
  options?: ResourceOptions,
): ResourceReturn<T, R>;
export function createResource<T, R = unknown>(
  fetcher: ResourceFetcher<true, T, R>,
  options?: ResourceOptions,
): ResourceReturn<T, R>;
export function createResource<T, S, R>(
  a: ResourceSource<S> | ResourceFetcher<true, T, R>,
  b?: ResourceFetcher<S, T, R> | ResourceOptions,
  c?: ResourceOptions,
): ResourceReturn<T, R> {
  const hasSource = typeof b === 'function';
  const fetcher = (hasSource ? b : a) as ResourceFetcher<S, T, R>;
  const options = (hasSource ? c : b) as ResourceOptions | undefined;
  const source = (hasSource ? a : true) as ResourceSource<S>;
  const dynamic = typeof source === 'function';
  const readSource = () =>
    dynamic
      ? (source as () => S | false | null | undefined)()
      : (source as S | false | null | undefined);

  // These signals are private plumbing, written from inside the component's
  // own scope when a fetcher answers synchronously. `ownedWrite` allows that.
  const opts = { ownedWrite: true, name: options?.name };
  const [value, setValue] = createSignal<T | undefined>(undefined, opts);
  const [error, setError] = createSignal<unknown>(undefined, { ownedWrite: true });
  // Start in 'pending' when the first fetch will run. Setting it from load()
  // below would not show until the batch flushes, so the first render would
  // briefly see a finished, empty resource.
  const firstSource = untrack(readSource);
  const [state, setState] = createSignal<ResourceState>(
    firstSource == null || firstSource === false ? 'unresolved' : 'pending',
    { ownedWrite: true },
  );

  // Plain variables, not signal reads: in Solid 2 a signal read right after a
  // write still returns the old value until the batch flushes.
  let current: Promise<T> | null = null;
  let resolved = false;
  let lastValue: T | undefined;

  function finish(p: Promise<T> | null, v: T | undefined, err?: unknown) {
    if (p !== current) return;
    current = null;
    if (err !== undefined) {
      setError(() => err);
      setState('errored');
      return;
    }
    resolved = true;
    lastValue = v;
    setError(undefined);
    setValue(() => v);
    setState('ready');
  }

  function load(src: S | false | null | undefined, refetching: R | boolean) {
    if (src == null || src === false) {
      current = null;
      setState(resolved ? 'ready' : 'unresolved');
      return undefined;
    }
    let result: T | Promise<T>;
    try {
      // Run the fetcher outside the component's scope, as Solid 1 did. A
      // fetcher that sets a signal before its first await (a "failed" flag,
      // say) would otherwise be writing during component setup, which Solid 2
      // rejects in development.
      result = runWithOwner(null, () => fetcher(src, { value: lastValue, refetching }));
    } catch (e) {
      current = null;
      finish(null, undefined, e);
      return undefined;
    }
    if (!(result instanceof Promise)) {
      current = null;
      finish(null, result);
      return result;
    }
    const p = result;
    current = p;
    setState(resolved ? 'refreshing' : 'pending');
    p.then(
      (v) => finish(p, v),
      (e) => finish(p, undefined, e ?? new Error('resource fetch failed')),
    );
    return p;
  }

  load(firstSource, false);
  onCleanup(() => {
    current = null;
  });

  if (dynamic) {
    let lastSource = firstSource;
    createEffect(
      () => readSource(),
      (src) => {
        if (Object.is(src, lastSource)) return;
        lastSource = src;
        load(src, false);
      },
      { defer: true },
    );
  }

  const read = (() => {
    const s = state();
    // Solid 1 threw the error when an errored resource was read.
    if (s === 'errored') throw error();
    return value();
  }) as Resource<T>;
  Object.defineProperties(read, {
    state: { get: () => state() },
    loading: {
      get: () => {
        const s = state();
        return s === 'pending' || s === 'refreshing';
      },
    },
    error: { get: () => error() },
    latest: { get: () => read() },
  });

  const actions: ResourceActions<T, R> = {
    mutate(next) {
      const v =
        typeof next === 'function'
          ? (next as (prev: T | undefined) => T | undefined)(lastValue)
          : next;
      lastValue = v;
      setValue(() => v);
      return v;
    },
    refetch(info) {
      return load(untrack(readSource), info ?? true);
    },
  };

  return [read, actions];
}
