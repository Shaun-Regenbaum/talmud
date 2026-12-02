/**
 * #about — the project's front door for people rather than for study: a short
 * signed letter from the author and the two ways in. Laid out like the introduction to a sefer: one reading
 * column with marginalia in the left margin. The technical story lives on
 * #howitworks and in docs/, not here.
 *
 * The letter is written in English. A French translation sits beside it (shown
 * when the app is in French); Hebrew readers get the English. The page is LTR
 * even when the app is in Hebrew.
 */
import { type JSX, Show } from 'solid-js';
import { lang } from './i18n';

const REPO = 'https://github.com/Shaun-Regenbaum/talmud';

function Ext(props: { href: string; children: JSX.Element }): JSX.Element {
  return (
    <a href={props.href} target="_blank" rel="noreferrer">
      {props.children}
    </a>
  );
}

function He(props: { children: string }): JSX.Element {
  return (
    <span class="read-he" lang="he" dir="rtl">
      {props.children}
    </span>
  );
}

export function AboutPage(): JSX.Element {
  const fr = () => lang() === 'fr';
  return (
    <main class="read-page" dir="ltr">
      <header class="read-head">
        <div class="read-margin read-margin-plain">{fr() ? 'À propos' : 'About'}</div>
        <div class="read-head-row">
          <a href="#daf" class="read-wordmark">
            Talmud.dev
          </a>
          <nav class="read-nav" aria-label="Site">
            <a href="#daf">{fr() ? 'Lecteur' : 'Reader'}</a>
            <a href="#tutorial">{fr() ? 'Visite' : 'Tour'}</a>
            <a href="#howitworks">{fr() ? 'Comment ça marche' : 'How it works'}</a>
            <a href="#changelog">{fr() ? 'Nouveautés' : 'Changelog'}</a>
            <a href={REPO} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
        </div>
      </header>

      <section class="read-sec read-hero">
        <div class="read-margin">
          <span class="read-letter read-letter-big" lang="he">
            תלמוד
          </span>
          {fr() ? "Une application d'étude " : 'A learning app '}
          <br />
          {fr() ? 'pour la Guemara' : 'for Gemara'}
        </div>
        <div class="read-col read-letter-body">
          <Show
            when={fr()}
            fallback={
              <>
                <h1 class="read-sr">About Talmud.dev</h1>
                <p class="read-drop">
                  Talmud.dev is an app I built for myself. It started at Georgia Tech in 2019 with
                  Dan Jutan as an exploration of what a proper digital Talmud would look like. We
                  built a tzurat-hadaf library for Sefaria. Since then, I have been continually
                  improving it. All the code is open source and it is provided for free for anyone
                  that wants to use it however they want.
                </p>
                <p>
                  Its goal is to make it easier to learn by answering the questions that naturally
                  arise on a daf. What does <He>תְּרוּמָה</He> (terumah, the priests' portion) mean
                  here? Who was <He>רַבִּי אֱלִיעֶזֶר</He>, and why is he arguing with <He>רַבָּן גַּמְלִיאֵל</He>?
                  Which <He>פָּסוּק</He> is the Gemara quoting half of, and how is it reading it?
                </p>
                <p>
                  Most of the notes are written by AI, based on the daf and the commentaries on it.
                  So every note tells you where it came from, and you can check it against the text.
                  Occasionally they are wrong, so please{' '}
                  <Ext href={`${REPO}/issues/new/choose`}>report it</Ext> if you find something and
                  I'll fix it (but it is quite rare).
                </p>
              </>
            }
          >
            <>
              <h1 class="read-sr">À propos de Talmud.dev</h1>
              <p class="read-drop">
                Talmud.dev est une application que j'ai construite pour moi-même. Elle est née à
                Georgia Tech en 2019, avec Dan Jutan, comme une exploration de ce que pourrait être
                un vrai Talmud numérique. Nous avons construit pour Sefaria une bibliothèque de
                tzurat-hadaf (la mise en page de la page du Talmud). Depuis, je ne cesse de
                l'améliorer. Tout le code est open source et gratuit : chacun peut l'utiliser comme
                il l'entend.
              </p>
              <p>
                Son but est de faciliter l'étude en répondant aux questions qui surgissent
                naturellement sur un daf. Que signifie <He>תְּרוּמָה</He> (terouma, la part des prêtres)
                ici ? Qui était <He>רַבִּי אֱלִיעֶזֶר</He>, et pourquoi discute-t-il avec{' '}
                <He>רַבָּן גַּמְלִיאֵל</He> ? De quel <He>פָּסוּק</He> la Guemara cite-t-elle la moitié, et
                comment le lit-elle ?
              </p>
              <p>
                La plupart des notes sont écrites par une IA, à partir du daf et de ses
                commentaires. Chaque note indique donc d'où elle vient, et vous pouvez la vérifier
                dans le texte. Il arrive qu'elles soient fausses : si vous en trouvez une, merci de
                la <Ext href={`${REPO}/issues/new/choose`}>signaler</Ext> et je la corrigerai (c'est
                assez rare).
              </p>
            </>
          </Show>
          <p class="read-sig">Shaun</p>
          <div class="read-ctas">
            <a href="#daf" class="read-btn is-fill">
              {fr() ? 'Ouvrir le lecteur' : 'Open the reader'}
            </a>
            <a href="#tutorial" class="read-btn">
              {fr() ? 'Faire la visite de cinq minutes' : 'Take the five-minute tour'}
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
