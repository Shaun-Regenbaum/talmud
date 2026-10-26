"""Compare the blind marks (marks-*.tsv) with the earlier answers.

  python3 research/sage-network/audit-2026-10-26/pairs/compare.py

cheap    my kind vs the cheap model's kind (0.9 sure); how often the second man acts on the first
kin-dir  my kind and direction vs the reader's mark (read before batch 19)
open     my kind vs the cheap model's top guess, and the odds it gave my kind
Writes marks.jsonl (one row per pair, with the earlier answer) and compare.json.
"""
import collections, glob, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402
from relkinds import USE  # noqa: E402

marks = {}
for p in sorted(glob.glob(os.path.join(HERE, 'marks-*.tsv'))):
    for line in open(p):
        i, kind, d, sure, note = line.rstrip('\n').split('\t')
        assert kind in USE, (i, kind)
        assert d in ('', 'AB', 'BA'), (i, d)
        marks[i] = {'kind': kind, 'direction': d, 'sure': sure == 'true', 'note': note}
key = json.load(open(os.path.join(HERE, 'key.json')))['items']
assert set(marks) == set(key), set(marks) ^ set(key)
final = {}
for line in open(os.path.join(textio.DATA, 'pairs-final.jsonl')):
    r = json.loads(line); final[r['key']] = r
jev = {}
for line in open(os.path.join(textio.DATA, 'pair-kinds.jsonl')):
    r = json.loads(line); jev[r['key']] = r
read = {}
for line in open(os.path.join(textio.DATA, 'pair-read.jsonl')):
    r = json.loads(line); read[r['key']] = r

rows = []
for i in sorted(marks):
    k, g = key[i]['key'], key[i]['group']
    m = marks[i]; j = jev[k]; f = final[k]
    row = {'id': i, 'group': g, 'key': k, 'ref': f['ref'], 'a': f['a'], 'b': f['b'], 'mine': m,
           'cheapKind': j['kind'], 'cheapConfidence': j.get('confidence'),
           'cheapOddsForMine': (j.get('p') or {}).get(m['kind'])}
    if k in read:
        row['reader'] = {x: read[k].get(x) for x in ('kind', 'direction', 'sure', 'batch', 'reader')}
    rows.append(row)
with open(os.path.join(HERE, 'marks.jsonl'), 'w') as fh:
    for r in rows:
        fh.write(json.dumps(r, ensure_ascii=False) + '\n')

out = {}
for g in ('cheap', 'kin-dir', 'open'):
    R = [r for r in rows if r['group'] == g]
    o = {'n': len(R)}
    o['myKinds'] = collections.Counter(r['mine']['kind'] for r in R).most_common()
    o['myDirections'] = dict(collections.Counter(r['mine']['direction'] for r in R))
    o['mySure'] = sum(r['mine']['sure'] for r in R)
    same = [r for r in R if r['mine']['kind'] == r['cheapKind']]
    o['sameKindAsCheap'] = len(same)
    o['sameUseAsCheap'] = sum(USE[r['mine']['kind']] == USE[r['cheapKind']] for r in R)
    o['sameKindAsCheapWhenISure'] = [sum(r['mine']['kind'] == r['cheapKind'] for r in R if r['mine']['sure']),
                                      sum(r['mine']['sure'] for r in R)]
    o['cheapToMine'] = collections.Counter(f"{r['cheapKind']} -> {r['mine']['kind']}" for r in R
                                           if r['mine']['kind'] != r['cheapKind']).most_common(15)
    if g == 'kin-dir':
        o['sameKindAsReader'] = sum(r['mine']['kind'] == r['reader']['kind'] for r in R)
        o['readerKinds'] = dict(collections.Counter(r['reader']['kind'] for r in R))
        both = [r for r in R if r['mine']['kind'] == r['reader']['kind']]
        o['directionVsReaderRaw'] = collections.Counter(f"reader {r['reader']['direction'] or '-'} / mine {r['mine']['direction'] or '-'}"
                                                        for r in both).most_common()
        o['readerToMine'] = collections.Counter(f"{r['reader']['kind']} -> {r['mine']['kind']}" for r in R
                                                if r['mine']['kind'] != r['reader']['kind']).most_common(15)
    if g == 'open':
        odds = sorted(r['cheapOddsForMine'] or 0 for r in R)
        o['cheapOddsForMyKind'] = {'median': odds[len(odds) // 2], 'under0.1': sum(x < 0.1 for x in odds)}
    if g == 'cheap':
        dirs = [r for r in R if USE[r['mine']['kind']] in ('order', 'scene', 'identity') and r['mine']['direction']]
        o['directedPairs'] = len(dirs)
        o['BA'] = sum(r['mine']['direction'] == 'BA' for r in dirs)
        o['BAExamples'] = [(r['id'], r['ref'], r['mine']['kind'], r['mine']['note']) for r in dirs if r['mine']['direction'] == 'BA']
    out[g] = o
json.dump(out, open(os.path.join(HERE, 'compare.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
