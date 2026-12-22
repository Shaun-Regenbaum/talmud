/**
 * Authentic `tanach.dev`-style reading view for non-Talmud items:
 *   - `mikraot-gedolot` (Chumash + Rashi): Framed Mikraot Gedolot spread using `DafRenderer`
 *     (centered pasuk with Hebrew verse numbers + Rashi wrapping beside it).
 *   - `tanach-scroll` (Mishnah, Topical Search-First source sheets, and Custom Uploads):
 *     Calm parchment scroll typography (`Noto Serif Hebrew` / `Spectral`), ruby verse numerals,
 *     two-level speech highlight (soft region band + bright active phrase), and clickable
 *     inline contextual anchor underlines + quiet margin badges.
 */

import { createEffect, createMemo, For, onCleanup, Show } from 'solid-js';
import { DafRenderer } from '../../lib/daf-render/solid/DafRenderer';
import {
  anchorKindLabel,
  type DemoContextualAnchor,
  type DemoDocument,
  type DemoSegment,
  type HighlightState,
  type LayoutStyle,
} from './catalogTypes';
import { IconNote } from './icons';

const HE_NUMS = [
  '',
  'א',
  'ב',
  'ג',
  'ד',
  'ה',
  'ו',
  'ז',
  'ח',
  'ט',
  'י',
  'יא',
  'יב',
  'יג',
  'יד',
  'טו',
  'טז',
  'יז',
  'יח',
  'יט',
  'כ',
  'כא',
  'כב',
  'כג',
  'כד',
  'כה',
];

function heNum(n: number): string {
  return HE_NUMS[n] ?? String(n);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&thinsp;/gi, '\u2009')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRashiHtml(text: string): string {
  const dash = text.indexOf(' - ');
  if (dash > 0 && dash < 48) {
    return `<strong>${escapeHtml(text.slice(0, dash))}</strong>${escapeHtml(text.slice(dash))}`;
  }
  return escapeHtml(text);
}

function renderHighlightedSegment(
  seg: DemoSegment,
  focusRange: [number, number] | null,
  focusHeld: boolean,
  isRashi: boolean,
): string {
  const txt = seg.text;
  if (focusRange && focusRange[1] > focusRange[0] && focusRange[1] <= txt.length) {
    const before = escapeHtml(txt.slice(0, focusRange[0]));
    const mid = escapeHtml(txt.slice(focusRange[0], focusRange[1]));
    const after = escapeHtml(txt.slice(focusRange[1]));
    return `${before}<mark class="fa-speech-hl${focusHeld ? ' held' : ''}">${mid}</mark>${after}`;
  }
  return isRashi ? formatRashiHtml(txt) : escapeHtml(txt);
}

export function TanachPageView(props: {
  layoutStyle: LayoutStyle;
  documents: DemoDocument[];
  highlight: HighlightState | null;
  anchors: DemoContextualAnchor[];
  activeAnchorId: string | null;
  showEnglish?: boolean;
  onClickAnchor: (anchor: DemoContextualAnchor) => void;
  onClickSegment?: (segId: string) => void;
  autoScroll?: boolean;
}) {
  // Pair main docs with matching commentary (Rashi / Bartenura)
  const docGroups = createMemo(() => {
    const groups: Array<{ title: string; main: DemoDocument; commentary: DemoDocument | null }> =
      [];
    const used = new Set<string>();
    for (const d of props.documents) {
      if (used.has(d.id) || d.sourceKind === 'commentary') continue;
      used.add(d.id);
      const rashi =
        props.documents.find(
          (c) =>
            !used.has(c.id) &&
            c.sourceKind === 'commentary' &&
            (c.title.endsWith(d.title) || c.id.endsWith(d.id)),
        ) ??
        props.documents.find(
          (c) => !used.has(c.id) && (c.sourceKind === 'commentary' || c.title.includes('Rashi')),
        );
      if (rashi) used.add(rashi.id);
      groups.push({ title: d.title, main: d, commentary: rashi ?? null });
    }
    for (const d of props.documents) {
      if (!used.has(d.id)) groups.push({ title: d.title, main: d, commentary: null });
    }
    return groups;
  });

  const activeDocId = createMemo(
    () => props.highlight?.focus?.docId ?? props.highlight?.region?.docId ?? null,
  );

  const firstGroup = createMemo(() => docGroups()[0] ?? null);

  // Index anchors by segmentId so every anchored verse shows a crisp clickable pill + underline
  const anchorsBySeg = createMemo(() => {
    const map = new Map<string, DemoContextualAnchor[]>();
    for (const a of props.anchors) {
      if (!a.segmentId) continue;
      const list = map.get(a.segmentId) ?? [];
      list.push(a);
      map.set(a.segmentId, list);
    }
    return map;
  });

  let containerRef: HTMLDivElement | undefined;
  let lastScrollSeg = '';

  createEffect(
    () => props.highlight?.focus?.segmentId ?? props.highlight?.region?.segmentId ?? '',
    (segId) => {
      if (props.autoScroll === false || !segId || segId === lastScrollSeg || !containerRef) return;
      lastScrollSeg = segId;
      requestAnimationFrame(() => {
        const target =
          containerRef?.querySelector<HTMLElement>('.fa-speech-hl') ??
          containerRef?.querySelector<HTMLElement>(`[data-seg-id="${CSS.escape(segId)}"]`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
  );

  createEffect(
    () => containerRef,
    (el) => {
      if (!el) return;
      const onClick = (e: MouseEvent) => {
        if ((e.target as HTMLElement | null)?.closest('.fa-anchor-chip')) return;
        const row = (e.target as HTMLElement | null)?.closest<HTMLElement>('.fa-verse-row');
        const segId = row?.dataset.segId;
        if (segId) props.onClickSegment?.(segId);
      };
      el.addEventListener('click', onClick);
      onCleanup(() => el.removeEventListener('click', onClick));
    },
  );

  // Mikraot Gedolot spread strings for Chumash + Rashi
  const mgMainHtml = createMemo(() => {
    const g = firstGroup();
    if (!g) return ' ';
    const hl = props.highlight;
    return g.main.segments
      .map((seg, i) => {
        const isFoc = hl?.focus?.segmentId === seg.id;
        const isReg = hl?.region?.segmentId === seg.id;
        const hasAnc = anchorsBySeg().has(seg.id);
        const cls = ['fa-mg-seg', isReg ? 'fa-reg-active' : '', hasAnc ? 'fa-has-anchor' : '']
          .filter(Boolean)
          .join(' ');
        const inner = renderHighlightedSegment(
          seg,
          isFoc ? (hl?.focus?.charRange ?? [0, seg.text.length]) : null,
          hl?.focus?.state === 'held',
          false,
        );
        return `<span class="${cls}" data-seg-id="${escapeHtml(seg.id)}"><span class="fa-vnum">${heNum(i + 1)}</span> ${inner}</span>`;
      })
      .join(' ');
  });

  const mgRashiHtml = createMemo(() => {
    const g = firstGroup();
    if (!g?.commentary) return ' ';
    const hl = props.highlight;
    return (
      g.commentary.segments
        .map((seg) => {
          const isFoc = hl?.focus?.segmentId === seg.id;
          const isReg = hl?.region?.segmentId === seg.id;
          const inner = renderHighlightedSegment(
            seg,
            isFoc ? (hl?.focus?.charRange ?? [0, seg.text.length]) : null,
            hl?.focus?.state === 'held',
            true,
          );
          return `<span class="fa-mg-seg ${isReg ? 'fa-reg-active' : ''}" data-seg-id="${escapeHtml(seg.id)}">${inner}</span>`;
        })
        .join(' ') || ' '
    );
  });

  const scrollToSource = (docId: string) => {
    const sec = containerRef?.querySelector<HTMLElement>(`[data-source-id="${CSS.escape(docId)}"]`);
    sec?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div class="fa-tanach-wrap" ref={containerRef}>
      <Show
        when={props.layoutStyle === 'mikraot-gedolot' && firstGroup()?.commentary}
        fallback={
          <article class="fa-tanach-scroll-card">
            <Show when={docGroups().length > 1}>
              <nav class="fa-sheet-toc" aria-label="Sources on this sheet">
                <span class="fa-sheet-toc-lbl">Source Sheet ({docGroups().length} sources)</span>
                <div class="fa-sheet-toc-pills">
                  <For each={docGroups()}>
                    {(g, idx) => {
                      const isActive = () =>
                        activeDocId() === g.main.id || activeDocId() === g.commentary?.id;
                      return (
                        <button
                          type="button"
                          class={{ 'fa-amud-tab': true, active: isActive() }}
                          onClick={() => scrollToSource(g.main.id)}
                        >
                          <span class="fa-sheet-num">{idx() + 1}.</span> {g.title}
                        </button>
                      );
                    }}
                  </For>
                </div>
              </nav>
            </Show>

            <For each={docGroups()}>
              {(g, groupIdx) => {
                const isGroupActive = () =>
                  activeDocId() === g.main.id || activeDocId() === g.commentary?.id;
                return (
                  <section
                    class={{
                      'fa-source-section': true,
                      'is-active-source': isGroupActive(),
                    }}
                    data-source-id={g.main.id}
                  >
                    <header class="fa-tanach-head">
                      <h2>
                        <Show when={docGroups().length > 1}>
                          <span class="fa-source-idx">{groupIdx() + 1}</span>
                        </Show>
                        {g.title}
                      </h2>
                      <span>
                        {g.main.language === 'he' ? 'Tanach Style · Hebrew' : 'Source Sheet'}
                      </span>
                    </header>

                    <div class={{ 'fa-tanach-columns': Boolean(g.commentary) }}>
                      <div
                        class={{
                          'fa-tanach-flow': true,
                          'is-ltr': g.main.language !== 'he',
                        }}
                        dir={g.main.language === 'he' ? 'rtl' : 'ltr'}
                      >
                        <For each={g.main.segments}>
                          {(seg, idx) => {
                            const isReg = () => props.highlight?.region?.segmentId === seg.id;
                            const regHeld = () => props.highlight?.region?.state === 'held';
                            const isFoc = () => props.highlight?.focus?.segmentId === seg.id;
                            const focRange = () =>
                              isFoc()
                                ? (props.highlight?.focus?.charRange ?? [0, seg.text.length])
                                : null;
                            const segAnchors = () => anchorsBySeg().get(seg.id) ?? [];

                            return (
                              <div
                                class={{
                                  'fa-verse-row': true,
                                  'is-region': isReg(),
                                  'is-held': isReg() && regHeld(),
                                  'has-anchor': segAnchors().length > 0,
                                }}
                                data-seg-id={seg.id}
                              >
                                <span class="fa-vnum">
                                  {g.main.language === 'he' ? heNum(idx() + 1) : `${idx() + 1}.`}
                                </span>
                                <span
                                  class="fa-verse-text"
                                  innerHTML={renderHighlightedSegment(
                                    seg,
                                    focRange(),
                                    props.highlight?.focus?.state === 'held',
                                    false,
                                  )}
                                />
                                <Show when={segAnchors().length > 0}>
                                  <span class="fa-inline-anchors" dir="ltr">
                                    <For each={segAnchors()}>
                                      {(anc) => (
                                        <button
                                          type="button"
                                          class={{
                                            'fa-anchor-chip': true,
                                            active: anc.id === props.activeAnchorId,
                                          }}
                                          title={`${anchorKindLabel(anc.kind)}: ${anc.title}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            props.onClickAnchor(anc);
                                          }}
                                        >
                                          <IconNote size={11} />
                                          <span>{anc.title}</span>
                                        </button>
                                      )}
                                    </For>
                                  </span>
                                </Show>
                                <Show when={props.showEnglish && seg.altText}>
                                  <div class="fa-en-sub" dir="ltr">
                                    {seg.altText}
                                  </div>
                                </Show>
                              </div>
                            );
                          }}
                        </For>
                      </div>

                      <Show when={g.commentary}>
                        {(comm) => (
                          <aside class="fa-tanach-rashi" dir="rtl">
                            <div class="fa-rashi-label">
                              {comm().title.toLowerCase().includes('bartenura')
                                ? 'ברטנורא · Bartenura'
                                : comm().title.toLowerCase().includes('rashi')
                                  ? 'רש״י · Rashi'
                                  : comm().title}
                            </div>
                            <For each={comm().segments}>
                              {(seg) => {
                                const isReg = () => props.highlight?.region?.segmentId === seg.id;
                                const isFoc = () => props.highlight?.focus?.segmentId === seg.id;
                                const focRange = () =>
                                  isFoc()
                                    ? (props.highlight?.focus?.charRange ?? [0, seg.text.length])
                                    : null;
                                return (
                                  <div
                                    class={{ 'fa-rashi-item': true, 'is-region': isReg() }}
                                    data-seg-id={seg.id}
                                    innerHTML={renderHighlightedSegment(
                                      seg,
                                      focRange(),
                                      props.highlight?.focus?.state === 'held',
                                      true,
                                    )}
                                  />
                                );
                              }}
                            </For>
                          </aside>
                        )}
                      </Show>
                    </div>
                  </section>
                );
              }}
            </For>
          </article>
        }
      >
        <Show when={firstGroup()}>
          {(g) => (
            <article class="fa-daf-paper fa-mg-paper">
              <div class="fa-daf-header" style={{ 'margin-bottom': '16px' }}>
                <div class="fa-daf-title">
                  <strong>{g().title}</strong>
                  <span>Mikraot Gedolot · Tanach.dev Style</span>
                </div>
              </div>
              <DafRenderer
                main={mgMainHtml()}
                inner={mgRashiHtml()}
                outer=" "
                amud="a"
                options={{
                  contentWidth: 760,
                  fontFamily: {
                    main: 'Noto Serif Hebrew',
                    inner: 'Frank Ruhl Libre',
                    outer: 'Frank Ruhl Libre',
                  },
                  fontSize: { main: 18, side: 13 },
                  lineHeight: { main: 27, side: 18.5 },
                }}
              />
              <Show when={props.anchors.length > 0}>
                <div class="fa-mg-anchor-strip" dir="ltr">
                  <For each={props.anchors}>
                    {(anc) => (
                      <button
                        type="button"
                        class={{
                          'fa-anchor-chip': true,
                          active: anc.id === props.activeAnchorId,
                        }}
                        onClick={() => props.onClickAnchor(anc)}
                      >
                        <IconNote size={11} />
                        <span>{anc.title}</span>
                      </button>
                    )}
                  </For>
                </div>
              </Show>
            </article>
          )}
        </Show>
      </Show>
    </div>
  );
}
