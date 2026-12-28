import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { CHANGELOG, type ChangelogEntry } from './changelog';
import './changelog.css';

export function changelogDays(entries: ChangelogEntry[]) {
  const days: { date: string; items: ChangelogEntry[] }[] = [];
  for (const entry of entries) {
    const last = days.at(-1);
    if (last?.date === entry.date) last.items.push(entry);
    else days.push({ date: entry.date, items: [entry] });
  }
  return days;
}

const labels = {
  en: {
    title: 'What changed',
    intro: 'One release history for Talmud and Tanach.',
    reader: 'Back to reader',
    nav: 'Readers',
  },
  he: {
    title: 'מה השתנה',
    intro: 'יומן שינויים משותף לתלמוד ולתנ״ך.',
    reader: 'חזרה לקורא',
    nav: 'אתרי הלימוד',
  },
  fr: {
    title: 'Nouveautés',
    intro: 'Un même historique des changements pour le Talmud et le Tanakh.',
    reader: 'Retour à la lecture',
    nav: 'Lecteurs',
  },
  es: {
    title: 'Novedades',
    intro: 'Un historial de cambios común para Talmud y Tanaj.',
    reader: 'Volver a la lectura',
    nav: 'Lectores',
  },
  ru: {
    title: 'Что изменилось',
    intro: 'Общая история обновлений Талмуда и Танаха.',
    reader: 'Назад к чтению',
    nav: 'Сайты',
  },
  it: {
    title: 'Novità',
    intro: 'Una cronologia comune degli aggiornamenti di Talmud e Tanakh.',
    reader: 'Torna alla lettura',
    nav: 'Siti',
  },
};

export function ChangelogPage(props: {
  lang?: string;
  readerHref: string;
  links?: { href: string; label: string }[];
}): JSX.Element {
  const text = () =>
    props.lang === 'he'
      ? labels.he
      : props.lang === 'fr'
        ? labels.fr
        : props.lang === 'es'
          ? labels.es
          : props.lang === 'ru'
            ? labels.ru
            : props.lang === 'it'
              ? labels.it
              : labels.en;
  return (
    <main class="reader-changelog" dir="ltr">
      <header class="reader-changelog-header">
        <h1>{text().title}</h1>
        <p>{text().intro}</p>
        <nav aria-label={text().nav}>
          <a href={props.readerHref}>{text().reader}</a>
          <For each={props.links}>{(link) => <a href={link.href}>{link.label}</a>}</For>
        </nav>
      </header>
      <For each={changelogDays(CHANGELOG)}>
        {(day) => (
          <section class="reader-changelog-day" aria-label={day.date}>
            <time datetime={day.date}>
              {new Date(`${day.date}T12:00:00Z`).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                timeZone: 'UTC',
              })}
            </time>
            <div>
              <For each={day.items}>
                {(entry) => (
                  <article>
                    <h2>{entry.title}</h2>
                    <p>
                      {entry.body}
                      {entry.pr ? (
                        <>
                          {' '}
                          <a
                            href={`https://github.com/Shaun-Regenbaum/talmud/pull/${entry.pr}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            #{entry.pr}
                          </a>
                        </>
                      ) : null}
                    </p>
                  </article>
                )}
              </For>
            </div>
          </section>
        )}
      </For>
    </main>
  );
}
