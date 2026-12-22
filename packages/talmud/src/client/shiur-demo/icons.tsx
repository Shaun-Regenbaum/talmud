/**
 * Crisp 14–16px stroke SVG icons for demo.talmud.dev (no emojis or raw symbol glyphs).
 */

interface IconProps {
  size?: number;
  class?: string;
}

const attrs = (size = 14, cls?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '1.9',
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
  class: cls ? `fa-ico ${cls}` : 'fa-ico',
});

export function IconPlay(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 14, props.class)}>
      <polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconPause(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 14, props.class)}>
      <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
      <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconStop(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 13, props.class)}>
      <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Live broadcast / streaming waves icon for Realtime mode. */
export function IconRadio(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 14, props.class)}>
      <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
      <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
      <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
      <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
    </svg>
  );
}

export function IconMic(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 14, props.class)}>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <line x1="12" y1="17" x2="12" y2="21" />
      <line x1="8" y1="21" x2="16" y2="21" />
    </svg>
  );
}

export function IconNote(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 13, props.class)}>
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="M8 7h8" />
      <path d="M8 11h6" />
    </svg>
  );
}

export function IconBookOpen(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 13, props.class)}>
      <path d="M2 4h7a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
      <path d="M22 4h-7a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h8z" />
    </svg>
  );
}

export function IconArrowLeft(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 14, props.class)}>
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  );
}

export function IconArrowRight(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 14, props.class)}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export function IconClose(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 15, props.class)}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function IconUpload(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 14, props.class)}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

export function IconExternalLink(props: IconProps) {
  return (
    <svg aria-hidden="true" {...attrs(props.size ?? 12, props.class)}>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}
