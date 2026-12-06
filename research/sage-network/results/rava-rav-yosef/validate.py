"""Check complete coverage and exact source bindings without changing the sources."""
import json
import subprocess
from pathlib import Path
from build import ROOT, digest

HERE = Path(__file__).resolve().parent

def validate():
    review = json.loads((HERE / 'review.json').read_text())
    frozen = json.loads((HERE / 'sources.json').read_text())
    sources = {}
    for pack in (ROOT / 'packages/talmud/static/story-readings').glob('b*.json'):
        for p in json.loads(pack.read_text())['passages']:
            labels = {x['label'] for x in (p.get('reading') or {}).get('people', [])}
            if {'רבא', 'רב יוסף'} <= labels:
                if p['id'] in sources:
                    raise ValueError('Duplicate source ID')
                sources[p['id']] = p
    expected_hashes = json.loads((HERE / 'input-hashes.json').read_text())
    assert {pid: digest(p) for pid, p in sources.items()} == expected_hashes
    assert review['sourceCommit'] == '84157da8f0bc825f3c8b1a393b6a1c284df22e66'
    for pack in sorted({pid.split('-')[0] for pid in sources}):
        raw = subprocess.run(
            ['git', 'show', review['sourceCommit'] + ':packages/talmud/static/story-readings/' + pack + '.json'],
            cwd=ROOT, check=True, capture_output=True, text=True, timeout=10).stdout
        for p in json.loads(raw)['passages']:
            if p['id'] in sources:
                assert p == sources[p['id']]
    rows = review['rows']
    assert len(rows) == len({r['passageId'] for r in rows}) == len(sources)
    assert {r['passageId'] for r in rows} == set(sources)
    assert len(frozen) == len(sources)
    assert {p['id']: p for p in frozen} == sources
    assert review['graphReady'] is False
    for row in rows:
        source = sources[row['passageId']]
        assert row['readingHash'] == digest(source), row['passageId']
        assert row['ref'] == source['ref']
        assert row['quote'] and row['quote'] == source['source']['passage']
        assert row['reason']
        assert row['status'] in {'included', 'excluded', 'unresolved'}
        assert bool(row['groups']) == (row['status'] == 'included')
        assert set(row['groups']) <= {'relationships', 'words', 'views', 'events'}
        assert set(row['people']) == {'רבא', 'רב יוסף'}
        assert row['mode'] in {'discussion', 'narrated', 'reported', 'message'}
        for label, ids in row['people'].items():
            assert ids == [p['id'] for p in source['reading']['people'] if p['label'] == label]
    counts = {s: sum(r['status'] == s for r in rows) for s in ['included','excluded','unresolved']}
    return {'passed': True, 'checked': len(rows), 'counts': counts,
            'limits': 'Source checks do not prove the classifications or historical identities.'}

if __name__ == '__main__':
    result = validate()
    print(json.dumps(result))
