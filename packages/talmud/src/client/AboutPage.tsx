/**
 * /about — the project's front door for people rather than for study: a short
 * signed letter from the author, the two ways in, and the sources the app is built on. Laid out like the introduction to a sefer: one reading
 * column with marginalia in the left margin. The technical story lives on
 * /howitworks and in docs/, not here.
 *
 * The letter is written in English. French and Spanish translations are available; Hebrew readers get the English. The page is LTR
 * even when the app is in Hebrew.
 */

import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import { pageHref } from '../lib/routes';
import { lang } from './i18n';
import { readerHref } from './navigate';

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
  const text = (en: string, fr: string, es: string, ru: string, it: string) =>
    lang() === 'ru' ? ru : lang() === 'it' ? it : lang() === 'es' ? es : lang() === 'fr' ? fr : en;
  return (
    <main class="read-page" dir="ltr">
      <header class="read-head">
        <div class="read-margin read-margin-plain">
          {text('About', 'À propos', 'Acerca de', 'О проекте', 'Informazioni')}
        </div>
        <div class="read-head-row">
          <a href={readerHref()} class="read-wordmark">
            Talmud.dev
          </a>
          <nav class="read-nav" aria-label="Site">
            <a href={readerHref()}>{text('Reader', 'Lecteur', 'Lector', 'Чтение', 'Lettore')}</a>
            <a href={pageHref('tutorial')}>
              {text('Tour', 'Visite', 'Recorrido', 'Обзор', 'Tour')}
            </a>
            <a href={pageHref('howitworks')}>
              {text(
                'How it works',
                'Comment ça marche',
                'Cómo funciona',
                'Как это работает',
                'Come funziona',
              )}
            </a>
            <a href={pageHref('changelog')}>
              {text('Changelog', 'Nouveautés', 'Novedades', 'Изменения', 'Novità')}
            </a>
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
          {text(
            'A learning app ',
            "Une application d'étude ",
            'Una aplicación para estudiar ',
            'Приложение для изучения ',
            'Un’app per studiare ',
          )}
          <br />
          {text('for Gemara', 'pour la Guemara', 'la Guemará', 'Гемары', 'la Ghemarà')}
        </div>
        <div class="read-col read-letter-body">
          <Switch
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
            <Match when={lang() === 'fr'}>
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
            </Match>
            <Match when={lang() === 'es'}>
              <h1 class="read-sr">Acerca de Talmud.dev</h1>
              <p class="read-drop">
                Creé Talmud.dev para mi propio estudio. Todo empezó en Georgia Tech en 2019, cuando
                Dan Jutan y yo nos preguntamos cómo sería una buena edición digital del Talmud.
                Creamos para Sefaria una biblioteca de tzurat hadaf que reproduce la disposición de
                la página impresa. Desde entonces he seguido mejorándola. El código es abierto y
                cualquiera puede usarlo gratis como quiera.
              </p>
              <p>
                Quiero facilitar el estudio dando respuesta a las preguntas que surgen al leer un
                daf. ¿Qué significa aquí <He>תְּרוּמָה</He> (terumá, la porción de los sacerdotes)?
                ¿Quién era <He>רַבִּי אֱלִיעֶזֶר</He> y por qué discute con <He>רַבָּן גַּמְלִיאֵל</He>? ¿De qué{' '}
                <He>פָּסוּק</He> cita la Guemará solo la mitad y cómo lo interpreta?
              </p>
              <p>
                La mayoría de las notas se redacta con inteligencia artificial a partir del daf y
                sus comentarios. Cada nota indica su fuente para que puedas cotejarla con el texto.
                En ocasiones hay errores. Si encuentras alguno,{' '}
                <Ext href={`${REPO}/issues/new/choose`}>avísame</Ext> y lo corregiré.
              </p>
            </Match>
            <Match when={lang() === 'ru'}>
              <h1 class="read-sr">О Talmud.dev</h1>
              <p class="read-drop">
                Я создал Talmud.dev для собственных занятий. Всё началось в Georgia Tech в 2019
                году, когда мы с Дэном Джутаном решили проверить, каким может быть удобный цифровой
                Талмуд. Мы написали для Sefaria библиотеку вёрстки «цурат ха-даф» — классической
                печатной страницы. С тех пор я постоянно развиваю проект. Весь код открыт и
                бесплатен для любого использования.
              </p>
              <p>
                Цель проекта — упростить изучение, отвечая на вопросы, которые естественно возникают
                на листе. Что здесь означает <He>תְּרוּמָה</He> (трума, приношение коэнам)? Кем был{' '}
                <He>רַבִּי אֱלִיעֶזֶר</He> и почему он спорит с <He>רַבָּן גַּמְלִיאֵל</He>? Какой <He>פָּסוּק</He>{' '}
                Гемара цитирует лишь наполовину и как его толкует?
              </p>
              <p>
                Большинство заметок написано с помощью ИИ на основе текста листа и комментариев к
                нему. У каждой заметки указан источник, чтобы её можно было сверить с текстом.
                Иногда случаются ошибки — если заметите неточность, пожалуйста,{' '}
                <Ext href={`${REPO}/issues/new/choose`}>сообщите об этом</Ext>, и я всё исправлю.
              </p>
            </Match>
            <Match when={lang() === 'it'}>
              <h1 class="read-sr">Informazioni su Talmud.dev</h1>
              <p class="read-drop">
                Ho creato Talmud.dev per il mio studio personale. Tutto è iniziato al Georgia Tech
                nel 2019 con Dan Jutan, chiedendoci come dovrebbe essere un vero Talmud digitale.
                Abbiamo sviluppato per Sefaria una libreria di tzurat ha-daf che riproduce la pagina
                stampata tradizionale. Da allora continuo a migliorarlo. Tutto il codice è open
                source e gratuito per chiunque voglia usarlo.
              </p>
              <p>
                L’obiettivo è facilitare lo studio rispondendo alle domande che sorgono leggendo un
                daf. Che cosa significa qui <He>תְּרוּמָה</He> (terumà, la parte dei sacerdoti)? Chi era{' '}
                <He>רַבִּי אֱלִיעֶזֶר</He> e perché discute con <He>רַבָּן גַּמְלִיאֵל</He>? Quale <He>פָּסוּק</He>{' '}
                cita solo a metà la Ghemarà e come lo interpreta?
              </p>
              <p>
                La maggior parte delle note è scritta con l’intelligenza artificiale a partire dal
                daf e dai suoi commenti. Ogni nota indica la propria fonte così puoi verificarla nel
                testo. A volte può esserci un errore: se ne trovi uno,{' '}
                <Ext href={`${REPO}/issues/new/choose`}>segnalamelo</Ext> e lo correggerò.
              </p>
            </Match>
          </Switch>
          <p class="read-sig">Shaun</p>
          <div class="read-ctas">
            <a href={readerHref()} class="read-btn is-fill">
              {text(
                'Open the reader',
                'Ouvrir le lecteur',
                'Abrir el lector',
                'Открыть текст',
                'Apri il lettore',
              )}
            </a>
            <a href={pageHref('tutorial')} class="read-btn">
              {text(
                'Take the five-minute tour',
                'Faire la visite de cinq minutes',
                'Hacer el recorrido de cinco minutos',
                'Пройти пятиминутный обзор',
                'Fai il tour di cinque minuti',
              )}
            </a>
          </div>
        </div>
      </section>

      <section class="read-sec">
        <div class="read-margin read-margin-plain">
          {text('Sources', 'Sources', 'Fuentes', 'Источники', 'Fonti')}
        </div>
        <div class="read-col">
          <ul class="read-list is-plain">
            <li>
              <div>
                <div class="read-t">
                  <Ext href="https://www.sefaria.org">Sefaria</Ext>
                </div>
                <div class="read-d">
                  {text(
                    'The Gemara and its commentaries, with the English. The Gemara is the William Davidson Edition (CC-BY-NC). Each commentary keeps its own license.',
                    'La Guemara et ses commentaires, avec l’anglais. La Guemara est l’édition William Davidson (CC-BY-NC). Chaque commentaire garde sa propre licence.',
                    'La Guemará y sus comentarios, con el inglés. La Guemará es la edición William Davidson (CC-BY-NC). Cada comentario conserva su propia licencia.',
                    'Гемара и комментарии с английским переводом. Текст Гемары — издание Уильяма Дэвидсона (CC-BY-NC). Каждый комментарий сохраняет свою лицензию.',
                    'La Ghemarà e i suoi commenti, con il testo inglese. La Ghemarà è la William Davidson Edition (CC-BY-NC). Ogni commento mantiene la propria licenza.',
                  )}
                </div>
              </div>
            </li>
            <li>
              <div>
                <div class="read-t">
                  <Ext href="https://hebrewbooks.org">HebrewBooks.org</Ext>
                </div>
                <div class="read-d">
                  {text(
                    'The text of each daf as it is printed in the Vilna Shas.',
                    'Le texte de chaque daf tel qu’il est imprimé dans le Shas de Vilna.',
                    'El texto de cada daf tal como se imprime en el Shas de Vilna.',
                    'Текст каждого листа в том виде, как он напечатан в Виленском издании Шас.',
                    'Il testo di ogni daf così come è stampato nello Shas di Vilna.',
                  )}
                </div>
              </div>
            </li>
            <li>
              <div>
                <div class="read-t">
                  <Ext href="https://torahapp.org">TorahApp</Ext>
                </div>
                <div class="read-d">
                  {text(
                    'Where each line of the printed page ends, so the lines of the daf match the Vilna page. Line layout made by TorahApp.',
                    'L’endroit où finit chaque ligne de la page imprimée, pour que les lignes du daf suivent la page de Vilna. Mise en page des lignes par TorahApp.',
                    'Dónde termina cada línea de la página impresa, para que las líneas del daf sigan la página de Vilna. Disposición de las líneas hecha por TorahApp.',
                    'Границы строк печатной страницы, чтобы строки листа совпадали с Виленским изданием. Разметка строк — TorahApp.',
                    'Dove termina ogni riga della pagina stampata, così le righe del daf corrispondono all’edizione di Vilna. Impaginazione delle righe di TorahApp.',
                  )}
                </div>
              </div>
            </li>
          </ul>
        </div>
      </section>
    </main>
  );
}
