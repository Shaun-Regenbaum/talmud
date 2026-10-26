"""Lone titles settled as 'alone' (so read as Rav or Rebbi) where the page itself
then asks "and who is that?" (ומנו / ומאן) and names someone.

  python3 research/sage-network/audit-2026-10-26/bare-titles/umanu.py

A deterministic check over data/bare-titles.jsonl, one edition per work. Writes
umanu.json next to this file with each case and the name the page gives.
"""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402

rows = [json.loads(l) for l in open(os.path.join(textio.DATA, 'bare-titles.jsonl'))]
alone = {tuple(r['key']): r for r in rows if r['decision'] == 'alone'}
want = {k[:4] for k in alone}
prim = textio.primary_witness()
segs = {}
for c, w, wit, unit, addr, t in textio.segments():
    if (c, w, unit, addr) in want and prim.get((c, w)) == wit:
        segs[(c, w, unit, addr)] = t
PAT = re.compile(r'^\S*\s+(ומנו|ומאן|מנו)\s+(\S+(?:\s+(?:בר|בן|בריה|ד\S+)\s+\S+)?|\S+\s+\S+)')
out = []
for k, r in alone.items():
    t = segs.get(k[:4], '')
    s = k[4]
    m = PAT.match(t[s:s + 60])
    if m:
        out.append({'ref': f'{k[1]} {k[2]}:{k[3]}', 'surface': r['surface'], 'source': r['source'],
                    'readers': [r.get('fable'), r.get('opus')], 'named': m.group(2), 'text': t[max(0, s - 60):s + 80]})
json.dump(out, open(os.path.join(HERE, 'umanu.json'), 'w'), ensure_ascii=False, indent=1)
print(len(alone), 'settled alone;', len(out), 'followed by ומנו/ומאן')
for o in out:
    print(o['ref'], o['surface'], o['source'], o['readers'], '| named:', o['named'], '|', o['text'])
