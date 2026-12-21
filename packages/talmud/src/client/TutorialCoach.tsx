/**
 * Talmud's guided tour: its steps, its words and its reader, on the coach both
 * readers share (@corpus/ui/TourCoach). The coach draws the card, the ring and
 * the shield and works out when a step is done. This file tells it what the
 * reader has open, clears the page between steps, does a step on "Show me",
 * and draws the two legends on the cards.
 */

import { TourCoach, type TourStep } from '@corpus/ui/TourCoach';
import type { JSX } from '@solidjs/web';
import { For, onSettled, Show } from 'solid-js';
import { colorForKind, GutterGlyph, type GutterKind } from './GutterIcons';
import { colorForGeneration, type GenerationId } from './generations';
import { lang, t } from './i18n';
import { goTo, readerHref } from './navigate';
import './tutorial.css';
import {
  closeTutorialNote,
  markCompleted,
  openTutorialNote,
  setTutorialHeader,
  setTutorialNoteInteractive,
  setTutorialPrefetch,
  TOUR_LABEL_KEYS,
  TOUR_STEPS,
  triggerTutorialTap,
  tutorialSeen,
} from './tutorial';

export function TutorialCoach(): JSX.Element {
  // While the tour is up, QAPanels pre-warm a few suggested answers so a
  // question in an open note clicks through instantly. Set in onSettled: a
  // signal write in the component body throws in dev.
  onSettled(() => {
    setTutorialPrefetch(true);
    return () => setTutorialPrefetch(false);
  });

  /** Puts the page back to a plain daf: no note, no popup. */
  const clearPage = () => {
    closeTutorialNote();
    triggerTutorialTap('clear');
  };

  // Button names in the copy are read from the live interface, minus the
  // arrows some of them carry ("Menu ▾", "See profile →").
  const names = () => {
    const out: Record<string, string> = {};
    for (const [name, key] of Object.entries(TOUR_LABEL_KEYS)) {
      out[name] = t(key)
        .replace(/[▾▴→←]/g, '')
        .trim();
    }
    return out;
  };

  const showMe = (step: TourStep) => {
    const demo = step.tryIt?.demo;
    if (demo === 'word' || demo === 'name') triggerTutorialTap(demo);
    else if (demo === 'overview') openTutorialNote('overview');
    else if (demo === 'pod') openTutorialNote('argument');
  };

  return (
    <TourCoach
      steps={TOUR_STEPS}
      seen={tutorialSeen()}
      say={(key) => t(key, names())}
      labels={{
        next: t('tutorial.next'),
        back: t('tutorial.back'),
        start: t('tutorial.start'),
        showMe: t('tutorial.showMe'),
        end: t('tutorial.close'),
        finish: t('tutorial.finish.action'),
        dialog: t('tutorial.help.title'),
        progress: (n, total) => t('tutorial.progress', { n, total }),
      }}
      rtl={lang() === 'he'}
      onStep={(step) => {
        clearPage();
        // The phone's header drawer opens for the step that points into it.
        setTutorialHeader(!!step.header);
      }}
      onShowMe={showMe}
      onNoteOpen={setTutorialNoteInteractive}
      onEnd={() => {
        markCompleted();
        goTo(readerHref());
      }}
      onLeave={() => {
        clearPage();
        setTutorialHeader(false);
      }}
      supplement={(kind) => <Legend kind={kind} />}
      closing={
        <p class="tour-body">
          {t('tutorial.finish.contact')}{' '}
          <a href="mailto:shaunregenbaum@gmail.com">shaunregenbaum@gmail.com</a>
        </p>
      }
      pinned=".daf-header-handle, .ui-reader-header"
      phoneBar=".daf-header-handle"
      popup=".daf-word-active, .translation-popup"
      panel='[data-tour="note-panel"]'
    />
  );
}

// ---------------------------------------------------------------------------
// Supplements — small legends drawn under a step's body.
// ---------------------------------------------------------------------------

const MARK_KINDS: { kind: GutterKind; labelKey: string }[] = [
  { kind: 'argument', labelKey: 'tutorial.icon.argument.label' },
  { kind: 'halacha', labelKey: 'tutorial.icon.halacha.label' },
  { kind: 'aggadata', labelKey: 'tutorial.icon.aggadata.label' },
  { kind: 'yerushalmi', labelKey: 'tutorial.icon.yerushalmi.label' },
  { kind: 'pesuk', labelKey: 'tutorial.icon.pesuk.label' },
  { kind: 'rishonim', labelKey: 'tutorial.icon.rishonim.label' },
];

const EARLY_SAMPLE: GenerationId[] = ['zugim', 'tanna-4', 'amora-bavel-4', 'savora'];
const LATE_SAMPLE: GenerationId[] = ['geonim', 'rishonim', 'achronim'];

function Legend(props: { kind: string }): JSX.Element {
  return (
    <>
      <Show when={props.kind === 'icons'}>
        <ul class="tour-kinds">
          <For each={MARK_KINDS}>
            {(m) => (
              <li>
                <span
                  class="tour-kind-dot"
                  aria-hidden="true"
                  style={{ background: colorForKind(m.kind) }}
                >
                  <GutterGlyph kind={m.kind} />
                </span>
                {t(m.labelKey)}
              </li>
            )}
          </For>
        </ul>
      </Show>

      <Show when={props.kind === 'spectrum'}>
        <div class="tour-eras">
          <span>{t('tutorial.underline.early')}</span>
          <EraBar ids={EARLY_SAMPLE} />
          <span>{t('tutorial.underline.late')}</span>
          <EraBar ids={LATE_SAMPLE} />
        </div>
      </Show>
    </>
  );
}

function EraBar(props: { ids: GenerationId[] }): JSX.Element {
  return (
    <span class="tour-era-bar" aria-hidden="true">
      <For each={props.ids}>{(id) => <span style={{ background: colorForGeneration(id) }} />}</For>
    </span>
  );
}
