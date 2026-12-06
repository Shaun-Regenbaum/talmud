"""Join checked classifications to their original claims without making historical edges."""
import argparse
import hashlib
import json
from pathlib import Path
from classify import check, read, digest, save

def export(run, out):
    run, out = Path(run), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    manifest = read(run/'manifest.json')
    if digest(Path(__file__).with_name('classify.py')) != manifest['classifier_sha256']:
        raise ValueError('Checker differs from the run manifest')
    counts = {'jobs_complete':0,'jobs_pending':0,'jobs_invalid':0,'passages':0,'claims':0,'needs_review':0}
    problems=[]
    target = out/'classified-claims.jsonl'
    queue = out/'review-queue.jsonl'
    with target.with_suffix('.part').open('w') as stream, queue.with_suffix('.part').open('w') as review_stream:
        for job in manifest['jobs']:
            source = run/'inputs'/job['id']
            if digest(source/'PACK.md')!=job['pack_sha256'] or digest(source/'GUIDE.md')!=job['guide_sha256']:
                raise ValueError('Input changed: '+job['id'])
            result=run/'back'/job['id']
            if not (result/'receipt.json').exists():
                counts['jobs_pending']+=1
                continue
            try:
                receipt=read(result/'receipt.json')
                if any(receipt.get(k)!=job[k] for k in ['pack_sha256','guide_sha256']):
                    raise ValueError('Receipt input hashes differ')
                if digest(result/'answer.json')!=receipt['answer_sha256']:
                    raise ValueError('Answer changed')
                answer=read(result/'answer.json')
                errors,_=check(answer,source/'PACK.md')
                if errors:
                    raise ValueError('; '.join(errors))
            except (OSError,ValueError,KeyError,TypeError) as exc:
                counts['jobs_invalid']+=1
                problems.append({'job':job['id'],'reason':str(exc)})
                continue
            classifications={p['id']:{c['id']:c for c in p['claims']} for p in answer['passages']}
            for passage in read(source/'PACK.md')['passages']:
                people={p['id']:p for p in passage['people']}
                for claim in passage['claims']:
                    classification=classifications[passage['id']][claim['id']]
                    endpoints=[claim['speaker'],claim['addressee']] if claim['field']=='speech' else [claim['a'],claim['b']]
                    reasons=[]
                    if classification['decision']!='supported': reasons.append('claim_'+classification['decision'])
                    if classification['mode']=='unclear': reasons.append('mode_unclear')
                    reasons.extend(f for f in classification['flags'] if f in {'identity','alternative','source_mismatch','unsupported','other'})
                    bases = [claim.get(k) for k in ['basis','speaker_basis','addressee_basis']]
                    if 'context' in classification['flags'] and any(b in {'context','outside'} for b in bases):
                        reasons.append('context')
                    row={'id':passage['id']+'/'+claim['id'],'passageId':passage['id'],'ref':passage['ref'],
                         'claim':claim,'classification':classification,
                         'participants':[dict(people[e],localId=passage['id']+'/'+e,historicalId=None) for e in endpoints if e in people],
                         'sourcePack':job['id'],'packSha256':job['pack_sha256'],
                         'graphReady':False,'historicalIdentityStatus':'unresolved','reviewReasons':sorted(set(reasons))}
                    stream.write(json.dumps(row,ensure_ascii=False)+'\n')
                    if reasons:
                        review_stream.write(json.dumps({'id':row['id'],'ref':row['ref'],'reasons':row['reviewReasons']},ensure_ascii=False)+'\n')
                        counts['needs_review']+=1
                    counts['claims']+=1
                counts['passages']+=1
            counts['jobs_complete']+=1
    target.with_suffix('.part').replace(target)
    queue.with_suffix('.part').replace(queue)
    save(out/'summary.json',dict(counts,total_jobs=len(manifest['jobs']),withheld=manifest['withheld'],
         complete=counts['jobs_complete']==len(manifest['jobs']),problems=problems,
         fileHashes={target.name:digest(target),queue.name:digest(queue)},
         queueLimit='The queue contains flagged claims. Unflagged claims may still contain errors.',
         identityLimit='All participants remain passage-local. None are published as confirmed historical edges.'))
    print(json.dumps(counts))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('run',type=Path)
    parser.add_argument('out',type=Path)
    args=parser.parse_args()
    export(args.run,args.out)
