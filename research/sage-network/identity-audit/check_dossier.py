"""Validate evidence and complete target coverage in a namesake dossier."""
import json
from pathlib import Path


def check(answer,pack):
    source=json.loads(Path(pack).read_text());passages={p['id']:p for p in source['passages']}
    expected={(p['id'],target) for p in passages.values() for target in p['targets']}
    errors=[];counts={'passages':len(passages),'assignments':0,'groups':0}
    def need(ok,message):
        if not ok:errors.append(message)
    def evidence(row,own=None):
        values=row.get('evidence')
        if not isinstance(values,list) or not values:errors.append('Missing evidence');return
        if own is not None:need(any(isinstance(v,dict) and v.get('passageId')==own for v in values),'Assignment needs own passage evidence')
        for value in values:
            if not isinstance(value,dict):errors.append('Invalid evidence object');continue
            p=passages.get(value.get('passageId'));q=value.get('quote');location=value.get('location')
            need(p is not None and location in ('passage','before','after') and isinstance(q,str) and bool(q.strip()) and q in p['source'].get(location,''),'Invalid source quotation')
    if not isinstance(answer,dict):return ['Expected object'],counts
    need(answer.get('name')==source['name'],'Target name changed')
    groups=answer.get('groups');assignments=answer.get('assignments');findings=answer.get('findings')
    if any(not isinstance(v,list) or any(not isinstance(x,dict) for x in v) for v in [groups,assignments,findings]):return ['Expected object lists'],counts
    ids=[g.get('id') for g in groups]
    if any(not isinstance(x,str) or not x for x in ids):return ['Invalid group IDs'],counts
    need(len(set(ids))==len(ids),'Duplicate group IDs')
    allowed={c['slug'] for c in source['registryCandidates']}
    for group in groups:
        need(group.get('status')=='proposed','Group must remain proposed')
        need(group.get('registrySlug') is None or group.get('registrySlug') in allowed,'Unknown registry slug')
        need(isinstance(group.get('label'),str) and bool(group['label'].strip()),'Missing group label');evidence(group)
    keys=[(v.get('passageId'),v.get('personId')) for v in assignments]
    need(len(keys)==len(expected) and set(keys)==expected,'Target assignment coverage')
    for row in groups+assignments+findings:need(isinstance(row.get('reason'),str) and bool(row['reason'].strip()),'Missing reason')
    for row in assignments+findings:
        refs=row.get('groupIds');need(isinstance(refs,list) and all(isinstance(v,str) and v in ids for v in refs),'Invalid group references')
        if row in assignments:
            need(row.get('status') in ('supported','uncertain'),'Invalid assignment status')
            need(row.get('status')!='supported' or isinstance(refs,list) and len(refs)==1,'Supported assignment needs one group')
            evidence(row,row.get('passageId'))
        else:
            need(row.get('kind') in ('possible_namesakes','registry_conflict','generation_constraint','family_connection','uncertain_assignment','coverage_gap'),'Invalid finding kind');evidence(row)
    counts.update(assignments=len(assignments),groups=len(groups));return errors,counts
