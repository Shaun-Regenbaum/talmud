/** What the Talmud text says about this sage: who they ask, answer, teach and are linked to, with the words. */

import { createResource } from '@corpus/ui/resource';
import { StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import type { SageLink } from '../lib/sage-graph/sage-links';
import { lang, t } from './i18n';
import { sefariaUrl } from './sageInteractions';
import { readSageLinks } from './sageTextResponses';

/** The strongest links are shown at once. The rest are behind one "Show more". */
const VISIBLE = 12;

async function load(slug: string): Promise<SageLink[] | null> {
  try {
    const response = await fetch(`/api/sage-graph/sage-links/${encodeURIComponent(slug)}`);
    if (!response.ok) return null;
    return readSageLinks(await response.json());
  } catch {
    return null;
  }
}

/** The sentence that starts a row, from this sage's side of the relation. */
function phrase(link: SageLink): string {
  const key = `sages.seen.${link.relation}.${link.role === 'object' ? 'object' : 'subject'}`;
  const text = t(key);
  return text === key ? link.relation.replace(/_/g, ' ') : text;
}

export function SageSeenInText(props: {
  slug: string;
  nameFor: (slug: string) => string;
  onSelect: (slug: string) => void;
}): JSX.Element {
  const [links, { refetch }] = createResource(() => props.slug, load);
  const failed = () => !links.loading && links() === null;
  const number = (n: number) => n.toLocaleString(lang() === 'he' ? 'he-IL' : 'en-US');
  const Row = (rowProps: { link: SageLink }): JSX.Element => (
    <li>
      <details>
        <summary>
          <span class="sage-seen-what">{phrase(rowProps.link)}</span>{' '}
          <button
            type="button"
            class="sages-person-link"
            onClick={(event) => {
              event.preventDefault();
              props.onSelect(rowProps.link.partner);
            }}
          >
            {props.nameFor(rowProps.link.partner)}
          </button>
          <span class="sage-seen-count">
            {t(rowProps.link.passages === 1 ? 'sages.seen.passage' : 'sages.seen.passages', {
              count: number(rowProps.link.passages),
            })}
          </span>
        </summary>
        <ul class="sage-seen-quotes">
          <For each={rowProps.link.examples}>
            {(example) => (
              <li>
                <q dir="rtl" lang="he">
                  {example.quote}
                </q>{' '}
                <Show
                  when={sefariaUrl(example.ref)}
                  fallback={<span class="sage-seen-ref">{example.ref}</span>}
                >
                  {(url) => (
                    <a class="sage-seen-ref" href={url()} target="_blank" rel="noreferrer">
                      {example.ref}
                    </a>
                  )}
                </Show>
              </li>
            )}
          </For>
        </ul>
      </details>
    </li>
  );
  return (
    <Show when={failed() || (links()?.length ?? 0) > 0}>
      <section class="sage-seen" aria-labelledby="sage-seen-title">
        <h3 id="sage-seen-title">{t('sages.seen.title')}</h3>
        <Show when={failed()}>
          <StatusMessage
            tone="error"
            onRetry={() => void refetch()}
            retryLabel={t('sages.connections.retry')}
          >
            {t('sages.seen.error')}
          </StatusMessage>
        </Show>
        <Show when={!failed()}>
          <p class="sage-seen-note">{t('sages.seen.note')}</p>
          <ul class="sage-seen-list">
            <For each={links()?.slice(0, VISIBLE)}>{(link) => <Row link={link} />}</For>
          </ul>
          <Show when={(links()?.length ?? 0) > VISIBLE}>
            <details class="sage-seen-more">
              <summary>
                {t('sages.seen.more', { count: number((links()?.length ?? 0) - VISIBLE) })}
              </summary>
              <ul class="sage-seen-list">
                <For each={links()?.slice(VISIBLE)}>{(link) => <Row link={link} />}</For>
              </ul>
            </details>
          </Show>
        </Show>
      </section>
    </Show>
  );
}
