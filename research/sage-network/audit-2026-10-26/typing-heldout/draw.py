"""A held-out typing sample, drawn the way checkset/typing-dev.json was drawn
(pipeline/08_typing_sample.py: strata unsure / bare / bare-sure / short, one
edition per work) but with a new seed and every development item left out.

  python3 research/sage-network/audit-2026-10-26/typing-heldout/draw.py

sheet.txt shows only the passage with the mention in ⟦ ⟧ (220 characters each
side, as the markers saw it). key.json holds the stratum, the mention key and
nothing the typing step said; the typing answers are joined in only by
compare.py, after the marks are saved.
"""
import collections, json, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SN = os.path.join(HERE, '..', '..')
sys.path.insert(0, os.path.join(SN, 'pipeline'))
import judged, textio  # noqa: E402

SEED, PER = 20261026, 40
dev = json.load(open(os.path.join(SN, 'checkset', 'typing-dev.json')))['items']
# The development items carry no position, so leave out any mention with the same
# text in the same segment.
taken = {(x['corpus'], x['work'], x['unit'], x['addr'], x['surface']) for x in dev}
prim = textio.primary_witness()
pools = collections.defaultdict(list)
for line in open(os.path.join(textio.DATA, 'mentions.jsonl')):
    m = json.loads(line)
    if prim.get((m['corpus'], m['work'])) != m['witness'] or (m['corpus'], m['work'], m['unit'], m['addr'], m['surface']) in taken:
        continue
    if m['kind'] == 'abbrev':
        pools['short'].append(m)
    elif m['kind'] == 'bare' and not m['certain']:
        pools['bare'].append(m)
    elif m['kind'] == 'bare':
        pools['bare-sure'].append(m)
    elif m['kind'] == 'name' and not m['certain']:
        pools['unsure'].append(m)
rng = random.Random(SEED)
picked = []
for s in ('unsure', 'bare', 'bare-sure', 'short'):
    n = PER if s != 'bare-sure' else PER // 2
    picked += [dict(x, stratum=s) for x in rng.sample(pools[s], min(n, len(pools[s])))]
judged.attach_passages(picked)
rng.shuffle(picked)
key = {}
with open(os.path.join(HERE, 'sheet.txt'), 'w') as f:
    for n, m in enumerate(picked):
        i = f'h{n:03d}'
        key[i] = {'key': judged.key_of(m), 'stratum': m['stratum'], 'surface': m['surface'],
                  'ref': f"{m['work']} {m['unit']}:{m['addr']}"}
        f.write(f"{i}\t{m['marked'].replace(chr(10), ' ').replace(chr(9), ' ')}\n")
json.dump({'seed': SEED, 'pools': {k: len(v) for k, v in pools.items()}, 'items': key},
          open(os.path.join(HERE, 'key.json'), 'w'), ensure_ascii=False, indent=0)
print({k: len(v) for k, v in pools.items()}, len(picked), 'dev items excluded:', len(taken))
