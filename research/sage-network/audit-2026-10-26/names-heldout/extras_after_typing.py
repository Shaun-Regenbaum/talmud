"""What happens to the finder's extra reports (names no marker gave) once the typing
step has run? Looks each one up in data/mentions.jsonl and data/typed.jsonl.

  python3 research/sage-network/audit-2026-10-26/names-heldout/extras_after_typing.py
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import lexicon, names, textio  # noqa: E402

items = {x['id']: x for x in json.load(open(os.path.join(HERE, 'sample.json')))['items']}
marks = json.load(open(os.path.join(HERE, 'marks.hand.json')))['labels']
lx = lexicon.Lexicon.load(os.path.join(textio.DATA, 'lexicon.json'))
typed = {}
for line in open(os.path.join(textio.DATA, 'typed.jsonl')):
    r = json.loads(line); typed[r['key']] = r
stored = {}
want = set(items)
for line in open(os.path.join(textio.DATA, 'mentions.jsonl')):
    m = json.loads(line)
    sid = f"{m['corpus']}|{m['work']}|{m['unit']}|{m['addr']}"
    if sid in want and m['witness'] == items[sid]['edition']:
        stored[(sid, m['start'])] = m
out = []
for iid, it in items.items():
    t = it['text']
    marked = []
    cur = 0
    for mm in marks[iid]['mentions']:
        i = t.find(mm['text'], cur)
        if i < 0:
            i = t.find(mm['text'])
        cur = i + len(mm['text']); marked.append((i, cur))
    for f in names.find(t, lx):
        if f.kind == 'group' or any(min(f.end, b) - max(f.start, a) > 0 for a, b in marked):
            continue
        key = f'{iid}|{f.start}'
        r = typed.get(key)
        out.append({'id': iid, 'surface': f.surface, 'certain': bool(f.certain), 'kind': f.kind,
                    'inMentionsFile': (iid, f.start) in stored, 'typed': r['kind'] if r else None,
                    'context': t[max(0, f.start - 25):f.end + 25]})
json.dump(out, open(os.path.join(HERE, 'extras-after-typing.json'), 'w'), ensure_ascii=False, indent=1)
for o in out:
    print(o['surface'], o['kind'], o['certain'], 'stored' if o['inMentionsFile'] else 'NOT stored', 'typed:', o['typed'], '|', o['context'])
kept = [o for o in out if o['inMentionsFile'] and o['typed'] not in ('word', 'term', 'divine', 'biblical')]
print(len(out), 'extras;', len(kept), 'survive typing as a person')
