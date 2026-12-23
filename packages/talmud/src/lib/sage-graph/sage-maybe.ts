import { canonicalSlug } from '../rabbi/identity';

/** A stored answer, not a separate occurrence of the name. */
export interface SageMaybeRow {
  ref: string;
  label: string;
  status: string;
  placed: string | null;
  agreement: string;
  why: string | null;
  options: string[];
  store?: string;
  readingPassageId?: string;
  person?: string;
  recordId?: string;
  releaseId?: string;
  refs?: string[];
  answers?: { by: string; sage: string; reason: string }[];
  otherReasons?: { sage: string; why: string }[];
}

export interface SageMaybeAnswer {
  state: 'which_one' | 'one_model' | 'ruled_out' | 'unplaced' | 'not_on_list';
  placedAs: string | null;
  alsoPossible: string[];
  why: string | null;
  recordIds: string[];
  releaseIds: string[];
  answers?: { by: string; sage: string; reason: string }[];
  otherReasons?: { sage: string; why: string }[];
}

export interface SageMaybe {
  ref: string;
  label: string;
  state: 'which_one' | 'one_model' | 'ruled_out';
  placedAs: string | null;
  alsoPossible: string[];
  why: string | null;
  history?: SageMaybeAnswer[];
  refs?: string[];
  conflicted?: boolean;
  caseId?: string;
}

export const MAX_MAYBE = 200;
const ORDER = { which_one: 0, one_model: 1, ruled_out: 2, unplaced: 3, not_on_list: 4 } as const;
const unique = (values: string[]) => [...new Set(values)].sort();

/** Missing identifiers never justify merging two people with the same printed name. */
export function sageMaybeCaseId(row: SageMaybeRow): string | undefined {
  return row.store && row.readingPassageId && row.person
    ? JSON.stringify([row.store, row.readingPassageId, row.person])
    : undefined;
}

/** Stable presentation order, not a claim about which release came last. */
export function summarizeSageMaybe(
  slug: string,
  rows: SageMaybeRow[],
  limit = MAX_MAYBE,
): SageMaybe[] {
  slug = canonicalSlug(slug);
  const groups = new Map<string, SageMaybeRow[]>();
  rows.forEach((row, i) => {
    const id = sageMaybeCaseId(row) ?? `unidentified:${i}`;
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  });
  const out: SageMaybe[] = [];
  for (const [id, group] of groups) {
    // Include a disagreement even if the opposing release omitted this sage from its options.
    const related = group.some(
      (r) =>
        (r.placed ? canonicalSlug(r.placed) : null) === slug ||
        r.options.some((s) => canonicalSlug(s) === slug),
    );
    const disputed = group.some(
      (r) =>
        (r.status === 'which_one' || r.status === 'placed') &&
        (r.placed ? canonicalSlug(r.placed) : null) !== slug,
    );
    if (!related || !disputed) continue;
    const answers = new Map<string, SageMaybeAnswer>();
    for (const row of group) {
      const state =
        row.status === 'which_one'
          ? 'which_one'
          : row.status === 'placed'
            ? row.agreement === 'one_model'
              ? 'one_model'
              : 'ruled_out'
            : row.status === 'unplaced' || row.status === 'not_on_list'
              ? row.status
              : null;
      if (!state) continue;
      const placedAs = row.placed ? canonicalSlug(row.placed) : null;
      const alsoPossible = unique(
        row.options.map(canonicalSlug).filter((s) => s !== slug && s !== placedAs),
      );
      const savedAnswers = row.answers
        ?.slice()
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      const otherReasons = row.otherReasons
        ?.slice()
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      const key = JSON.stringify([
        state,
        placedAs,
        alsoPossible,
        row.why,
        savedAnswers,
        otherReasons,
      ]);
      const answer = answers.get(key) ?? {
        state,
        placedAs,
        alsoPossible,
        why: row.why,
        recordIds: [],
        releaseIds: [],
        ...(savedAnswers ? { answers: savedAnswers } : {}),
        ...(otherReasons ? { otherReasons } : {}),
      };
      if (row.recordId) answer.recordIds.push(row.recordId);
      if (row.releaseId) answer.releaseIds.push(row.releaseId);
      answers.set(key, answer);
    }
    const history = [...answers.values()].sort(
      (a, b) =>
        ORDER[a.state] - ORDER[b.state] ||
        JSON.stringify([
          a.placedAs,
          a.alsoPossible,
          a.why,
          a.answers,
          a.otherReasons,
        ]).localeCompare(
          JSON.stringify([b.placedAs, b.alsoPossible, b.why, b.answers, b.otherReasons]),
        ),
    );
    for (const answer of history) {
      answer.recordIds = unique(answer.recordIds);
      answer.releaseIds = unique(answer.releaseIds);
    }
    if (!history.length) continue;
    // Keep the old fields as a deterministic example of a non-selected answer, never as "latest".
    const first = history.find(
      (a) => a.placedAs !== slug && a.state !== 'unplaced' && a.state !== 'not_on_list',
    );
    if (!first || first.state === 'unplaced' || first.state === 'not_on_list') continue;
    const identified = !!sageMaybeCaseId(group[0]);
    const refs = unique(
      group.flatMap((r) => r.refs ?? (identified ? [] : [r.ref])).filter(Boolean),
    );
    const { recordIds: _records, releaseIds: _releases, ...answer } = first;
    out.push({
      ...answer,
      state: first.state,
      ref: refs[0] ?? '',
      label: unique(group.map((r) => r.label))[0],
      ...(identified
        ? {
            refs,
            caseId: id,
            history,
            conflicted:
              new Set(
                history.map((a) =>
                  a.state === 'one_model' || a.state === 'ruled_out'
                    ? `placed:${a.placedAs}`
                    : a.state,
                ),
              ).size > 1,
          }
        : {}),
    });
  }
  return out
    .sort(
      (a, b) =>
        ORDER[a.state] - ORDER[b.state] ||
        a.ref.localeCompare(b.ref) ||
        (a.caseId ?? a.label).localeCompare(b.caseId ?? b.label),
    )
    .slice(0, limit);
}

/** Project the stored placement without using its focal reference as a name location. */
export function sageMaybePlacementRow(
  slug: string,
  store: string,
  row: { record_id: string; payload_json: string },
): SageMaybeRow {
  const p = JSON.parse(row.payload_json) as {
    label: string;
    status: string;
    sage: string | null;
    agreement: string;
    reason: string | null;
    answers?: { by: string; sage: string; reason: string }[];
    others: { sage: string; why: string }[];
    readingPassageId: string;
    person: string;
    releaseId: string;
  };
  const reasons = p.others
    .filter((o) => canonicalSlug(o.sage) === canonicalSlug(slug))
    .map((o) => o.why);
  return {
    ref: '',
    refs: [],
    label: p.label,
    status: p.status,
    placed: p.sage,
    agreement: p.agreement,
    why:
      p.sage && canonicalSlug(p.sage) === canonicalSlug(slug)
        ? p.reason
        : unique(reasons).join('\n\n') || p.reason || null,
    otherReasons: p.others.map((o) => ({ sage: canonicalSlug(o.sage), why: o.why })),
    options: p.others.map((o) => o.sage),
    store,
    answers: p.answers,
    readingPassageId: p.readingPassageId,
    person: p.person,
    recordId: row.record_id,
    releaseId: p.releaseId,
  };
}

/** Resolve a printed name against its own checked reading, never the reading's focal ref. */
export function sageMaybeNameRefs(person: unknown, reading: unknown): string[] {
  const p = person as {
    readingId?: string;
    form?: string;
    mentions?: Record<string, unknown>[];
  } | null;
  const r = reading as {
    readingId?: string;
    segments?: Array<{
      source_id: string;
      ref: string;
      edition: string;
      sha256: string;
      text: string;
      provenance: {
        segment_id: string;
        piece?: { raw_start: number; segment_text_sha256: string };
      };
    }>;
  } | null;
  if (
    !p?.readingId ||
    p.readingId !== r?.readingId ||
    p.form !== 'named' ||
    !Array.isArray(p.mentions) ||
    !Array.isArray(r.segments)
  )
    return [];
  const refs: string[] = [];
  for (const m of p.mentions) {
    if (m.role !== 'printed_name' || m.namePlacementEligible === false) continue;
    const s = r.segments.find((s) => s.source_id === m.sourceId);
    if (
      !s ||
      typeof s.text !== 'string' ||
      !s.ref ||
      !s.provenance ||
      s.provenance.segment_id !== m.segmentId ||
      s.sha256 !== m.sourceSha256 ||
      s.edition !== m.edition
    )
      continue;
    const start = m.start as number,
      end = m.end as number;
    const chars = Array.from(s.text);
    if (
      m.offsetUnit !== 'Unicode code points' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end <= start ||
      end > chars.length ||
      chars.slice(start, end).join('') !== m.quote ||
      m.segmentStart !== (s.provenance.piece?.raw_start ?? 0) + start ||
      m.segmentEnd !== (s.provenance.piece?.raw_start ?? 0) + end ||
      m.segmentSha256 !== (s.provenance.piece?.segment_text_sha256 ?? s.sha256)
    )
      continue;
    refs.push(s.ref);
  }
  return unique(refs);
}
