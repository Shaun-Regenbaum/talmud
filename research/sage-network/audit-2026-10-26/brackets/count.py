"""How many name mentions sit inside an editor's ( ) or [ ]?

  python3 research/sage-network/audit-2026-10-26/brackets/count.py

In the printed editions Sefaria serves, ( ) usually marks words the editors
delete or replace and [ ] marks words they add. ר' (יוחנן) [נתן] אומר is one
editor overruling another about who spoke. The finder reads both as plain
mentions. Parentheses that hold a verse citation, such as (שמואל א יז, יד),
are counted apart. One edition per work; the typing step's verdict is kept.
Reads data/ only; writes counts.json next to this file.
"""
import collections, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402

CITE = re.compile(r'[א-ת]+ ?[א-ת]{0,3}["\']?[א-ת]?,? ?[א-ת"\']{1,4}[,:] ?[א-ת"\']{1,4}')


def enclosing(t, i, open_ch, close_ch):
    """Start of the open bracket that holds position i, or -1."""
    depth = 0
    for k in range(i - 1, -1, -1):
        ch = t[k]
        if ch == close_ch:
            depth += 1
        elif ch == open_ch:
            if depth == 0:
                return k
            depth -= 1
    return -1


def main():
    typed = {}
    for line in open(os.path.join(textio.DATA, 'typed.jsonl')):
        r = json.loads(line); typed[r['key']] = r['kind']
    prim = textio.primary_witness()
    ms = collections.defaultdict(list)
    for line in open(os.path.join(textio.DATA, 'mentions.jsonl')):
        m = json.loads(line)
        if prim.get((m['corpus'], m['work'])) == m['witness']:
            ms[(m['corpus'], m['work'], m['unit'], m['addr'])].append(m)
    out = collections.Counter(); by_corpus = collections.defaultdict(collections.Counter)
    examples = collections.defaultdict(list)
    for c, w, wit, unit, addr, t in textio.primary_witness_segments():
        for m in ms.get((c, w, unit, addr), []):
            kind = typed.get(f"{c}|{w}|{unit}|{addr}|{m['start']}", 'sure-name' if m['kind'] == 'name' and m['certain'] else 'untyped')
            if kind in ('word', 'term', 'divine', 'biblical'):
                continue
            where = 'plain'
            p = enclosing(t, m['start'], '(', ')')
            if p >= 0:
                q = t.find(')', p)
                inside = t[p + 1:q if q > 0 else len(t)]
                where = 'in ( ) citation' if CITE.fullmatch(inside.strip()) or re.search(r'\d|[א-ת]+ [א-ת]{1,3}, [א-ת]{1,3}$', inside) else 'in ( )'
            elif enclosing(t, m['start'], '[', ']') >= 0:
                where = 'in [ ]'
            out[where] += 1; by_corpus[c][where] += 1
            if where in ('in ( )', 'in [ ]') and len(examples[(c, where)]) < 8:
                lo, hi = max(0, m['start'] - 40), min(len(t), m['end'] + 40)
                examples[(c, where)].append(f'{w} {unit}:{addr} | ' + t[lo:m['start']] + '⟦' + t[m['start']:m['end']] + '⟧' + t[m['end']:hi])
    res = {'total': dict(out), 'byCorpus': {k: dict(v) for k, v in by_corpus.items()},
           'examples': {f'{c} {w}': v for (c, w), v in examples.items()}}
    json.dump(res, open(os.path.join(HERE, 'counts.json'), 'w'), ensure_ascii=False, indent=1)
    print(json.dumps(res['total'], ensure_ascii=False))
    for c, v in res['byCorpus'].items():
        print(c, v)


if __name__ == '__main__':
    main()
