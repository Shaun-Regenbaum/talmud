/**
 * Authentic straight-up Vilna Tzurat HaDaf view for Gemara items on demo.talmud.dev.
 *
 * Fetches the real printed Vilna text (main Gemara + Rashi + Tosafot) from `/api/daf/:tractate/:page`,
 * prepares it with `prepareDafTexts` (the exact same pipeline as talmud.dev), and renders it
 * with the real `DafRenderer` (`Mekorot Vilna` + `Mekorot Rashi` fonts, stairs geometry).
 *
 * Paints:
 *   - Two-level speech highlights (soft region tint on the current segment + sharp gold focus on
 *     the exact spoken words in Gemara `.daf-main` or Rashi `.daf-inner`).
 *   - Subtle clickable dotted underlines on contextual anchor spots (filtered by Anchor Sensitivity).
 */

import { createResource } from '@corpus/ui/resource';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import type { Amud } from '../../lib/daf-render/core/types';
import { DafRenderer } from '../../lib/daf-render/solid/DafRenderer';
import type { ReaderDaf } from '../dafCommentary';
import { prepareDafTexts } from '../prepareDaf';
import type { DemoContextualAnchor, HighlightState } from './catalogTypes';
import { letters, printedWordRange } from './printedMatch';

async function fetchPrintedDaf(loc: { tractate: string; page: string }): Promise<ReaderDaf> {
  const path = `/api/daf/${encodeURIComponent(loc.tractate)}/${encodeURIComponent(loc.page)}`;
  const r = await fetch(path);
  if (r.ok) return (await r.json()) as ReaderDaf;
  // Local Vite dev fallback when worker proxy isn't mounted
  const fallback = await fetch(`https://talmud.dev${path}`);
  if (!fallback.ok) throw new Error(`Could not load ${loc.tractate} ${loc.page}`);
  return (await fallback.json()) as ReaderDaf;
}

/** Find a flexible word-range match inside printed Vilna words (tolerates minor Sefaria/Vilna drift). */
function findVilnaWordRange(
  words: string[],
  quote: string,
  preferWordIdx?: number,
): [number, number] | null {
  if (!quote.trim() || !words.length) return null;
  const exact = printedWordRange(words, quote);
  if (exact) return exact;

  // Fallback: match the longest 2–4 word window of normalized Hebrew letters
  const qNorm = quote
    .split(/\s+/)
    .map(letters)
    .filter((w) => w.length >= 2);
  if (qNorm.length < 2) return null;
  const wNorm = words.map(letters);

  for (let win = Math.min(4, qNorm.length); win >= 2; win--) {
    for (let qi = 0; qi <= qNorm.length - win; qi++) {
      const sub = qNorm.slice(qi, qi + win);
      const hits: number[] = [];
      for (let wi = 0; wi <= wNorm.length - win; wi++) {
        let ok = true;
        for (let k = 0; k < win; k++) {
          if (wNorm[wi + k] !== sub[k]) {
            ok = false;
            break;
          }
        }
        if (ok) hits.push(wi);
      }
      if (hits.length === 1) {
        return [hits[0], Math.min(words.length, hits[0] + qNorm.length)];
      }
      if (hits.length > 1 && hits.length <= 4) {
        const bestHit =
          preferWordIdx !== undefined
            ? hits.reduce((best, h) =>
                Math.abs(h - preferWordIdx) < Math.abs(best - preferWordIdx) ? h : best,
              )
            : hits[0];
        return [bestHit, Math.min(words.length, bestHit + qNorm.length)];
      }
    }
  }
  return null;
}

function segmentIndexFromRef(ref: string | undefined): number | null {
  if (!ref) return null;
  const m = /:(\d+)$/.exec(ref.trim());
  return m ? Math.max(0, Number(m[1]) - 1) : null;
}

function pageFromRef(ref: string | undefined): string | null {
  if (!ref) return null;
  const m = /(\d+[ab])(?::|\b)/.exec(ref);
  return m ? m[1] : null;
}

function dafWidth(): number {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  return Math.min(820, Math.max(330, vw - 48));
}

export function TzuratHaDafView(props: {
  tractate: string;
  pages: string[];
  activePage: string;
  onSelectPage: (page: string) => void;
  highlight: HighlightState | null;
  anchors: DemoContextualAnchor[];
  activeAnchorId: string | null;
  onClickAnchor: (anchor: DemoContextualAnchor) => void;
  autoScroll?: boolean;
}) {
  const [daf] = createResource(
    () => ({ tractate: props.tractate, page: props.activePage }),
    fetchPrintedDaf,
  );
  const [width, setWidth] = createSignal(dafWidth());

  if (typeof window !== 'undefined') {
    const onResize = () => setWidth(dafWidth());
    window.addEventListener('resize', onResize);
    onCleanup(() => window.removeEventListener('resize', onResize));
  }

  const prepared = createMemo(() => {
    const d = daf();
    if (!d) return null;
    return prepareDafTexts(d, props.activePage === '2a');
  });

  const amud = createMemo<Amud>(() => (props.activePage.endsWith('b') ? 'b' : 'a'));
  const dafOptions = createMemo(() => {
    const w = width();
    const compact = w < 560;
    return {
      contentWidth: w,
      fontFamily: {
        main: 'Mekorot Vilna',
        inner: 'Mekorot Rashi',
        outer: 'Mekorot Rashi',
      },
      fontSize: {
        main: compact ? 13.5 : 16,
        side: compact ? 10 : 11.5,
      },
      lineHeight: {
        main: compact ? 18 : 22,
        side: compact ? 13.5 : 15.5,
      },
    };
  });

  let hostRef: HTMLDivElement | undefined;
  let lastScrollKey = '';

  const paintSpeechAndAnchors = () => {
    if (!hostRef) return;

    // 1. Clear previous speech highlight classes
    hostRef.querySelectorAll('.fa-daf-region, .fa-daf-focus, .fa-daf-held').forEach((el) => {
      el.classList.remove('fa-daf-region', 'fa-daf-focus', 'fa-daf-held');
    });

    // 2. Paint contextual anchor underlines on matching words on this amud
    hostRef.querySelectorAll<HTMLElement>('.fa-anchor-word').forEach((el) => {
      el.classList.remove('fa-anchor-word', 'fa-anchor-word-active');
      delete el.dataset.anchorId;
    });

    const mainWords = [...hostRef.querySelectorAll<HTMLElement>('.daf-main .daf-word')];
    const mainTexts = mainWords.map((w) => w.textContent ?? '');
    const rashiWords = [...hostRef.querySelectorAll<HTMLElement>('.daf-inner .daf-word')];
    const rashiTexts = rashiWords.map((w) => w.textContent ?? '');
    const tosafotWords = [...hostRef.querySelectorAll<HTMLElement>('.daf-outer .daf-word')];
    const tosafotTexts = tosafotWords.map((w) => w.textContent ?? '');

    const pickColumn = (ref: string | undefined) => {
      const lower = (ref ?? '').toLowerCase();
      if (lower.includes('tosafot'))
        return { pool: tosafotWords, texts: tosafotTexts, isSide: true };
      if (lower.includes('rashi')) return { pool: rashiWords, texts: rashiTexts, isSide: true };
      return { pool: mainWords, texts: mainTexts, isSide: false };
    };

    for (const anc of props.anchors) {
      const ancPage = pageFromRef(anc.ref);
      if (ancPage && ancPage !== props.activePage) continue;
      const { pool, texts } = pickColumn(anc.ref);
      const range = anc.quote ? findVilnaWordRange(texts, anc.quote) : null;
      if (range) {
        const end = Math.min(range[1], range[0] + 6);
        for (let i = range[0]; i < end; i++) {
          pool[i].classList.add('fa-anchor-word');
          if (anc.id === props.activeAnchorId) pool[i].classList.add('fa-anchor-word-active');
          pool[i].dataset.anchorId = anc.id;
        }
      }
    }

    // 3. Paint two-level Region + Focus highlight on the real printed Vilna words!
    const hl = props.highlight;
    if (!hl) return;

    const reg = hl.region;
    const foc = hl.focus;
    let scrollTarget: HTMLElement | null = null;

    if (reg) {
      const regPage = pageFromRef(reg.ref);
      if (!regPage || regPage === props.activePage) {
        const { isSide } = pickColumn(reg.ref);
        if (!isSide) {
          const segIdx = segmentIndexFromRef(reg.ref);
          if (segIdx !== null) {
            const segWords = hostRef.querySelectorAll<HTMLElement>(
              `.daf-main .daf-word[data-seg="${segIdx}"]`,
            );
            segWords.forEach((w) => {
              w.classList.add('fa-daf-region');
              if (reg.state === 'held') w.classList.add('fa-daf-held');
            });
            if (segWords.length > 0) scrollTarget = segWords[0];
          }
        }
      }
    }

    if (foc?.quote) {
      const focPage = pageFromRef(foc.ref);
      if (!focPage || focPage === props.activePage) {
        const { pool, texts, isSide } = pickColumn(foc.ref);
        let preferIdx: number | undefined;
        if (!isSide) {
          const segIdx = segmentIndexFromRef(foc.ref);
          if (segIdx !== null) {
            const firstSegWord = hostRef.querySelector<HTMLElement>(
              `.daf-main .daf-word[data-seg="${segIdx}"]`,
            );
            if (firstSegWord) {
              const idx = pool.indexOf(firstSegWord);
              if (idx >= 0) preferIdx = idx;
            }
          }
        }
        const range = findVilnaWordRange(texts, foc.quote, preferIdx);
        if (range) {
          for (let i = range[0]; i < range[1]; i++) {
            pool[i].classList.add('fa-daf-focus');
            if (foc.state === 'held') pool[i].classList.add('fa-daf-held');
          }
          scrollTarget = pool[range[0]];
        }
      }
    }

    const scrollKey = `${foc?.ref ?? reg?.ref ?? ''}:${foc?.quote?.slice(0, 20) ?? ''}`;
    if (props.autoScroll !== false && scrollTarget && scrollKey && scrollKey !== lastScrollKey) {
      lastScrollKey = scrollKey;
      scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  createEffect(
    () => [prepared(), props.highlight, props.anchors, props.activeAnchorId, props.activePage],
    () => {
      requestAnimationFrame(() => requestAnimationFrame(paintSpeechAndAnchors));
    },
  );

  createEffect(
    () => prepared(),
    () => {
      const el = hostRef;
      if (!el) return;
      const onClick = (e: MouseEvent) => {
        const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('.fa-anchor-word');
        const ancId = target?.dataset.anchorId;
        if (!ancId) return;
        const found = props.anchors.find((a) => a.id === ancId);
        if (found) props.onClickAnchor(found);
      };
      el.addEventListener('click', onClick);
      onCleanup(() => el.removeEventListener('click', onClick));
    },
  );

  return (
    <div class="fa-daf-wrap">
      <div class="fa-daf-header">
        <div class="fa-daf-title">
          <strong>
            {props.tractate} {props.activePage}
          </strong>
          <span>Tzurat HaDaf · Gemara, Rashi &amp; Tosafot</span>
        </div>
        <Show when={props.pages.length > 1}>
          <div class="fa-amud-tabs">
            <For each={props.pages}>
              {(pg) => (
                <button
                  type="button"
                  class={{ 'fa-amud-tab': true, active: pg === props.activePage }}
                  onClick={() => props.onSelectPage(pg)}
                >
                  {props.tractate} {pg}
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>

      <Show
        when={prepared()}
        fallback={
          <div class="fa-daf-loading">
            {daf.error
              ? `Could not load Vilna page (${String(daf.error)})`
              : 'Typesetting Vilna Tzurat HaDaf...'}
          </div>
        }
      >
        {(p) => (
          <div class="fa-daf-paper" ref={hostRef}>
            <DafRenderer
              main={p().main}
              inner={p().inner}
              outer={p().outer}
              amud={amud()}
              options={dafOptions()}
              onLayout={() => requestAnimationFrame(paintSpeechAndAnchors)}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
