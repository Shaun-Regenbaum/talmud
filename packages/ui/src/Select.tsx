import type { JSX } from '@solidjs/web';
import { omit } from 'solid-js';

export function Select(props: JSX.SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  const rest = omit(props, 'class');
  return <select {...rest} class={['ui-select', props.class]} />;
}
