"""Compare my blind lone-title marks with the two earlier readers (Fable, Opus).

  python3 research/sage-network/audit-2026-10-26/bare-titles/compare.py

disputed  the 95 where the readers differed: which one I side with, or neither
doubtful  the 46 places where the readers recovered a word-like name: was it a name?
Writes marks.jsonl and compare.json next to this file.
"""
import collections, glob, json, os
HERE = os.path.dirname(os.path.abspath(__file__))
key = json.load(open(os.path.join(HERE, 'key.json')))
marks = {}
for p in sorted(glob.glob(os.path.join(HERE, 'marks-*.tsv'))):
    for line in open(p):
        i, d, name, sure, note = line.rstrip('\n').split('\t')
        assert d in ('alone', 'cut', 'master', 'word', 'unclear'), (i, d)
        marks[i] = {'decision': d, 'name': name or None, 'sure': sure == 'true', 'note': note}
assert set(marks) == set(key)


def base(x):
    return (x or '').replace('-badname', '')


rows, out = [], {}
for i in sorted(marks):
    k = key[i]; e = k['earlier']; m = marks[i]
    rows.append({'id': i, 'group': k['group'], 'ref': k['ref'], 'key': k['key'], 'mine': m,
                 'fable': e.get('fable'), 'opus': e.get('opus'), 'earlierDecision': e['decision'], 'earlierName': e.get('name')})
with open(os.path.join(HERE, 'marks.jsonl'), 'w') as f:
    for r in rows:
        f.write(json.dumps(r, ensure_ascii=False) + '\n')
D = [r for r in rows if r['group'] == 'disputed']
side = collections.Counter()
for r in D:
    me, fa, op = r['mine']['decision'], base(r['fable']), base(r['opus'])
    if me == 'unclear':
        side['I cannot settle it'] += 1
    elif fa == op:
        side['both readers said ' + fa + ('; I agree' if me == fa else '; I say ' + me)] += 1
    elif me == fa:
        side['side with Fable'] += 1
    elif me == op:
        side['side with Opus'] += 1
    else:
        side['neither'] += 1
out['disputed'] = {'n': len(D), 'pairs': collections.Counter(f"{r['fable']}/{r['opus']}" for r in D).most_common(),
                   'myDecisions': dict(collections.Counter(r['mine']['decision'] for r in D)), 'outcome': side.most_common()}
B = [r for r in rows if r['group'] == 'doubtful']
byname = collections.defaultdict(collections.Counter)
for r in B:
    nm = (r['earlierName'] or '').split(' ', 1)[-1]
    byname[nm][r['mine']['decision'] + ('' if r['mine']['decision'] != 'cut' else '')] += 1
out['doubtful'] = {'n': len(B), 'confirmedName': sum(r['mine']['decision'] == 'cut' for r in B),
                   'byName': {k: dict(v) for k, v in byname.items()},
                   'wrong': [(r['id'], r['ref'], r['earlierName'], r['mine']['decision'], r['mine']['note']) for r in B if r['mine']['decision'] != 'cut']}
json.dump(out, open(os.path.join(HERE, 'compare.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
