/**
 * @corpus/ui — LangToggle.
 *
 * The EN / עב segmented switch in app chrome, with an expanding third slot
 * (`▾`, or `RU ▾` when an extra language is active) for additional languages.
 * Styling: `.ui-lang-toggle` and `.ui-lang-menu` in components.css.
 */

import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';

export type ToggleLang = 'en' | 'he' | 'fr' | 'es' | 'ru' | 'it';

export interface LangToggleProps<L extends ToggleLang = 'en' | 'he'> {
  lang: L;
  /** Which languages to offer. EN and עב stay one click away; any other
   *  languages appear in the expanding menu beside them. Defaults to EN + עב. */
  languages?: readonly L[];
  'data-tour'?: string;
  onChange: (lang: L) => void;
}

const LABELS: Record<ToggleLang, string> = {
  en: 'EN',
  he: 'עב',
  fr: 'FR',
  es: 'ES',
  ru: 'RU',
  it: 'IT',
};

const NATIVE_NAMES: Record<ToggleLang, string> = {
  en: 'English',
  he: 'עברית',
  fr: 'Français',
  es: 'Español',
  ru: 'Русский',
  it: 'Italiano',
};

const GROUP_LABELS: Record<ToggleLang, string> = {
  en: 'Language',
  he: 'שפה',
  fr: 'Langue',
  es: 'Idioma',
  ru: 'Язык',
  it: 'Lingua',
};

const MORE_LABELS: Record<ToggleLang, string> = {
  en: 'More languages',
  he: 'שפות נוספות',
  fr: 'Autres langues',
  es: 'Más idiomas',
  ru: 'Другие языки',
  it: 'Altre lingue',
};

export function LangToggle<L extends ToggleLang = 'en' | 'he'>(
  props: LangToggleProps<L>,
): JSX.Element {
  const [open, setOpen] = createSignal(false);
  let rootEl: HTMLDivElement | undefined;
  let triggerEl: HTMLButtonElement | undefined;
  let menuEl: HTMLDivElement | undefined;

  const languages = (): readonly L[] => props.languages ?? (['en', 'he'] as L[]);
  const primary = createMemo<readonly L[]>(() => {
    const list = languages();
    const out: L[] = [];
    for (const code of ['en', 'he'] as const) {
      if (list.includes(code as L)) out.push(code as L);
    }
    return out.length > 0 ? out : list;
  });
  const extras = createMemo<readonly L[]>(() => {
    const pri = primary();
    return languages().filter((l) => !pri.includes(l));
  });
  const activeExtra = createMemo<L | undefined>(() => extras().find((l) => l === props.lang));

  createEffect(open, (isOpen) => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootEl && !rootEl.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerEl?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    onCleanup(() => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    });
  });

  const pick = (next: L) => {
    setOpen(false);
    props.onChange(next);
  };

  const onMenuKeyDown = (event: KeyboardEvent) => {
    const items = menuEl
      ? [...menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
      : [];
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  return (
    <div
      ref={rootEl}
      class="ui-lang-anchor"
      data-tour={props['data-tour']}
      onFocusOut={(event: FocusEvent) => {
        if (open() && rootEl && !rootEl.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset brings UA margin/min-inline-size that changes the segmented layout; div+role="group" carries the same semantics */}
      <div class="ui-lang-toggle" role="group" aria-label={GROUP_LABELS[props.lang]} dir="ltr">
        <For each={primary()}>
          {(l) => (
            <button
              type="button"
              class={{ active: props.lang === l }}
              aria-pressed={props.lang === l ? 'true' : 'false'}
              onClick={() => pick(l)}
            >
              {LABELS[l]}
            </button>
          )}
        </For>
        <Show when={extras().length > 0}>
          <span class="ui-lang-divider" aria-hidden="true" />
          <button
            ref={triggerEl}
            type="button"
            class={{ 'ui-lang-more': true, active: activeExtra() !== undefined }}
            aria-haspopup="menu"
            aria-expanded={open() ? 'true' : 'false'}
            aria-label={
              activeExtra()
                ? `${NATIVE_NAMES[activeExtra()!]} — ${MORE_LABELS[props.lang]}`
                : MORE_LABELS[props.lang]
            }
            title={MORE_LABELS[props.lang]}
            onClick={() => setOpen((v) => !v)}
          >
            <Show when={activeExtra()}>{(l) => <span>{LABELS[l()]}</span>}</Show>
            <svg
              class="ui-lang-caret"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M3 4.5L6 7.5L9 4.5" />
            </svg>
          </button>
        </Show>
      </div>
      <Show when={open() && extras().length > 0}>
        <div
          ref={menuEl}
          class="ui-lang-menu"
          role="menu"
          aria-label={MORE_LABELS[props.lang]}
          onKeyDown={onMenuKeyDown}
        >
          <div
            class="ui-lang-menu-heading"
            role="presentation"
            dir={props.lang === 'he' ? 'rtl' : 'ltr'}
          >
            {MORE_LABELS[props.lang]}
          </div>
          <For each={extras()}>
            {(l) => (
              <button
                type="button"
                role="menuitemradio"
                aria-checked={props.lang === l ? 'true' : 'false'}
                class={{ 'ui-lang-menu-item': true, active: props.lang === l }}
                dir="ltr"
                onClick={() => pick(l)}
              >
                <span class="ui-lang-menu-left">
                  <span class="ui-lang-menu-code">{LABELS[l]}</span>
                  <span>{NATIVE_NAMES[l]}</span>
                </span>
                <Show when={props.lang === l}>
                  <svg
                    class="ui-lang-menu-check"
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M2.5 7.5L5.5 10.5L11.5 3.5" />
                  </svg>
                </Show>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
