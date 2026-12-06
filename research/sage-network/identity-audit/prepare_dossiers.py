"""Build source-bound comparisons for names that need cross-passage review."""
import argparse, collections, hashlib, json, re
from pathlib import Path
from scan import name_key
from candidate_names import possible_candidate

NAMES=['רב הונא','רב כהנא','רבי יוחנן','רבי אלעזר','רבי יוסי','רבי יהודה','רבי שמעון','רבי חנינא','רבי ירמיה','רב יהודה']
p=argparse.ArgumentParser();p.add_argument('--sources',type=Path,required=True);p.add_argument('--claims',type=Path,required=True);p.add_argument('--registry',type=Path,required=True);p.add_argument('--index',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
assert not (a.out/'manifest.json').exists()
registry=json.loads(a.registry.read_text())['rabbis'];slugs=collections.defaultdict(set)
for slug,row in registry.items():
 for label in [row.get('canonicalHe',''),*row.get('aliases',[])]:slugs[name_key(label)].add(slug)
for path in sorted(a.index.glob('*.json')):
 for rows in json.loads(path.read_text())['amudim'].values():
  for row in rows:slugs[name_key(row[2])].add(row[3])
classified={}
for line in a.claims.open():
 row=json.loads(line);classified[row['id']]=row['classification']
def first_name(label):
 words=re.sub(r'[()\[\]]',' ',name_key(label)).split()
 while words and words[0] in ('רב','רבי','רבן',"ר'",'ר'):words.pop(0)
 return words[0] if words else ''
by_name=collections.defaultdict(list)
for path in sorted(a.sources.glob('*/PACK.md')):
 for row in json.loads(path.read_text())['passages']:
  people={p['id']:p for p in row['people']}
  for name in NAMES:
   targets=[p['id'] for p in row['people'] if first_name(p['label'])==first_name(name) and p['named'] in ('name','father_of_named')]
   if not targets:continue
   evidence=[];partners=set()
   for claim in row['claims']:
    ends=[claim.get('speaker',claim.get('a')),claim.get('addressee',claim.get('b'))]
    if not set(targets)&set(ends):continue
    for endpoint in ends:
     if endpoint in people and endpoint not in targets:partners.add(name_key(people[endpoint]['label']))
    evidence.append(dict(claim,classification=classified[row['id']+'/'+claim['id']]))
   by_name[name].append({'id':row['id'],'ref':row['ref'],'targets':targets,'source':row['source'],
                         'people':row['people'],'claims':evidence,'partnerLabels':sorted(partners),
                         'sourcePackSha256':hashlib.sha256(path.read_bytes()).hexdigest()})
guide=Path(__file__).with_name('DOSSIER-GUIDE.md').read_bytes();jobs=[];prepared_names=set()
for index,name in enumerate(NAMES):
 if first_name(name) in prepared_names:continue
 prepared_names.add(first_name(name))
 rows=by_name[name];remaining={row['id']:row for row in rows};selected=[];seen=collections.Counter()
 anchor_labels=set()
 for row in sorted(rows,key=lambda r:r['id']):
  full={name_key(p['label']) for p in row['people'] if p['id'] in row['targets'] and len(name_key(p['label']).split())>=3}
  if full-anchor_labels and len(selected)<20:
   selected.append(row);del remaining[row['id']];seen.update(row['partnerLabels']);anchor_labels.update(full)

 # Keep varied circles first, then repeated evidence; all omitted references are inventoried.
 while remaining and len(selected)<80:
  row=max(remaining.values(),key=lambda r:(sum(1/(1+seen[x]) for x in r['partnerLabels']),len(r['claims']),r['id']))
  selected.append(row);del remaining[row['id']];seen.update(row['partnerLabels'])
 candidates=set(slugs[name]);base=name.split()[-1]
 for slug,row in registry.items():
  label=name_key(row.get('canonicalHe',''))
  if possible_candidate(name,row):candidates.add(slug)
 candidates=[dict(slug=slug,name=registry[slug].get('canonical'),nameHe=registry[slug].get('canonicalHe'),generation=registry[slug].get('generation'),biography=registry[slug].get('bio')) for slug in sorted(candidates) if slug in registry]
 job_id=f'name-{index:02d}';dest=a.out/'inputs'/job_id;dest.mkdir(parents=True)
 pack={'name':name,'scope':'Selected passages for identity investigation, not exhaustive identity assignments',
       'totalFirstNamePassages':len(rows),'matchingRule':'Same first name across titles and full names; candidate retrieval only, not identity merging','omitted':[{'id':r['id'],'ref':r['ref'],'partnerLabels':r['partnerLabels']} for r in sorted(remaining.values(),key=lambda r:r['id'])],
       'registryCandidates':candidates,'passages':selected}
 (dest/'PACK.md').write_text(json.dumps(pack,ensure_ascii=False)+'\n');(dest/'GUIDE.md').write_bytes(guide)
 jobs.append({'id':job_id,'name':name,'passages':len(selected),'pack_sha256':hashlib.sha256((dest/'PACK.md').read_bytes()).hexdigest(),'guide_sha256':hashlib.sha256(guide).hexdigest()})
manifest={'jobs':jobs,'approved_total_credits':1500,'pilot_credit_ceiling':1100,
          'prior_stage_estimated_credits':170.87491,'reserve_for_independent_checks':229.12509,
          'checker_sha256':hashlib.sha256(Path(__file__).with_name('check_dossier.py').read_bytes()).hexdigest()}
(a.out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps([{'name':j['name'],'passages':j['passages'],'bytes':(a.out/'inputs'/j['id']/'PACK.md').stat().st_size} for j in jobs],ensure_ascii=False))
