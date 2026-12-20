/** Names in the text that might be this sage but were placed on someone else or left open. Machine reading, shown as such. */

import { createResource } from '@corpus/ui/resource';
import { StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import type { SageMaybe } from '../lib/sage-graph/sage-maybe';
import { lang, t } from './i18n';
import { sefariaUrl } from './sageInteractions';
import { readSageMaybe } from './sageTextResponses';

const VISIBLE = 6;

async function load(slug: string): Promise<{ rows: SageMaybe[]; truncated: boolean } | null> {
  try {
    const response = await fetch(`/api/sage-graph/sage-maybe/${encodeURIComponent(slug)}`);
    if (!response.ok) return null;
    const body = await response.json();
    if (!body || typeof body !== 'object') return null;
    const truncated = 'truncated' in body ? body.truncated : undefined;
    const rows = readSageMaybe(body);
    if (!rows || (truncated !== undefined && typeof truncated !== 'boolean')) return null;
    return { rows, truncated: truncated === true };
  } catch {
    return null;
  }
}

export function SageMaybeInText(props: {
  slug: string;
  nameFor: (slug: string) => string;
  onSelect: (slug: string) => void;
}): JSX.Element {
  const [items, { refetch }] = createResource(() => props.slug, load);
  const failed = () => !items.loading && items() === null;
  const number = (n: number) => n.toLocaleString(lang() === 'he' ? 'he-IL' : 'en-US');
  const person = (slug: string): JSX.Element => (
    <button type="button" class="sages-person-link" onClick={() => props.onSelect(slug)}>
      {props.nameFor(slug)}
    </button>
  );
  const RefLink = (props: { sourceRef: string }): JSX.Element => (
    <Show when={sefariaUrl(props.sourceRef)} fallback={<span>{props.sourceRef}</span>}>
      {(url) => (
        <a class="sage-seen-ref" href={url()} target="_blank" rel="noreferrer">
          {props.sourceRef}
        </a>
      )}
    </Show>
  );
  const Row = (rowProps: { item: SageMaybe }): JSX.Element => {
    const item = rowProps.item;
    const lead = () =>
      t(item.conflicted ? 'sages.maybe.conflicted' : `sages.maybe.${item.state}`, {
        name: item.label,
        placed: item.placedAs ? props.nameFor(item.placedAs) : '',
      });
    return (
      <li>
        <p class="sage-maybe-what">
          {lead()}{' '}
          <For each={item.refs ?? (item.ref ? [item.ref] : [])}>
            {(ref, i) => (
              <>
                {i() > 0 ? ' · ' : ''}
                <RefLink sourceRef={ref} />
              </>
            )}
          </For>
          <Show when={item.refs?.length === 0}>
            <span>{t('sages.maybe.noExactRef')}</span>
          </Show>
        </p>
        <Show when={item.why && !item.conflicted}>
          <p class="sage-maybe-why">
            {t(item.state === 'which_one' ? 'sages.maybe.why' : 'sages.maybe.whynot')}
            {item.why}
          </p>
        </Show>
        <Show when={item.alsoPossible.length > 0}>
          <p class="sage-maybe-why">
            {t('sages.maybe.also')}
            <For each={item.alsoPossible}>
              {(other, i) => (
                <>
                  {i() > 0 ? ', ' : ''}
                  {person(other)}
                </>
              )}
            </For>
          </p>
        </Show>
        <Show when={item.history && item.history.length > 0}>
          <details class="sage-seen-more">
            <summary>
              {t('sages.maybe.history', { count: number(item.history?.length ?? 0) })}
            </summary>
            <ul>
              <For each={item.history}>
                {(answer) => (
                  <li>
                    <p>
                      {t(`sages.maybe.${answer.state}`, {
                        name: item.label,
                        placed: answer.placedAs ? props.nameFor(answer.placedAs) : '',
                      })}
                    </p>
                    <For each={answer.answers}>
                      {(vote) => (
                        <p>
                          <strong>{props.nameFor(vote.sage)}</strong>
                          {': '}
                          {vote.reason}
                        </p>
                      )}
                    </For>
                    <Show
                      when={
                        answer.why && !answer.answers?.some((vote) => vote.reason === answer.why)
                      }
                    >
                      <p>{answer.why}</p>
                    </Show>
                    <For
                      each={answer.otherReasons?.filter(
                        (reason) =>
                          reason.why !== answer.why &&
                          !answer.answers?.some(
                            (vote) => vote.sage === reason.sage && vote.reason === reason.why,
                          ),
                      )}
                    >
                      {(reason) => (
                        <p>
                          {props.nameFor(reason.sage)}
                          {': '}
                          {reason.why}
                        </p>
                      )}
                    </For>
                    <Show when={answer.alsoPossible.length > 0}>
                      <p>
                        {t('sages.maybe.also')}
                        <For each={answer.alsoPossible}>
                          {(slug, i) => (
                            <>
                              {i() > 0 ? ', ' : ''}
                              {person(slug)}
                            </>
                          )}
                        </For>
                      </p>
                    </Show>
                    <details>
                      <summary>
                        {t('sages.maybe.savedRecords', { count: number(answer.recordIds.length) })}
                      </summary>
                      <ul>
                        <For each={answer.recordIds}>
                          {(id) => (
                            <li>
                              <code style={{ 'overflow-wrap': 'anywhere' }}>{id}</code>
                            </li>
                          )}
                        </For>
                      </ul>
                    </details>
                  </li>
                )}
              </For>
            </ul>
          </details>
        </Show>
      </li>
    );
  };
  return (
    <Show when={failed() || items()?.truncated || (items()?.rows.length ?? 0) > 0}>
      <section class="sage-seen sage-maybe" aria-labelledby="sage-maybe-title">
        <h3 id="sage-maybe-title">{t('sages.maybe.title')}</h3>
        <Show when={failed()}>
          <StatusMessage
            tone="error"
            onRetry={() => void refetch()}
            retryLabel={t('sages.connections.retry')}
          >
            {t('sages.maybe.error')}
          </StatusMessage>
        </Show>
        <Show when={!failed()}>
          <p class="sage-seen-note">{t('sages.maybe.note')}</p>
          <Show when={items()?.truncated}>
            <p>{t('sages.maybe.truncated')}</p>
          </Show>
          <ul class="sage-seen-list">
            <For each={items()?.rows.slice(0, VISIBLE)}>{(item) => <Row item={item} />}</For>
          </ul>
          <Show when={(items()?.rows.length ?? 0) > VISIBLE}>
            <details class="sage-seen-more">
              <summary>
                {t('sages.maybe.more', { count: number((items()?.rows.length ?? 0) - VISIBLE) })}
              </summary>
              <ul class="sage-seen-list">
                <For each={items()?.rows.slice(VISIBLE)}>{(item) => <Row item={item} />}</For>
              </ul>
            </details>
          </Show>
        </Show>
      </section>
    </Show>
  );
}
