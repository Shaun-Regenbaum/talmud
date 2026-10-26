"""One blind marking sheet for three groups of pairs from data/pairs-final.jsonl:

  open      the 199 pairs nobody has read (no kind at all)
  kin-dir   the 187 kin and teacher pairs read before batch 19, whose direction the
            final table blanks because the guide had not yet defined it
  cheap     120 pairs drawn at random (seed 20261026) from the 8,762 that rest on the
            cheap model alone at 0.9 confidence; it was never asked for a direction

The three groups are shuffled together with neutral numbers. sheet.txt shows only
the passage, with A in ⟦ ⟧ and B in ⟪ ⟫, exactly as the earlier readers saw it.
key.json says which line is which group and pair; it is not opened until the
marks are saved. Reads data/ only.
"""
import json, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import judged, lexicon, textio  # noqa: E402

SEED = 20261026

final = [json.loads(l) for l in open(os.path.join(textio.DATA, 'pairs-final.jsonl'))]
groups = {}
for r in final:
    if r['source'] == 'open':
        groups[r['key']] = 'open'
    elif r['source'] == 'reader' and r['direction'] is None:
        groups[r['key']] = 'kin-dir'
cheap = sorted(r['key'] for r in final if r['source'] == 'cheap')
for k in random.Random(SEED).sample(cheap, 120):
    groups[k] = 'cheap'
lx = lexicon.Lexicon.load(os.path.join(textio.DATA, 'lexicon.json'))
marked = {}
for p in judged.pairs(lx):
    if p['key'] in groups:
        marked[p['key']] = p['marked']
missing = [k for k in groups if k not in marked]
print('groups:', {g: sum(1 for v in groups.values() if v == g) for g in ('open', 'kin-dir', 'cheap')},
      'not regenerated:', len(missing))
items = [k for k in groups if k in marked]
random.Random(SEED + 1).shuffle(items)
key = {}
with open(os.path.join(HERE, 'sheet.txt'), 'w') as f:
    for n, k in enumerate(items):
        i = f'{n:03d}'
        key[i] = {'key': k, 'group': groups[k]}
        f.write(f"{i}\t{marked[k].replace(chr(10), ' ').replace(chr(9), ' ')}\n")
json.dump({'seed': SEED, 'missing': missing, 'items': key}, open(os.path.join(HERE, 'key.json'), 'w'), ensure_ascii=False, indent=0)
