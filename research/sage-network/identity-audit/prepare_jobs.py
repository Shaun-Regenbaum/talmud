"""Attach existing identity candidates to the fixed cost sample."""
import argparse, collections, hashlib, json, re
from pathlib import Path
from scan import name_key

parser=argparse.ArgumentParser()
parser.add_argument('--sample',type=Path,required=True)
parser.add_argument('--registry',type=Path,required=True)
parser.add_argument('--index',type=Path,required=True)
parser.add_argument('--out',type=Path,required=True)
a=parser.parse_args()
assert not (a.out/'manifest.json').exists(), 'Do not replace prepared inputs'
registry=json.loads(a.registry.read_text())['rabbis']
by_name=collections.defaultdict(set)
for slug,row in registry.items():
    for label in [row.get('canonicalHe',''), *row.get('aliases',[])]:
        if label:by_name[name_key(label)].add(slug)
# Broaden candidate retrieval only. This does not resolve an identity.
def first_name(label):
    words = re.sub(r'[()\[\]]', ' ', name_key(label)).split()
    while words and words[0] in ('רב','רבי','רבן',"ר'"):
        words.pop(0)
    return words[0] if words else ''
by_first = collections.defaultdict(set)
for label, slugs in by_name.items():
    first = first_name(label)
    if re.fullmatch('[א-ת]+', first):by_first[first].update(slugs)
for path in sorted(a.index.glob('*.json')):
    for rows in json.loads(path.read_text())['amudim'].values():
        for r in rows:by_name[name_key(r[2])].add(r[3])
by_initials = collections.defaultdict(set)
for label, slugs in by_name.items():
    words = re.findall('[א-ת]+', label)
    if 2 <= len(words) <= 6:
        by_initials[''.join(word[0] for word in words)].update(slugs)
        by_initials[''.join(word[0] for word in words[:2])].update(slugs)
sample=json.loads((a.sample/'manifest.json').read_text())
guide=Path(__file__).with_name('GUIDE.md').read_bytes()
jobs=[]
for offset in range(0,len(sample['passages']),5):
    passages=[]
    for entry in sample['passages'][offset:offset+5]:
        path=a.sample/entry['file'];assert hashlib.sha256(path.read_bytes()).hexdigest()==entry['sha256']
        p=json.loads(path.read_text());candidates={}
        for person in p['people']:
            label=name_key(person['label']);slugs=set(by_name[label])
            if person['named'] in ('name','father_of_named'):
                slugs.update(by_first[first_name(label)])
            for variant in label.split(' / '):
                slugs.update(by_name[variant])
                if any(mark in variant for mark in ('\"', '״')):
                    letters = ''.join(re.findall('[א-ת]', variant))
                    if 2 <= len(letters) <= 6:slugs.update(by_initials[letters])
            candidates[person['id']]=[dict(slug=slug, name=registry[slug].get('canonical'),
                nameHe=registry[slug].get('canonicalHe'),generation=registry[slug].get('generation'),
                biography=registry[slug].get('bio')) for slug in sorted(slugs) if slug in registry]
        p['registryCandidates']=candidates;passages.append(p)
    job_id=f'sample-{offset//5:03d}';dest=a.out/'inputs'/job_id;dest.mkdir(parents=True)
    (dest/'PACK.md').write_text(json.dumps({'passages':passages},ensure_ascii=False)+'\n')
    (dest/'GUIDE.md').write_bytes(guide)
    jobs.append({'id':job_id,'passages':len(passages),
                 'pack_sha256':hashlib.sha256((dest/'PACK.md').read_bytes()).hexdigest(),
                 'guide_sha256':hashlib.sha256(guide).hexdigest()})
manifest={'jobs':jobs,'approved_total_credits':1500,'pilot_credit_ceiling':400,
          'purpose':'Measure identity and connection reading quality and cost before a wider run',
          'checker_sha256':hashlib.sha256(Path(__file__).with_name('check.py').read_bytes()).hexdigest()}
(a.out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps({'jobs':len(jobs),'passages':sum(j['passages'] for j in jobs),'max_pack_bytes':max((a.out/'inputs'/j['id']/'PACK.md').stat().st_size for j in jobs)}))
