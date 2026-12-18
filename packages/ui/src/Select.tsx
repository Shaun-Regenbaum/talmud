import { splitProps } from 'solid-js';
import type { JSX } from '@solidjs/web';

export function Select(props: JSX.SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  const [local, rest] = splitProps(props, ['class']);
  return <select {...rest} class={`ui-select ${local.class ?? ''}`} />;
}
