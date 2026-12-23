import { BidiText } from '@corpus/ui/BidiText';
import { createMemo, Show } from 'solid-js';

/** Keep the Hebrew terms in the label's reading order, including pairs like
 * זד / זדון. Both parentheses belong to the English explanation when it wraps. */
export function RelatedWord(props: { text: string }) {
  const explanationStart = createMemo(() => {
    const start = props.text.search(/\(|["'“‘]?[\p{Script=Latin}\d]/u);
    return start < 0 ? props.text.length : start;
  });
  return (
    <>
      <BidiText text={props.text.slice(0, explanationStart())} />
      <Show when={props.text.slice(explanationStart())}>
        {(explanation) => (
          <bdi dir="ltr" lang="en">
            <BidiText text={explanation()} />
          </bdi>
        )}
      </Show>
    </>
  );
}
