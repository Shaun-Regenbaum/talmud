"""What follows each anchor name where the finder reports exactly that name?

  python3 research/sage-network/audit-2026-10-26/anchors/next_words.py

18_anchor_recall.py counts a mention as found if it CONTAINS the anchor string,
so a longer name the finder cut back to the anchor (רבי יונה בוצרייה reported
as רבי יונה) is counted as a success. This lists the next word after every
mention whose surface is exactly an anchor, in one edition per work, and flags
the words that start a longer name: son-of words, a word with a definite
article, a place or byname word, or an editor's bracket. Reads data/ only.
"""
import collections, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402

ANCHORS = ['הלל', 'רבן יוחנן בן זכאי', 'רבי עקיבא', 'רבי מאיר', 'שמואל', 'רב יהודה', 'אביי', 'רב פפא',
           'רב אשי', 'מר בר רב אשי', 'רבי יוחנן', 'ריש לקיש', 'רבי אבהו', 'רבי יונה']
TIES = ['עולא', 'רב דימי', 'רבין', 'רבי זירא']
SONOF = {'בן', 'בר', 'בנו', 'ב"ר', 'בריה', 'ברבי', "בר'", 'בי'}


def canon(s):
    return re.sub(r"^ר' ", 'רבי ', s)


def main():
    want = set(ANCHORS + TIES)
    prim = textio.primary_witness()
    ment = collections.defaultdict(list)
    for line in open(os.path.join(textio.DATA, 'mentions.jsonl')):
        m = json.loads(line)
        if prim.get((m['corpus'], m['work'])) != m['witness']:
            continue
        if canon(m['surface']) in want:
            ment[(m['corpus'], m['work'], m['unit'], m['addr'])].append(m)
    nxt = {a: collections.Counter() for a in want}
    flagged = {a: collections.Counter() for a in want}
    corp = {a: collections.Counter() for a in want}
    examples = collections.defaultdict(list)
    for c, w, wit, unit, addr, t in textio.primary_witness_segments():
        for m in ment.get((c, w, unit, addr), []):
            a = canon(m['surface'])
            corp[a][c] += 1
            after = t[m['end']:].lstrip()
            word = after.split(' ', 1)[0] if after else ''
            word = word.strip('.,:;!?')
            nxt[a][word] += 1
            pre = t[max(0, m['start'] - 2):m['start']]
            why = None
            if t[m['end']:m['end'] + 1] in (')', ']') or '(' in pre:
                why = 'editor bracket'
            elif word in SONOF:
                why = 'son-of word'
            elif word.startswith('ה') and len(word) > 3 and word not in ('הוה', 'הכי', 'הא', 'היא', 'הוא', 'התם', 'הדא', 'הדין', 'הונא', 'הלכה', 'הוו', 'היה', 'הוי'):
                why = 'word with the article'
            elif re.match(r'^(ד?מן|איש|דמן|מ[א-ת]+אה|[א-ת]+(אה|איה|ייה|ייא|אי))$', word):
                why = 'place or byname word'
            if why:
                flagged[a][(why, word)] += 1
                if len(examples[a]) < 60:
                    lo, hi = max(0, m['start'] - 50), min(len(t), m['end'] + 60)
                    examples[a].append({'ref': f'{w} {unit}:{addr}', 'corpus': c, 'why': why,
                                        'text': t[lo:m['start']] + '⟦' + t[m['start']:m['end']] + '⟧' + t[m['end']:hi]})
    out = {}
    for a in ANCHORS + TIES:
        n = sum(nxt[a].values())
        out[a] = {'role': 'anchor' if a in ANCHORS else 'tie', 'mentions': n, 'byCorpus': dict(corp[a]),
                  'flagged': sum(flagged[a].values()),
                  'flaggedWords': [[why, wd, k] for (why, wd), k in flagged[a].most_common(25)],
                  'topNextWords': nxt[a].most_common(15)}
    json.dump(out, open(os.path.join(HERE, 'next-words.json'), 'w'), ensure_ascii=False, indent=1)
    json.dump(examples, open(os.path.join(HERE, 'next-word-examples.json'), 'w'), ensure_ascii=False, indent=1)
    for a, r in out.items():
        print(f"{r['role']:6s} {a:18s} mentions {r['mentions']:6d} flagged {r['flagged']:4d}  {r['flaggedWords'][:8]}")


if __name__ == '__main__':
    main()
