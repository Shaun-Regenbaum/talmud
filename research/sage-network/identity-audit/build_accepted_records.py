"""Join individually reviewed people, exact source names, and checked connections."""
import argparse
import hashlib
import json
from pathlib import Path


def sha(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def build(evidence, registry, decisions):
    if decisions['evidenceSha256'] != sha(evidence):
        raise ValueError('Identity decisions belong to a different evidence snapshot')
    if decisions['registrySha256'] != sha(registry):
        raise ValueError('Identity decisions belong to a different registry snapshot')
    sources = {p['id']: p for p in evidence['passages']}
    corrections = evidence['userCorrections']
    for p in corrections['sources']:
        previous = sources.get(p['id'])
        if previous and any(previous[k] != p[k] for k in ('ref', 'source', 'people')):
            raise ValueError('Conflicting source copies')
        sources[p['id']] = p
    people = {f"{p['id']}/{person['id']}": (p, person)
              for p in sources.values() for person in p['people']}
    accepted, occurrences = {}, []
    for decision in decisions['identities']:
        key = decision['personKey']
        if key in accepted:
            raise ValueError('More than one decision for a local person')
        p, person = people[key]
        if decision['personSha256'] != sha(person) or decision['sourceSha256'] != sha(p['source']):
            raise ValueError('Changed person or source')
        if decision['status'] != 'accepted' or not decision['reason'].strip():
            raise ValueError('A decision needs an explicit acceptance and reason')
        if person['named'] != 'name':
            raise ValueError('Registry acceptance needs an explicitly named person')
        slug = decision['registrySlug']
        entry = registry['rabbis'][slug]
        if not decision['evidence']:
            raise ValueError('Identity decision has no supporting quotation')
        for quote in decision['evidence']:
            if not quote['quote'] or quote['quote'] not in p['source'][quote['location']]:
                raise ValueError('Identity quotation does not match its source')
        accepted[key] = dict(personId=slug, label=entry['canonical'],
                             generation=entry.get('generation'), generationBasis='existing_registry',
                             identityDecision=decision)
        for anchor in decision['occurrences']:
            start, end = anchor['start'], anchor['end']
            source = p['source']['passage']
            if (type(start) is not int or type(end) is not int or start < 0 or end <= start
                    or end > len(source) or source[start:end] != anchor['quote']):
                raise ValueError('Exact name does not match the saved source')
            if anchor['quote'] != person['quote'] or person['quoteLocation'] != 'passage':
                raise ValueError('Occurrence is not the reviewed name')
            occurrences.append(dict(personKey=key, personId=slug, ref=p['ref'],
                                    passageId=p['id'], sourceSha256=sha(p['source']),
                                    characterStart=start, characterEnd=end, quote=anchor['quote'],
                                    generation=entry.get('generation'),
                                    generationBasis='existing_registry', pagePlacementVerified=False))
    for i, left in enumerate(occurrences):
        for right in occurrences[i + 1:]:
            if (left['passageId'] == right['passageId']
                    and max(left['characterStart'], right['characterStart'])
                    < min(left['characterEnd'], right['characterEnd'])
                    and left['personId'] != right['personId']):
                raise ValueError('Conflicting identities on the same source words')
    connections, nodes = [], {}
    for original in corrections['connections']:
        row = dict(original)
        endpoints = []
        for key in (row['a'], row['b']):
            p, person = people[key]
            identity = accepted.get(key)
            node_id = identity['personId'] if identity else f'local:{key}'
            endpoints.append(node_id)
            if node_id not in nodes:
                nodes[node_id] = dict(id=node_id, label=identity['label'] if identity else person['label'],
                                      identityResolved=identity is not None, personKeys=[],
                                      generation=identity['generation'] if identity else None,
                                      generationBasis='existing_registry' if identity else None)
            if key not in nodes[node_id]['personKeys']:
                nodes[node_id]['personKeys'].append(key)
        row.update(sourcePersonKey=row['a'], targetPersonKey=row['b'],
                   a=endpoints[0], b=endpoints[1],
                   historicalIdentityResolved=all(k in accepted for k in (original['a'], original['b'])))
        connections.append(row)
    ids = {c['id']: c for c in connections}
    if len(ids) != len(connections):
        raise ValueError('Duplicate connection ID')
    for row in connections:
        for premise in row.get('premiseConnectionIds', []):
            if premise not in ids or ids[premise]['passageId'] != row['passageId']:
                raise ValueError('Missing family premise')
    from derive_family import derive
    derived = derive(corrections['connections'])
    for row in corrections['connections']:
        if row.get('relation') in ('father_in_law_of', 'parent_in_law_of'):
            if not any(d['a'] == row['a'] and d['b'] == row['b']
                       and d['passageId'] == row['passageId']
                       and sorted(d['premiseConnectionIds']) == sorted(row.get('premiseConnectionIds', []))
                       for d in derived):
                raise ValueError('Family premises do not establish this in-law connection')
    return dict(schemaVersion=1, productionReady=False,
                evidenceSha256=sha(evidence), decisionsSha256=sha(decisions),
                identities=[dict(personKey=k, **v) for k, v in accepted.items()],
                occurrences=occurrences, nodes=list(nodes.values()), connections=connections,
                exclusions=corrections['exclusions'],
                unresolvedPeople=[n for n in nodes.values() if not n['identityResolved']],
                limitations=['Source character positions still require validation against the rendered page.',
                             'Unresolved people stay separate and are not merged across passages.',
                             'Generations come from the registry, not new proof from these interactions.',
                             'Only individually accepted identities are included; groups do not propagate.'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for key in ('evidence', 'registry', 'decisions', 'out'):
        parser.add_argument('--' + key, type=Path, required=True)
    args = parser.parse_args()
    result = build(*[json.loads(p.read_text()) for p in (args.evidence, args.registry, args.decisions)])
    payload = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.out.exists() and args.out.read_text() != payload:
        raise ValueError('Choose a new output path instead of replacing saved results')
    args.out.write_text(payload)
    print(json.dumps({k: len(result[k]) for k in ('identities', 'occurrences', 'nodes', 'connections', 'unresolvedPeople')}))
