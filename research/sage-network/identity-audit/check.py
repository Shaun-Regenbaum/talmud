"""Check the identity sample against its supplied source and candidate records."""
import json
from pathlib import Path


def check(answer, pack):
    source = {p['id']:p for p in json.loads(Path(pack).read_text())['passages']}
    errors = []
    counts = {'passages':0, 'people':0, 'connections':0}
    def require(ok, message):
        if not ok: errors.append(message)
    def quote(row, p, label):
        q = row.get('quote')
        require(isinstance(q,str) and bool(q.strip()) and q in p['source'].get(row.get('location'),''), label+': quote')
    if not isinstance(answer,dict) or not isinstance(answer.get('passages'),list):
        return ['Expected passages list'], counts
    rows = answer['passages']
    if any(not isinstance(r,dict) for r in rows):return ['Expected passage objects'],counts
    require(len(rows)==len(source) and {r.get('id') for r in rows}==set(source),'Passage coverage')
    for row in rows:
        pid=row.get('id');p=source.get(pid)
        if p is None:continue
        people={v['id']:v for v in p['people']};claims={v['id']:v for v in p['claims']}
        for field,expected in [('people',people),('claims',claims)]:
            values=row.get(field)
            if not isinstance(values,list) or any(not isinstance(v,dict) for v in values):
                errors.append(f'{pid}: invalid {field}');continue
            require(len(values)==len(expected) and {v.get('id') for v in values}==set(expected),f'{pid}: {field} coverage')
            for value in values:
                key=value.get('id');label=f'{pid}/{key}'
                require(isinstance(value.get('reason'),str) and bool(value['reason'].strip()),label+': reason')
                if field=='claims':
                    require(value.get('connection') in ('yes','no','uncertain'),label+': connection verdict');continue
                if key not in people:continue
                allowed={c['slug'] for c in p['registryCandidates'].get(key,[])}
                status=value.get('status');slug=value.get('slug');candidates=value.get('candidates')
                require(status in ('identified','ambiguous','unlisted','unnamed'),label+': status')
                require(isinstance(candidates,list) and all(isinstance(c,str) and c in allowed for c in candidates),label+': candidate set')
                require((slug in allowed and isinstance(candidates,list) and slug in candidates) if status=='identified' else slug is None,label+': identity assignment')
                quote(value,p,label)
        connections=row.get('connections')
        if not isinstance(connections,list):errors.append(f'{pid}: connections list');continue
        for c in connections:
            if not isinstance(c,dict):errors.append(f'{pid}: connection object');continue
            require(c.get('a') in people and c.get('b') in people and c.get('a')!=c.get('b'),f'{pid}: endpoints')
            require(c.get('kind') in ('asks','answers','speaks','debates','supports','cites','explains','present_with','acts_toward','parent_of','spouse_of','sibling_of','teacher_of','learned_from','father_in_law_of','other'),f'{pid}: kind')
            require(c.get('setting') in ('encounter','intellectual','family','correspondence','unclear'),f'{pid}: setting')
            require(c.get('status') in ('supported','uncertain'),f'{pid}: status')
            refs=c.get('claimIds')
            require(isinstance(refs,list) and bool(refs) and all(isinstance(v,str) and v in claims for v in refs),f'{pid}: claim references')
            require(isinstance(c.get('reason'),str) and bool(c['reason'].strip()),f'{pid}: reason')
            quote(c,p,pid)
        verdicts = {v.get('id'):v.get('connection') for v in row.get('claims',[]) if isinstance(v,dict)}
        linked = set()
        for connection in connections:
            if not isinstance(connection,dict) or not isinstance(connection.get('claimIds'),list):continue
            refs = [v for v in connection['claimIds'] if isinstance(v,str)]
            linked.update(refs)
            if connection.get('status') == 'supported':
                require(any(verdicts.get(v)=='yes' for v in refs),f'{pid}: supported connection lacks affirmative claim')
        require(all(key in linked for key,value in verdicts.items() if value=='yes'),f'{pid}: affirmative claim missing connection')
        counts['passages']+=1;counts['people']+=len(row.get('people',[]));counts['connections']+=len(connections)
    return errors,counts
