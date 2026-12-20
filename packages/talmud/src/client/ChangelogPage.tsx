/**
 * /changelog: what changed in the app, newest first, grouped by day. Same
 * reading layout as /about. The entries live in src/lib/changelog.ts.
 */

import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { CHANGELOG, type ChangelogEntry } from '../lib/changelog';
import { pageHref } from '../lib/routes';
import { readerHref } from './navigate';

const REPO = 'https://github.com/Shaun-Regenbaum/talmud';

function byDay(entries: ChangelogEntry[]): { date: string; items: ChangelogEntry[] }[] {
  const days: { date: string; items: ChangelogEntry[] }[] = [];
  for (const e of entries) {
    const last = days[days.length - 1];
    if (last?.date === e.date) last.items.push(e);
    else days.push({ date: e.date, items: [e] });
  }
  return days;
}

function prettyDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function ChangelogPage(): JSX.Element {
  return (
    <main class="read-page" dir="ltr">
      <header class="read-head">
        <div class="read-margin read-margin-plain">Changelog</div>
        <div class="read-head-row">
          <a href={readerHref()} class="read-wordmark">
            Talmud.dev
          </a>
          <nav class="read-nav" aria-label="Site">
            <a href={readerHref()}>Reader</a>
            <a href={pageHref('about')}>About</a>
            <a href={pageHref('howitworks')}>How it works</a>
          </nav>
        </div>
      </header>
      <h1 class="read-sr">What changed on Talmud.dev</h1>
      <For each={byDay(CHANGELOG)}>
        {(day) => (
          <section class="read-sec">
            <div class="read-margin">{prettyDate(day.date)}</div>
            <div class="read-col">
              <For each={day.items}>
                {(e) => (
                  <article style={{ 'margin-bottom': '1.4rem' }}>
                    <h2 style={{ margin: '0 0 0.3rem', 'font-size': '1.05rem' }}>{e.title}</h2>
                    <p style={{ margin: 0 }}>
                      {e.body}
                      {e.pr ? (
                        <>
                          {' '}
                          <a href={`${REPO}/pull/${e.pr}`} target="_blank" rel="noreferrer">
                            #{e.pr}
                          </a>
                        </>
                      ) : null}
                    </p>
                  </article>
                )}
              </For>
            </div>
          </section>
        )}
      </For>
    </main>
  );
}
