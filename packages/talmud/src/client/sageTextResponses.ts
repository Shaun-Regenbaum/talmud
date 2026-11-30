import type { SageLink, SageLinkExample } from '../lib/sage-graph/sage-links';
import type { SageMaybe } from '../lib/sage-graph/sage-maybe';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function example(value: unknown): value is SageLinkExample {
  return (
    record(value) &&
    typeof value.ref === 'string' &&
    nullableText(value.quote) &&
    nullableText(value.reason)
  );
}

function link(value: unknown): value is SageLink {
  return (
    record(value) &&
    typeof value.partner === 'string' &&
    typeof value.relation === 'string' &&
    (value.role === 'subject' || value.role === 'object' || value.role === 'both') &&
    typeof value.passages === 'number' &&
    Number.isInteger(value.passages) &&
    value.passages >= 0 &&
    Array.isArray(value.examples) &&
    value.examples.every(example)
  );
}

function maybe(value: unknown): value is SageMaybe {
  return (
    record(value) &&
    typeof value.ref === 'string' &&
    typeof value.label === 'string' &&
    (value.state === 'which_one' || value.state === 'one_model' || value.state === 'ruled_out') &&
    nullableText(value.placedAs) &&
    nullableText(value.why) &&
    Array.isArray(value.alsoPossible) &&
    value.alsoPossible.every((slug) => typeof slug === 'string')
  );
}

// Null means the response failed validation. An empty array means the lookup succeeded.
export function readSageLinks(value: unknown): SageLink[] | null {
  return record(value) && Array.isArray(value.links) && value.links.every(link)
    ? value.links
    : null;
}

export function readSageMaybe(value: unknown): SageMaybe[] | null {
  return record(value) && Array.isArray(value.maybe) && value.maybe.every(maybe)
    ? value.maybe
    : null;
}
