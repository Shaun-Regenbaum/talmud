"""Prepare a local, deterministic review pilot from a frozen proposal archive."""
import argparse
import collections
import datetime as dt
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import signal
import sqlite3
import sys
import time
from urllib.parse import quote

sys.dont_write_bytecode = True

VERSION = 'identity-bulk-review-v16.1'
SEED = 'identity-bulk-review-v16|500|2026-10-19'
COLS = 'record_id,kind,passage_id,ref,subject_id,object_id,authority,decision,payload_sha256,payload_json'
ROOT = Path(__file__).resolve().parents[3]
DEFAULT_RESULTS = Path('/Users/shaunie/Documents/Talmud/results')
DEFAULT_MAIN = Path('/Users/shaunie/Documents/Code/talmud')


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def digest(value):
    return hashlib.sha256(value if isinstance(value, bytes) else value.encode()).hexdigest()


def object_sha(value):
    # Historical input/source hashes use the default JSON separators.
    return digest(json.dumps(value, ensure_ascii=False, sort_keys=True))


def file_sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def atomic(path, content):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + '.part')
    with open(tmp, 'wb') as f:
        f.write(content if isinstance(content, bytes) else content.encode())
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def write_json(path, value):
    atomic(path, json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n')


def write_jsonl(path, values):
    tmp = Path(str(path) + '.part')
    tmp.parent.mkdir(parents=True, exist_ok=True)
    with open(tmp, 'w') as f:
        for value in values:
            f.write(encode(value) + '\n')
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def load(path):
    with open(path) as f:
        return json.load(f)


def row_data(row):
    return json.loads(row[-1])


def record_ref(row):
    return {'recordId': row[0], 'kind': row[1], 'payloadSha256': row[-2]}


def rank(entry, salt=''):
    return digest(SEED + '|' + salt + '|' + entry['caseId'] + '|' + entry['proposalPayloadSha256'])


def quote_check(source, location, text):
    if location not in ('passage', 'before', 'after'):
        return {'status': 'error', 'error': 'unknown_quote_location', 'location': location, 'quote': text}
    if not isinstance(text, str) or not text:
        return {'status': 'error', 'error': 'empty_quote', 'location': location, 'quote': text}
    starts = [m.start() for m in re.finditer(re.escape(text), source.get(location, ''))]
    if not starts:
        return {'status': 'error', 'error': 'quote_not_in_source', 'location': location, 'quote': text}
    return {'status': 'exact_match', 'location': location, 'quote': text,
            'spans': [[x, x + len(text)] for x in starts], 'offsetUnit': 'Unicode code points'}


def independent_packet(packet):
    result = {k: v for k, v in packet.items() if k not in ('priorUnapprovedProposal', 'priorAuditQuoteChecks', 'contextByProposedPerson')}
    result['quoteChecks'] = [q for q in packet['quoteChecks'] if q['role'] == 'target_name']
    result['independentFirstRead'] = True
    result['followupEvidence'] = {'file': 'pilot.jsonl', 'caseId': packet['caseId'],
                                'instruction': 'Save an initial source-based decision before opening the saved proposal answer and its proposed-person comparison group. Keep the initial and revised decisions separate.'}
    return result


class Snapshot:
    def __init__(self, directory):
        self.directory = directory
        self.parent = load(directory / 'parent-manifest.json')
        self.current = load(directory / 'd1/manifest.json')
        self.changes = load(directory / 'changes.json')
        self.db = sqlite3.connect('file:' + str(directory / 'parent.sqlite') + '?mode=ro&immutable=1', uri=True)
        self.db.execute('PRAGMA query_only=ON')
        self.overlay = {}
        for change in self.changes['records']:
            payload = encode(change['data'])
            row = tuple(change.get(k) for k in COLS.split(',')[:8]) + (digest(payload), payload)
            if row[0] in self.overlay:
                raise ValueError('duplicate_overlay_record:' + row[0])
            self.overlay[row[0]] = row
        self.changes_by_id = {r['record_id']: r for r in self.changes['records']}

    def parent_rows(self, kind=None):
        clause = ' AND kind=?' if kind else ''
        params = (self.parent['revision'], kind) if kind else (self.parent['revision'],)
        return self.db.execute(f'SELECT {COLS} FROM sage_graph_all_records WHERE revision_id=?{clause} ORDER BY record_id', params)

    def rows(self, kind=None):
        overlay = sorted(r for r in self.overlay.values() if kind is None or r[1] == kind)
        i = 0
        for row in self.parent_rows(kind):
            while i < len(overlay) and overlay[i][0] < row[0]:
                yield overlay[i]
                i += 1
            if row[0] in self.overlay:
                if i < len(overlay) and overlay[i][0] == row[0]:
                    yield overlay[i]
                    i += 1
            else:
                yield row
        yield from overlay[i:]

    def get(self, record_id):
        if record_id in self.overlay:
            return self.overlay[record_id]
        return self.db.execute(f'SELECT {COLS} FROM sage_graph_all_records WHERE revision_id=? AND record_id=?',
                               (self.parent['revision'], record_id)).fetchone()

    def verify(self):
        report = {}
        for label, manifest, rows in [('parent', self.parent, self.parent_rows()), ('overlay', self.current, self.rows())]:
            h = hashlib.sha256(b'[')
            counts = collections.Counter()
            n = 0
            for row in rows:
                if digest(row[-1]) != row[-2]:
                    raise ValueError('payload_hash_mismatch:' + row[0])
                h.update(((',' if n else '') + encode(row[:-1])).encode())
                counts[row[1]] += 1
                n += 1
            h.update(b']')
            if n != manifest['recordCount'] or dict(counts) != manifest['countsByKind'] or h.hexdigest() != manifest['recordSetSha256']:
                raise ValueError('snapshot_manifest_mismatch:' + label)
            report[label] = {'recordCount': n, 'countsByKind': dict(sorted(counts.items())), 'recordSetSha256': h.hexdigest()}
        replaced = added = protected = 0
        for rid, row in self.overlay.items():
            old = self.db.execute(f'SELECT {COLS} FROM sage_graph_all_records WHERE revision_id=? AND record_id=?',
                                  (self.parent['revision'], rid)).fetchone()
            if old:
                if old[6] == 'user_correction':
                    raise ValueError('overlay_changes_human_correction:' + rid)
                if self.changes_by_id[rid].get('replacesSha256') != old[-2]:
                    raise ValueError('overlay_replacement_hash_mismatch:' + rid)
                replaced += 1
            else:
                if self.changes_by_id[rid].get('replacesSha256'):
                    raise ValueError('overlay_replaces_missing_record:' + rid)
                added += 1
        for row in self.db.execute(f'SELECT {COLS} FROM sage_graph_all_records WHERE revision_id=? AND authority=?',
                                   (self.parent['revision'], 'user_correction')):
            if row != self.get(row[0]):
                raise ValueError('human_correction_changed:' + row[0])
            protected += 1
        if self.changes['parentRevision'] != self.parent['revision'] or self.current['parentRevision'] != self.parent['revision']:
            raise ValueError('overlay_parent_revision_mismatch')
        if file_sha(self.directory / 'changes.json') != self.current['changesSha256']:
            raise ValueError('overlay_file_hash_mismatch')
        report.update(replacedRecords=replaced, addedRecords=added, humanCorrectionsPreserved=protected)
        return report


def prepare(args):
    start = time.monotonic()
    start_utc = dt.datetime.now(dt.timezone.utc)
    deadline = dt.datetime.fromisoformat(args.session_start) + dt.timedelta(minutes=45)
    remaining = (deadline - start_utc).total_seconds()
    if remaining <= 0:
        raise TimeoutError('Session deadline reached')
    signal.signal(signal.SIGALRM, lambda *_: (_ for _ in ()).throw(TimeoutError('Session deadline reached')))
    signal.alarm(max(1, int(remaining) - 30))
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    stage = out / '.preparing'
    if stage.exists():
        shutil.rmtree(stage)
    stage.mkdir()
    write_json(out / 'result.json', {'status': 'preparing', 'sessionStartedAt': args.session_start,
                                   'deadline': deadline.isoformat(), 'approvedNewIdentities': 0,
                                   'checkpoint': 'Preparation has not yet passed validation.'})
    sources = {}

    def source(path, role, expected=None):
        path = Path(path)
        key = str(path)
        if key not in sources:
            sources[key] = {'path': key, 'bytes': path.stat().st_size, 'sha256': file_sha(path), 'role': role}
        if expected is not None and sources[key]['sha256'] != expected:
            raise ValueError('source_file_hash_mismatch:' + key)
        return sources[key]

    prior = args.results / 'identity-promotion-v15'
    for name in ['parent.sqlite', 'parent-manifest.json', 'changes.json', 'd1/manifest.json', 'review-plan.json', 'status.json']:
        source(prior / name, 'frozen_prior_review')
    snap = Snapshot(prior)
    verification = snap.verify()
    print('Snapshot checked:', verification['overlay']['recordCount'], 'records', flush=True)
    plan = load(prior / 'review-plan.json')
    reviews = plan['reviews']
    assessments = {row_data(r)['proposalId']: r for r in snap.rows('identity_assessment')}
    proposals_excluded = {r['proposalId'] for r in reviews}
    case_excluded = {r['caseId'] for r in reviews}
    person_excluded = {r['personKey'] for r in reviews}
    if len(reviews) != 104 or len(proposals_excluded) != 104 or len(case_excluded) != 104 or len(person_excluded) != 104:
        raise ValueError('prior_review_count_or_uniqueness_mismatch')
    if set(assessments) != proposals_excluded:
        raise ValueError('prior_assessment_coverage_mismatch')
    for r in reviews:
        a = row_data(assessments[r['proposalId']])
        pr = snap.get(r['proposalId'])
        if a['personKey'] != r['personKey'] or a['proposalPayloadSha256'] != pr[-2] or a['outcome'] != {'accept': 'accepted', 'hold': 'held'}[r['decision']]:
            raise ValueError('prior_assessment_disagrees:' + r['caseId'])
    if collections.Counter(r['decision'] for r in reviews) != {'accept': 64, 'hold': 40}:
        raise ValueError('prior_review_outcomes_mismatch')

    duplicate_path = ROOT / 'packages/talmud/src/lib/data/rabbi-duplicates.json'
    source(duplicate_path, 'pinned_registry_canonicalization')
    duplicate_doc = load(duplicate_path)
    duplicates = duplicate_doc['duplicates']

    def canonical(slug):
        return duplicates.get(slug, slug)

    registry = {r[0].split(':', 1)[1]: r for r in snap.rows('registry_person')}
    passages = {r[0].split(':', 1)[1]: r for r in snap.rows('passage')}
    passage_data = {k: row_data(v) for k, v in passages.items()}
    scan = {}
    for r in snap.rows('namesake_scan'):
        d = row_data(r)
        scan[d['personKey']] = {k: v for k, v in d.items() if k in ('family', 'fullDescriptor', 'nameKey', 'reviewReasons', 'priorReviews', 'existingAssessments', 'otherSameFamilyPeople', 'compareFullNames', 'exactNameCandidates')}
        scan[d['personKey']]['record'] = record_ref(r)

    data_root = args.main / 'research/sage-network/data'
    raw_manifest_path = data_root / 'manifest.json'
    source(raw_manifest_path, 'captured_text_manifest')
    raw_manifest = load(raw_manifest_path)
    units_by_key = collections.defaultdict(list)
    for u in raw_manifest['units']:
        units_by_key[(u['corpus'], u['work'], u['unit'])].append(u)
    archive_path = args.main / 'Sandbox/2026-09-28-passages/passages.json'
    source(archive_path, 'original_selected_passages')
    archive = load(archive_path)
    archive_by_text = collections.defaultdict(list)
    for i, a in enumerate(archive):
        k = (a['where'].rsplit(' (', 1)[0], a['before'].strip() or '(start of section)',
             a['passage'].strip(), a['after'].strip() or '(end of section)')
        archive_by_text[k].append((i, a))
    passage_origins = {}
    for pid, p in passage_data.items():
        s = p['source']
        passage_origins[pid] = archive_by_text.get((p['ref'], s['before'], s['passage'], s['after']), [])

    wide = args.results / 'remote-identity-wide-v1'
    input_manifest_path = wide / 'manifest.json'
    source(input_manifest_path, 'original_proposal_input_manifest')
    input_manifest = load(input_manifest_path)
    if input_manifest != snap.parent['proposalArchive']['proposalInputManifest']:
        raise ValueError('proposal_input_manifest_differs_from_archive')
    original_inputs = {}
    for name, sha in sorted(input_manifest['inputFiles'].items()):
        path = wide / name
        source(path, 'original_proposal_inputs', sha)
        for index, c in enumerate(load(path)):
            if c['id'] in original_inputs:
                raise ValueError('duplicate_original_case:' + c['id'])
            original_inputs[c['id']] = {'path': str(path), 'jsonPointer': '/' + str(index), 'fileSha256': sha, 'caseSha256': object_sha(c)}
    no_candidate_path = wide / 'no-candidates.json'
    source(no_candidate_path, 'outside_proposal_pool')
    no_candidates = load(no_candidate_path)

    protected = [r for r in snap.rows() if r[6] == 'user_correction']
    protected_by_passage = collections.defaultdict(list)
    for r in protected:
        protected_by_passage[r[2]].append(r)
    reviewed_kinds = ['identity_assignment', 'identity_group', 'identity_finding', 'identity_review', 'source_identity', 'accepted_identity', 'exclusion', 'withheld']
    prior_records = {r[0]: r for kind in reviewed_kinds for r in snap.rows(kind)}
    local_note_archive = []
    local_notes_by_passage = collections.defaultdict(list)
    local_notes_by_person = collections.defaultdict(list)
    historical_captures = collections.defaultdict(list)
    local_dirs = sorted(args.results.glob('namesake-source-review-v*'),
                        key=lambda p: int(p.name.rsplit('v', 1)[1]))
    for directory in local_dirs:
        for name in ('review-plan.json', 'held-source-cases.json', 'source-snapshots.json'):
            path = directory / name
            if not path.is_file():
                continue
            info = source(path, 'prior_local_review_notes')
            data = load(path)
            captured_path = 'sources/prior-local-notes/' + directory.name + '/' + name
            atomic(stage / captured_path, path.read_bytes())
            local_note_archive.append({'path': captured_path, 'originalPath': str(path), 'sha256': info['sha256']})
            if name == 'source-snapshots.json':
                for item in data:
                    file = Path(item['file'])
                    if not file.is_file():
                        historical_captures[item['url']].append({'url': item['url'], 'status': 'hold_missing_saved_capture', 'originalPath': str(file)})
                        continue
                    capture_info = source(file, 'saved_historical_reference', item['sha256'])
                    destination = 'sources/historical-captures/' + capture_info['sha256'] + file.suffix
                    atomic(stage / destination, file.read_bytes())
                    historical_captures[item['url']].append({'url': item['url'], 'status': 'captured_not_newly_reviewed',
                                                           'path': destination, 'originalPath': str(file), 'fileSha256': capture_info['sha256']})
                continue
            notes = []
            if name == 'held-source-cases.json':
                notes = [('/' + str(i), item) for i, item in enumerate(data)]
            else:
                notes = [('/cases/' + str(i), item) for i, item in enumerate(data.get('cases', []))]
                held = data.get('heldForFurtherReview', [])
                if isinstance(held, dict):
                    notes += [('/heldForFurtherReview/' + key.replace('~', '~0').replace('/', '~1'), {'personKey': key, 'reason': value}) for key, value in held.items()]
                else:
                    notes += [('/heldForFurtherReview/' + str(i), item) for i, item in enumerate(held)]
            for pointer, note in notes:
                entry = {'sourcePath': captured_path, 'sourceFileSha256': info['sha256'], 'jsonPointer': pointer, 'data': note,
                         'status': 'prior_note_preserved_not_a_new_decision',
                         'sourceShape': 'held_reason_string' if name == 'review-plan.json' and pointer.startswith('/heldForFurtherReview/') and isinstance(data.get('heldForFurtherReview'), dict) else 'object',
                         'precedence': 'Keep explicit do-not-link cautions. Read earlier holds beside the current source identity; do not undo later accepted decisions.'}
                if note.get('passageId'):
                    local_notes_by_passage[note['passageId']].append(entry)
                for pk in ([note['personKey']] if note.get('personKey') else []) + note.get('personKeys', []):
                    local_notes_by_person[pk].append(entry)
    prior_by_pk = collections.defaultdict(list)
    prior_by_dossier = collections.defaultdict(list)
    for r in prior_records.values():
        d = row_data(r)
        if d.get('personKey'):
            prior_by_pk[d['personKey']].append(r)
        if d.get('dossierId'):
            prior_by_dossier[d['dossierId']].append(r)
    existing_identities = {row_data(r)['personKey']: r for r in prior_records.values() if r[1] == 'source_identity'}

    entries = []
    errors_by_case = {}
    chronology_rx = re.compile(r'chronolog|anachron|too (?:late|early)|different (?:era|generation|period)|generation.{0,40}(?:mismatch|conflict)|(?:earlier|later).{0,50}(?:candidate|than|centur)|(?:candidate|centur).{0,50}(?:earlier|later)', re.I)
    ambiguity_rx = re.compile(r'ambigu|abbreviat|variant|unclear|cannot distinguish|does not distinguish|indistinguish|two possible|both plausible', re.I)
    missing_rx = re.compile(r'no candidate|none of the candidates|no matching candidate|missing.{0,30}(?:candidate|registry)|not (?:present|included|among|in the candidate)|absent|no (?:registry )?record', re.I)
    sys.path.insert(0, str(ROOT / 'research/sage-network/storage'))
    for name in ('identity_proposals.py', 'proposal_audits.py'):
        path = ROOT / 'research/sage-network/storage' / name
        source(path, 'pinned_original_proposal_validator')
        atomic(stage / 'sources/validation-code' / name, path.read_bytes())
    from identity_proposals import validate as validate_proposal
    for row in snap.rows('identity_proposal'):
        d = row_data(row)
        c = d['case']
        pk = c['personKey']
        pid = pk.split('/')[0]
        a = d.get('answer') or {}
        issues = []
        try:
            validate_proposal(d, passage_data[pid])
        except (KeyError, ValueError, TypeError) as e:
            issues.append({'code': 'proposal_source_validation_failed', 'detail': str(e)})
        if c['id'] not in original_inputs or original_inputs[c['id']]['caseSha256'] != d['inputSha256']:
            issues.append({'code': 'original_input_payload_mismatch'})
        target_quote = quote_check(c['source'], c['person'].get('quoteLocation'), c['person'].get('quote'))
        if target_quote['status'] != 'exact_match':
            issues.append({'code': 'target_' + target_quote['error']})
        origins = passage_origins.get(pid, [])
        if not origins:
            issues.append({'code': 'passage_not_found_in_original_selection'})
        corpus_set = sorted({x[1]['key'].split('|')[0] for x in origins})
        if len(corpus_set) != 1:
            issues.append({'code': 'collection_missing_or_ambiguous', 'values': corpus_set})
        ns = scan.get(pk, {})
        full = ns.get('fullDescriptor')
        candidate_ids = [x['id'] for x in c['candidates']]
        canon_ids = sorted(set(canonical(x) for x in candidate_ids))
        missing_registry = [x for x in canon_ids if x not in registry]
        notes_ids = [x for x in canon_ids if x in registry and row_data(registry[x]).get('reviewNotes')]
        reason = a.get('reason', '')
        tags = []
        if d['status'] != 'complete':
            tags.append('missing_result')
        if not candidate_ids or missing_registry or 'full_name_missing_exact_registry_match' in ns.get('reviewReasons', []) or missing_rx.search(reason):
            tags.append('missing_candidate_warning')
        if chronology_rx.search(reason):
            tags.append('chronology_warning')
        if ambiguity_rx.search(reason) or 'multiple_exact_registry_records' in ns.get('reviewReasons', []):
            tags.append('ambiguous_reading_warning')
        if len(canon_ids) > 1 or ns.get('otherSameFamilyPeople') or 'same_name_family_in_passage' in ns.get('reviewReasons', []):
            tags.append('namesake_warning')
        tags.append('full_name' if full is True else 'short_name' if full is False else 'name_form_unknown')
        if protected_by_passage.get(pid) or notes_ids:
            tags.append('protected_or_registry_caution')
        if d.get('audit'):
            tags.append('prior_unaccepted_audit_disagreement')
        if any(x != canonical(x) for x in candidate_ids):
            tags.append('registry_duplicate_candidate')
        if issues:
            tags.append('source_error')
            errors_by_case[c['id']] = issues
        excluded = row[0] in proposals_excluded or c['id'] in case_excluded or pk in person_excluded
        existing = existing_identities.get(pk)
        e = {'caseId': c['id'], 'proposalId': row[0], 'proposalPayloadSha256': row[-2], 'personKey': pk,
             'passageId': pid, 'ref': c['ref'], 'label': c['person']['label'], 'collection': corpus_set[0] if len(corpus_set) == 1 else 'unknown',
             'work': origins[0][1]['key'].split('|')[1] if origins else c['ref'].rsplit(' ', 1)[0],
             'nameForm': 'full_descriptor' if full is True else 'short_name' if full is False else 'unknown',
             'candidateIds': candidate_ids, 'canonicalCandidateIds': canon_ids, 'proposedPersonId': a.get('personId'),
             'canonicalProposedPersonId': canonical(a.get('personId')), 'savedResultStatus': d['status'],
             'savedAnswerStatus': a.get('status'), 'inputSha256': d['inputSha256'], 'sourceSha256': d['sourceSha256'],
             'resultSha256': d.get('resultSha256'), 'originalInput': original_inputs.get(c['id']),
             'targetAndSourceSha256': object_sha({'sourceSha256': d['sourceSha256'], 'target': c['person']}),
             'existingSourceIdentity': {'record': record_ref(existing), 'personId': row_data(existing).get('personId'),
                                        'status': row_data(existing).get('status')} if existing else None,
             'family': ns.get('family'), 'scanReviewReasons': ns.get('reviewReasons', []),
             'registryReviewNoteIds': notes_ids, 'missingRegistryIds': missing_registry,
             'strata': tags, 'excludedPriorAssessment': excluded, 'sourceErrors': issues,
             'priorDecision': next((r['decision'] for r in reviews if r['caseId'] == c['id']), None) if excluded else None}
        entries.append(e)
    if len(entries) != 25172 or len(original_inputs) != 25172:
        raise ValueError('proposal_count_mismatch')
    for key in ['caseId', 'proposalId', 'personKey']:
        if len({e[key] for e in entries}) != len(entries):
            raise ValueError('proposal_duplicate_' + key)
    if sum(e['excludedPriorAssessment'] for e in entries) != 104:
        raise ValueError('prior_exclusion_count_mismatch')
    if set(original_inputs) != {e['caseId'] for e in entries}:
        raise ValueError('original_inputs_coverage_mismatch')
    print('Inventoried:', len(entries), 'proposals;', len(errors_by_case), 'source errors', flush=True)

    eligible = sorted((e for e in entries if not e['excludedPriorAssessment']), key=rank)
    selected = []
    selected_ids = set()
    selection_log = []

    def take(label, n, predicate):
        pool = [e for e in eligible if e['caseId'] not in selected_ids and predicate(e)]
        chosen = pool[:min(n, 500 - len(selected))]
        selection_log.append({'stage': label, 'requested': n, 'availableAtStage': len(pool), 'selected': len(chosen)})
        for e in chosen:
            selected.append(dict(e, selectedBy=label, selectionRank=rank(e)))
            selected_ids.add(e['caseId'])

    take('all_missing_results_up_to_26', 26, lambda e: 'missing_result' in e['strata'])
    for corpus in sorted({e['collection'] for e in eligible}):
        take('collection:' + corpus, 10, lambda e, corpus=corpus: e['collection'] == corpus)
    for tag, n in [('protected_or_registry_caution', 15), ('prior_unaccepted_audit_disagreement', 20),
                   ('missing_candidate_warning', 60), ('chronology_warning', 50), ('ambiguous_reading_warning', 50),
                   ('namesake_warning', 50), ('full_name', 40), ('short_name', 40)]:
        take(tag, n, lambda e, tag=tag: tag in e['strata'])
    take('remaining_hash_order', 500 - len(selected), lambda e: True)
    if len(selected) != 500:
        raise ValueError('pilot_size_not_500')
    selected.sort(key=rank)
    by_case = {e['caseId']: e for e in entries}
    content_groups = collections.defaultdict(list)
    for e in entries:
        content_groups[e['targetAndSourceSha256']].append(e)
    content_duplicates = [{'targetAndSourceSha256': key,
                           'cases': [{'caseId': e['caseId'], 'personKey': e['personKey'], 'ref': e['ref'], 'proposalId': e['proposalId']} for e in values]}
                          for key, values in sorted(content_groups.items()) if len(values) > 1]
    if len({e['targetAndSourceSha256'] for e in selected}) != 500:
        raise ValueError('pilot_repeats_identical_source_and_target')
    by_person = collections.defaultdict(list)
    for e in entries:
        if e['canonicalProposedPersonId']:
            by_person[e['canonicalProposedPersonId']].append(e)
    for members in by_person.values():
        members.sort(key=lambda e: rank(e, 'context'))

    packaged_records = {}

    def package_record(row):
        if row:
            packaged_records[row[0]] = row
            return record_ref(row)
        return None

    for r in [*protected, *assessments.values(), *prior_records.values()]:
        package_record(r)
    for r in registry.values():
        if row_data(r).get('reviewNotes'):
            package_record(r)

    textio_path = ROOT / 'research/sage-network/pipeline/textio.py'
    source(textio_path, 'pinned_text_normalization')
    spec = importlib.util.spec_from_file_location('textio_saved', textio_path)
    textio = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(textio)
    raw_cache = {}

    def evidence_checks(value, default_pid=None, path=''):
        found = []
        if isinstance(value, dict):
            pid = value.get('passageId', default_pid)
            if 'supportingQuote' in value:
                found.extend(evidence_checks({'quote': value['supportingQuote'], 'location': value.get('quoteLocation')},
                                             pid, path + '/supportingQuote'))
            if 'quote' in value and 'location' in value:
                pr = passages.get(pid)
                if pr:
                    package_record(pr)
                    found.append({'jsonPointer': path, 'passageId': pid, 'sourceRecord': record_ref(pr),
                                  'check': quote_check(passage_data[pid]['source'], value['location'], value['quote'])})
                else:
                    found.append({'jsonPointer': path, 'passageId': pid, 'sourceRecord': None,
                                  'check': {'status': 'error', 'error': 'missing_evidence_passage',
                                            'location': value['location'], 'quote': value['quote']}})
            for key, child in value.items():
                found.extend(evidence_checks(child, pid, path + '/' + key.replace('~', '~0').replace('/', '~1')))
        elif isinstance(value, list):
            for i, child in enumerate(value):
                found.extend(evidence_checks(child, default_pid, path + '/' + str(i)))
        return found

    def slug(value):
        return re.sub('[^a-z0-9]+', '-', value.lower()).strip('-')

    def witnesses(pid):
        p = passage_data[pid]
        results = []
        attempts = []
        for archive_index, origin in passage_origins[pid]:
            corpus, work, unit, address = origin['key'].split('|')
            for u in sorted(units_by_key.get((corpus, work, unit), []), key=lambda u: u['witness']):
                path = data_root / 'raw' / corpus / slug(work) / slug(u['witness']) / (slug(unit) + '.json')
                if not path.is_file():
                    attempts.append({'path': str(path), 'status': 'missing_file'})
                    continue
                if str(path) not in raw_cache:
                    raw = load(path)
                    info = source(path, 'captured_text_witness')
                    calculated = digest(json.dumps(raw['segments'], ensure_ascii=False, separators=(',', ':')))
                    if calculated != raw.get('sha256') or calculated != u['sha256']:
                        raise ValueError('captured_segments_hash_mismatch:' + str(path))
                    captured = 'sources/text-captures/' + info['sha256'] + '.json'
                    atomic(stage / captured, path.read_bytes())
                    raw_cache[str(path)] = (raw, info, captured)
                raw, info, captured = raw_cache[str(path)]
                matching_indices = [i for i, a in enumerate(raw.get('addresses', [])) if a == address]
                for i in matching_indices:
                    if textio.normalise(raw['segments'][i]) != p['source']['passage']:
                        attempts.append({'path': str(path), 'witness': raw['witness'], 'address': address, 'status': 'different_text'})
                        continue
                    context_checks = {}
                    for field, index in [('before', i - 1), ('after', i + 1)]:
                        if not 0 <= index < len(raw['segments']):
                            context_checks[field] = 'outside_captured_unit'
                            continue
                        full_context = textio.normalise(raw['segments'][index])
                        saved = p['source'][field]
                        context_checks[field] = ('exact_normalized_match' if full_context == saved else
                                                 'exact_suffix_window' if field == 'before' and full_context.endswith(saved) else
                                                 'exact_prefix_window' if field == 'after' and full_context.startswith(saved) else 'different_text')
                    results.append({'path': captured, 'originalPath': str(path), 'fileSha256': info['sha256'],
                                    'segmentsSha256': raw['sha256'],
                                    'corpus': corpus, 'work': work, 'witness': raw['witness'], 'unit': unit,
                                    'ref': raw['ref'], 'address': address, 'segmentIndex': i, 'rawPassageText': raw['segments'][i],
                                    'passageCheck': 'exact_normalized_match', 'contextChecks': context_checks,
                                    'capturedAt': raw.get('capturedAt'), 'sourceUrl': raw.get('sourceUrl'),
                                    'versionSource': raw.get('versionSource'), 'license': raw.get('license'),
                                    'originalSelection': {'path': str(archive_path), 'jsonPointer': '/' + str(archive_index), 'key': origin['key']}})
        full_matches = [w['fileSha256'] for w in results if 'different_text' not in w['contextChecks'].values()]
        return {'matchingWitnesses': results, 'fullyMatchingPassageAndContextWitnessHashes': full_matches, 'otherWitnessChecks': attempts,
                'editionAttribution': 'unique_matching_saved_witness' if len(results) == 1 else 'multiple_matching_saved_witnesses' if results else 'missing',
                'limit': 'A text match identifies a saved witness with these words. It does not establish that other editions agree.'}

    def context_excerpt(e):
        pr = snap.get(e['proposalId'])
        d = row_data(pr)
        c = d['case']
        loc = c['person'].get('quoteLocation')
        q = c['person'].get('quote')
        check = quote_check(c['source'], loc, q)
        p = passages[e['passageId']]
        package_record(pr)
        package_record(p)
        if check['status'] != 'exact_match':
            return {'caseId': e['caseId'], 'personKey': e['personKey'], 'status': 'hold', 'quoteCheck': check}
        a, b = check['spans'][0]
        start, end = max(0, a - 180), min(len(c['source'][loc]), b + 180)
        return {'caseId': e['caseId'], 'proposalId': e['proposalId'], 'proposalPayloadSha256': e['proposalPayloadSha256'],
                'personKey': e['personKey'], 'ref': e['ref'], 'label': e['label'], 'collection': e['collection'],
                'sourceRecord': record_ref(p), 'sourceSha256': d['sourceSha256'], 'location': loc,
                'quote': q, 'quoteSpans': check['spans'], 'excerpt': c['source'][loc][start:end], 'excerptSpan': [start, end],
                'priorDecision': e['priorDecision'], 'status': 'comparison_only',
                'warning': 'The saved proposal suggests the same person. These mentions have not been merged or treated as evidence of interaction.'}

    packet_list = []
    for index, e in enumerate(selected):
        row = snap.get(e['proposalId'])
        d = row_data(row)
        c = d['case']
        p = passage_data[e['passageId']]
        package_record(row)
        package_record(passages[e['passageId']])
        package_record(snap.get('person:' + e['personKey']))
        ns = scan.get(e['personKey'], {})
        options = []
        for original in c['candidates']:
            cid = canonical(original['id'])
            regrow = registry.get(cid)
            package_record(regrow)
            original_registry = registry.get(original['id'])
            package_record(original_registry)
            original_summary = {k: v for k, v in original.items() if k != 'bio'}
            current = row_data(regrow) if regrow else None
            urls = [s if isinstance(s, str) else s.get('url') for s in ((current or {}).get('sources') or [])]
            if (current or {}).get('wiki'):
                urls.append(current['wiki'])
            urls = sorted(set(u for u in urls if u))
            captures = [capture for url in urls for capture in historical_captures.get(url, [])]
            options.append({'originalCandidateId': original['id'], 'canonicalCandidateId': cid,
                            'originalCandidate': original_summary,
                            'originalBiographyIfChanged': original.get('bio') if not current or original.get('bio') != current.get('bio') else None,
                            'currentRegistry': current,
                            'originalRegistryReviewNotes': row_data(original_registry).get('reviewNotes', []) if original_registry else [],
                            'savedHistoricalSourceCaptures': captures,
                            'historicalUrlsWithoutSavedCapture': [url for url in urls if not any(x['status'] == 'captured_not_newly_reviewed' for x in historical_captures.get(url, []))],
                            'historicalEvidenceStatus': 'saved_reference_requires_source_review' if any(x['status'] == 'captured_not_newly_reviewed' for x in captures) else 'no_saved_historical_reference_for_candidate',
                            'registrySource': record_ref(regrow) if regrow else None,
                            'status': 'candidate_metadata_requires_source_review' if regrow else 'hold_missing_registry_record'})
        constraints = {r[0]: r for r in protected_by_passage.get(e['passageId'], [])}
        for r in prior_by_pk.get(e['personKey'], []):
            constraints[r[0]] = r
        dossiers = {x.get('dossierId') for x in ns.get('priorReviews', []) if x.get('dossierId')}
        relevant_groups = {gid for x in ns.get('priorReviews', []) for gid in x.get('groupIds', [])}
        for r in prior_by_pk.get(e['personKey'], []):
            relevant_groups.update(row_data(r).get('groupIds', []))
        for dossier in dossiers:
            for r in prior_by_dossier[dossier]:
                rd = row_data(r)
                group_ids = {rd.get('id')} if r[1] == 'identity_group' else set(rd.get('groupIds', []))
                group_ids |= {dossier + '/' + str(gid) for gid in group_ids if gid and '/' not in gid}
                if r[1] in ('identity_review', 'identity_finding', 'identity_group') and (not relevant_groups or relevant_groups & group_ids):
                    constraints[r[0]] = r
        for r in constraints.values():
            package_record(r)
        existing_registry = None
        if e['existingSourceIdentity']:
            existing_registry = registry.get(canonical(e['existingSourceIdentity']['personId']))
            package_record(existing_registry)
        comparisons = []
        seen_passages = {e['passageId']}
        members = by_person.get(e['canonicalProposedPersonId'], [])
        for other in members:
            if other['passageId'] in seen_passages:
                continue
            comparisons.append(context_excerpt(other))
            seen_passages.add(other['passageId'])
            if len(comparisons) == 3:
                break
        checks = [dict(quote_check(c['source'], c['person'].get('quoteLocation'), c['person'].get('quote')), role='target_name')]
        for q in (d.get('answer') or {}).get('evidence', []):
            checks.append(dict(quote_check(c['source'], q.get('location'), q.get('quote')), role='prior_proposal_evidence'))
        prior_evidence_checks = [{'record': record_ref(r), 'evidenceChecks': evidence_checks(row_data(r), r[2])} for r in sorted(constraints.values())]
        audit_checks = evidence_checks(d.get('audit'), e['passageId'])
        witness = witnesses(e['passageId'])
        holds = [x['code'] for x in e['sourceErrors']]
        if d['status'] != 'complete':
            holds.append('missing_saved_result')
        if not c['candidates'] or e['missingRegistryIds']:
            holds.append('missing_candidate_record')
        if not witness['matchingWitnesses']:
            holds.append('no_matching_captured_text_witness')
        if not witness['fullyMatchingPassageAndContextWitnessHashes']:
            holds.append('no_matching_captured_context_witness')
        if not (d.get('answer') or {}).get('evidence'):
            holds.append('missing_prior_proposal_evidence')
        for check in checks:
            if check['status'] != 'exact_match':
                holds.append(check['error'])
        if any(q['check']['status'] == 'error' for group in prior_evidence_checks for q in group['evidenceChecks']):
            holds.append('prior_review_evidence_needs_check')
        if any(q['check']['status'] == 'error' for q in audit_checks):
            holds.append('prior_audit_evidence_needs_check')
        packet = {'schemaVersion': 1, 'packetId': 'pilot-' + str(index + 1).zfill(3),
                  'caseId': e['caseId'], 'proposalId': e['proposalId'], 'proposalPayloadSha256': row[-2],
                  'personKey': e['personKey'], 'passageId': e['passageId'], 'ref': c['ref'],
                  'collection': e['collection'], 'work': e['work'], 'target': c['person'],
                  'preparationStatus': 'hold_missing_or_conflicting_evidence' if holds else 'ready_for_source_review',
                  'reviewDecision': None, 'approvedIdentity': False, 'holdReasons': sorted(set(holds)),
                  'selection': {'stage': e['selectedBy'], 'rank': e['selectionRank'], 'strata': e['strata'], 'nameForm': e['nameForm']},
                  'originalInput': e['originalInput'], 'sourceRevision': snap.parent['revision'],
                  'currentKnownRevision': snap.current['revision'],
                  'proposalSource': {'sqlitePath': str(prior / 'parent.sqlite'), 'view': 'sage_graph_all_records',
                                     'revisionId': snap.parent['revision'], 'recordId': row[0], 'payloadSha256': row[-2],
                                     'packagedFile': 'source-records.jsonl'},
                  'source': c['source'], 'sourceSha256': d['sourceSha256'],
                  'sourceRepresentation': {'text': 'Saved normalized Hebrew/Aramaic. The original payload is unchanged.',
                                           'contextWindows': 'The original selection kept at most 600 characters before and after. Edge spaces were trimmed when stored.',
                                           'beforeIsBoundaryMarker': c['source']['before'] == '(start of section)',
                                           'afterIsBoundaryMarker': c['source']['after'] == '(end of section)',
                                           'boundaryRule': 'The start/end strings are storage labels for absent context. They are not source quotations.'},
                  'passageRecord': record_ref(passages[e['passageId']]),
                  'passagePeople': p['people'], 'passageReadingCautions': p.get('unclear', []),
                  'sourceWitnesses': witness, 'quoteChecks': checks,
                  'candidateIds': e['candidateIds'], 'canonicalCandidateIds': e['canonicalCandidateIds'],
                  'candidateOptions': options, 'nameScreen': ns,
                  'existingSourceIdentity': e['existingSourceIdentity'],
                  'existingIdentityRegistry': {'record': record_ref(existing_registry), 'data': row_data(existing_registry)} if existing_registry else None,
                  'existingIdentityRule': 'Any earlier accepted identity stays in place. This packet reviews the archived proposal, not permission to undo that decision.',
                  'protectedAndPriorReviews': [{'record': record_ref(r), 'authority': r[6], 'data': row_data(r)} for r in sorted(constraints.values())],
                  'priorReviewQuoteChecks': prior_evidence_checks, 'priorAuditQuoteChecks': audit_checks,
                  'priorLocalNotes': local_notes_by_passage.get(e['passageId'], []) + local_notes_by_person.get(e['personKey'], []),
                  'targetQuoteLocationAlternatives': [quote_check(c['source'], loc, c['person'].get('quote')) for loc in ('before', 'passage', 'after')
                                                     if c['person'].get('quote') and c['person']['quote'] in c['source'][loc]]
                                                     if c['person'].get('quoteLocation') not in ('before', 'passage', 'after') else [],
                  'contextByProposedPerson': {'proposedPersonId': e['proposedPersonId'], 'canonicalProposedPersonId': e['canonicalProposedPersonId'],
                                            'allArchiveMentionsWithThisProposal': len(members), 'includedComparisons': comparisons,
                                            'limit': 'At most three other passages, selected by a separate fixed hash order. A shared proposed person is a comparison aid, not proof of identity.'},
                  'reviewRules': ['Decide this occurrence only. Keep the original personKey.',
                                  'Read the source and alternatives before the saved proposal answer.',
                                  'Human corrections and explicit separation notes remain binding.',
                                  'Identity, dates and interactions are separate decisions.',
                                  'Missing evidence requires hold. A matching name alone is not enough for a short name or namesake.'],
                  'priorUnapprovedProposal': {'status': d['status'], 'answer': d['answer'], 'error': d['error'],
                                              'resultSha256': d['resultSha256'], 'recipe': d['recipe'],
                                              'audit': d.get('audit'), 'accepted': False}}
        packet_list.append(packet)
        if (index + 1) % 100 == 0:
            print('Packets prepared:', index + 1, flush=True)

    group_rows = []
    selected_person_groups = collections.defaultdict(list)
    for packet in packet_list:
        k = packet['contextByProposedPerson']['canonicalProposedPersonId']
        key = k or 'unresolved-occurrence:' + packet['personKey']
        selected_person_groups[key].append(packet)
    for key, packets in sorted(selected_person_groups.items()):
        group_rows.append({'comparisonGroup': key, 'assertsSharedIdentity': False,
                           'pilotOccurrences': [{'packetId': p['packetId'], 'caseId': p['caseId'], 'personKey': p['personKey'], 'ref': p['ref'],
                                                 'sourceSha256': p['sourceSha256'], 'quoteChecks': p['quoteChecks'][:1]} for p in packets],
                           'contextExamples': packets[0]['contextByProposedPerson']['includedComparisons'],
                           'allArchiveProposalsInGroup': len(by_person.get(key, [])) if not key.startswith('unresolved-occurrence:') else 1})

    def counts(items, key):
        return dict(sorted(collections.Counter(str(e.get(key)) for e in items).items()))

    strata_counts = lambda rows: dict(sorted(collections.Counter(t for e in rows for t in e['strata']).items()))
    discrepancy = [
        {'code': 'identical_source_and_target_records', 'groups': len(content_duplicates),
         'proposalsInGroups': sum(len(g['cases']) for g in content_duplicates),
         'recordsBeyondOnePerGroup': sum(len(g['cases']) - 1 for g in content_duplicates),
         'pilotRepeatedSourceAndTargetCount': 500 - len({e['targetAndSourceSha256'] for e in selected}),
         'detail': 'Different original case IDs sometimes carry identical source text and target objects. Keep their original references. This does not establish a shared historical person or interaction.',
         'file': 'duplicate-source-targets.json'},
        {'code': 'no_candidate_cases_outside_proposal_pool', 'count': len(no_candidates),
         'detail': 'The input preparation saved these cases separately. They are not among the 25,172 archived proposals and are not added to this 500-proposal pilot.'},
        {'code': 'missing_saved_results', 'count': sum(e['savedResultStatus'] != 'complete' for e in entries),
         'detail': 'These proposals have saved inputs but no completed answer. They stay on hold.'},
        {'code': 'selected_passage_count_differs', 'originalSelectionCount': len(archive), 'snapshotPassageCount': len(passages),
         'detail': 'The original passage selection and stored passage records have different counts. Missing entries are listed below; no new passage is invented.'}
    ]
    used_origin_indices = {i for values in passage_origins.values() for i, _ in values}
    unmatched_origins = [{'jsonPointer': '/' + str(i), 'key': a['key'], 'where': a['where']} for i, a in enumerate(archive) if i not in used_origin_indices]
    for item in unmatched_origins:
        i = int(item['jsonPointer'][1:])
        record = prior_records.get(f'withheld:b{i // 10:03d}-p{i % 10}')
        item['withheldRecord'] = {'record': record_ref(record), 'data': row_data(record)} if record else None
    discrepancy[-1]['originalSelectionEntriesWithoutExactSnapshotMatch'] = unmatched_origins
    discrepancy[-1]['explainedBySavedWithheldRecords'] = sum(x['withheldRecord'] is not None for x in unmatched_origins)
    if errors_by_case:
        discrepancy.append({'code': 'proposal_source_errors', 'count': len(errors_by_case), 'cases': errors_by_case})
    inventory = {'schemaVersion': 1, 'status': 'inventory_only_not_identity_approval', 'counts': {
        'proposals': len(entries), 'uniqueCaseIds': len({e['caseId'] for e in entries}), 'uniquePersonKeys': len({e['personKey'] for e in entries}),
        'alreadyAssessedExcluded': 104, 'priorAccepted': 64, 'priorHeld': 40, 'eligibleUnassessedProposals': len(eligible),
        'pilot': len(packet_list), 'noCandidateCasesOutsideProposalPool': len(no_candidates),
        'sourceErrorCases': len(errors_by_case), 'identicalSourceAndTargetGroups': len(content_duplicates),
        'proposalsWithEmptyCandidateLists': sum(not e['candidateIds'] for e in entries),
        'pilotMissingCandidateWarnings': sum('missing_candidate_warning' in e['strata'] for e in selected),
        'pilotUniqueSourceAndTargetObjects': len({e['targetAndSourceSha256'] for e in selected}),
        'pilotExistingSourceIdentityStatuses': dict(collections.Counter(e['existingSourceIdentity']['status'] for e in selected if e['existingSourceIdentity']))}, 'snapshotVerification': verification,
        'bySavedResultStatus': counts(entries, 'savedResultStatus'), 'bySavedAnswerStatus': counts(entries, 'savedAnswerStatus'),
        'byCollection': counts(entries, 'collection'), 'eligibleByCollection': counts(eligible, 'collection'),
        'byWork': counts(entries, 'work'), 'byNameForm': counts(entries, 'nameForm'),
        'overlappingStrataCounts': strata_counts(entries), 'pilotOverlappingStrataCounts': strata_counts(selected),
        'pilotByCollection': counts(selected, 'collection'), 'pilotByWork': counts(selected, 'work'),
        'discrepancies': discrepancy,
        'outsidePoolNoCandidateCases': [{'caseId': c['id'], 'personKey': c['personKey'], 'ref': c['ref'], 'label': c['person']['label'],
                                        'candidateCount': len(c['candidates']), 'originalInputPath': str(no_candidate_path),
                                        'jsonPointer': '/' + str(i), 'caseSha256': object_sha(c)} for i, c in enumerate(no_candidates)],
        'proposals': entries}

    selection = {'seed': SEED, 'population': 'The 25,172 archived proposal records; exclude all 104 prior assessments by proposalId, caseId and personKey.',
                 'sortKey': 'SHA256(UTF8(seed + "|" + empty_salt + "|" + caseId + "|" + proposalPayloadSha256)); ascending hexadecimal.',
                 'stages': selection_log, 'stageBehavior': 'Each stage takes the first remaining cases in the same hash order. A case is selected once. Short stages are recorded; the final stage fills to 500.',
                 'finalOrder': 'The same global hash order; packet numbers assigned afterward.',
                 'strataDefinitions': {
                     'full_name': 'The saved namesake scan has fullDescriptor=true. This is a written-name descriptor, not a verified identity.',
                     'short_name': 'The saved namesake scan has fullDescriptor=false.',
                     'namesake_warning': 'More than one canonical candidate, another same-family name in the passage, or the saved same_name_family_in_passage warning.',
                     'missing_candidate_warning': 'Empty candidate list, missing current canonical registry record, saved full_name_missing_exact_registry_match warning, or the recorded reason matches the missing-candidate expression.',
                     'chronology_warning': 'The saved unapproved answer reason matches the chronology expression. This is a review warning, not a confirmed chronological conflict.',
                     'ambiguous_reading_warning': 'The saved reason matches the ambiguity expression or the scan has multiple_exact_registry_records.',
                     'protected_or_registry_caution': 'The passage has a human correction, or a canonical candidate has current registry reviewNotes.',
                     'prior_unaccepted_audit_disagreement': 'The original proposal contains an unaccepted audit annotation.',
                     'missing_result': 'The archived result is not complete.'},
                 'regularExpressions': {'chronology': chronology_rx.pattern, 'ambiguity': ambiguity_rx.pattern, 'missingCandidate': missing_rx.pattern},
                 'collectionBasis': 'The exact saved ref and source strings match the original selection after trimming edge spaces and replacing an empty before/after field with its saved start/end marker. Passage words are unchanged. The selection key gives the collection.',
                 'biasWarning': 'Hard cases and small collections are deliberately overrepresented. Do not use this pilot to estimate population accuracy.',
                 'contentUniqueness': 'The selected 500 have distinct hashes of their source text plus complete target object. No source-and-target duplicates were removed during selection; this is checked after selection.',
                 'targetAndSourceHashRule': 'Apply the historical object hash to {sourceSha256: proposal.sourceSha256, target: proposal.case.person}.',
                 'selectedCaseIds': [p['caseId'] for p in packet_list]}
    preserved = {'priorReviewPlan': plan, 'assessmentRecords': [{'record': record_ref(r), 'data': row_data(r)} for r in assessments.values()],
                 'humanCorrections': [{'record': record_ref(r), 'data': row_data(r)} for r in protected],
                 'registryCanonicalization': duplicate_doc,
                 'priorLocalReviewFiles': local_note_archive,
                 'registryReviewNotes': [{'record': record_ref(r), 'reviewNotes': row_data(r)['reviewNotes']} for r in registry.values() if row_data(r).get('reviewNotes')],
                 'rules': ['No prior decision is reopened by this pilot.', 'Do not overwrite a human correction.', 'A held identity remains held.',
                           'Duplicate canonicalization maps registry IDs only. It does not merge local mentions.', 'Identity support does not establish an interaction.']}
    write_json(stage / 'inventory.json', inventory)
    write_json(stage / 'selection.json', selection)
    write_json(stage / 'duplicate-source-targets.json', content_duplicates)
    write_json(stage / 'preserved-decisions.json', preserved)
    write_json(stage / 'historical-source-captures.json', dict(historical_captures))
    write_jsonl(stage / 'pilot.jsonl', packet_list)
    independent_packets = [independent_packet(p) for p in packet_list]
    offsets = []
    offset = 0
    for i, p in enumerate(packet_list):
        line = encode(p).encode()
        offsets.append({'packetId': p['packetId'], 'caseId': p['caseId'], 'proposalId': p['proposalId'], 'personKey': p['personKey'],
                        'packetSha256': digest(line), 'pilotLine': i + 1, 'byteOffset': offset, 'bytesWithoutNewline': len(line),
                        'independentPacketSha256': digest(encode(independent_packets[i])),
                        'independentBatchFile': 'independent-packets/batch-' + str(i // 25 + 1).zfill(2) + '.jsonl',
                        'batchFile': 'packets/batch-' + str(i // 25 + 1).zfill(2) + '.jsonl', 'batchLine': i % 25 + 1})
        offset += len(line) + 1
    write_jsonl(stage / 'packet-index.jsonl', offsets)
    write_jsonl(stage / 'person-context.jsonl', group_rows)
    for i in range(0, 500, 25):
        write_jsonl(stage / 'packets' / ('batch-' + str(i // 25 + 1).zfill(2) + '.jsonl'), packet_list[i:i + 25])
        write_jsonl(stage / 'independent-packets' / ('batch-' + str(i // 25 + 1).zfill(2) + '.jsonl'), independent_packets[i:i + 25])
    write_jsonl(stage / 'source-records.jsonl', ({'record': dict(zip(COLS.split(','), r)),
                                               'origin': 'changes.json' if r[0] in snap.overlay else 'parent.sqlite',
                                               'revisionId': snap.current['revision'] if r[0] in snap.overlay else snap.parent['revision']}
                                              for r in sorted(packaged_records.values())))
    write_json(stage / 'sources/registry-duplicates.json', duplicate_doc)
    for name in ['parent-manifest.json', 'changes.json', 'review-plan.json', 'status.json']:
        atomic(stage / 'sources/prior-review' / name, (prior / name).read_bytes())
    atomic(stage / 'sources/prior-review/current-manifest.json', (prior / 'd1/manifest.json').read_bytes())
    atomic(stage / 'sources/textio.py', textio_path.read_bytes())
    atomic(stage / 'prepare.py', Path(__file__).read_bytes())
    validator_path = Path(__file__).with_name('bulk_review_verify.py')
    atomic(stage / 'verify.py', validator_path.read_bytes())

    # A separate reader reopens written files and checks their source bindings.
    spec = importlib.util.spec_from_file_location('bulk_review_verify', validator_path)
    validator = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(validator)
    validation = validator.verify(stage, snap, test_corruptions=True)
    write_json(stage / 'validation.json', validation)

    elapsed = (dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(args.session_start)).total_seconds()
    result = {'status': 'prepared_not_reviewed', 'sessionStartedAt': args.session_start,
              'preparedAt': dt.datetime.now(dt.timezone.utc).isoformat(), 'elapsedSessionSeconds': round(elapsed, 3),
              'preparationScriptElapsedSeconds': round(time.monotonic() - start, 3), 'timeLimitSeconds': 2700,
              'counts': inventory['counts'], 'preparationStatusCounts': counts(packet_list, 'preparationStatus'),
              'packets': {'file': 'pilot.jsonl', 'batches': 20, 'proposalsPerBatch': 25, 'batchFiles': 'packets/batch-01.jsonl through packets/batch-20.jsonl',
                          'independentFirstReadFiles': 'independent-packets/batch-01.jsonl through independent-packets/batch-20.jsonl',
                          'independentFirstReadRule': 'These packets omit the saved unapproved answer and the comparison group built from that answer. Binding human decisions and source cautions remain visible.',
                          'index': 'packet-index.jsonl', 'packetHashRule': 'SHA256 of the exact UTF-8 JSONL line without its newline.',
                          'packetBytes': {'minimum': min(x['bytesWithoutNewline'] for x in offsets),
                                          'median': sorted(x['bytesWithoutNewline'] for x in offsets)[250],
                                          'maximum': max(x['bytesWithoutNewline'] for x in offsets)},
                          'personComparisonGroups': len(group_rows), 'sourceRecordsPackaged': len(packaged_records),
                          'capturedWitnessFiles': len(raw_cache)},
              'priorDecisionsPreserved': {'accepted': 64, 'held': 40, 'protectedDeferral': 'case-003538e8445b9e915f84',
                                         'humanCorrections': len(protected), 'registryDuplicateMappings': len(duplicates)},
              'approvedNewIdentities': 0, 'newReviewsPerformed': 0, 'productionChanged': False,
              'networkCalls': 0, 'paidApiCalls': 0, 'additionalAgentsLaunched': 0, 'published': False, 'accountsChanged': False,
              'ownership': 'Personal Talmud research. All outputs remain local; nothing is uploaded to company storage.',
              'selection': selection, 'validation': validation, 'finalVerificationReceipt': 'verification-receipt.json', 'discrepancies': discrepancy,
              'automatedAcceptanceChecks': [
                  {'check': 'packet_and_source_integrity', 'requirement': 'Verify artifact SHA256, unique caseId/proposalId/personKey, original proposal payload hash and original input file/index/hash. Fail closed on unreadable files.'},
                  {'check': 'prior_decisions', 'requirement': 'Reject any attempted reassessment of the 104 excluded IDs. Compare all human-correction hashes and preserve the deferred Ravina occurrence.'},
                  {'check': 'existing_identity', 'requirement': 'Preserve any existing source_identity decision. An unassessed proposal may concern an occurrence already identified in an earlier review; this task does not reopen that accepted identity.'},
                  {'check': 'exact_quotes', 'requirement': 'Each cited quote must be a nonempty exact substring of its stated passage/before/after field. Check Unicode code-point start/end offsets and source-record hashes. Quotes from another packet need that packet or source record ID.'},
                  {'check': 'candidate_binding', 'requirement': 'Preserve original candidate IDs. Resolve only through the pinned duplicate map. Accept only an existing current canonical registry ID; a new candidate requires a separate sourced addendum and another review.'},
                  {'check': 'decision_schema', 'requirement': 'Require one accept/hold/reject decision per assigned case with personKey, proposal hash, source-grounded reason, checked evidence and explicit alternative handling. Hold/reject cannot emit acceptedPersonId.'},
                  {'check': 'missing_evidence', 'requirement': 'Missing sources, quotes, candidate records or necessary context must produce hold/error. A completed file is not proof of a correct identity.'},
                  {'check': 'separate_claims', 'requirement': 'No automatic generation, lifespan, place or interaction writes. Identity decisions carry no permission to alter checked connections.'}],
              'sourceReviewRequired': [
                  'Read the actual words and decide whether the target is a speaker, quoted authority, father, namesake or another person.',
                  'Resolve abbreviated and variant spellings from this passage and saved alternatives. A matching string alone is insufficient.',
                  'Compare every plausible candidate. Shared teachers, partners or a shared proposed person do not prove identity.',
                  'Read and obey registry reviewNotes and prior separation decisions. Explain any contradiction; do not silently override it.',
                  'Check chronological claims against a captured cited source. Registry generation numbers and proposal reasons are unverified metadata.',
                  'Use an external reference only if a later authorized task captures and hashes its actual supporting text. A URL in a biography is not a checked quote.',
                  'Two readers agreeing does not remove a source gap. Keep disagreements and unresolved evidence on hold.'],
              'laterBoundedReview': {
                  'start': 'Run python3 verify.py OUTPUT_DIRECTORY. Read result.json and preserved-decisions.json. Assign one 25-case file from independent-packets/ and a stated time limit to each reader.',
                  'independence': 'Each reader starts with the independent packet, which omits the saved unapproved answer. Save an initial decision, then read the matching pilot.jsonl supplement. Record any revised decision separately. Do not reveal another reader\u2019s decisions until both are saved.',
                  'limits': 'Stop at the assigned batch or time limit. Packet sizes are measured in packet-index.jsonl; long passages remain complete and may need a smaller assignment. Write per-case decisions atomically as they finish. List unfinished IDs explicitly. Do not start the remaining archive.',
                  'output': 'One JSONL row per case. No production writes. Reopening an output requires its packet hash and source hashes to match.',
                  'requiredDecisionFields': ['caseId', 'proposalId', 'proposalPayloadSha256', 'personKey', 'packetSha256', 'independentPacketSha256', 'readerId', 'reviewPhase', 'decision', 'proposedPersonId', 'acceptedPersonId', 'reason', 'evidence', 'alternativesConsidered', 'registryNotesAddressed', 'missingEvidence', 'interactionDecision', 'datingDecision'],
                  'evidenceFields': ['sourceRecordId', 'sourcePayloadSha256', 'location', 'quote', 'start', 'end', 'supports'],
                  'decisionRules': {'accept': 'This specific occurrence supports an existing canonical person. Supply exact source evidence, address alternatives and satisfy all binding cautions.',
                                    'hold': 'The person may be right, but a source, candidate, reading or distinction is unresolved. State exactly what is missing.',
                                    'reject': 'Exact source evidence contradicts the specific proposed identity. State the contradiction. Do not silently substitute another identity.'},
                  'separateDecisions': 'Set interactionDecision and datingDecision to not_reviewed unless a separate authorized source review is performed.',
                  'comparison': 'Compare readers by caseId and proposal hash. Agreement is a review signal, not an accuracy score. An adjudicator must resolve disagreements from cited sources before any later promotion.'},
              'remaining': ['Perform the 500 independent source reviews; none are performed by this preparation.',
                            'Resolve packet holds and capture any missing historical sources in a separately authorized task.',
                            'Review the 1,074 no-candidate inputs in a separate bounded task if desired.',
                            'Keep the rest of the 25,068 unassessed proposal pool untouched.'],
              'limitations': ['This is a deliberately biased pilot. It cannot measure population accuracy.',
                              'Coverage is the saved passages across seven collections, not every occurrence in rabbinic literature.',
                              'Current known production means the supplied frozen manifest. No live production state was queried.',
                              'Context excerpts are comparison material. Their mentions are not assumed to be the same person.',
                              'Saved registry biographies and historical URLs have not been checked online in this preparation.'],
              'worktree': str(ROOT), 'reproduce': 'Run prepare.py from its recorded worktree with the same frozen input files. The output folder copy is for preservation; ROOT is derived from the worktree script location.',
              'checkpoint': {'preparationComplete': True, 'nextAction': 'A later explicitly bounded source review, starting with one batch.', 'productionActionAuthorized': False}}
    write_json(stage / 'result.json', result)

    discovery = []
    for base in [args.results, args.main / 'Sandbox', data_root]:
        found = []
        for child in sorted(base.iterdir()):
            if child.is_dir() and any(t in child.name for t in ('identity', 'namesake', 'sage', 'era', 'passage')):
                files = sorted(p.name for p in child.iterdir() if p.is_file())
                found.append({'directory': str(child), 'topLevelFiles': files})
        discovery.append({'root': str(base), 'method': 'Complete immediate directory listing; matching folders listed one level deep. Raw text lookup uses the saved manifest.', 'directories': found})
    write_json(stage / 'discovery.json', discovery)
    # Check the immutable inputs again after building and verification.
    for path, info in sources.items():
        if file_sha(path) != info['sha256']:
            raise ValueError('source_changed_during_preparation:' + path)
    artifacts = []
    for path in sorted(stage.rglob('*')):
        if path.is_file() and not path.name.endswith('.part') and path.name not in ('manifest.json', 'SHA256SUMS'):
            artifacts.append({'path': str(path.relative_to(stage)), 'bytes': path.stat().st_size, 'sha256': file_sha(path)})
    manifest = {'schemaVersion': 1, 'status': 'complete_preparation_not_approval', 'version': VERSION,
                'codeRevision': args.code_revision, 'parentRevision': snap.parent['revision'], 'currentKnownRevision': snap.current['revision'],
                'snapshotVerification': verification, 'counts': inventory['counts'], 'sourceFiles': list(sources.values()), 'artifacts': artifacts,
                'hashRules': {'artifactFiles': 'SHA256 of exact bytes.', 'proposalPayload': 'SHA256 of exact original payload_json UTF-8 bytes.',
                              'inputAndSourceObjects': 'SHA256 of json.dumps(value, ensure_ascii=False, sort_keys=True) UTF-8 bytes.',
                              'manifest': 'SHA256SUMS includes manifest.json and every generated artifact. SHA256SUMS does not hash itself.',
                              'existingBrief': 'prepare-brief.txt was present before this task and is left unchanged; its source hash is recorded separately.'},
                'existingBrief': {'path': str(out / 'prepare-brief.txt'), 'sha256': file_sha(out / 'prepare-brief.txt')} if (out / 'prepare-brief.txt').exists() else None,
                'finalVerificationReceipt': {'path': 'verification-receipt.json', 'hashIn': 'SHA256SUMS',
                                            'rule': 'Written after final artifact checks. Contains this manifest hash and does not modify the manifest.'},
                'noUpload': True, 'networkCalls': 0}
    manifest['existingFilesLeftUnchanged'] = [{'path': name, 'bytes': (out / name).stat().st_size, 'sha256': file_sha(out / name)}
                                             for name in ('prepare-brief.txt', 'launch.json') if (out / name).is_file()]
    write_json(stage / 'manifest.json', manifest)
    checksums = [(a['path'], a['sha256']) for a in artifacts] + [('manifest.json', file_sha(stage / 'manifest.json'))]
    checksums += [(a['path'], a['sha256']) for a in manifest['existingFilesLeftUnchanged']]
    atomic(stage / 'SHA256SUMS', ''.join(h + '  ' + p + '\n' for p, h in sorted(checksums)))
    # Completion marker is moved last. An interrupted run cannot appear complete.
    for path in sorted(stage.iterdir()):
        if path.name in ('manifest.json', 'SHA256SUMS'):
            continue
        target = out / path.name
        if path.is_dir() and target.exists():
            shutil.rmtree(target)
        os.replace(path, target)
    os.replace(stage / 'SHA256SUMS', out / 'SHA256SUMS')
    os.replace(stage / 'manifest.json', out / 'manifest.json')
    stage.rmdir()
    final_validation = validator.verify(out, test_corruptions=True)
    receipt = {'status': 'passed', 'manifestSha256': file_sha(out / 'manifest.json'),
               'checkedAt': dt.datetime.now(dt.timezone.utc).isoformat(),
               'elapsedSessionSeconds': round((dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(args.session_start)).total_seconds(), 3),
               'validation': final_validation}
    write_json(out / 'verification-receipt.json', receipt)
    atomic(out / 'SHA256SUMS', (out / 'SHA256SUMS').read_text() + file_sha(out / 'verification-receipt.json') + '  verification-receipt.json\n')
    signal.alarm(0)
    print(json.dumps({'status': result['status'], 'out': str(out), 'counts': result['counts'],
                      'packetStatus': result['preparationStatusCounts'], 'elapsedSessionSeconds': result['elapsedSessionSeconds']}), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--results', type=Path, default=DEFAULT_RESULTS)
    ap.add_argument('--main', type=Path, default=DEFAULT_MAIN)
    ap.add_argument('--out', type=Path, default=DEFAULT_RESULTS / 'identity-bulk-review-v16')
    ap.add_argument('--session-start', required=True)
    ap.add_argument('--code-revision', default='0381d7be6806f8418069dea494436f9fce65ce10')
    args = ap.parse_args()
    try:
        prepare(args)
    except Exception as e:
        write_json(args.out / 'result.json', {'status': 'incomplete_checkpoint', 'errorType': type(e).__name__, 'error': str(e),
                                             'sessionStartedAt': args.session_start, 'stagingDirectory': str(args.out / '.preparing'),
                                             'approvedNewIdentities': 0, 'productionChanged': False, 'published': False,
                                             'nextAction': 'Inspect the error and staged files. Do not treat any partial file as a completed pilot.'})
        raise


if __name__ == '__main__':
    main()
