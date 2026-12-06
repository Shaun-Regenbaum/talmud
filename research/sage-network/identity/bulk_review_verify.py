"""Reopen a prepared pilot and check its source bindings without network access."""
import argparse
import collections
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True


def require(condition, code):
    if not condition:
        raise ValueError(code)


def sha(raw):
    return hashlib.sha256(raw if isinstance(raw, bytes) else raw.encode()).hexdigest()


def file_sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def obj_sha(value):
    return sha(json.dumps(value, ensure_ascii=False, sort_keys=True))


def load(path):
    return json.loads(Path(path).read_text())


def read_lines(path):
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


def check_packet(p, records, excluded, duplicates):
    require(p['caseId'] not in excluded, 'excluded_prior_case')
    require(p['approvedIdentity'] is False and p['reviewDecision'] is None, 'unapproved_state_changed')
    require(p['proposalId'] in records, 'missing_original_proposal')
    row = records[p['proposalId']]
    require(row['payload_sha256'] == p['proposalPayloadSha256'], 'proposal_hash_mismatch')
    original = json.loads(row['payload_json'])
    c = original['case']
    require(c['id'] == p['caseId'] and c['personKey'] == p['personKey'], 'case_binding_mismatch')
    require(c['source'] == p['source'] and c['ref'] == p['ref'], 'source_text_mismatch')
    require(obj_sha(p['source']) == original['sourceSha256'] == p['sourceSha256'], 'source_hash_mismatch')
    require(obj_sha(c) == original['inputSha256'] == p['originalInput']['caseSha256'], 'input_hash_mismatch')
    require(c['person'] == p['target'], 'target_person_mismatch')
    require([{k: v for k, v in x.items() if k != 'bio'} for x in c['candidates']] == [o['originalCandidate'] for o in p['candidateOptions']], 'original_candidates_changed')
    require(p['candidateIds'] == [c['id'] for c in c['candidates']], 'candidate_ids_changed')
    for original_candidate, option in zip(c['candidates'], p['candidateOptions']):
        cid = duplicates.get(option['originalCandidateId'], option['originalCandidateId'])
        require(cid == option['canonicalCandidateId'], 'canonicalization_mismatch')
        r = records.get('registry_person:' + cid)
        if r:
            require(json.loads(r['payload_json']) == option['currentRegistry'], 'registry_metadata_changed')
            require(r['payload_sha256'] == option['registrySource']['payloadSha256'], 'registry_hash_mismatch')
        else:
            require(option['currentRegistry'] is None and 'missing_candidate_record' in p['holdReasons'], 'missing_registry_not_held')
        current_bio = (option['currentRegistry'] or {}).get('bio')
        expected_old_bio = original_candidate.get('bio') if not option['currentRegistry'] or original_candidate.get('bio') != current_bio else None
        require(option['originalBiographyIfChanged'] == expected_old_bio, 'original_biography_changed')
        original_registry = records.get('registry_person:' + option['originalCandidateId'])
        original_notes = json.loads(original_registry['payload_json']).get('reviewNotes', []) if original_registry else []
        require(option['originalRegistryReviewNotes'] == original_notes, 'original_registry_notes_changed')
    require(sorted({o['canonicalCandidateId'] for o in p['candidateOptions']}) == p['canonicalCandidateIds'], 'canonical_candidate_list_changed')
    expected_quotes = [('target_name', c['person'].get('quoteLocation'), c['person'].get('quote'))]
    expected_quotes += [('prior_proposal_evidence', q.get('location'), q.get('quote')) for q in (original.get('answer') or {}).get('evidence', [])]
    require([(q['role'], q.get('location'), q.get('quote')) for q in p['quoteChecks']] == expected_quotes, 'quote_checks_missing_or_changed')
    for q in p['quoteChecks']:
        text = p['source'].get(q['location'], '')
        exact = bool(q['quote']) and q['quote'] in text
        if exact:
            spans = [[m.start(), m.end()] for m in re.finditer(re.escape(q['quote']), text)]
            require(q['status'] == 'exact_match' and q['spans'] == spans, 'quote_span_mismatch')
        else:
            require(q['status'] == 'error' and p['preparationStatus'].startswith('hold'), 'bad_quote_not_held')
    source = records.get(p['passageRecord']['recordId'])
    require(source is not None, 'missing_passage_record')
    require(source['payload_sha256'] == p['passageRecord']['payloadSha256'], 'passage_record_hash_mismatch')
    require(json.loads(source['payload_json'])['source'] == p['source'], 'passage_record_text_mismatch')
    for r in p['protectedAndPriorReviews']:
        record = records.get(r['record']['recordId'])
        require(record is not None and record['payload_sha256'] == r['record']['payloadSha256'], 'prior_review_hash_mismatch')
        require(json.loads(record['payload_json']) == r['data'], 'prior_review_content_changed')
    for q in [q for group in p['priorReviewQuoteChecks'] for q in group['evidenceChecks']] + p['priorAuditQuoteChecks']:
        check = q['check']
        if q['sourceRecord'] is None:
            require(check['status'] == 'error' and p['holdReasons'], 'missing_prior_evidence_not_held')
            continue
        row = records.get(q['sourceRecord']['recordId'])
        require(row is not None and row['payload_sha256'] == q['sourceRecord']['payloadSha256'], 'prior_evidence_source_hash_mismatch')
        source = json.loads(row['payload_json'])['source']
        text = source.get(check.get('location'), '')
        quote = check.get('quote')
        if isinstance(quote, str) and quote and quote in text:
            require(check['status'] == 'exact_match' and check['spans'] == [[m.start(), m.end()] for m in re.finditer(re.escape(quote), text)], 'prior_evidence_quote_mismatch')
        else:
            require(check['status'] == 'error' and p['holdReasons'], 'bad_prior_quote_not_held')
    for c in p['contextByProposedPerson']['includedComparisons']:
        if c['status'] == 'hold':
            continue
        record = records.get(c['sourceRecord']['recordId'])
        require(record is not None and record['payload_sha256'] == c['sourceRecord']['payloadSha256'], 'comparison_source_missing')
        text = json.loads(record['payload_json'])['source'][c['location']]
        start, end = c['excerptSpan']
        require(text[start:end] == c['excerpt'], 'comparison_excerpt_mismatch')
        require(all(text[a:b] == c['quote'] for a, b in c['quoteSpans']), 'comparison_quote_mismatch')
    if original['status'] != 'complete':
        require('missing_saved_result' in p['holdReasons'], 'missing_result_not_held')
    require(p['priorUnapprovedProposal']['answer'] == original['answer'], 'prior_answer_changed')
    require(p['priorUnapprovedProposal']['accepted'] is False, 'prior_answer_approved')
    if p['existingSourceIdentity']:
        existing = records.get(p['existingSourceIdentity']['record']['recordId'])
        require(existing is not None and existing['payload_sha256'] == p['existingSourceIdentity']['record']['payloadSha256'], 'existing_identity_hash_mismatch')
        data = json.loads(existing['payload_json'])
        require(data['personId'] == p['existingSourceIdentity']['personId'] and data['status'] == p['existingSourceIdentity']['status'], 'existing_identity_changed')
    if p['holdReasons']:
        require(p['preparationStatus'] == 'hold_missing_or_conflicting_evidence', 'hold_reported_as_ready')
    else:
        require(p['preparationStatus'] == 'ready_for_source_review', 'unexpected_preparation_status')


def verify(directory, snapshot=None, test_corruptions=False):
    directory = Path(directory)
    inventory = load(directory / 'inventory.json')
    packets = read_lines(directory / 'pilot.jsonl')
    preserved = load(directory / 'preserved-decisions.json')
    selection = load(directory / 'selection.json')
    raw_records = read_lines(directory / 'source-records.jsonl')
    records = {}
    for envelope in raw_records:
        r = envelope['record']
        require(r['record_id'] not in records, 'duplicate_source_record')
        require(sha(r['payload_json']) == r['payload_sha256'], 'source_record_payload_hash_mismatch')
        if snapshot:
            original = snapshot.get(r['record_id'])
            require(original is not None and original[-1] == r['payload_json'] and original[-2] == r['payload_sha256'], 'packaged_record_differs_from_snapshot')
        records[r['record_id']] = r
    excluded = {r['caseId'] for r in preserved['priorReviewPlan']['reviews']}
    require(len(excluded) == 104, 'prior_review_count_mismatch')
    require(collections.Counter(r['decision'] for r in preserved['priorReviewPlan']['reviews']) == {'accept': 64, 'hold': 40}, 'prior_review_outcomes_mismatch')
    require(len(packets) == 500, 'packet_count_not_500')
    for key in ['packetId', 'caseId', 'proposalId', 'personKey']:
        require(len({p[key] for p in packets}) == 500, 'duplicate_' + key)
    require([p['caseId'] for p in packets] == selection['selectedCaseIds'], 'selection_case_order_mismatch')
    def selection_rank(e):
        return sha(selection['seed'] + '||' + e['caseId'] + '|' + e['proposalPayloadSha256'])
    eligible = sorted((e for e in inventory['proposals'] if not e['excludedPriorAssessment']), key=selection_rank)
    chosen = set()
    replay = []
    def take(stage, amount, predicate):
        available = [e for e in eligible if e['caseId'] not in chosen and predicate(e)]
        selected = available[:min(amount, 500 - len(chosen))]
        chosen.update(e['caseId'] for e in selected)
        replay.append({'stage': stage, 'requested': amount, 'availableAtStage': len(available), 'selected': len(selected)})
    take('all_missing_results_up_to_26', 26, lambda e: 'missing_result' in e['strata'])
    for collection in sorted({e['collection'] for e in eligible}):
        take('collection:' + collection, 10, lambda e, collection=collection: e['collection'] == collection)
    for tag, amount in [('protected_or_registry_caution', 15), ('prior_unaccepted_audit_disagreement', 20),
                        ('missing_candidate_warning', 60), ('chronology_warning', 50), ('ambiguous_reading_warning', 50),
                        ('namesake_warning', 50), ('full_name', 40), ('short_name', 40)]:
        take(tag, amount, lambda e, tag=tag: tag in e['strata'])
    take('remaining_hash_order', 500 - len(chosen), lambda e: True)
    require(replay == selection['stages'], 'selection_stage_replay_mismatch')
    require([e['caseId'] for e in eligible if e['caseId'] in chosen] == [p['caseId'] for p in packets], 'deterministic_selection_mismatch')
    duplicates = preserved['registryCanonicalization']['duplicates']
    for p in packets:
        check_packet(p, records, excluded, duplicates)
    fingerprints = []
    for p in packets:
        original = json.loads(records[p['proposalId']]['payload_json'])
        fingerprints.append(obj_sha({'sourceSha256': original['sourceSha256'], 'target': original['case']['person']}))
    require(len(set(fingerprints)) == 500, 'duplicate_source_and_target_in_pilot')
    packet_index = read_lines(directory / 'packet-index.jsonl')
    require(len(packet_index) == 500, 'packet_index_count_mismatch')
    with open(directory / 'pilot.jsonl', 'rb') as f:
        for item, p in zip(packet_index, packets):
            require(f.tell() == item['byteOffset'], 'packet_byte_offset_mismatch')
            line = f.readline().rstrip(b'\n')
            require(sha(line) == item['packetSha256'] and len(line) == item['bytesWithoutNewline'], 'packet_line_hash_mismatch')
            require(item['caseId'] == p['caseId'] and item['personKey'] == p['personKey'], 'packet_index_binding_mismatch')
    independent = [p for f in sorted((directory / 'independent-packets').glob('batch-*.jsonl')) for p in read_lines(f)]
    require(len(independent) == 500, 'independent_packet_count_mismatch')
    for first, p, item in zip(independent, packets, packet_index):
        require(all(key not in first for key in ('priorUnapprovedProposal', 'priorAuditQuoteChecks', 'contextByProposedPerson')), 'unapproved_answer_in_first_read')
        require(first['independentFirstRead'] is True, 'independent_read_marker_missing')
        expected = {k: v for k, v in p.items() if k not in ('priorUnapprovedProposal', 'priorAuditQuoteChecks', 'contextByProposedPerson')}
        expected['quoteChecks'] = [q for q in p['quoteChecks'] if q['role'] == 'target_name']
        require({k: v for k, v in first.items() if k not in ('independentFirstRead', 'followupEvidence')} == expected, 'independent_packet_source_changed')
        raw = json.dumps(first, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
        require(sha(raw) == item['independentPacketSha256'], 'independent_packet_hash_mismatch')
    batch_packets = [p for f in sorted((directory / 'packets').glob('batch-*.jsonl')) for p in read_lines(f)]
    require(batch_packets == packets, 'batch_packets_differ')
    require(len(list((directory / 'packets').glob('batch-*.jsonl'))) == 20, 'batch_count_not_20')
    for f in (directory / 'packets').glob('batch-*.jsonl'):
        require(len(read_lines(f)) == 25, 'batch_size_not_25')
    require(inventory['counts']['proposals'] == len(inventory['proposals']) == 25172, 'inventory_count_mismatch')
    require(sum(e['excludedPriorAssessment'] for e in inventory['proposals']) == 104, 'inventory_exclusion_count_mismatch')
    index = {e['caseId']: e for e in inventory['proposals']}
    for p in packets:
        require(index[p['caseId']]['proposalPayloadSha256'] == p['proposalPayloadSha256'], 'inventory_proposal_hash_mismatch')
        require(not index[p['caseId']]['excludedPriorAssessment'], 'excluded_inventory_case')
    original_input_files = {}
    if snapshot:
        for p in packets:
            o = p['originalInput']
            if o['path'] not in original_input_files:
                require(file_sha(o['path']) == o['fileSha256'], 'original_input_file_hash_mismatch')
                original_input_files[o['path']] = load(o['path'])
            c = original_input_files[o['path']][int(o['jsonPointer'][1:])]
            require(c == json.loads(records[p['proposalId']]['payload_json'])['case'], 'original_input_pointer_mismatch')
    spec = importlib.util.spec_from_file_location('saved_textio', directory / 'sources/textio.py')
    textio = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(textio)
    raw_cache = {}
    note_cache = {}
    historical_files = set()
    witness_checks = 0
    witness_holds = []
    for p in packets:
        witnesses = p['sourceWitnesses']['matchingWitnesses']
        full_match_hashes = [w['fileSha256'] for w in witnesses if 'different_text' not in w['contextChecks'].values()]
        require(full_match_hashes == p['sourceWitnesses']['fullyMatchingPassageAndContextWitnessHashes'], 'full_context_witness_list_mismatch')
        if not full_match_hashes:
            require('no_matching_captured_context_witness' in p['holdReasons'], 'missing_context_witness_not_held')
        if not witnesses:
            require('no_matching_captured_text_witness' in p['holdReasons'], 'missing_witness_not_held')
            witness_holds.append(p['caseId'])
        for w in witnesses:
            path = directory / w['path']
            if w['path'] not in raw_cache:
                require(file_sha(path) == w['fileSha256'], 'witness_file_hash_mismatch')
                raw_cache[w['path']] = load(path)
            raw = raw_cache[w['path']]
            i = w['segmentIndex']
            require(raw['addresses'][i] == w['address'], 'witness_address_mismatch')
            require(raw['segments'][i] == w['rawPassageText'], 'witness_raw_text_mismatch')
            require(textio.normalise(raw['segments'][i]) == p['source']['passage'], 'witness_normalized_text_mismatch')
            for field, neighbor in [('before', i - 1), ('after', i + 1)]:
                if not 0 <= neighbor < len(raw['segments']):
                    actual = 'outside_captured_unit'
                else:
                    text = textio.normalise(raw['segments'][neighbor])
                    saved = p['source'][field]
                    actual = ('exact_normalized_match' if text == saved else
                              'exact_suffix_window' if field == 'before' and text.endswith(saved) else
                              'exact_prefix_window' if field == 'after' and text.startswith(saved) else 'different_text')
                require(w['contextChecks'][field] == actual, 'witness_context_check_mismatch')
            witness_checks += 1
        for note in p['priorLocalNotes']:
            path = directory / note['sourcePath']
            if note['sourcePath'] not in note_cache:
                require(file_sha(path) == note['sourceFileSha256'], 'local_note_file_hash_mismatch')
                note_cache[note['sourcePath']] = load(path)
            value = note_cache[note['sourcePath']]
            for component in note['jsonPointer'].split('/')[1:]:
                key = component.replace('~1', '/').replace('~0', '~')
                value = value[int(key)] if isinstance(value, list) else value[key]
            if note['sourceShape'] == 'held_reason_string':
                require(value == note['data']['reason'], 'local_note_reason_changed')
            else:
                require(value == note['data'], 'local_note_payload_changed')
        for candidate in p['candidateOptions']:
            for capture in candidate['savedHistoricalSourceCaptures']:
                if capture['status'] == 'captured_not_newly_reviewed':
                    path = directory / capture['path']
                    if capture['path'] not in historical_files:
                        require(file_sha(path) == capture['fileSha256'], 'historical_capture_hash_mismatch')
                        historical_files.add(capture['path'])
    for r in preserved['humanCorrections']:
        saved = records[r['record']['recordId']]
        require(saved['authority'] == 'user_correction' and saved['payload_sha256'] == r['record']['payloadSha256'], 'human_correction_hash_mismatch')
        require(json.loads(saved['payload_json']) == r['data'], 'human_correction_content_changed')
    require(len(preserved['humanCorrections']) == 12, 'human_correction_count_mismatch')
    groups = read_lines(directory / 'person-context.jsonl')
    require(all(g['assertsSharedIdentity'] is False for g in groups), 'context_group_asserts_identity')
    group_cases = [o['caseId'] for g in groups for o in g['pilotOccurrences']]
    require(len(group_cases) == 500 and set(group_cases) == {p['caseId'] for p in packets}, 'context_group_coverage_mismatch')
    corruption_checks = []
    if test_corruptions:
        first = next(p for p in packets if p['quoteChecks'][0]['status'] == 'exact_match')
        def must_fail(code, mutate):
            p = copy.deepcopy(first)
            mutate(p)
            try:
                check_packet(p, records, excluded, duplicates)
            except ValueError as e:
                require(str(e) == code, 'wrong_corruption_error:' + code + ':' + str(e))
                corruption_checks.append(code)
                return
            raise ValueError('corruption_not_detected:' + code)
        must_fail('proposal_hash_mismatch', lambda p: p.update(proposalPayloadSha256='0' * 64))
        must_fail('source_text_mismatch', lambda p: p['source'].update(passage=p['source']['passage'][1:]))
        must_fail('case_binding_mismatch', lambda p: p.update(personKey=packets[-1]['personKey'] if packets[-1]['personKey'] != p['personKey'] else packets[0]['personKey']))
        must_fail('quote_span_mismatch', lambda p: p['quoteChecks'][0]['spans'][0].__setitem__(0, p['quoteChecks'][0]['spans'][0][0] + 1))
        must_fail('unapproved_state_changed', lambda p: p.update(approvedIdentity=True))
        must_fail('excluded_prior_case', lambda p: p.update(caseId=sorted(excluded)[0]))
        must_fail('canonicalization_mismatch', lambda p: p['candidateOptions'][0].update(canonicalCandidateId=p['caseId']))
        must_fail('quote_checks_missing_or_changed', lambda p: p.update(quoteChecks=[]))
        held = next(p for p in packets if 'missing_saved_result' in p['holdReasons'])
        changed = copy.deepcopy(held)
        changed['holdReasons'].remove('missing_saved_result')
        try:
            check_packet(changed, records, excluded, duplicates)
        except ValueError as e:
            require(str(e) == 'missing_result_not_held', 'wrong_missing_result_error')
            corruption_checks.append('missing_result_not_held')
        else:
            raise ValueError('missing_result_corruption_not_detected')
    manifest_path = directory / 'manifest.json'
    artifact_checks = 0
    if manifest_path.exists():
        manifest = load(manifest_path)
        for item in manifest['artifacts']:
            path = directory / item['path']
            require(path.is_file() and path.stat().st_size == item['bytes'] and file_sha(path) == item['sha256'], 'artifact_hash_mismatch:' + item['path'])
            artifact_checks += 1
        checksums = (directory / 'SHA256SUMS').read_text().splitlines()
        for line in checksums:
            expected, name = line.split('  ', 1)
            require(file_sha(directory / name) == expected, 'checksum_mismatch:' + name)
    return {'status': 'passed', 'scope': 'Preparation and source bindings only; no identity accuracy claim.',
            'pilotCasesChecked': len(packets), 'uniqueCaseIds': len({p['caseId'] for p in packets}),
            'priorCasesExcluded': len(excluded), 'quoteChecks': sum(len(p['quoteChecks']) for p in packets),
            'exactQuoteMatches': sum(q['status'] == 'exact_match' for p in packets for q in p['quoteChecks']),
            'quoteErrorsHeld': sum(q['status'] == 'error' for p in packets for q in p['quoteChecks']),
            'capturedWitnessMatches': witness_checks, 'casesWithoutMatchingWitnessHeld': witness_holds,
            'sourceRecordsChecked': len(records), 'originalInputFilesChecked': len(original_input_files),
            'deterministicSelectionReplayed': True, 'packetLineHashesChecked': len(packet_index),
            'uniqueSourceAndTargetObjects': len(set(fingerprints)),
            'independentFirstReadPacketsChecked': len(independent),
            'priorEvidenceQuoteChecks': sum(len(g['evidenceChecks']) for p in packets for g in p['priorReviewQuoteChecks']) + sum(len(p['priorAuditQuoteChecks']) for p in packets),
            'priorLocalNoteFilesChecked': len(note_cache), 'historicalCaptureFilesChecked': len(historical_files),
            'snapshotRecordEqualityChecked': snapshot is not None, 'humanCorrectionsPreserved': 12,
            'corruptionChecksPassed': corruption_checks,
            'corruptionTestMethod': 'Changed copies of real packets in memory only, checked exact error codes, discarded all altered copies.',
            'artifactHashesChecked': artifact_checks}


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('directory', type=Path)
    ap.add_argument('--test-corruptions', action='store_true')
    args = ap.parse_args()
    print(json.dumps(verify(args.directory, test_corruptions=args.test_corruptions), ensure_ascii=False, indent=2))
