/**
 * First-visit nudge on the reader: a slim, dismissible bar offering the tour.
 * It renders in normal flow (it pushes content rather than covering it) and is
 * shown only until the user either takes the tour (→ completion) or dismisses it.
 * The two flags are distinct on purpose — dismissing must not mark the tour
 * done, so it stays reachable from the Help button.
 */

import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { pageHref } from '../lib/routes';
import { t } from './i18n';
import { goTo } from './navigate';
import { hasCompletedTutorial, hasDismissedBanner, markBannerDismissed } from './tutorial';

export function TutorialBanner(): JSX.Element {
  const [visible, setVisible] = createSignal(!hasCompletedTutorial() && !hasDismissedBanner());

  const dismiss = () => {
    markBannerDismissed();
    setVisible(false);
  };

  return (
    <Show when={visible()}>
      <div
        style={{
          display: 'flex',
          'align-items': 'center',
          'justify-content': 'center',
          gap: '10px 14px',
          'flex-wrap': 'wrap',
          position: 'relative',
          margin: '0 0 0.6rem',
          // Room for the × on its side only, so text and button share one row
          // on a phone.
          padding: '8px 12px',
          'padding-inline-end': '36px',
          border: '1px solid var(--line)',
          'border-radius': '8px',
          background: 'var(--surface-sunk)',
          'text-align': 'center',
        }}
      >
        <span style={{ 'font-size': '13px', color: 'var(--fg)', 'min-width': '0' }}>
          {t('tutorial.banner.text')}
        </span>
        <button
          type="button"
          class="ui-button ui-button-primary"
          onClick={() => {
            goTo(pageHref('tutorial'));
          }}
          style={{
            height: 'auto',
            padding: '6px 12px',
            'font-size': '13px',
            'border-radius': '6px',
          }}
        >
          {t('tutorial.banner.action')}
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('tutorial.banner.dismiss')}
          title={t('tutorial.banner.dismiss')}
          style={{
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--muted)',
            'font-size': '18px',
            'line-height': 1,
            padding: '2px 6px',
            position: 'absolute',
            top: '6px',
            'inset-inline-end': '6px',
          }}
        >
          ×
        </button>
      </div>
    </Show>
  );
}
