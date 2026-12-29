/**
 * What there is to read about the whole chapter: its overview, one thing to
 * notice, and in the books of the kings, who was reigning. Each waits behind a
 * small link under the chapter's title, and one is open at a time.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { BidiText } from '@corpus/ui/BidiText';
import { StatusMessage } from '@corpus/ui/Study';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Show } from 'solid-js';
import type { ChapterTimeline as Reigns } from '../lib/kingsTimeline.ts';
import { noteIn, proseIn } from '../lib/prose';
import { t } from './i18n.ts';
import { PanelAction } from './PanelAction.tsx';

/** One piece of writing about the chapter, and how its loading is going. */
export interface ChapterPiece {
  titleEn: string;
  titleHe: string;
  en: string;
  he: string;
}
export interface PieceState {
  loading: boolean;
  piece: ChapterPiece | null;
  errorText: string;
  retry: () => void;
}

type Which = 'overview' | 'tidbit' | 'reigns';

function Piece(props: PieceState & { lang: ContentLang; loadingText: string; titled?: boolean }) {
  const dir = () => (props.lang === 'he' ? 'rtl' : 'ltr');
  return (
    <>
      <Show when={props.loading}>
        <StatusMessage>{props.loadingText}</StatusMessage>
      </Show>
      <Show when={!props.loading && !props.piece}>
        <StatusMessage
          tone="error"
          onRetry={() => props.retry()}
          retryLabel={t('retry', props.lang)}
        >
          {props.errorText}
        </StatusMessage>
      </Show>
      <Show when={!props.loading && props.piece}>
        {(piece) => (
          <>
            <Show when={props.titled && (piece().titleEn || piece().titleHe)}>
              <h5 class="chapter-tidbit-title">
                {proseIn(props.lang, piece().titleEn, piece().titleHe)}
              </h5>
            </Show>
            <For
              each={noteIn(props.lang, piece().en, piece().he)
                .split(/\n\s*\n/)
                .filter(Boolean)}
            >
              {(para) => (
                <p class="ui-prose" dir={dir()}>
                  <BidiText text={para} />
                </p>
              )}
            </For>
          </>
        )}
      </Show>
    </>
  );
}

function ReignsCard(props: { reigns: Reigns; lang: ContentLang }): JSX.Element {
  const say = (en?: string, he?: string) => proseIn(props.lang, en ?? '', he ?? '');
  const rows = () =>
    [
      [t('timelineJudah', props.lang), say(props.reigns.judahEn, props.reigns.judahHe)],
      [t('timelineIsrael', props.lang), say(props.reigns.israelEn, props.reigns.israelHe)],
      [t('timelineProphets', props.lang), say(props.reigns.prophetsEn, props.reigns.prophetsHe)],
      [t('timelineEmpire', props.lang), say(props.reigns.empireEn, props.reigns.empireHe)],
    ].filter(([, value]) => value);
  return (
    <div dir={props.lang === 'he' ? 'rtl' : 'ltr'}>
      <div class="timeline-era">
        {say(props.reigns.eraEn, props.reigns.eraHe)} ·{' '}
        {say(props.reigns.dateEn, props.reigns.dateHe)}
      </div>
      <dl class="timeline-facts">
        <For each={rows()}>
          {([name, value]) => (
            <div>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          )}
        </For>
      </dl>
      <p class="ui-prose timeline-note">
        <BidiText text={noteIn(props.lang, props.reigns.noteEn, props.reigns.noteHe)} />
      </p>
    </div>
  );
}

export function ChapterAbout(props: {
  lang: ContentLang;
  overview: PieceState;
  tidbit: PieceState;
  reigns: Reigns | null;
}): JSX.Element {
  const [open, setOpen] = createSignal<Which | null>(null);
  const toggle = (which: Which) => setOpen((was) => (was === which ? null : which));
  return (
    <div class="chapter-about">
      <div class="chapter-about-links">
        <PanelAction expanded={open() === 'overview'} onClick={() => toggle('overview')}>
          {t('overview', props.lang)}
        </PanelAction>
        <PanelAction expanded={open() === 'tidbit'} onClick={() => toggle('tidbit')}>
          {t('tidbit', props.lang)}
        </PanelAction>
        <Show when={props.reigns}>
          <PanelAction expanded={open() === 'reigns'} onClick={() => toggle('reigns')}>
            {t('timelineHeading', props.lang)}
          </PanelAction>
        </Show>
      </div>
      <Show when={open() === 'overview'}>
        <Piece
          {...props.overview}
          lang={props.lang}
          loadingText={t('loadingOverview', props.lang)}
        />
      </Show>
      <Show when={open() === 'tidbit'}>
        <Piece
          {...props.tidbit}
          lang={props.lang}
          loadingText={t('loadingTidbit', props.lang)}
          titled
        />
      </Show>
      <Show when={open() === 'reigns' && props.reigns}>
        {(reigns) => <ReignsCard reigns={reigns()} lang={props.lang} />}
      </Show>
    </div>
  );
}
