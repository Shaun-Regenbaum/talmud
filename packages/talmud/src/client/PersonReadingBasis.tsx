import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { pageHref } from '../lib/routes';
import type { InitialReading } from '../lib/sage-graph/initial-readings';
import { type ReadingPins, sourcePersonHref } from '../lib/sage-graph/reading-pins';
import { lang, t } from './i18n';
import { PersonStatus } from './PersonStatus';

export function PersonReadingBasis(props: {
  reading: InitialReading;
  pins?: ReadingPins;
  children?: JSX.Element;
}) {
  return (
    <details class="person-passage">
      <summary>{t('initial.basis')}</summary>
      <p>{props.reading.reason}</p>
      {props.children}
      <Show when={props.reading.checked?.machine}>
        <p>{t('machine.note')}</p>
      </Show>
      <Show
        when={
          props.reading.checked &&
          !props.reading.checked.machine &&
          !props.reading.checked.wholeReadingFullyChecked
        }
      >
        <p>{t('checked.partial')}</p>
      </Show>
      <For each={props.reading.reviewedPeople}>
        {(reviewed) => (
          <p>
            {t('initial.reviewedAtWords')}{' '}
            <a
              href={
                reviewed.id.startsWith('local:')
                  ? sourcePersonHref(reviewed.id, props.pins)
                  : pageHref('sages', reviewed.id)
              }
            >
              {reviewed.name}
            </a>
          </p>
        )}
      </For>
      <For each={props.reading.proposals}>
        {(proposal) => (
          <section>
            <Show when={proposal.sourceWarning}>
              <PersonStatus error>{t('initial.sourceWarning')}</PersonStatus>
            </Show>
            <Show when={proposal.candidate}>
              {(candidate) => (
                <p>
                  {t(
                    proposal.reviewDecision === 'rejected' ||
                      proposal.reviewDecision === 'superseded'
                      ? 'initial.earlierMatch'
                      : proposal.reviewDecision === 'current'
                        ? 'initial.currentMatch'
                        : 'initial.possibleMatch',
                  )}{' '}
                  <a href={pageHref('sages', candidate().id)}>
                    {lang() === 'he' ? candidate().nameHe : candidate().name}
                  </a>
                </p>
              )}
            </Show>
            <Show when={proposal.reviewDecision}>
              <p>{t(`initial.assessment.${proposal.reviewDecision}`)}</p>
            </Show>
            <p>{proposal.reason}</p>
            <For each={proposal.alternatives}>{(reason) => <p>{reason}</p>}</For>
            <Show when={proposal.eraReason}>
              <p>
                {t('initial.eraReason')} {proposal.eraReason}
              </p>
            </Show>
            <For each={proposal.evidence}>
              {(evidence) => (
                <details class="person-passage">
                  <summary>
                    {evidence.ref}
                    <Show when={evidence.location && evidence.location !== 'passage'}>
                      {' '}
                      · {t('initial.context')}
                    </Show>
                  </summary>
                  <blockquote lang="he" dir="rtl">
                    {evidence.quote}
                  </blockquote>
                </details>
              )}
            </For>
          </section>
        )}
      </For>
      <For each={props.reading.alternatives}>{(alternative) => <p>{alternative.reason}</p>}</For>
      <For each={props.reading.neededContext}>
        {(context) => (
          <p>
            {t('initial.needsContext')} {context}
          </p>
        )}
      </For>
    </details>
  );
}
