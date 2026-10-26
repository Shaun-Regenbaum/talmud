"""Reading sheet for the anchor check: every anchor or tie mention that the
finder reported as exactly that string and that is followed by a word that may
start a longer name, plus every bare רבי יוחנן in the early texts (Mishnah,
Tosefta, halakhic midrash, minor tractates). Only mentions the typing step kept
as a person (or never typed) are listed. Writes sheet.json next to this file.
"""
import collections, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402

NEXT = {
    'הלל': {'בריה', 'בר', 'בן', 'הגדול'},
    'שמואל': {'הקטן', 'הרמתי', 'הנביא', 'בר', 'בריה', 'ב"ר'},
    'רב יהודה': {'בר', 'מדיסקרתא', 'מדסקרתא', 'אחוה', 'בריה'},
    'אביי': {'קשישא', 'בר', 'בריה'},
    'רבי יוחנן': {'בן', 'בר', 'מן', 'בנו'},
    'רבי יונה': {'בוצרייה', 'בוצרייא', 'בוצרי', 'מן'},
    'עולא': {'ביראה', 'בר', 'בן', 'ב"ר', 'בריה'},
    'רב דימי': {'מנהרדעא', 'אחוה', 'בר', 'דמן'},
    'רבין': {'בר', 'סבא', 'חסידא', 'דמן'},
    'רב פפא': {'בר', 'סבא', 'בריה'},
    'רב אשי': {'בר', 'בריה'},
    'רבי אבהו': {'בר', 'בן'},
    'רבי זירא': {'בר', 'בן'},
    'ריש לקיש': {'בר', 'בן'},
}
EARLY = {'mishnah', 'tosefta', 'midrash-halakhah', 'minor-tractates'}
DROP = {'word', 'term', 'divine', 'biblical'}


def canon(s):
    return re.sub(r"^ר' ", 'רבי ', s)


def main():
    typed = {}
    for line in open(os.path.join(textio.DATA, 'typed.jsonl')):
        r = json.loads(line); typed[r['key']] = r['kind']
    prim = textio.primary_witness()
    ms = collections.defaultdict(list)
    for line in open(os.path.join(textio.DATA, 'mentions.jsonl')):
        m = json.loads(line)
        if prim.get((m['corpus'], m['work'])) != m['witness']:
            continue
        if canon(m['surface']) in NEXT:
            ms[(m['corpus'], m['work'], m['unit'], m['addr'])].append(m)
    sheet = []
    for c, w, wit, unit, addr, t in textio.primary_witness_segments():
        for m in ms.get((c, w, unit, addr), []):
            if typed.get(f"{c}|{w}|{unit}|{addr}|{m['start']}") in DROP:
                continue
            a = canon(m['surface'])
            raw = t[m['end']:]
            wd = raw.lstrip().split(' ', 1)[0].strip('.,:;!?') if raw.strip() else ''
            bracket = raw[:1] in (')', ']')
            why = None
            if wd in NEXT[a]:
                why = 'next word ' + wd
            elif bracket and a == 'רבי יוחנן':
                why = 'editor bracket right after the name'
            elif a == 'רבי יוחנן' and c in EARLY:
                why = 'bare name in an early text'
            if not why:
                continue
            lo, hi = max(0, m['start'] - 160), min(len(t), m['end'] + 120)
            sheet.append({'id': f'{len(sheet):03d}', 'anchor': a, 'why': why, 'corpus': c, 'ref': f'{w} {unit}:{addr}',
                          'text': t[lo:m['start']] + '⟦' + t[m['start']:m['end']] + '⟧' + t[m['end']:hi]})
    json.dump(sheet, open(os.path.join(HERE, 'sheet.json'), 'w'), ensure_ascii=False, indent=0)
    print(len(sheet), collections.Counter(s['anchor'] for s in sheet))


if __name__ == '__main__':
    main()
