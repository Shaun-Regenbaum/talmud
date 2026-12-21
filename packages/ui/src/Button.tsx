import type { JSX } from '@solidjs/web';
import { omit } from 'solid-js';

type AriaBoolean = boolean | 'true' | 'false';

export interface ButtonProps
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed' | 'aria-expanded'> {
  active?: boolean;
  variant?: 'primary' | 'secondary';
  // Booleans are accepted and written as the strings "true"/"false", which aria needs.
  'aria-pressed'?: AriaBoolean | 'mixed';
  'aria-expanded'?: AriaBoolean;
}

const ariaString = <T,>(v: T): Exclude<T, boolean> | 'true' | 'false' =>
  typeof v === 'boolean' ? (v ? 'true' : 'false') : (v as Exclude<T, boolean>);

export function Button(props: ButtonProps): JSX.Element {
  const rest = omit(props, 'class', 'active', 'variant', 'aria-pressed', 'aria-expanded');
  return (
    <button
      type="button"
      {...rest}
      class={[
        'ui-button',
        props.class,
        { active: props.active, 'ui-button-primary': props.variant === 'primary' },
      ]}
      aria-expanded={ariaString(props['aria-expanded'])}
      aria-pressed={ariaString(props.active === undefined ? props['aria-pressed'] : props.active)}
    />
  );
}
