"""Compare my held-out typing marks with the typing step's final answer (data/typed.jsonl).

  python3 research/sage-network/audit-2026-10-26/typing-heldout/compare.py

Same measures as CHECKSETS.md's development table: same kind, and the question
that matters, sage or not. Split by which pass gave the final answer (the cheap
model at 0.9 and above, or Gemini Flash below that).
"""
import collections, glob, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402
from kinds import KINDS  # noqa: E402

key = json.load(open(os.path.join(HERE, 'key.json')))['items']
marks = {}
for p in sorted(glob.glob(os.path.join(HERE, 'marks-*.tsv'))):
    for line in open(p):
        i, kind, sure, note = line.rstrip('\n').split('\t')
        assert kind in KINDS, (i, kind)
        marks[i] = {'kind': kind, 'sure': sure == 'true', 'note': note}
assert set(marks) == set(key)
want = {v['key'] for v in key.values()}
typed = {}
for line in open(os.path.join(textio.DATA, 'typed.jsonl')):
    r = json.loads(line)
    if r['key'] in want:
        typed[r['key']] = r
rows = []
for i in sorted(marks):
    k = key[i]; t = typed.get(k['key'])
    rows.append({'id': i, **k, 'mine': marks[i], 'typed': t})
with open(os.path.join(HERE, 'marks.jsonl'), 'w') as f:
    for r in rows:
        f.write(json.dumps(r, ensure_ascii=False) + '\n')
sage = lambda k: k == 'sage'  # noqa: E731
out = {'n': len(rows), 'untyped': sum(r['typed'] is None for r in rows)}
R = [r for r in rows if r['typed']]
out['sameKind'] = [sum(r['mine']['kind'] == r['typed']['kind'] for r in R), len(R)]
out['sameSageOrNot'] = [sum(sage(r['mine']['kind']) == sage(r['typed']['kind']) for r in R), len(R)]
by = collections.defaultdict(lambda: [0, 0, 0])
for r in R:
    s = r['typed'].get('source')
    by[s][0] += r['mine']['kind'] == r['typed']['kind']; by[s][1] += sage(r['mine']['kind']) == sage(r['typed']['kind']); by[s][2] += 1
out['bySource'] = {k: {'sameKind': v[0], 'sameSageOrNot': v[1], 'n': v[2]} for k, v in by.items()}
st = collections.defaultdict(lambda: [0, 0])
for r in R:
    st[r['stratum']][0] += r['mine']['kind'] == r['typed']['kind']; st[r['stratum']][1] += 1
out['byStratum'] = {k: v for k, v in st.items()}
out['disagreements'] = [(r['id'], r['ref'], r['surface'], r['typed']['kind'], r['typed'].get('source'), r['typed'].get('confidence'),
                         r['mine']['kind'], r['mine']['note']) for r in R if r['mine']['kind'] != r['typed']['kind']]
json.dump(out, open(os.path.join(HERE, 'compare.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
