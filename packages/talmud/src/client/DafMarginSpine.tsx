/**
 * DafMarginSpine — a refined, centered vertical ruler hugging the LEFT edge of
 * the Gemara column across all Vilna layouts (`double-wrap`, `stairs`, and
 * `double-extend`).
 *
 * Alignment rules:
 *   - On narrow lines (beside the left commentary), centers dead-middle in the
 *     white channel between the left commentary text and the Gemara text.
 *   - When the left commentary ends and Gemara lines actually widen past that
 *     channel (Vilna "stairs" or `double-extend`), stops the narrow vertical
 *     bar cleanly at the last narrow line and continues cleanly on the outer
 *     left daf margin (`-9px`) for the wide lines — with NO horizontal cross-bar
 *     underlining Rashi or Tosafot.
 */

import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, For, Show } from 'solid-js';
import type { DafTexts } from '../lib/daf-render/core/types';
import {
  type DafRegion,
  HALACHA_ERA_STYLE,
  REGION_STYLE,
  WEIGHT_STYLE,
  type WeightLens,
} from './dafPhysicalModel';
import { t } from './i18n';

interface SpineSegment {
  x: number;
  y0: number;
  y1: number;
}

interface MeasuredRegionSpine {
  region: DafRegion;
  segments: SpineSegment[];
  anchorTop: number;
  anchorLeft: number;
}

interface Props {
  containerRef: () => HTMLElement | null;
  texts: DafTexts;
  regions: DafRegion[];
  activeIndex: number | null;
  weightLens?: WeightLens;
  hideTooltip?: boolean;
  onSelect: (index: number) => void;
  onHover: (region: DafRegion | null) => void;
}

export default function DafMarginSpine(props: Props): JSX.Element {
  const [items, setItems] = createSignal<MeasuredRegionSpine[]>([]);
  const [canvasSize, setCanvasSize] = createSignal<{ w: number; h: number }>({ w: 0, h: 0 });
  const [hovered, setHovered] = createSignal<MeasuredRegionSpine | null>(null);

  const measure = () => {
    const root = props.containerRef();
    const regs = props.regions;
    if (!root || regs.length === 0) {
      setItems([]);
      return;
    }
    const mainCol = root.querySelector<HTMLElement>('.daf-main .daf-text');
    if (!mainCol) {
      setItems([]);
      return;
    }

    const rootRect = root.getBoundingClientRect();
    const scale = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1;
    const layoutW = root.offsetWidth || rootRect.width / scale;
    const layoutH = root.offsetHeight || rootRect.height / scale;
    setCanvasSize({ w: layoutW, h: layoutH });

    // 1. Identify which side commentary sits on the LEFT of the Gemara
    let leftSpacerBottom = -Infinity;
    let leftSpacerTop = Infinity;
    let leftSpacerRight = 0;
    let leftCommSelector: string | null = null;
    for (const [spacerSel, commSel] of [
      ['.daf-main .daf-outer-mid', '.daf-outer .daf-text'],
      ['.daf-main .daf-inner-mid', '.daf-inner .daf-text'],
    ] as const) {
      const el = root.querySelector<HTMLElement>(spacerSel);
      if (!el) continue;
      if (getComputedStyle(el).float === 'left') {
        const sr = el.getBoundingClientRect();
        leftSpacerTop = (sr.top - rootRect.top) / scale;
        leftSpacerBottom = (sr.bottom - rootRect.top) / scale;
        leftSpacerRight = (sr.right - rootRect.left) / scale;
        leftCommSelector = commSel;
        break;
      }
    }

    // Measure actual rightmost printed word of the left commentary column
    // (within the narrow zone) so we center cleanly in the true visual gutter.
    let leftCommTextRight = leftSpacerRight;
    if (leftCommSelector && leftSpacerBottom > leftSpacerTop) {
      const commEl = root.querySelector<HTMLElement>(leftCommSelector);
      if (commEl) {
        let maxR = -Infinity;
        for (const w of commEl.querySelectorAll<HTMLElement>('.daf-word')) {
          const r = w.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const midY = (r.top + r.bottom) / 2;
          const yLayout = (midY - rootRect.top) / scale;
          if (yLayout < leftSpacerTop || yLayout > leftSpacerBottom) continue;
          const right = (r.right - rootRect.left) / scale;
          if (right <= leftSpacerRight + 12 && right > maxR) maxR = right;
        }
        if (maxR > 0) leftCommTextRight = maxR;
      }
    }

    // 2. Collect every word box inside the center Gemara column
    const segToRegion = new Map<number, number>();
    for (const reg of regs) {
      for (let s = reg.startSeg; s <= reg.endSeg; s++) segToRegion.set(s, reg.index);
    }

    interface WordBox {
      regIdx: number;
      top: number;
      bottom: number;
      midY: number;
      left: number;
    }
    const words: WordBox[] = [];
    for (const w of mainCol.querySelectorAll<HTMLElement>('.daf-word[data-seg]')) {
      const seg = Number(w.getAttribute('data-seg'));
      if (Number.isNaN(seg)) continue;
      const regIdx = segToRegion.get(seg);
      if (regIdx == null) continue;
      const r = w.getBoundingClientRect();
      if (r.height <= 0 || r.width <= 0) continue;
      const top = (r.top - rootRect.top) / scale;
      const bottom = (r.bottom - rootRect.top) / scale;
      const left = (r.left - rootRect.left) / scale;
      words.push({ regIdx, top, bottom, midY: (top + bottom) / 2, left });
    }
    if (words.length === 0) {
      setItems([]);
      return;
    }

    // Group words into visual lines so we know which lines actually extend
    // into the wide stair zone vs. staying inside the narrow column.
    words.sort((a, b) => a.midY - b.midY);
    interface VisualLine {
      top: number;
      bottom: number;
      midY: number;
      left: number;
      regCounts: Map<number, number>;
      regIdx: number;
    }
    const lines: VisualLine[] = [];
    for (const wb of words) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(wb.midY - last.midY) <= 8) {
        if (wb.top < last.top) last.top = wb.top;
        if (wb.bottom > last.bottom) last.bottom = wb.bottom;
        if (wb.left < last.left) last.left = wb.left;
        last.regCounts.set(wb.regIdx, (last.regCounts.get(wb.regIdx) ?? 0) + 1);
      } else {
        lines.push({
          top: wb.top,
          bottom: wb.bottom,
          midY: wb.midY,
          left: wb.left,
          regCounts: new Map([[wb.regIdx, 1]]),
          regIdx: wb.regIdx,
        });
      }
    }
    for (const ln of lines) {
      let bestReg = ln.regIdx;
      let bestCnt = -1;
      for (const [ri, cnt] of ln.regCounts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestReg = ri;
        }
      }
      ln.regIdx = bestReg;
    }

    // Measure actual leftmost printed Gemara word inside the narrow zone
    // so we place narrowX dead-center in the white space between columns.
    let gemaraNarrowLeft = Infinity;
    for (const ln of lines) {
      if (ln.midY >= leftSpacerTop && ln.midY <= leftSpacerBottom) {
        if (ln.left >= leftSpacerRight - 4 && ln.left < gemaraNarrowLeft) {
          gemaraNarrowLeft = ln.left;
        }
      }
    }
    const narrowX =
      gemaraNarrowLeft < Infinity && leftCommTextRight > 0
        ? (leftCommTextRight + gemaraNarrowLeft) / 2
        : leftSpacerRight + 4;
    const wideX = -9;

    // Include big opening incipit word (הכל / מאימתי / שנים) for section 1
    const incipitEl = mainCol.querySelector<HTMLElement>('.gdropcap, .daf-opener, .shastitle4');
    const incipitTop = incipitEl
      ? (incipitEl.getBoundingClientRect().top - rootRect.top) / scale
      : null;

    // Classify every visual line as narrow vs. wide:
    // A line is ONLY on the wide outer lane if it sits outside the left spacer
    // AND actually extends left past the narrow column boundary.
    const laneOf = (ln: VisualLine): 'narrow' | 'wide' => {
      if (leftSpacerBottom <= leftSpacerTop) return 'wide';
      const outsideSpacer = ln.midY > leftSpacerBottom + 2 || ln.midY < leftSpacerTop - 2;
      if (outsideSpacer && ln.left < narrowX - 8) return 'wide';
      return 'narrow';
    };

    const regLines = new Map<number, VisualLine[]>();
    for (const ln of lines) {
      const arr = regLines.get(ln.regIdx);
      if (arr) arr.push(ln);
      else regLines.set(ln.regIdx, [ln]);
    }

    const rawList: Array<{ region: DafRegion; segments: SpineSegment[] }> = [];
    for (const reg of regs) {
      const rLines = regLines.get(reg.index);
      if (!rLines || rLines.length === 0) continue;
      rLines.sort((a, b) => a.top - b.top);

      const segments: SpineSegment[] = [];
      for (const ln of rLines) {
        const x = laneOf(ln) === 'wide' ? wideX : narrowX;
        const prev = segments[segments.length - 1];
        if (prev && Math.abs(prev.x - x) < 4) {
          if (ln.bottom > prev.y1) prev.y1 = ln.bottom;
        } else {
          segments.push({ x, y0: ln.top + 1, y1: ln.bottom - 1 });
        }
      }

      if (reg.index === 0 && incipitTop != null && segments[0] && incipitTop < segments[0].y0) {
        segments[0].y0 = incipitTop;
      }
      for (const seg of segments) {
        if (seg.y1 - seg.y0 < 8) seg.y1 = seg.y0 + 8;
      }
      rawList.push({ region: reg, segments });
    }

    // Close small gaps between consecutive sections sharing the same lane
    // (leaving a crisp 4px visual separator between sections).
    for (let i = 0; i < rawList.length - 1; i++) {
      const lastSeg = rawList[i].segments[rawList[i].segments.length - 1];
      const nextFirst = rawList[i + 1].segments[0];
      if (!lastSeg || !nextFirst) continue;
      if (Math.abs(lastSeg.x - nextFirst.x) < 4) {
        const gap = nextFirst.y0 - lastSeg.y1;
        if (gap > 4 && gap < 22) {
          lastSeg.y1 = nextFirst.y0 - 4;
        } else if (gap <= 2) {
          const mid = (lastSeg.y1 + nextFirst.y0) / 2;
          lastSeg.y1 = Math.max(lastSeg.y0 + 6, mid - 2);
          nextFirst.y0 = Math.min(nextFirst.y1 - 6, mid + 2);
        }
      }
    }

    setItems(
      rawList.map(({ region, segments }) => ({
        region,
        segments,
        anchorTop: segments[0].y0,
        anchorLeft: Math.min(...segments.map((s) => s.x)),
      })),
    );
  };

  let frame = 0;
  let disposed = false;
  const schedule = () => {
    if (disposed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  };

  createEffect(
    () => [props.containerRef(), props.texts, props.regions] as const,
    () => {
      const id = requestAnimationFrame(() => requestAnimationFrame(measure));
      const t1 = setTimeout(schedule, 180);
      const t2 = setTimeout(schedule, 600);
      return () => {
        cancelAnimationFrame(id);
        clearTimeout(t1);
        clearTimeout(t2);
      };
    },
  );

  // Re-bind ResizeObserver and MutationObserver whenever the daf container DOM
  // node changes (e.g. switching between cached dapim without remounting).
  createEffect(
    () => props.containerRef(),
    (root) => {
      if (!root) return;
      disposed = false;
      window.addEventListener('resize', schedule);
      let ro: ResizeObserver | null = null;
      let mo: MutationObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(schedule);
        ro.observe(root);
      }
      const dafRoot = root.querySelector<HTMLElement>('.daf-root');
      if (dafRoot && typeof MutationObserver !== 'undefined') {
        mo = new MutationObserver(schedule);
        mo.observe(dafRoot, { attributes: true, attributeFilter: ['style', 'class'] });
      }
      if (typeof document !== 'undefined' && 'fonts' in document) {
        document.fonts.ready.then(schedule).catch(() => {});
      }
      return () => {
        window.removeEventListener('resize', schedule);
        ro?.disconnect();
        mo?.disconnect();
        disposed = true;
        cancelAnimationFrame(frame);
        frame = 0;
      };
    },
  );

  const lens = (): WeightLens => props.weightLens ?? 'all';

  const strokeFor = (reg: DafRegion, active: boolean) => {
    const cur = lens();
    if (cur === 'all') {
      const st = REGION_STYLE[reg.kind];
      const isTrans = reg.kind === 'transition';
      const w = isTrans ? 1.5 : 2 + reg.complexity * 1.6;
      return {
        color: st.fill,
        width: active ? w + 1.2 : w,
        opacity: active ? 0.95 : isTrans ? 0.35 : 0.65,
      };
    }
    const weight =
      cur === 'commentators'
        ? reg.commentaryWeight
        : cur === 'halacha'
          ? reg.halachaWeight
          : reg.aggadahWeight;
    if (weight <= 0) {
      return {
        color: '#d4cfc4',
        width: active ? 2.5 : 1.5,
        opacity: active ? 0.7 : 0.3,
      };
    }
    const baseW = 2 + weight * 2.2;
    const color =
      cur === 'halacha' && reg.kind !== 'transition' && reg.halachaEra
        ? HALACHA_ERA_STYLE[reg.halachaEra].color
        : WEIGHT_STYLE[cur].color;
    return {
      color,
      width: active ? baseW + 1.2 : baseW,
      opacity: active ? 0.96 : 0.45 + weight * 0.48,
    };
  };

  return (
    <Show when={items().length > 0 && canvasSize().w > 0}>
      <nav
        aria-label="Gemara column structure ruler"
        style={{
          position: 'absolute',
          inset: 0,
          'pointer-events': 'none',
          'z-index': 4,
          overflow: 'visible',
        }}
      >
        <svg
          width={canvasSize().w}
          height={canvasSize().h}
          viewBox={`0 0 ${canvasSize().w} ${canvasSize().h}`}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            overflow: 'visible',
            'pointer-events': 'none',
          }}
        >
          <title>Gemara column structure ruler</title>
          <For each={items()}>
            {(item) => {
              const isAct = () => props.activeIndex === item.region.index;
              const isHov = () => hovered()?.region.index === item.region.index;
              const style = () => strokeFor(item.region, isAct() || isHov());

              return (
                // biome-ignore lint/a11y/useSemanticElements: interactive margin spine
                <g
                  role="button"
                  tabindex={0}
                  aria-label={`${item.region.index + 1}. ${item.region.title}`}
                  style={{ cursor: 'pointer', 'pointer-events': 'stroke' }}
                  onMouseEnter={() => {
                    setHovered(item);
                    props.onHover(item.region);
                  }}
                  onMouseLeave={() => {
                    setHovered(null);
                    props.onHover(null);
                  }}
                  onClick={() => props.onSelect(item.region.index)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      props.onSelect(item.region.index);
                    }
                  }}
                >
                  <For each={item.segments}>
                    {(seg) => (
                      <>
                        <line
                          x1={seg.x}
                          y1={seg.y0}
                          x2={seg.x}
                          y2={seg.y1}
                          stroke="transparent"
                          stroke-width={12}
                          stroke-linecap="round"
                        />
                        <line
                          x1={seg.x}
                          y1={seg.y0}
                          x2={seg.x}
                          y2={seg.y1}
                          stroke={style().color}
                          stroke-width={style().width}
                          stroke-opacity={style().opacity}
                          stroke-linecap="round"
                        />
                      </>
                    )}
                  </For>
                </g>
              );
            }}
          </For>
        </svg>

        <Show when={!props.hideTooltip && hovered()}>
          {(sp) => (
            <div
              style={{
                position: 'absolute',
                top: `${Math.max(0, sp().anchorTop)}px`,
                left: `${Math.max(8, sp().anchorLeft + 10)}px`,
                width: '208px',
                background: 'rgba(28, 25, 23, 0.94)',
                color: '#fafaf7',
                padding: '0.45rem 0.58rem',
                'border-radius': '6px',
                'font-size': '0.73rem',
                'line-height': 1.38,
                'box-shadow': '0 4px 14px rgba(0,0,0,0.18)',
                'pointer-events': 'none',
                'z-index': 30,
              }}
            >
              <div style={{ 'font-weight': 600 }}>
                {sp().region.index + 1}. {sp().region.title}
              </div>
              <div style={{ color: '#d6d3d1', 'font-size': '0.67rem', 'margin-top': '0.16rem' }}>
                {lens() === 'halacha' && sp().region.halachaEra
                  ? `${t(HALACHA_ERA_STYLE[sp().region.halachaEra as keyof typeof HALACHA_ERA_STYLE].i18nKey)} · `
                  : ''}
                {t(`argmap.kind.${sp().region.kind}`)} · {sp().region.pct}% ·{' '}
                {sp().region.complexityLabel === 'Dense'
                  ? t('argmap.density.dense')
                  : sp().region.complexityLabel === 'Moderate'
                    ? t('argmap.density.moderate')
                    : t('argmap.density.light')}
              </div>
            </div>
          )}
        </Show>
      </nav>
    </Show>
  );
}
