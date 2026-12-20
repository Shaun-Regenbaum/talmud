/**
 * Talmud's AI-paused banner: the shared <AiStatusBanner/> wired with a
 * self-funding / sponsorship ask grounded in the LIVE "cost to finish Shas"
 * figure (GET /api/shas-cost — the same estimateShasCost the usage page shows),
 * so the number is the real one, never a hand-typed guess. The estimate is
 * fetched lazily the first time the banner is about to appear, so an ordinary
 * reader load never pays for it.
 */

import { AiStatusBanner } from '@corpus/ui/AiStatusBanner';
import { aiStatus } from '@corpus/ui/aiStatus';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import { lang, t } from './i18n';

const CONTACT_HREF = 'mailto:shaunregenbaum@gmail.com?subject=Sponsoring%20the%20Talmud%20project';

export function AiPausedBanner(): JSX.Element {
  const [remainingUsd, setRemainingUsd] = createSignal<number | null>(null);
  let fetched = false;
  createEffect(
    () => aiStatus(),
    (status) => {
      if (!status || fetched) return;
      fetched = true;
      fetch('/api/shas-cost')
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          const d = raw as { available?: boolean; remainingUsd?: number } | null;
          if (d?.available && typeof d.remainingUsd === 'number' && d.remainingUsd > 0) {
            setRemainingUsd(d.remainingUsd);
          }
        })
        .catch(() => {});
    },
  );

  return (
    <AiStatusBanner
      lang={lang}
      sponsor={() => {
        const rem = remainingUsd();
        const figure =
          rem == null
            ? ''
            : t('aiSponsor.estimate', {
                amount: (Math.round(rem / 100) * 100).toLocaleString(lang()),
              });
        return {
          message: t('aiSponsor.message', { figure }),
          ctaLabel: t('aiSponsor.contact'),
          ctaHref: CONTACT_HREF,
        };
      }}
    />
  );
}
