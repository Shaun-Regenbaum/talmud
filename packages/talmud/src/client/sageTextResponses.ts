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

function texts(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function history(value: unknown): boolean {
  return (
    record(value) &&
    typeof value.state === 'string' &&
    ['which_one', 'one_model', 'ruled_out', 'unplaced', 'not_on_list'].includes(value.state) &&
    nullableText(value.placedAs) &&
    nullableText(value.why) &&
    texts(value.alsoPossible) &&
    texts(value.recordIds) &&
    texts(value.releaseIds) &&
    (value.otherReasons === undefined ||
      (Array.isArray(value.otherReasons) &&
        value.otherReasons.every(
          (r) => record(r) && typeof r.sage === 'string' && typeof r.why === 'string',
        ))) &&
    (value.answers === undefined ||
      (Array.isArray(value.answers) &&
        value.answers.every(
          (a) =>
            record(a) &&
            typeof a.by === 'string' &&
            typeof a.sage === 'string' &&
            typeof a.reason === 'string',
        )))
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
    value.alsoPossible.every((slug) => typeof slug === 'string') &&
    (value.refs === undefined || texts(value.refs)) &&
    (value.caseId === undefined || typeof value.caseId === 'string') &&
    (value.conflicted === undefined || typeof value.conflicted === 'boolean') &&
    (value.history === undefined || (Array.isArray(value.history) && value.history.every(history)))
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
