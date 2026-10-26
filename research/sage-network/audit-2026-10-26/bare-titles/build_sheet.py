"""Blind sheet for lone titles (רב, רבי, ר', מר) from data/bare-titles.jsonl:

  disputed   the 95 the two earlier readers marked differently ('unsettled')
  doubtful   every place where the readers 'recovered' a name that looks like an
             ordinary word: רבי כהן, רבי רדיפה, רבי אביי, רבי סימן, רבי בצלה, רבי קצרא,
             רבי אימא, רבי יקום, רבי פחדא

Shuffled together with neutral numbers. sheet.txt shows the passage with the
title in ⟦ ⟧ (about 120 characters each side, one edition per work, as stored).
key.json holds the group and the earlier answers; it is opened only after marking.
"""
import json, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402

DOUBT = {'כהן', 'רדיפה', 'אביי', 'סימן', 'בצלה', 'קצרא', 'אימא', 'יקום', 'פחדא'}
rows = [json.loads(l) for l in open(os.path.join(textio.DATA, 'bare-titles.jsonl'))]
pick = {}
for r in rows:
    if r['decision'] == 'unsettled':
        pick[tuple(r['key'])] = ('disputed', r)
    elif r['decision'] == 'cut' and (r['name'] or '').split(' ', 1)[-1] in DOUBT:
        pick[tuple(r['key'])] = ('doubtful', r)
prim = textio.primary_witness()
segs = {}
want = {(k[0], k[1], k[2], k[3]) for k in pick}
for c, w, wit, unit, addr, t in textio.segments():
    if (c, w, unit, addr) in want and prim.get((c, w)) == wit:
        segs[(c, w, unit, addr)] = t
surface = {}
for l in open(os.path.join(textio.DATA, 'mentions.jsonl')):
    m = json.loads(l)
    k = (m['corpus'], m['work'], m['unit'], m['addr'], m['start'])
    if k in pick and prim.get((m['corpus'], m['work'])) == m['witness']:
        surface[k] = m['end']
items = sorted(pick, key=str)
random.Random(20261027).shuffle(items)
key = {}
with open(os.path.join(HERE, 'sheet.txt'), 'w') as f:
    for n, k in enumerate(items):
        t = segs[k[:4]]; s = k[4]; e = surface[k]
        i = f'{n:03d}'
        g, r = pick[k]
        key[i] = {'group': g, 'key': list(k), 'ref': f'{k[1]} {k[2]}:{k[3]}', 'earlier': r}
        f.write(f"{i}\t{t[max(0, s - 120):s]}⟦{t[s:e]}⟧{t[e:e + 120]}\n")
json.dump(key, open(os.path.join(HERE, 'key.json'), 'w'), ensure_ascii=False, indent=0)
print({g: sum(1 for v in key.values() if v['group'] == g) for g in ('disputed', 'doubtful')})
