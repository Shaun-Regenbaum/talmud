import { BidiText } from '@corpus/ui/BidiText';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { proseText } from './prose';

export { bidiSegments } from '@corpus/ui/BidiText';

export function Hebraized(props: {
  text: string | undefined | null;
  capitalize?: boolean;
}): JSX.Element {
  const out = createMemo(() => proseText(props.text, { capitalize: props.capitalize }));
  return <BidiText text={out()} />;
}
