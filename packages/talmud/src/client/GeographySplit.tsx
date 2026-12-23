/**
 * The first thing in the Bavel & Israel panel: one bar showing how many of the
 * daf's sages come from each land, and underneath, how many of them lived in
 * both. The migration list below the maps names the travellers.
 */

import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import type { GeoSplit } from '../lib/geographyModel';
import { t } from './i18n';

const ISRAEL_COLOR = '#34506f';
const BAVEL_COLOR = '#7a5424';

export default function GeographySplit(props: { split: GeoSplit }): JSX.Element {
  const total = () => props.split.israel + props.split.bavel;
  const traveled = () =>
    props.split.movedBavelToIsrael + props.split.movedIsraelToBavel + props.split.movedBothWays;
  const routes = () =>
    [
      { key: 'be', from: 'B', to: 'E', n: props.split.movedBavelToIsrael, arrow: '→' },
      { key: 'eb', from: 'E', to: 'B', n: props.split.movedIsraelToBavel, arrow: '→' },
      { key: 'both', from: 'B', to: 'E', n: props.split.movedBothWays, arrow: '↔' },
    ].filter((r) => r.n > 0);
  const letterColor = (l: string) => (l === 'B' ? BAVEL_COLOR : ISRAEL_COLOR);

  return (
    <Show when={total() > 0}>
      <div style={{ 'margin-bottom': '0.6rem' }}>
        <div
          style={{
            display: 'flex',
            'justify-content': 'space-between',
            'align-items': 'baseline',
            'font-size': '0.78rem',
            color: 'var(--muted)',
            'margin-bottom': '0.25rem',
          }}
        >
          <span>
            {t('geography.eretzYisrael')}{' '}
            <strong style={{ color: ISRAEL_COLOR, 'font-size': '1rem' }}>
              {props.split.israel}
            </strong>
          </span>
          <span>
            <strong style={{ color: BAVEL_COLOR, 'font-size': '1rem' }}>{props.split.bavel}</strong>{' '}
            {t('geography.bavel')}
          </span>
        </div>
        <div
          role="img"
          aria-label={t('geography.split.aria', {
            israel: String(props.split.israel),
            bavel: String(props.split.bavel),
          })}
          style={{
            display: 'flex',
            height: '14px',
            'border-radius': '7px',
            overflow: 'hidden',
            border: '1px solid var(--line)',
          }}
        >
          <div style={{ flex: props.split.israel, background: ISRAEL_COLOR }} />
          <div style={{ flex: props.split.bavel, background: BAVEL_COLOR }} />
        </div>
        <div
          style={{
            display: 'flex',
            'flex-wrap': 'wrap',
            'align-items': 'center',
            gap: '0.35rem 0.6rem',
            'margin-top': '0.4rem',
            'font-size': '0.74rem',
            color: 'var(--muted)',
          }}
        >
          <Show when={traveled() > 0} fallback={<span>{t('geography.split.noTravel')}</span>}>
            <span>{t('geography.split.traveled', { n: String(traveled()) })}</span>
            <For each={routes()}>
              {(r) => (
                <span
                  style={{
                    display: 'inline-flex',
                    'align-items': 'center',
                    gap: '0.25rem',
                    padding: '0 0.4rem',
                    border: '1px solid var(--line)',
                    'border-radius': '999px',
                    'font-family': 'var(--font-mono)',
                    'font-size': '0.7rem',
                  }}
                >
                  <b style={{ color: letterColor(r.from) }}>{r.from}</b>
                  {r.arrow}
                  <b style={{ color: letterColor(r.to) }}>{r.to}</b>
                  <span style={{ color: 'var(--fg)' }}>{r.n}</span>
                </span>
              )}
            </For>
          </Show>
        </div>
      </div>
    </Show>
  );
}
