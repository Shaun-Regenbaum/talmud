/**
 * Tanach's guided tour: its steps, its words and its reader, on the coach both
 * readers share (@corpus/ui/TourCoach). The coach draws the card, the ring and
 * the shield and works out when a step is done. This file clears the page
 * between steps, does a step on "Show me", and supplies the words.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import { markTourCompleted } from '@corpus/ui/TourBanner';
import { TourCoach, type TourStep } from '@corpus/ui/TourCoach';
import type { JSX } from '@solidjs/web';
import { type MessageKey, t } from './i18n';
import { goTo } from './navigate';
import './tutorial.css';
import {
  TOUR_LABEL_KEYS,
  TOUR_STEPS,
  tourDemoSection,
  tourDemoVerse,
  tourDemoWord,
  tourReader,
  tourSeen,
} from './tutorial';

export function TutorialCoach(props: { lang: ContentLang }): JSX.Element {
  // Button names in the copy are read from the live interface.
  const say = (key: string) => {
    let text = t(key as MessageKey, props.lang);
    for (const [name, labelKey] of Object.entries(TOUR_LABEL_KEYS)) {
      text = text.replaceAll(`{${name}}`, t(labelKey, props.lang));
    }
    return text;
  };

  // "Show me" is a real click on the real control, so the reader sees exactly
  // what their own tap would do.
  const showMe = (step: TourStep) => {
    const demo = step.tryIt?.demo;
    if (demo === 'word') tourDemoWord()?.click();
    else if (demo === 'verse') tourDemoVerse()?.click();
    else if (demo === 'section') tourDemoSection()?.click();
    else if (demo === 'map') {
      document.querySelector<HTMLElement>('[data-tour="pill-geography"]')?.click();
    }
  };

  return (
    <TourCoach
      steps={TOUR_STEPS}
      seen={tourSeen()}
      say={say}
      labels={{
        next: t('tour.next', props.lang),
        back: t('tour.back', props.lang),
        start: t('tour.start', props.lang),
        showMe: t('tour.showMe', props.lang),
        end: t('tour.end', props.lang),
        finish: t('tour.finish', props.lang),
        dialog: t('tour.help.title', props.lang),
        progress: (n, total) =>
          t('tour.progress', props.lang)
            .replace('{n}', String(n))
            .replace('{total}', String(total)),
      }}
      rtl={props.lang === 'he'}
      onStep={() => tourReader()?.clear()}
      onShowMe={showMe}
      onEnd={() => {
        markTourCompleted();
        // "/" opens this week's Torah portion.
        goTo(props.lang === 'en' ? '/' : `/?lang=${props.lang}`);
      }}
      onLeave={() => tourReader()?.clear()}
      closing={
        <p class="tour-body">
          {t('tour.finish.contact', props.lang)}{' '}
          <a href="mailto:shaunregenbaum@gmail.com">shaunregenbaum@gmail.com</a>
        </p>
      }
      popup=".lens-card, .xlate-pop"
      panel=".ui-drawer, .note-pop"
      locked=".ui-reader-header, .chapter-foot"
    />
  );
}
