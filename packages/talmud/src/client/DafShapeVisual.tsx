/**
 * DafShapeVisual — ONE clean, calm bar chart representing the physical shape
 * of the daf.
 *
 * Instead of stacking extra stripes and legends underneath the bars, a single
 * clean tab switcher at the top changes what the bar heights measure — while
 * keeping every section's width, position, and number (1, 2, 3...) identical:
 *   - Shape: size & density of each part (colored by Mishnah / Legal / Dispute / Story)
 *   - Rishonim: how heavily Rashi, Tosafot, and Rishonim comment on each part
 *   - Halacha: how much practical law comes from each part
 *   - Aggadah: where stories and Aggadah sit (shown when present)
 */

import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show } from 'solid-js';
import {
  type DafPhysicalSummary,
  type DafRegion,
  HALACHA_ERA_STYLE,
  type HalachaEra,
  REGION_STYLE,
  type RegionKind,
  WEIGHT_STYLE,
  type WeightLens,
} from './dafPhysicalModel';
import { t } from './i18n';

interface Props {
  summary: DafPhysicalSummary;
  sugyaGroups?: number[][];
  activeIndex: number;
  bridge?: { prev: string | null; next: string | null; fromPrev: boolean; toNext: boolean };
  /** Controlled or uncontrolled lens synced with the left Gemara margin bar. */
  weightLens?: WeightLens;
  onWeightLensChange?: (lens: WeightLens) => void;
  onSelect: (index: number) => void;
  onHover: (index: number | null) => void;
  /** Compact preview mode for Daf Overview. */
  compact?: boolean;
  onOpenFullMap?: () => void;
}

const SVG_W = 376;
const PAD_X = 6;
const GAP_SAME = 2.5;
const GAP_SUGYA = 11;

export default function DafShapeVisual(props: Props): JSX.Element {
  const [localLens, setLocalLens] = createSignal<WeightLens>('all');
  const [hoveredIdx, setHoveredIdx] = createSignal<number | null>(null);

  const lens = (): WeightLens => (props.compact ? 'all' : (props.weightLens ?? localLens()));
  const setLens = (next: WeightLens) => {
    setLocalLens(next);
    props.onWeightLensChange?.(next);
  };

  const kindLabel = (k: RegionKind): string => t(`argmap.kind.${k}`);
  const densityLabel = (d: DafRegion['complexityLabel']): string =>
    d === 'Dense'
      ? t('argmap.density.dense')
      : d === 'Moderate'
        ? t('argmap.density.moderate')
        : t('argmap.density.light');

  // Tabs shown in the single switcher bar (only show lenses that have data on this daf)
  const tabs = createMemo<Array<{ id: WeightLens; label: string; count?: number; color: string }>>(
    () => {
      const out: Array<{ id: WeightLens; label: string; count?: number; color: string }> = [
        { id: 'all', label: t('argmap.tab.shape'), color: '#2b2926' },
      ];
      if (props.summary.hasCommentaryData) {
        out.push({
          id: 'commentators',
          label: t('argmap.tab.rishonim'),
          count:
            props.summary.totalRishonimComments > 0
              ? props.summary.totalRishonimComments
              : undefined,
          color: WEIGHT_STYLE.commentators.color,
        });
      }
      if (props.summary.hasHalachaData) {
        out.push({
          id: 'halacha',
          label: t('argmap.tab.halacha'),
          count: props.summary.halachaCount,
          color: WEIGHT_STYLE.halacha.color,
        });
      }
      if (props.summary.hasAggadahData) {
        out.push({
          id: 'aggadah',
          label: t('argmap.tab.aggadah'),
          count: props.summary.storyCount,
          color: WEIGHT_STYLE.aggadah.color,
        });
      }
      return out;
    },
  );

  const skyBase = () => (props.compact ? 40 : 62);
  const skyMaxBar = () => (props.compact ? 32 : 52);
  const svgH = () => skyBase() + 16;

  const inspectedRegion = createMemo<DafRegion | undefined>(() => {
    const h = hoveredIdx();
    if (h != null) return props.summary.regions.find((r) => r.index === h);
    return props.summary.regions.find((r) => r.index === props.activeIndex);
  });

  const sugyaBreakBefore = createMemo<Set<number>>(() => {
    const breaks = new Set<number>();
    const groups = props.sugyaGroups;
    if (!groups || groups.length <= 1) return breaks;
    for (let g = 1; g < groups.length; g++) {
      const first = groups[g][0];
      if (typeof first === 'number') breaks.add(first);
    }
    return breaks;
  });

  const sugyaCount = createMemo(() => {
    const groups = props.sugyaGroups;
    if (!groups || groups.length === 0) return 0;
    const regByIdx = new Map(props.summary.regions.map((r) => [r.index, r]));
    return groups.filter((g) => g.some((idx) => regByIdx.get(idx)?.kind !== 'transition')).length;
  });

  const valueForLens = (r: DafRegion, cur: WeightLens): number => {
    if (r.kind === 'transition') return 0;
    if (cur === 'all') return r.complexity;
    if (cur === 'commentators') return r.commentaryWeight;
    if (cur === 'halacha') return r.halachaWeight;
    return r.aggadahWeight;
  };

  const skylineLayout = createMemo(() => {
    const regs = props.summary.regions;
    if (regs.length === 0) return { items: [], dividers: [] as number[] };
    const breaks = sugyaBreakBefore();
    const cur = lens();

    let totalGaps = 0;
    for (let i = 1; i < regs.length; i++) {
      totalGaps += breaks.has(regs[i].index) ? GAP_SUGYA : GAP_SAME;
    }

    const usable = Math.max(40, SVG_W - PAD_X * 2 - totalGaps);
    const rawMinW = regs.map((r) => (r.kind === 'transition' ? 5 : regs.length >= 8 ? 16 : 22));
    const rawReserved = rawMinW.reduce((a, b) => a + b, 0);
    const shrink = rawReserved > usable ? usable / rawReserved : 1;
    const minW = rawMinW.map((w) => w * shrink);
    const reserved = rawReserved * shrink;
    const slack = Math.max(0, usable - reserved);
    const nonTransCov =
      regs.reduce((a, r) => a + (r.kind === 'transition' ? 0 : r.coverage), 0) || 1;

    let x = PAD_X;
    const dividers: number[] = [];
    const maxBar = skyMaxBar();
    const base = skyBase();

    const items = regs.map((r, i) => {
      if (i > 0) {
        if (breaks.has(r.index)) {
          dividers.push(x + GAP_SUGYA / 2);
          x += GAP_SUGYA;
        } else {
          x += GAP_SAME;
        }
      }
      const w = r.kind === 'transition' ? minW[i] : minW[i] + slack * (r.coverage / nonTransCov);
      const v = valueForLens(r, cur);
      let h: number;
      if (r.kind === 'transition') {
        h = 8;
      } else if (cur === 'all') {
        h = Math.round(14 + v * (maxBar - 14));
      } else if (v <= 0) {
        // Flat quiet stub when a section has 0 in the selected lens
        h = 5;
      } else {
        h = Math.round(14 + v * (maxBar - 14));
      }
      const item = { region: r, x, w, h, y: base - h, val: v };
      x += w;
      return item;
    });
    return { items, dividers };
  });

  const presentKinds = createMemo<RegionKind[]>(() => {
    const seen = new Set<RegionKind>();
    for (const r of props.summary.regions) {
      if (r.kind !== 'transition') seen.add(r.kind);
    }
    return (['mishnah', 'dialectic', 'dispute', 'story'] as RegionKind[]).filter((k) =>
      seen.has(k),
    );
  });

  const presentHalachaEras = createMemo<HalachaEra[]>(() => {
    const seen = new Set<HalachaEra>();
    for (const r of props.summary.regions) {
      if (r.kind !== 'transition' && r.halachaEra) seen.add(r.halachaEra);
    }
    return (
      ['today', 'land', 'temple', 'sanhedrin', 'historical', 'discussed'] as HalachaEra[]
    ).filter((e) => seen.has(e));
  });

  const handleEnter = (idx: number) => {
    setHoveredIdx(idx);
    props.onHover(idx);
  };
  const handleLeave = () => {
    setHoveredIdx(null);
    props.onHover(null);
  };

  /** Clean single detail line for the hovered/selected section under the active lens. */
  const lensDetailText = (r: DafRegion): string => {
    const cur = lens();
    if (cur === 'commentators') {
      if (r.rishonimComments <= 0 && r.rashiCount + r.tosafotCount <= 0) {
        return t('argmap.noCommentators');
      }
      const head =
        r.rishonimComments > 0
          ? t('argmap.notesCount', { count: r.rishonimComments })
          : `${r.rashiCount}R · ${r.tosafotCount}T`;
      if (r.rishonimWorks.length > 0) {
        const names = r.rishonimWorks.slice(0, 4).join(', ');
        const extra = r.rishonimWorks.length > 4 ? ` +${r.rishonimWorks.length - 4}` : '';
        return `${head} — ${names}${extra}`;
      }
      return head;
    }
    if (cur === 'halacha') {
      if (r.halachaCount <= 0) return t('argmap.noHalacha');
      const eraLabel = r.halachaEra ? t(HALACHA_ERA_STYLE[r.halachaEra].i18nKey) : '';
      const hideRedundantRambam =
        r.halachaEra === 'historical' &&
        r.halachaCodes.length === 1 &&
        r.halachaCodes[0] === 'Rambam';
      const codes =
        !hideRedundantRambam && r.halachaCodes.length > 0 ? ` (${r.halachaCodes.join(', ')})` : '';
      const suffix = eraLabel ? ` · ${eraLabel}${codes}` : codes ? ` · ${codes.trim()}` : '';
      return `${r.halachaTopics[0] ?? t('argmap.tab.halacha')}${suffix}`;
    }
    if (cur === 'aggadah') {
      if (r.aggadahCount <= 0) return t('argmap.noAggadah');
      return r.aggadahTitles.join(' · ') || t('argmap.tab.aggadah');
    }
    // Shape view: crisp 1-line summary
    const bits: string[] = [
      kindLabel(r.kind),
      t('argmap.ofDaf', { pct: r.pct }),
      densityLabel(r.complexityLabel),
    ];
    if (r.questionCount > 0) bits.push(`${r.questionCount}Q`);
    if (r.isTeiku) bits.push('Teiku');
    return bits.join(' · ');
  };

  return (
    <Show when={props.summary.regions.length > 0}>
      <div
        style={{
          margin: props.compact ? '0.55rem 0 0' : '0 0 0.85rem',
          padding: props.compact ? '0.55rem 0.65rem' : '0.62rem 0.7rem 0.58rem',
          background: '#faf9f5',
          border: '1px solid #e7e4dc',
          'border-radius': '7px',
        }}
      >
        {/* Top bar: single clean tab switcher (full mode) OR summary + Open Map (compact mode) */}
        <Show
          when={!props.compact}
          fallback={
            <div
              style={{
                display: 'flex',
                'align-items': 'center',
                'justify-content': 'space-between',
                gap: '0.4rem',
                'margin-bottom': '0.35rem',
              }}
            >
              <div style={{ 'font-size': '0.71rem', color: '#555' }}>
                <span style={{ color: '#222', 'font-weight': 600 }}>
                  {sugyaCount() > 1
                    ? t('argmap.topicsParts', {
                        topics: sugyaCount(),
                        parts: props.summary.realPartCount,
                      })
                    : props.summary.realPartCount === 1
                      ? t('argmap.partOne')
                      : t('argmap.parts', { count: props.summary.realPartCount })}
                </span>
                <Show when={props.summary.halachaCount > 0}>
                  {` · ${props.summary.halachaCount} ${t('argmap.tab.halacha').toLowerCase()}`}
                </Show>
                <Show when={props.summary.storyCount > 0}>
                  {` · ${props.summary.storyCount} ${t('argmap.tab.aggadah').toLowerCase()}`}
                </Show>
              </div>
              <Show when={props.onOpenFullMap}>
                <button
                  type="button"
                  onClick={() => props.onOpenFullMap?.()}
                  style={{
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    color: 'var(--accent)',
                    'font-size': '0.72rem',
                    'font-weight': 600,
                    cursor: 'pointer',
                    font: 'inherit',
                    'flex-shrink': 0,
                  }}
                >
                  {t('argmap.open')}
                </button>
              </Show>
            </div>
          }
        >
          <div
            style={{
              display: 'flex',
              'align-items': 'center',
              'flex-wrap': 'wrap',
              gap: '0.25rem',
              'margin-bottom': '0.45rem',
            }}
          >
            <For each={tabs()}>
              {(tab) => {
                const active = () => lens() === tab.id;
                return (
                  <button
                    type="button"
                    onClick={() => setLens(tab.id)}
                    style={{
                      display: 'inline-flex',
                      'align-items': 'center',
                      gap: '0.28rem',
                      border: active() ? `1px solid ${tab.color}` : '1px solid #e4e0d6',
                      background: active() ? '#fff' : 'transparent',
                      color: active() ? tab.color : '#666',
                      'font-size': '0.7rem',
                      'font-weight': active() ? 600 : 500,
                      padding: '0.18rem 0.5rem',
                      'border-radius': '999px',
                      cursor: 'pointer',
                      font: 'inherit',
                      'box-shadow': active() ? '0 1px 2px rgba(0,0,0,0.04)' : 'none',
                    }}
                  >
                    <Show when={tab.id !== 'all'}>
                      <span
                        style={{
                          width: '6px',
                          height: '6px',
                          'border-radius': '50%',
                          background: tab.color,
                        }}
                      />
                    </Show>
                    <span>{tab.label}</span>
                    <Show when={tab.count != null}>
                      <span style={{ opacity: 0.72, 'font-size': '0.65rem' }}>{tab.count}</span>
                    </Show>
                  </button>
                );
              }}
            </For>
          </div>
        </Show>

        {/* ONE clean Skyline chart (no stacked barcode stripes underneath) */}
        <svg
          viewBox={`0 0 ${SVG_W} ${svgH()}`}
          style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
          role="img"
          aria-label="Visual map of the daf by section"
        >
          {/* Baseline */}
          <line
            x1={PAD_X}
            y1={skyBase()}
            x2={SVG_W - PAD_X}
            y2={skyBase()}
            stroke="#d6d0c4"
            stroke-width={1}
          />

          {/* Subtle sugya topic dividers */}
          <For each={skylineLayout().dividers}>
            {(dx) => (
              <line
                x1={dx}
                y1={6}
                x2={dx}
                y2={skyBase()}
                stroke="#dcd6c9"
                stroke-width={1}
                stroke-dasharray="2 2"
              />
            )}
          </For>

          {/* Edge labels */}
          <text
            x={PAD_X}
            y={svgH() - 2}
            font-size="8.5"
            fill="#999"
            font-family="system-ui, sans-serif"
          >
            {props.bridge?.fromPrev && props.bridge.prev
              ? t('argmap.fromPrev', { page: props.bridge.prev })
              : t('argmap.topOfDaf')}
          </text>
          <text
            x={SVG_W - PAD_X}
            y={svgH() - 2}
            text-anchor="end"
            font-size="8.5"
            fill="#999"
            font-family="system-ui, sans-serif"
          >
            {props.bridge?.toNext && props.bridge.next
              ? t('argmap.ontoNext', { page: props.bridge.next })
              : t('argmap.endOfDaf')}
          </text>

          <For each={skylineLayout().items}>
            {(item) => {
              const r = item.region;
              const cur = () => lens();
              const isAct = () => !props.compact && props.activeIndex === r.index;
              const isHov = () => hoveredIdx() === r.index;
              const isTrans = r.kind === 'transition';

              const fillColor = () => {
                const l = cur();
                if (l === 'all') return REGION_STYLE[r.kind].fill;
                if (item.val <= 0) return '#e5e1d8';
                if (l === 'halacha' && r.halachaEra) return HALACHA_ERA_STYLE[r.halachaEra].color;
                return WEIGHT_STYLE[l].color;
              };
              const strokeColor = () => {
                if (isAct()) return '#1a1a1a';
                if (!isHov()) return 'none';
                const l = cur();
                if (l === 'all') return REGION_STYLE[r.kind].stroke;
                if (l === 'halacha' && r.halachaEra) return HALACHA_ERA_STYLE[r.halachaEra].color;
                return WEIGHT_STYLE[l].color;
              };
              const fillOpacity = () => {
                if (isTrans) return 0.45;
                if (cur() !== 'all' && item.val <= 0) return 0.7;
                if (isAct() || isHov()) return 0.96;
                return cur() === 'all' ? 0.78 : 0.72 + item.val * 0.24;
              };

              // Inside-bar bottom cue: only when there's room and it clarifies the active lens
              const lensValueLabel = () => {
                if (props.compact || isTrans || item.w < 26 || item.h < 26) return '';
                const l = cur();
                let label = '';
                if (l === 'commentators' && r.rishonimComments > 0) {
                  label = `${r.rishonimComments}`;
                } else if (l === 'halacha' && r.halachaCount > 0) {
                  label = r.halachaEra
                    ? t(HALACHA_ERA_STYLE[r.halachaEra].shortKey)
                    : r.halachaCodes.length === 1
                      ? t('argmap.codeOne')
                      : r.halachaCodes.length > 1
                        ? t('argmap.codesCount', { count: r.halachaCodes.length })
                        : t('argmap.lawShort');
                } else if (l === 'aggadah' && r.aggadahCount > 0) {
                  label = t('argmap.storyShort');
                }
                if (!label) return '';
                // Ensure the short label fits cleanly inside the bar without spilling past its edges
                if (label.length * 4.8 + 6 > item.w) return '';
                return label;
              };

              return (
                // biome-ignore lint/a11y/useSemanticElements: interactive SVG region
                <g
                  role="button"
                  tabindex={0}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => handleEnter(r.index)}
                  onMouseLeave={handleLeave}
                  onClick={() => {
                    props.onSelect(r.index);
                    if (props.compact) props.onOpenFullMap?.();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      props.onSelect(r.index);
                      if (props.compact) props.onOpenFullMap?.();
                    }
                  }}
                >
                  <title>{`${r.index + 1}. ${r.title}`}</title>

                  <rect
                    x={item.x}
                    y={item.y}
                    width={item.w}
                    height={item.h}
                    rx={isTrans ? 1.5 : 3.5}
                    fill={fillColor()}
                    fill-opacity={fillOpacity()}
                    stroke={strokeColor()}
                    stroke-width={isAct() ? 1.6 : 1.1}
                    style={{ transition: 'height 160ms ease, y 160ms ease, fill 160ms ease' }}
                  />

                  {/* Shared section number matching the Flow Graph below */}
                  <Show when={!isTrans && item.w >= 15 && item.h >= 14}>
                    <text
                      x={item.x + item.w / 2}
                      y={item.y + (item.h >= 26 && lensValueLabel() ? 12 : item.h / 2 + 3)}
                      text-anchor="middle"
                      font-size={props.compact ? '8' : '9'}
                      font-weight="700"
                      fill="#fff"
                      font-family="system-ui, sans-serif"
                    >
                      {r.index + 1}
                    </text>
                  </Show>

                  {/* Tiny quiet number above flat 0-weight stubs so the user never loses track of 1..N */}
                  <Show when={!props.compact && !isTrans && item.w >= 15 && item.h < 14}>
                    <text
                      x={item.x + item.w / 2}
                      y={item.y - 3}
                      text-anchor="middle"
                      font-size="8"
                      font-weight="600"
                      fill="#aaa"
                      font-family="system-ui, sans-serif"
                    >
                      {r.index + 1}
                    </text>
                  </Show>

                  {/* Crisp value label in weight tabs (e.g. "24", "3 codes", "Story") */}
                  <Show when={lensValueLabel()}>
                    <text
                      x={item.x + item.w / 2}
                      y={skyBase() - 4}
                      text-anchor="middle"
                      font-size="7.8"
                      font-weight="600"
                      fill="#fff"
                      fill-opacity={0.92}
                      font-family="system-ui, sans-serif"
                    >
                      {lensValueLabel()}
                    </text>
                  </Show>
                </g>
              );
            }}
          </For>
        </svg>

        {/* Single calm detail footer (full mode only) */}
        <Show when={!props.compact}>
          <Show when={inspectedRegion()}>
            {(reg) => (
              <div
                style={{
                  'margin-top': '0.4rem',
                  'padding-top': '0.4rem',
                  'border-top': '1px solid #edeae1',
                }}
              >
                <div
                  style={{
                    'font-size': '0.77rem',
                    'font-weight': 600,
                    color: '#222',
                    overflow: 'hidden',
                    'text-overflow': 'ellipsis',
                    'white-space': 'nowrap',
                  }}
                >
                  {reg().index + 1}. {reg().title}
                </div>
                <div style={{ 'font-size': '0.69rem', color: '#666', 'margin-top': '0.14rem' }}>
                  {lensDetailText(reg())}
                </div>
              </div>
            )}
          </Show>

          {/* Show Halacha era legend on Halacha tab so Today vs. Temple/Court is obvious */}
          <Show when={lens() === 'halacha' && presentHalachaEras().length > 0}>
            <div
              style={{
                display: 'flex',
                'flex-wrap': 'wrap',
                gap: '0.55rem',
                'margin-top': '0.35rem',
                'font-size': '0.64rem',
                color: '#888',
              }}
            >
              <For each={presentHalachaEras()}>
                {(era) => (
                  <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '0.24rem' }}>
                    <span
                      style={{
                        width: '7px',
                        height: '7px',
                        'border-radius': '2px',
                        background: HALACHA_ERA_STYLE[era].color,
                      }}
                    />
                    {t(HALACHA_ERA_STYLE[era].i18nKey)}
                  </span>
                )}
              </For>
            </div>
          </Show>

          {/* Show kind legend ONLY on Shape tab (other tabs are self-explanatory single color!) */}
          <Show when={lens() === 'all' && presentKinds().length > 1}>
            <div
              style={{
                display: 'flex',
                'flex-wrap': 'wrap',
                gap: '0.55rem',
                'margin-top': '0.35rem',
                'font-size': '0.64rem',
                color: '#888',
              }}
            >
              <For each={presentKinds()}>
                {(k) => (
                  <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '0.24rem' }}>
                    <span
                      style={{
                        width: '7px',
                        height: '7px',
                        'border-radius': '2px',
                        background: REGION_STYLE[k].fill,
                      }}
                    />
                    {kindLabel(k)}
                  </span>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </div>
    </Show>
  );
}
