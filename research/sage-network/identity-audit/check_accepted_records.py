"""Exercise identity isolation and rejected edits against the real saved examples."""
import copy
import json
import sys
from pathlib import Path
from build_accepted_records import build, sha

root = Path(sys.argv[1])
registry = json.loads(Path(sys.argv[2]).read_text())
evidence = json.loads((root / 'evidence-reviewed-all-nine.json').read_text())
decisions = json.loads((root / 'accepted-identities-v1.json').read_text())
result = build(evidence, registry, decisions)
assert len(result['identities']) == 13
assert len(result['occurrences']) == 18
assert len(result['unresolvedPeople']) == 4
assert not result['productionReady']
assert not any(x['personKey'] in ('b087-p7/M', 'b087-p7/N', 'b087-p7/O') for x in result['identities'])
family = next(c for c in result['connections'] if c.get('relation') == 'father_in_law_of')
assert family['a'] == 'rav-pappa' and family['b'] == 'local:b042-p3/B'
assert len(family['premiseConnectionIds']) == 2
assert not family['historicalIdentityResolved'] and family['decision'] == 'supported'
assert next(c for c in result['connections'] if c['id'].endswith('/laughter'))['outcome'] == 'failed'
for fault in ('source', 'registry', 'person', 'position', 'duplicate', 'evidence', 'slug', 'family_status', 'family_direction'):
    e, r, d = copy.deepcopy(evidence), copy.deepcopy(registry), copy.deepcopy(decisions)
    if fault == 'source':
        e['passages'][0]['source']['passage'] += ' '
    elif fault == 'registry':
        r['rabbis']['rav-pappa']['generation'] = None
    elif fault == 'person':
        d['identities'][0]['personSha256'] = 'wrong'
    elif fault == 'position':
        d['identities'][0]['occurrences'][0]['start'] += 1
    elif fault == 'duplicate':
        d['identities'].append(d['identities'][0])
    elif fault == 'evidence':
        d['identities'][0]['evidence'] = []
    elif fault == 'slug':
        d['identities'][0]['registrySlug'] = 'missing-record'
    if fault.startswith('family_'):
        marriage = next(c for c in e['userCorrections']['connections'] if c.get('relation') == 'spouse_of')
        if fault == 'family_status':
            marriage['mode'] = 'hypothetical'
        else:
            marriage['b'] = marriage['a']
        d['evidenceSha256'] = sha(e)
    try:
        build(e, r, d)
    except (ValueError, KeyError):
        pass
    else:
        raise AssertionError(f'Accepted invalid {fault}')
print('Real examples passed; nine corrupted inputs rejected.')
