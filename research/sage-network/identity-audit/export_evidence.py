"""Export validated local people and identity proposals without confirming a graph."""
import argparse
import hashlib
import json
from pathlib import Path
from check_dossier import check


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build(root, source_root=None, registry=None):
    manifest = json.loads((root / 'manifest.json').read_text())
    if digest(Path(__file__).with_name('check_dossier.py')) != manifest['checker_sha256']:
        raise ValueError('Changed dossier checker')
    passages, groups, assignments, findings, receipts = {}, [], [], [], []
    pending = []
    for job in manifest['jobs']:
        name = job['id']
        pack_file = root / 'inputs' / name / 'PACK.md'
        if digest(pack_file) != job['pack_sha256']:
            raise ValueError(f'Changed source pack: {name}')
        if digest(root / 'inputs' / name / 'GUIDE.md') != job['guide_sha256']:
            raise ValueError(f'Changed guide: {name}')
        answer_file = root / 'back' / name / 'answer.json'
        if not answer_file.exists():
            pending.append(name)
            continue
        receipt = json.loads((root / 'back' / name / 'receipt.json').read_text())
        if any(receipt[k] != job[k] for k in ('id', 'pack_sha256', 'guide_sha256')) or receipt['answer_sha256'] != digest(answer_file):
            raise ValueError(f'Answer receipt mismatch: {name}')
        pack = json.loads(pack_file.read_text())
        answer = json.loads(answer_file.read_text())
        errors, counts = check(answer, pack_file)
        if errors:
            raise ValueError(f'{name}: {errors}')
        for passage in pack['passages']:
            # Target lists and selected claims differ across name dossiers.
            value = {k: passage[k] for k in ('id', 'ref', 'source', 'people', 'sourcePackSha256')}
            old = passages.get(passage['id'])
            if old is not None and old != value:
                raise ValueError(f'Conflicting source copies: {passage["id"]}')
            passages[passage['id']] = value
        for group in answer['groups']:
            groups.append(dict(group, id=f'{name}/{group["id"]}', dossierId=name,
                               historicalIdentityConfirmed=False))
        for row in answer['assignments']:
            assignments.append(dict(row, dossierId=name,
                                    personKey=f'{row["passageId"]}/{row["personId"]}',
                                    groupIds=[f'{name}/{x}' for x in row['groupIds']],
                                    historicalIdentityConfirmed=False))
        for row in answer['findings']:
            findings.append(dict(row, dossierId=name,
                                 groupIds=[f'{name}/{x}' for x in row['groupIds']]))
        receipts.append(dict(dossierId=name, answerSha256=digest(answer_file),
                             packSha256=digest(pack_file), counts=counts))
    overlay_file = root / 'review-overlays.json'
    overlays = json.loads(overlay_file.read_text()) if overlay_file.exists() else None
    group_ids = {g['id'] for g in groups}
    if overlays:
        if registry is None or digest(registry) != overlays['registrySha256']:
            raise ValueError('Registry is missing or changed')
        registry_keys = set(json.loads(registry.read_text())['rabbis'])
        for row in overlays['registryCorrections']:
            if (row.get('registrySlug') is not None and row['registrySlug'] not in registry_keys) or not set(row.get('registryCandidates', [])) <= registry_keys:
                raise ValueError('Correction names an unknown registry person')
            name = row['dossierId']
            if digest(root / 'back' / name / 'answer.json') != row['answerSha256']:
                raise ValueError(f'Stale review correction: {name}')
            if f'{name}/{row["groupId"]}' not in group_ids:
                raise ValueError('Review correction references absent group')
            for e in row['evidence']:
                if e['quote'] not in passages[e['passageId']]['source'][e['location']]:
                    raise ValueError('Review correction quote no longer matches')
        for row in overlays['groupComparisons']:
            original_file = root / 'back' / row['dossierId'] / 'answer.json'
            if digest(original_file) != row['answerSha256']:
                raise ValueError('Stale group comparison')
            original_groups = json.loads(original_file.read_text())['groups']
            if any(e not in original_groups for e in row.get('evidence', [])):
                raise ValueError('Changed group comparison evidence')
            if any(f'{row["dossierId"]}/{g}' not in group_ids for g in row['groupIds']):
                raise ValueError('Comparison references absent group')
    corrections_file = root / 'user-corrections.json'
    corrections = json.loads(corrections_file.read_text()) if corrections_file.exists() else None
    if corrections:
        if source_root is None:
            raise ValueError('Source packs are required to validate user corrections')
        wanted = {r['passageId'] for r in corrections['connections'] + corrections['exclusions']}
        source_rows = {}
        for path in sorted(source_root.glob('*/PACK.md')):
            for row in json.loads(path.read_text())['passages']:
                if row['id'] in wanted:
                    if row['id'] in source_rows:
                        raise ValueError('Duplicate source passage')
                    source_rows[row['id']] = row
        if set(source_rows) != wanted:
            raise ValueError('Missing corrected source passage')
        for row in corrections['connections'] + corrections['exclusions']:
            source = source_rows[row['passageId']]
            row_hash = hashlib.sha256(json.dumps(source, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
            if row_hash != row['sourceRowSha256']:
                raise ValueError('Corrected participant or claim definitions changed')
            for e in row['evidence']:
                if not e['quote'] or e['quote'] not in source['source'][e['location']]:
                    raise ValueError('Correction evidence does not match')
        for row in corrections['connections']:
            source = source_rows[row['passageId']]
            expected_hash = hashlib.sha256(json.dumps(source['source'], ensure_ascii=False,
                                                     sort_keys=True).encode()).hexdigest()
            if expected_hash != row['sourceSha256']:
                raise ValueError('Corrected source changed')
            people = {f"{source['id']}/{p['id']}" for p in source['people']}
            claims = {f"{source['id']}/{c['id']}" for c in source['claims']}
            if row['a'] not in people or row['b'] not in people:
                raise ValueError('Corrected connection has an unknown participant')
            if not set(row['claimIds']) <= claims:
                raise ValueError('Corrected connection has an unknown claim')
            for e in row['evidence']:
                if not e['quote'] or e['quote'] not in source['source'][e['location']]:
                    raise ValueError('Corrected connection quote does not match')
        for row in corrections['exclusions']:
            if not set(row['claimIds']) <= {c['id'] for c in source_rows[row['passageId']]['claims']}:
                raise ValueError('Exclusion has an unknown claim')
        corrections = dict(corrections, sources=list(source_rows.values()))
    return dict(schemaVersion=1, graphReady=False, complete=not pending, pendingDossiers=pending,
                passages=list(passages.values()), proposedGroups=groups,
                localPersonAssignments=assignments, findings=findings,
                reviewOverlays=overlays, userCorrections=corrections, receipts=receipts,
                limitations=['Group counts are not counts of distinct people.',
                             'Supported local assignments do not confirm historical identities.',
                             'Source copies shared across dossiers count once.',
                             'Review overlays remain separate from the original readings.'])


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--run', type=Path, required=True)
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--sources', type=Path)
    p.add_argument('--registry', type=Path)
    args = p.parse_args()
    result = build(args.run, args.sources, args.registry)
    payload = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.out.exists() and args.out.read_text() != payload:
        raise ValueError('Choose a new output path; refusing to overwrite a different snapshot')
    args.out.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.out.with_suffix(args.out.suffix + '.part')
    temporary.write_text(payload)
    temporary.replace(args.out)
    print(json.dumps(dict(completedDossiers=len(result['receipts']),
                          uniqueSelectedPassages=len(result['passages']),
                          localAssignments=len(result['localPersonAssignments']),
                          pending=result['pendingDossiers'], graphReady=False)))


if __name__ == '__main__':
    main()
