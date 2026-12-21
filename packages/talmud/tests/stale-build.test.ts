import { reloadOnStaleBuild } from '@corpus/ui/staleBuild';
import { describe, expect, it, vi } from 'vitest';

// A tab opened before a deploy asks for code files the deploy removed. It
// should load the new version once, where the reader was going, and never loop.
function fakeWindow(storage: 'works' | 'blocked' = 'works') {
  const handlers: Record<string, ((event: Event) => void)[]> = {};
  const on = (type: string, handler: (event: Event) => void) => {
    handlers[type] = [...(handlers[type] ?? []), handler];
  };
  const store = new Map<string, string>();
  const reload = vi.fn();
  const assign = vi.fn();
  const win = {
    addEventListener: on,
    document: { addEventListener: on },
    sessionStorage: {
      getItem: (key: string) => {
        if (storage === 'blocked') throw new Error('blocked');
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (storage === 'blocked') throw new Error('blocked');
        store.set(key, value);
      },
    },
    location: { reload, assign, href: 'https://talmud.dev/about', origin: 'https://talmud.dev' },
  } as unknown as Window;
  reloadOnStaleBuild(win);
  const fail = () => {
    const event = new Event('vite:preloadError', { cancelable: true });
    for (const handler of handlers['vite:preloadError'] ?? []) handler(event);
    return event;
  };
  const click = (href: string) => {
    const link = { href };
    const target = { closest: () => link };
    for (const handler of handlers.click ?? []) handler({ target } as unknown as Event);
  };
  return { reload, assign, fail, click };
}

describe('a tab left open across a deploy', () => {
  it('reloads once when a page file is missing', () => {
    const { reload, fail } = fakeWindow();
    expect(fail().defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('goes to the link the reader clicked, not back to the page they left', () => {
    const { reload, assign, click, fail } = fakeWindow();
    click('https://talmud.dev/howitworks');
    fail();
    expect(assign).toHaveBeenCalledWith('https://talmud.dev/howitworks');
    expect(reload).not.toHaveBeenCalled();
  });

  it('ignores clicks on links to other sites', () => {
    const { reload, assign, click, fail } = fakeWindow();
    click('https://github.com/Shaun-Regenbaum/talmud');
    fail();
    expect(assign).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload again within a minute, so an outage cannot loop', () => {
    const { reload, fail } = fakeWindow();
    fail();
    expect(fail().defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing when it cannot remember that it already reloaded', () => {
    const { reload, fail } = fakeWindow('blocked');
    expect(fail().defaultPrevented).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
