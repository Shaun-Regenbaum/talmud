/**
 * @corpus/ui — AiStatusBanner.
 *
 * A full-width strip that appears when AI features are paused, reading the
 * shared `aiStatus` signal. Corpus-agnostic: the headline copy is keyed by the
 * reason, and the optional sponsor block (the funding ask + a call-to-action) is
 * supplied by each app via the `sponsor` render function, so the talmud app can
 * pass its live "cost to finish Shas" figure while tanach passes its own.
 *
 * The framing is deliberately about COST CONTROL, not failure: spend pauses
 * (credits / daily cap / hourly cap) explain that AI is capped to keep the
 * project sustainable; only genuine provider blips read as "temporarily
 * unavailable". Styling: `.ui-banner` in components.css.
 */

import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { type AiUnavailableReason, aiStatus, dismissAiStatus } from './aiStatus.ts';

export interface SponsorInfo {
  /** Prose explaining the funding situation / the ask. */
  message: string;
  /** Call-to-action label (e.g. "Sponsor / get in touch"). */
  ctaLabel?: string;
  /** mailto: or https: target for the CTA. */
  ctaHref?: string;
}

type BannerLang = 'en' | 'he' | 'fr' | 'es' | 'ru' | 'it';

export interface AiStatusBannerProps {
  /** The app language. English when omitted. */
  lang?: () => BannerLang;
  /** Per-reason sponsor block. Return undefined to omit it for a given reason
   *  (e.g. transient provider blips, where a funding ask makes no sense). */
  sponsor?: (reason: AiUnavailableReason) => SponsorInfo | undefined;
}

/** Reasons where a spending-related sponsor ask is appropriate. */
const SPEND_REASONS: ReadonlySet<AiUnavailableReason> = new Set([
  'credits',
  'key-limit',
  'daily-cap',
  'hourly-cap',
]);

const HEADLINE_HE: Record<AiUnavailableReason, string> = {
  credits: 'תכונות ה-AI מושהות — כרגע נגמרו קרדיטי ה-AI של הפרויקט.',
  'key-limit': 'תכונות ה-AI מושהות — הגענו לתקרת ההוצאה לתקופה הזו, כדי שהפרויקט יוכל להמשיך.',
  'daily-cap': 'תכונות ה-AI מושהות להיום — יש תקרת הוצאה יומית שמאפשרת לפרויקט להמשיך.',
  'hourly-cap': 'תכונות ה-AI מושהות לזמן קצר — יש תקרת הוצאה לשעה כדי לשמור על העלויות.',
  'rate-limit': 'תכונות ה-AI עמוסות כרגע — נסו שוב בעוד רגע.',
  provider: 'תכונות ה-AI אינן זמינות זמנית — נסו שוב בקרוב.',
};

const HEADLINE_FR: Record<AiUnavailableReason, string> = {
  credits: 'Les fonctions d’IA sont en pause. Le projet a épuisé ses crédits.',
  'key-limit': 'Les fonctions d’IA sont en pause. Le budget prévu pour cette période est épuisé.',
  'daily-cap': 'Les fonctions d’IA sont en pause. Le budget du jour est épuisé.',
  'hourly-cap': 'Les fonctions d’IA sont en pause. Le budget prévu pour cette heure est épuisé.',
  'rate-limit': 'Le service d’IA est très sollicité. Réessayez dans un instant.',
  provider: 'Les fonctions d’IA sont temporairement indisponibles. Réessayez dans un instant.',
};

const HEADLINE_ES: Record<AiUnavailableReason, string> = {
  credits: 'Las funciones de IA están en pausa. El proyecto ha agotado sus créditos.',
  'key-limit': 'Las funciones de IA están en pausa. Se ha agotado el presupuesto de este periodo.',
  'daily-cap': 'Las funciones de IA están en pausa. Se ha agotado el presupuesto de hoy.',
  'hourly-cap': 'Las funciones de IA están en pausa. Se ha agotado el presupuesto de esta hora.',
  'rate-limit': 'El servicio de IA está ocupado. Vuelve a intentarlo en un momento.',
  provider: 'Las funciones de IA no están disponibles. Vuelve a intentarlo en un momento.',
};

const HEADLINE_RU: Record<AiUnavailableReason, string> = {
  credits: 'Функции ИИ приостановлены — у проекта закончились кредиты.',
  'key-limit': 'Функции ИИ приостановлены — достигнут лимит расходов на этот период.',
  'daily-cap': 'Функции ИИ приостановлены до завтра — достигнут дневной лимит расходов.',
  'hourly-cap': 'Функции ИИ ненадолго приостановлены — достигнут часовой лимит расходов.',
  'rate-limit': 'Сервис ИИ сейчас перегружен — попробуйте через минуту.',
  provider: 'Функции ИИ временно недоступны — попробуйте чуть позже.',
};

const HEADLINE_IT: Record<AiUnavailableReason, string> = {
  credits: 'Le funzioni IA sono in pausa: il progetto ha esaurito i crediti.',
  'key-limit':
    'Le funzioni IA sono in pausa: è stato raggiunto il limite di spesa per questo periodo.',
  'daily-cap':
    'Le funzioni IA sono in pausa fino a domani: è stato raggiunto il limite giornaliero.',
  'hourly-cap': 'Le funzioni IA sono brevemente in pausa: è stato raggiunto il limite orario.',
  'rate-limit': 'Il servizio IA è occupato al momento: riprova tra un attimo.',
  provider: 'Le funzioni IA sono temporaneamente non disponibili: riprova tra poco.',
};

function headline(reason: AiUnavailableReason, lang: BannerLang): string {
  if (lang === 'ru') return HEADLINE_RU[reason];
  if (lang === 'it') return HEADLINE_IT[reason];
  if (lang === 'es') return HEADLINE_ES[reason];
  if (lang === 'he') return HEADLINE_HE[reason];
  if (lang === 'fr') return HEADLINE_FR[reason];
  switch (reason) {
    case 'credits':
      return 'AI features are paused — the project is out of AI credits right now.';
    case 'key-limit':
      return "AI features are paused — this period's AI spending limit has been reached, to keep the project sustainable.";
    case 'daily-cap':
      return "AI features are paused for today — there's a daily spending cap that keeps this project sustainable.";
    case 'hourly-cap':
      return "AI features are paused briefly — there's an hourly spending limit to keep costs in check.";
    case 'rate-limit':
      return 'AI features are busy right now — please try again in a moment.';
    case 'provider':
      return 'AI features are temporarily unavailable — please try again shortly.';
  }
}

/** A short "when will it be back" hint, derived from the reason alone (the
 *  budget caps roll over predictably — daily by UTC day, hourly by the hour). */
function resumeHint(reason: AiUnavailableReason, lang: BannerLang): string | null {
  if (lang === 'ru') {
    if (reason === 'daily-cap') return 'Они снова заработают завтра.';
    if (reason === 'hourly-cap') return 'Они вернутся в течение часа.';
    if (reason === 'key-limit') return 'Они вернутся после обновления бюджета.';
    return null;
  }
  if (lang === 'it') {
    if (reason === 'daily-cap') return 'Torneranno disponibili domani.';
    if (reason === 'hourly-cap') return 'Torneranno disponibili entro un’ora.';
    if (reason === 'key-limit') return 'Torneranno disponibili al rinnovo del budget.';
    return null;
  }
  if (lang === 'es') {
    if (reason === 'daily-cap') return 'Volverán a estar disponibles mañana.';
    if (reason === 'hourly-cap') return 'Volverán a estar disponibles en menos de una hora.';
    if (reason === 'key-limit')
      return 'Volverán a estar disponibles cuando se renueve el presupuesto.';
    return null;
  }
  if (lang === 'fr') {
    if (reason === 'daily-cap') return 'Elles seront de nouveau disponibles demain.';
    if (reason === 'hourly-cap') return 'Elles seront de nouveau disponibles dans l’heure.';
    if (reason === 'key-limit') return 'Elles reprendront au renouvellement du budget.';
    return null;
  }
  if (lang === 'he') {
    if (reason === 'daily-cap') return 'הן יחזרו מחר.';
    if (reason === 'hourly-cap') return 'חוזרות תוך שעה.';
    if (reason === 'key-limit') return 'הן יחזרו כשהתקציב יתאפס.';
    return null;
  }
  if (reason === 'daily-cap') return "They'll be back tomorrow.";
  if (reason === 'hourly-cap') return 'Back within the hour.';
  if (reason === 'key-limit') return "They'll be back when the budget resets.";
  return null;
}

export function AiStatusBanner(props: AiStatusBannerProps): JSX.Element {
  const st = aiStatus;
  const dismiss = () =>
    ({
      en: 'Dismiss',
      he: 'סגירה',
      fr: 'Fermer',
      es: 'Cerrar',
      ru: 'Закрыть',
      it: 'Chiudi',
    })[props.lang?.() ?? 'en'];
  const sponsor = createMemo(() => {
    const s = st();
    if (!s || !props.sponsor) return undefined;
    if (!SPEND_REASONS.has(s.reason)) return undefined;
    return props.sponsor(s.reason);
  });
  const hint = createMemo(() => {
    const s = st();
    return s ? resumeHint(s.reason, props.lang?.() ?? 'en') : null;
  });

  return (
    <Show when={st()}>
      {(s) => (
        <div class="ui-banner" role="status" aria-live="polite">
          <div class="ui-banner-inner">
            <div class="ui-banner-text">
              <p class="ui-banner-line">
                <span class="ui-banner-dot" aria-hidden="true" />
                {headline(s().reason, props.lang?.() ?? 'en')}
                <Show when={hint()}>
                  {' '}
                  <span class="ui-banner-hint">{hint()}</span>
                </Show>
              </p>
              <Show when={sponsor()}>
                {(sp) => (
                  <p class="ui-banner-sponsor">
                    {sp().message}
                    <Show when={sp().ctaHref && sp().ctaLabel}>
                      {' '}
                      <a class="ui-banner-cta" href={sp().ctaHref}>
                        {sp().ctaLabel}
                      </a>
                    </Show>
                  </p>
                )}
              </Show>
            </div>
            <button
              type="button"
              class="ui-banner-close"
              aria-label={dismiss()}
              title={dismiss()}
              onClick={() => dismissAiStatus()}
            >
              &times;
            </button>
          </div>
        </div>
      )}
    </Show>
  );
}
