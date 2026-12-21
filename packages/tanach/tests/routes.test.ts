import { describe, expect, it } from 'vitest';
import {
  alignHref,
  bookFromSlug,
  bookToSlug,
  chapterHref,
  legacyPath,
  pageHref,
} from '../src/lib/routes';
import worker from '../src/worker/index';

const legacy = (address: string) => legacyPath(new URL(address, 'https://tanach.dev'));

describe('addresses', () => {
  it('writes a chapter with underscores for spaces', () => {
    expect(chapterHref('Genesis', 1)).toBe('/chapter/Genesis/1');
    expect(chapterHref('I Samuel', 3)).toBe('/chapter/I_Samuel/3');
    expect(chapterHref('Song of Songs', '2')).toBe('/chapter/Song_of_Songs/2');
    expect(chapterHref('Exodus')).toBe('/chapter/Exodus');
    expect(bookFromSlug(bookToSlug('II Chronicles'))).toBe('II Chronicles');
  });

  it('writes the other pages as paths, with their options in the query', () => {
    expect(pageHref('usage')).toBe('/usage');
    expect(pageHref('usage', 'cost')).toBe('/usage/cost');
    expect(pageHref('connect')).toBe('/connect');
    expect(alignHref('I Samuel', 3)).toBe('/align?book=I+Samuel&chapter=3');
    expect(alignHref('Genesis', 1, 'he')).toBe('/align?book=Genesis&chapter=1&lang=he');
  });
});

describe('old addresses', () => {
  it('moves the old chapter address to the new one and keeps other options', () => {
    expect(legacy('/?book=Genesis&chapter=1')).toBe('/chapter/Genesis/1');
    expect(legacy('/?book=I%20Samuel&chapter=3&lang=he&nikud=0')).toBe(
      '/chapter/I_Samuel/3?lang=he&nikud=0',
    );
    expect(legacy('/?book=Exodus')).toBe('/chapter/Exodus');
  });

  it('drops a chapter without a book, which the reader never used', () => {
    expect(legacy('/?chapter=5&lang=he')).toBe('/?lang=he');
  });

  it('moves the usage dashboard tab out of the #', () => {
    expect(legacy('/usage#usage/cost')).toBe('/usage/cost');
    expect(legacy('/usage?lang=he#usage/health')).toBe('/usage/health?lang=he');
  });

  it('leaves current addresses alone', () => {
    expect(legacy('/')).toBeNull();
    expect(legacy('/?lang=he')).toBeNull();
    expect(legacy('/chapter/Genesis/1')).toBeNull();
    expect(legacy('/usage')).toBeNull();
    expect(legacy('/usage/cost')).toBeNull();
    expect(legacy('/align?book=Genesis&chapter=1')).toBeNull();
  });
});

describe('the Worker', () => {
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const assets = { fetch: async () => new Response('<!doctype html>') };
  // biome-ignore lint/suspicious/noExplicitAny: the redirect needs only the ASSETS binding.
  const fetchAs = (url: string) => worker.fetch(new Request(url), { ASSETS: assets } as any, ctx);

  it('sends an old chapter link on to its current address for good', async () => {
    const res = await fetchAs('https://tanach.dev/?book=I%20Samuel&chapter=3&lang=he');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/chapter/I_Samuel/3?lang=he');
  });

  it('serves the app for a bare visit', async () => {
    const res = await fetchAs('https://tanach.dev/');
    expect(res.status).toBe(200);
  });
});
