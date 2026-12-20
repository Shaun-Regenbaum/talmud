// @ts-expect-error - daf-renderer ships without types

import type { JSX } from '@solidjs/web';
import Daf from 'daf-renderer';
import { createEffect, onCleanup } from 'solid-js';

export interface NpmSpacerReport {
  start: number;
  inner: number;
  outer: number;
  end: number;
  exception?: number;
}

export interface DafRendererNpmProps {
  main: string;
  inner: string;
  outer: string;
  amud?: 'a' | 'b';
  contentWidth?: number;
  mainWidth?: number;
  fontSize?: { main: number; side: number };
  lineHeight?: { main: number; side: number };
  onSpacers?: (s: NpmSpacerReport) => void;
}

export function DafRendererNpm(props: DafRendererNpmProps): JSX.Element {
  let host: HTMLDivElement | undefined;
  let instance:
    | {
        render: (
          main: string,
          inner: string,
          outer: string,
          amud: string,
          linebreak?: undefined,
          cb?: () => void,
        ) => void;
        spacerHeights: NpmSpacerReport;
      }
    | undefined;

  // Recreate the daf-renderer instance whenever its construction-time options
  // (width, font sizes) change. Text-only changes reuse the same instance.
  createEffect(
    () => ({
      cw: props.contentWidth ?? 720,
      mw: props.mainWidth ?? 0.48,
      fs: props.fontSize ?? { main: 15, side: 10.5 },
      lh: props.lineHeight ?? { main: 17, side: 14 },
      main: props.main,
      inner: props.inner,
      outer: props.outer,
      amud: props.amud ?? 'a',
      onSpacers: props.onSpacers,
    }),
    ({ cw, mw, fs, lh, main, inner, outer, amud, onSpacers }) => {
      if (!host) return;
      host.innerHTML = '';
      const target = document.createElement('div');
      host.appendChild(target);
      instance = Daf(target, {
        contentWidth: `${cw}px`,
        mainWidth: `${mw * 100}%`,
        fontSize: { main: `${fs.main}px`, side: `${fs.side}px` },
        lineHeight: { main: `${lh.main}px`, side: `${lh.side}px` },
        fontFamily: { main: 'Mekorot Vilna', inner: 'Mekorot Rashi', outer: 'Mekorot Rashi' },
      });
      instance!.render(main, inner, outer, amud, undefined, () => {
        if (onSpacers && instance) onSpacers({ ...instance.spacerHeights });
      });
    },
  );

  // Text-only updates — re-render without recreating instance
  createEffect(
    () => ({
      main: props.main,
      inner: props.inner,
      outer: props.outer,
      amud: props.amud ?? 'a',
      onSpacers: props.onSpacers,
    }),
    ({ main, inner, outer, amud, onSpacers }) => {
      if (instance) {
        instance.render(main, inner, outer, amud, undefined, () => {
          if (onSpacers && instance) onSpacers({ ...instance.spacerHeights });
        });
      }
    },
  );

  onCleanup(() => {
    if (host) host.innerHTML = '';
    instance = undefined;
  });

  return <div ref={host} />;
}
