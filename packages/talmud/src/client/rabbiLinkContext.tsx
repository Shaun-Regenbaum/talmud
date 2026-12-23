import type { JSX } from '@solidjs/web';
import { type Accessor, createContext, useContext } from 'solid-js';
import type { IdentifiedRabbi } from './dafContext';

export interface RabbiLinkContextValue {
  rabbis: Accessor<IdentifiedRabbi[]>;
  extraNames: Accessor<string[]>;
  onPushRabbi: (name: string) => void;
}

const RabbiLinkContext = createContext<RabbiLinkContextValue | null>(null);

export function RabbiLinkProvider(props: {
  value: RabbiLinkContextValue;
  children: JSX.Element;
}): JSX.Element {
  return <RabbiLinkContext value={props.value}>{props.children}</RabbiLinkContext>;
}

export function useRabbiLinks(): RabbiLinkContextValue | null {
  return useContext(RabbiLinkContext);
}
