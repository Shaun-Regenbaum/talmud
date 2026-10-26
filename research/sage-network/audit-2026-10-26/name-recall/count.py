"""Does the finder catch each registry name at each place the text prints it?

  python3 research/sage-network/audit-2026-10-26/name-recall/count.py

18_anchor_recall.py counts 36 fixed names and compares totals. A total cannot
see a name the finder cut short, because the cut piece still contains the
string. This check works place by place, over every Hebrew name in the app's
sage list (rabbi-places.json canonicalHe plus rabbi-he-aliases.json), which
the finder never saw.

For every place the name is printed (after up to three prefix letters, with
no Hebrew letter or quote mark on either side), it asks what the finder
reported at that spot:

  found    a mention covers the whole printed name
  cut      a mention overlaps it but stops short or starts late
  missed   no mention touches it

Sage list entries count only if they carry an era or open with a title; the
list also holds Sefaria topics such as water and Egypt. Found mentions that the typing step later called a word, term, name of God or
Bible figure are counted separately as 'typed-out'. Reads data/ only; writes
next to this file. No model is called.
"""
import collections, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'pipeline'))
import textio  # noqa: E402

TITLES = {'רב', 'רבי', 'רבן', "ר'", 'מר', 'רבה', 'רבא'}
PERSON_START = {'רב', 'רבי', 'רבן', "ר'", 'מר', 'אבא', 'בן', 'בר', 'רבנא'}


def name_list():
    d = json.load(open(os.path.join(ROOT, 'packages/talmud/src/lib/data/rabbi-places.json')))
    al = json.load(open(os.path.join(ROOT, 'packages/talmud/src/lib/data/rabbi-he-aliases.json')))
    names = {}
    for slug, r in d['rabbis'].items():
        he = textio.normalise(r.get('canonicalHe') or '')
        # The list also holds Sefaria topics (water, Egypt, Moses). Keep an entry only if it
        # has an era, or its Hebrew name opens with a title or a son-of word.
        if he and (r.get('generation') or he.split()[0] in PERSON_START):
            names.setdefault(he, set()).add(slug)
    for a in al.get('aliases', []):
        he = textio.normalise(a.get('he') or '')
        if he:
            names.setdefault(he, set()).add(a.get('slug'))
    out = {}
    for he, slugs in names.items():
        if he in TITLES or len(he) < 3:
            continue
        forms = {he}
        if he.startswith('רבי '):
            forms.add("ר' " + he[4:])
        out[he] = {'slugs': sorted(s for s in slugs if s), 'forms': sorted(forms), 'words': len(he.split())}
    return out


def main():
    names = name_list()
    prim = textio.primary_witness()
    rejected = set()
    for line in open(os.path.join(textio.DATA, 'typed.jsonl')):
        r = json.loads(line)
        if r['kind'] in ('word', 'term', 'divine', 'biblical'):
            rejected.add(r['key'])
    ment = collections.defaultdict(list)
    for line in open(os.path.join(textio.DATA, 'mentions.jsonl')):
        m = json.loads(line)
        if prim.get((m['corpus'], m['work'])) != m['witness']:
            continue
        ment[(m['corpus'], m['work'], m['unit'], m['addr'])].append((m['start'], m['end'], m['surface'], m['kind']))
    pats = {}
    for he, info in names.items():
        for f in info['forms']:
            pats[f] = (he, re.compile(r'(?<![א-ת"\'])([ודלכבמשה]{0,3})(' + re.escape(f) + r')(?![א-ת"\'])'))
    stats = {he: collections.Counter() for he in names}
    examples = {he: collections.defaultdict(list) for he in names}
    for c, w, wit, unit, addr, t in textio.primary_witness_segments():
        ms = ment.get((c, w, unit, addr), [])
        for f, (he, p) in pats.items():
            if f not in t:
                continue
            for mo in p.finditer(t):
                s, e = mo.start(2), mo.end(2)
                cover = [m for m in ms if m[0] <= s and m[1] >= e]
                touch = [m for m in ms if m[0] < e and m[1] > s]
                if cover:
                    key = f'{c}|{w}|{unit}|{addr}|{cover[0][0]}'
                    v = 'typed-out' if key in rejected else 'found'
                elif touch:
                    v = 'cut'
                else:
                    v = 'missed'
                stats[he][v] += 1
                stats[he]['corpus:' + c] += 1
                if v in ('cut', 'missed', 'typed-out') and len(examples[he][v]) < 400:
                    lo, hi = max(0, s - 60), min(len(t), e + 60)
                    examples[he][v].append({'ref': f'{w} {unit}:{addr}', 'corpus': c, 'start': s, 'end': e,
                                            'finder': [m[2] for m in touch],
                                            'text': t[lo:s] + '⟦' + t[s:e] + '⟧' + t[e:hi]})
    rows = []
    for he, st in stats.items():
        n = st['found'] + st['cut'] + st['missed'] + st['typed-out']
        if not n:
            continue
        rows.append({'name': he, 'slugs': names[he]['slugs'], 'words': names[he]['words'], 'inText': n, 'found': st['found'], 'cut': st['cut'],
                     'missed': st['missed'], 'typedOut': st['typed-out'],
                     'foundShare': round(st['found'] / n, 4),
                     'byCorpus': {k[7:]: v for k, v in st.items() if k.startswith('corpus:')}})
    rows.sort(key=lambda r: -r['inText'])
    json.dump({'names': len(names), 'namesInText': len(rows), 'rows': rows}, open(os.path.join(HERE, 'recall.json'), 'w'),
              ensure_ascii=False, indent=1)
    json.dump({he: ex for he, ex in examples.items() if ex}, open(os.path.join(HERE, 'examples.json'), 'w'),
              ensure_ascii=False)
    tot = collections.Counter()
    for r in rows:
        for k in ('found', 'cut', 'missed', 'typedOut'):
            tot[k] += r[k]
    print(f'{len(names)} names, {len(rows)} printed at least once; places: {dict(tot)}')
    for label, keep in (('one word', lambda r: r['words'] == 1), ('two or more words', lambda r: r['words'] > 1)):
        t2 = collections.Counter()
        for r in rows:
            if keep(r):
                for k in ('found', 'cut', 'missed', 'typedOut'):
                    t2[k] += r[k]
        print(f'  {label}: {dict(t2)}')


if __name__ == '__main__':
    main()
