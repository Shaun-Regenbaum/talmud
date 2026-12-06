"""Prepare source-bound classification jobs and check their returned decisions."""
import argparse
import hashlib
import json
from pathlib import Path

GROUPS = {'relationships', 'words', 'views', 'events'}
MODES = {'stated', 'attempted', 'proposed', 'hypothetical', 'denied', 'unclear'}
DECISIONS = {'supported', 'uncertain', 'rejected'}
FLAGS = {'identity','pronoun','context','alternative','hypothetical','negated','proposed',
         'attempted','indirect','comparison','generic','group','source_mismatch','unsupported','other'}
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]

def read(path):
    return json.loads(Path(path).read_text())

def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def save(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + '.part')
    temp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')
    temp.replace(path)

def prepare(destination):
    destination = Path(destination)
    if (destination / 'manifest.json').exists():
        raise ValueError('A manifest already exists. Resume it; do not replace its inputs.')
    guide = (HERE / 'GUIDE.md').read_bytes()
    jobs, held, source_files = [], [], []
    seen = set()
    for pack in sorted((ROOT / 'packages/talmud/static/story-readings').glob('b*.json')):
        items = []
        source_files.append({'path': str(pack.relative_to(ROOT)), 'sha256': digest(pack)})
        for p in read(pack)['passages']:
            if p['id'] in seen:
                raise ValueError('Duplicate passage: ' + p['id'])
            seen.add(p['id'])
            reading = p.get('reading')
            if reading is None:
                held.append({'id': p['id'], 'ref': p['ref'], 'reason': 'Original reading withheld; no classification attempted.'})
                continue
            people = reading['people']
            person_ids = {x['id'] for x in people}
            if len(person_ids) != len(people):
                raise ValueError('Duplicate person ID: ' + p['id'])
            claims = []
            for field in ['speech', 'relations']:
                for n, claim in enumerate(reading[field]):
                    location = claim.get('quoteLocation')
                    quote = claim['quote']
                    texts = [p['source']['passage']] if location == 'passage' else [p['source']['before'], p['source']['after']] if location == 'context' else []
                    if not quote or not any(quote in text for text in texts):
                        raise ValueError('Invalid source quote: ' + p['id'])
                    endpoints = [claim['speaker'], claim['addressee']] if field == 'speech' else [claim['a'],claim['b']]
                    if any(x not in person_ids | {'none','unclear'} for x in endpoints):
                        raise ValueError('Missing local person: ' + p['id'])
                    claims.append(dict(claim, id=field[0] + str(n), field=field))
            items.append({'id':p['id'],'ref':p['ref'],'source':p['source'],
                          'people':people,'claims':claims,'unclear':reading.get('unclear',[])})
        if not items:
            continue
        folder = destination / 'inputs' / pack.stem
        save(folder / 'PACK.md', {'passages': items})
        (folder / 'GUIDE.md').write_bytes(guide)
        jobs.append({'id':pack.stem,'pack_sha256':digest(folder/'PACK.md'),
                     'guide_sha256':digest(folder/'GUIDE.md'),'previously_read':False,'pilot':True,
                     'passages':len(items),'claims':sum(len(p['claims']) for p in items)})
    # Spread the first wave across the collection rather than processing only its first pages.
    jobs.sort(key=lambda j: hashlib.sha256(j['id'].encode()).hexdigest())
    save(destination/'manifest.json', {'version':1,'classifier_sha256':digest(HERE/'classify.py'),'jobs':jobs,'pilot':[j['id'] for j in jobs],
         'pilot_budget_credits':500,'budget_credits':500,'source_files':source_files,
         'total_passages':len(seen),'withheld':held,
         'scope':'Classify every saved claim. Local participants only; no historical graph import.'})
    print(json.dumps({'jobs':len(jobs),'passages':sum(j['passages'] for j in jobs),
                      'withheld':len(held),'claims':sum(j['claims'] for j in jobs)}))

def check(answer, pack):
    errors = []
    expected = {p['id']:p for p in read(pack)['passages']}
    if not isinstance(answer, dict) or not isinstance(answer.get('passages'),list):
        return ['Expected a passages list'], {}
    seen = set()
    total = 0
    for result in answer['passages']:
        if not isinstance(result, dict):
            errors.append('Invalid passage object')
            continue
        pid = result.get('id')
        if not isinstance(pid,str) or pid not in expected or pid in seen:
            errors.append('Unknown or duplicate passage ID')
            continue
        seen.add(pid)
        claims = result.get('claims')
        if not isinstance(claims,list):
            errors.append(pid + ': missing claims list')
            continue
        ids = {c['id'] for c in expected[pid]['claims']}
        got = set()
        for row in claims:
            if not isinstance(row,dict):
                errors.append(pid + ': invalid claim object')
                continue
            cid = row.get('id')
            if not isinstance(cid,str) or cid not in ids or cid in got:
                errors.append(pid + ': unknown or duplicate claim ID')
                continue
            got.add(cid)
            for key, allowed in [('groups',GROUPS),('flags',FLAGS)]:
                values = row.get(key)
                if not isinstance(values,list) or any(not isinstance(v,str) or v not in allowed for v in values) or len(values)!=len(set(v for v in values if isinstance(v,str))):
                    errors.append(pid + '/' + cid + ': invalid ' + key)
            if not isinstance(row.get('mode'),str) or row['mode'] not in MODES or not isinstance(row.get('decision'),str) or row['decision'] not in DECISIONS:
                errors.append(pid + '/' + cid + ': invalid mode or decision')
            if row.get('decision') != 'supported' and (not isinstance(row.get('reason'),str) or not row['reason'].strip()):
                errors.append(pid + '/' + cid + ': needs reason')
            if row.get('decision') == 'supported' and not row.get('groups'):
                errors.append(pid + '/' + cid + ': supported claim needs group')
            total += 1
        if got != ids:
            errors.append(pid + ': missing claims')
    if seen != set(expected):
        errors.append('Missing passages')
    return errors, {'passages':len(seen),'claims':total}

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    prepare(args.out)
