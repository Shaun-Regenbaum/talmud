import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../../src/client/i18n';
import { SageMaybeInText } from '../../src/client/SageMaybeInText';
import { SageSeenInText } from '../../src/client/SageSeenInText';
import { summarizeSageLinks } from '../../src/lib/sage-graph/sage-links';
import { summarizeSageMaybe } from '../../src/lib/sage-graph/sage-maybe';
import linksFixture from '../fixtures/sage-links-abaye-real.json';
import maybeFixture from '../fixtures/sage-maybe-eliezer-real.json';

beforeEach(() => setLang('en'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cases = [
  {
    Component: SageSeenInText,
    route: 'sage-links',
    field: 'links',
    slug: linksFixture.slug,
    title: 'sages.seen.title',
    error: 'sages.seen.error',
    rows: summarizeSageLinks(linksFixture.slug, linksFixture.rows),
    rowsFor: (id: string) => summarizeSageLinks(id, linksFixture.rows),
    brokenRow: { ...summarizeSageLinks(linksFixture.slug, linksFixture.rows)[0], examples: null },
  },
  {
    Component: SageMaybeInText,
    route: 'sage-maybe',
    field: 'maybe',
    slug: 'rabbi-eliezer-b-hyrcanus',
    title: 'sages.maybe.title',
    error: 'sages.maybe.error',
    rows: summarizeSageMaybe('rabbi-eliezer-b-hyrcanus', maybeFixture.rows),
    rowsFor: (id: string) => summarizeSageMaybe(id, maybeFixture.rows),
    brokenRow: {
      ...summarizeSageMaybe('rabbi-eliezer-b-hyrcanus', maybeFixture.rows)[0],
      alsoPossible: null,
    },
  },
];

for (const { Component, route, field, slug, title, error, rows, rowsFor, brokenRow } of cases) {
  const success = () => Response.json({ slug, [field]: rows });
  const mount = () =>
    render(() => <Component slug={slug} nameFor={(id) => id} onSelect={() => {}} />);
  // Replay captured records. Only transport failures and damaged response shapes are introduced.
  describe(route, () => {
    const failures = [
      ['HTTP 404', async () => new Response(null, { status: 404 })],
      ['HTTP 503', async () => new Response(null, { status: 503 })],
      [
        'network failure',
        async () => {
          throw new TypeError('Failed to fetch');
        },
      ],
      ['invalid JSON', async () => new Response('{')],
      ['missing list', async () => Response.json({ slug })],
      ['null body', async () => Response.json(null)],
      ['non-array list', async () => Response.json({ slug, [field]: {} })],
      ['invalid row', async () => Response.json({ slug, [field]: [null] })],
      ['invalid nested list', async () => Response.json({ slug, [field]: [brokenRow] })],
    ] as const;

    for (const [name, fail] of failures) {
      it(`shows a retry after ${name} and renders the recovered records`, async () => {
        const fetcher = vi
          .fn()
          .mockImplementationOnce(fail)
          .mockImplementation(async () => success());
        vi.stubGlobal('fetch', fetcher);
        mount();
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(t(error)));
        expect(screen.getByRole('heading', { name: t(title) })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: t('sages.connections.retry') }));
        await waitFor(() =>
          expect(document.querySelectorAll('.sage-seen-list > li').length).toBeGreaterThan(0),
        );
        expect(screen.queryByRole('alert')).toBeNull();
        expect(fetcher).toHaveBeenCalledTimes(2);
        expect(fetcher).toHaveBeenLastCalledWith(
          `/api/sage-graph/${route}/${encodeURIComponent(slug)}`,
        );
      });
    }

    it('keeps successful empty results hidden', async () => {
      const fetcher = vi.fn(async () => Response.json({ slug, [field]: [] }));
      vi.stubGlobal('fetch', fetcher);
      mount();
      await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(screen.queryByRole('heading', { name: t(title) })).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('keeps retry available after another failure and clears it after an empty success', async () => {
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(Response.json({ slug, [field]: [] }));
      vi.stubGlobal('fetch', fetcher);
      mount();
      await screen.findByRole('alert');
      fireEvent.click(screen.getByRole('button', { name: t('sages.connections.retry') }));
      await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
      await screen.findByRole('alert');
      fireEvent.click(screen.getByRole('button', { name: t('sages.connections.retry') }));
      await waitFor(() => {
        expect(fetcher).toHaveBeenCalledTimes(3);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.queryByRole('heading', { name: t(title) })).toBeNull();
      });
    });

    it('does not show an error while loading and ignores an old request after navigation', async () => {
      let rejectOld!: (reason: Error) => void;
      const next = slug === 'abaye' ? 'rava' : 'rabbi-elazar-b-shamua';
      const fetcher = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<Response>((_resolve, reject) => {
              rejectOld = reject;
            }),
        )
        .mockImplementation(async () => Response.json({ slug: next, [field]: rowsFor(next) }));
      vi.stubGlobal('fetch', fetcher);
      const [current, setCurrent] = createSignal(slug);
      render(() => <Component slug={current()} nameFor={(id) => id} onSelect={() => {}} />);
      expect(screen.queryByRole('alert')).toBeNull();
      setCurrent(next);
      await waitFor(() => expect(document.querySelector('.sage-seen-list > li')).toBeTruthy());
      rejectOld(new TypeError('Failed to fetch'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(screen.queryByRole('alert')).toBeNull();
      expect(document.querySelector('.sage-seen-list > li')).toBeTruthy();
      expect(fetcher).toHaveBeenLastCalledWith(`/api/sage-graph/${route}/${next}`);
    });
  });
}
