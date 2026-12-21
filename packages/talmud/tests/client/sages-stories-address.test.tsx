import { render, waitFor } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SagesPage } from '../../src/client/SagesPage';
import { StoryReadingsPage } from '../../src/client/StoryReadingsPage';

// The pages only read their address here: every fetch fails, so nothing else loads.
beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 404 })),
  ),
);
afterEach(() => vi.unstubAllGlobals());

describe('the sages page reads the rest of its address', () => {
  it('opens a pair from <slug>/with/<other> and follows the address while it stays open', async () => {
    const [rest, setRest] = createSignal('abaye/with/rava');
    const { container } = render(() => (
      <SagesPage
        params={{
          get rest() {
            return rest();
          },
        }}
      />
    ));
    await waitFor(() => expect(container.querySelector('.sage-reviewed-pair')).toBeTruthy());
    expect(container.querySelector('a[href="/sages/abaye"]')).toBeTruthy();
    expect(container.querySelector('a[href="/sages/rava"]')).toBeTruthy();
    // Back to /sages: the same page now shows the start, not the pair.
    setRest('');
    flush();
    await waitFor(() => expect(container.querySelector('.sage-reviewed-pair')).toBeNull());
    expect(container.querySelector('.sages-search-start')).toBeTruthy();
  });
});

describe('the stories page reads the rest of its address', () => {
  const searchBox = (container: HTMLElement) =>
    container.querySelector<HTMLInputElement>('#story-search');

  it('keeps a slash inside a search, and reads a bare q as an empty search', async () => {
    const [rest, setRest] = createSignal('q/רב/רבא');
    const { container } = render(() => (
      <StoryReadingsPage
        params={{
          get rest() {
            return rest();
          },
        }}
      />
    ));
    await waitFor(() => expect(searchBox(container)?.value).toBe('רב/רבא'));
    // The router drops the trailing slash of /stories/q/, so the rest is just "q".
    setRest('q');
    flush();
    await waitFor(() => expect(searchBox(container)?.value).toBe(''));
  });

  it('opens one passage from its id', async () => {
    const { container } = render(() => <StoryReadingsPage params={{ rest: 'b000-p8' }} />);
    await waitFor(() => expect(container.querySelector('.story-detail')).toBeTruthy());
    expect(container.querySelector('a[href="/stories"]')).toBeTruthy();
    expect(searchBox(container)).toBeNull();
  });
});
