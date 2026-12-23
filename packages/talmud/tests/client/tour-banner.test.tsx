// @vitest-environment jsdom
import {
  markTourCompleted,
  TourBanner,
  tourBannerDismissed,
  tourCompleted,
} from '@corpus/ui/TourBanner';
import { cleanup, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const show = () =>
  render(() => (
    <TourBanner
      text="New here?"
      action="Take the one-minute tour"
      dismissLabel="Dismiss"
      href="/tutorial"
    />
  )).container;

describe('the tour offer on the reader', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it('offers a first-time visitor the tour as a plain link, not a button', () => {
    const page = show();
    const link = page.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/tutorial');
    expect(link?.textContent).toBe('Take the one-minute tour');
    // The only button is the ×. A filled button would compete with the reader's own.
    const buttons = Array.from(page.querySelectorAll('button'));
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Dismiss']);
    expect(page.querySelector('.ui-button')).toBeNull();
  });

  it('goes away for good when dismissed, without marking the tour as taken', () => {
    const page = show();
    page.querySelector<HTMLButtonElement>('button')?.click();
    flush();
    expect(page.querySelector('.tour-banner')).toBeNull();
    expect(tourBannerDismissed()).toBe(true);
    // The tour was not taken, so Help can still offer it as new.
    expect(tourCompleted()).toBe(false);
    cleanup();
    expect(show().querySelector('.tour-banner')).toBeNull();
  });

  it('is not shown to someone who has taken the tour', () => {
    markTourCompleted();
    expect(show().querySelector('.tour-banner')).toBeNull();
  });
});
