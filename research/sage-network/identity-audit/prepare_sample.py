"""Prepare a repeatable cost sample from saved source passages."""
import argparse
import hashlib
import json
from pathlib import Path
import random
from scan import name_key

parser = argparse.ArgumentParser()
parser.add_argument('--inputs', type=Path, required=True)
parser.add_argument('--audit', type=Path, required=True)
parser.add_argument('--out', type=Path, required=True)
args = parser.parse_args()
candidates = {row['name'] for row in json.loads((args.audit / 'candidates.json').read_text())}
passages = []
for path in sorted(args.inputs.glob('*/PACK.md')):
    for passage in json.loads(path.read_text())['passages']:
        if any(name_key(p['label']) in candidates for p in passage['people']):
            passages.append((len(json.dumps(passage, ensure_ascii=False)), path, passage))
passages.sort(key=lambda row: (row[0], row[2]['id']))
assert len(passages) >= 150
rng = random.Random(20261007)
selected = []
for band in range(3):
    pool = passages[len(passages)*band//3:len(passages)*(band+1)//3]
    selected.extend((band, *row) for row in rng.sample(pool, 50))
args.out.mkdir(parents=True, exist_ok=True)
manifest = {'purpose': 'Cost and quality sample, not final cross-passage identity decisions',
            'seed': 20261007, 'eligiblePassages': len(passages), 'samplePassages': 150,
            'selection': '50 passages from each third by saved passage size', 'passages': []}
for band, size, path, passage in selected:
    target = args.out / (passage['id'] + '.json')
    target.write_text(json.dumps(passage, ensure_ascii=False, indent=2) + '\n')
    manifest['passages'].append({'id': passage['id'], 'ref': passage['ref'], 'sizeBand': band,
                                'sourcePackHash': hashlib.sha256(path.read_bytes()).hexdigest(),
                                'file': target.name, 'sha256': hashlib.sha256(target.read_bytes()).hexdigest()})
assert len({r['id'] for r in manifest['passages']}) == 150
(args.out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n')
print(json.dumps({k:v for k,v in manifest.items() if k!='passages'}))
