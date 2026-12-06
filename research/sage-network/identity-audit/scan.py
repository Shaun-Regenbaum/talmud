"""Rank name labels for investigation, without assigning or splitting people."""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import re


def name_key(value):
    value = re.sub('[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]', '', value)
    return re.sub(r'\s+', ' ', re.sub(r"^ר'\s+", 'רבי ', value)).strip()


def components(nodes, adjacency):
    remaining = set(nodes)
    groups = []
    while remaining:
        seed = min(remaining)
        remaining.remove(seed)
        group, todo = {seed}, [seed]
        while todo:
            for other in sorted(adjacency[todo.pop()] & remaining):
                remaining.remove(other)
                group.add(other)
                todo.append(other)
        groups.append(sorted(group))
    return sorted(groups, key=lambda group: (-len(group), group))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--claims', type=Path, required=True)
    parser.add_argument('--registry', type=Path, required=True)
    parser.add_argument('--duplicates', type=Path, required=True)
    parser.add_argument('--index', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    names, pairs, concerns = (collections.defaultdict(set) for _ in range(3))
    records = []
    exclusions = collections.Counter()
    collisions = collections.defaultdict(set)
    category_pairs = collections.defaultdict(lambda: collections.defaultdict(set))
    ids = set()
    for line in args.claims.open():
        row = json.loads(line)
        assert row['id'] not in ids, row['id']
        ids.add(row['id'])
        people = {p['id']: p for p in row['participants']}
        for person in people.values():
            if person['named'] in ('name', 'father_of_named'):
                names[name_key(person['label'])].add(row['ref'])
        claim, result = row['claim'], row['classification']
        first = people.get(claim.get('speaker', claim.get('a')))
        second = people.get(claim.get('addressee', claim.get('b')))
        if not first or not second:
            exclusions['missing_endpoint'] += 1
            continue
        if first['named'] not in ('name', 'father_of_named') or second['named'] not in ('name', 'father_of_named'):
            exclusions['unnamed_or_group_endpoint'] += 1
            continue
        a, b = name_key(first['label']), name_key(second['label'])
        if a == b:
            concerns[a].add(row['id'])
            collisions[a].add(row['id'])
            exclusions['same_written_name'] += 1
            continue
        # These are name-level claims, including citations, not asserted meetings.
        if result['decision'] != 'supported' or result['mode'] not in ('stated', 'attempted'):
            concerns[a].add(row['id'])
            concerns[b].add(row['id'])
            exclusions[result['decision'] + ':' + result['mode']] += 1
            continue
        pairs[tuple(sorted((a, b)))].add(row['ref'])
        kind = claim.get('kind', claim.get('relation', ''))
        category = ('citations' if kind in ('quoted_teaching', 'cites', 'reported')
                    else 'family_or_social' if 'relationships' in result['groups']
                    else 'events' if 'events' in result['groups'] else 'speech_or_views')
        category_pairs[category][tuple(sorted((a, b)))].add(row['ref'])
        records.append({'claimId': row['id'], 'ref': row['ref'], 'a': a, 'b': b,
                        'kind': claim.get('kind', claim.get('relation')),
                        'groups': result['groups'], 'mode': result['mode']})
    duplicate = json.loads(args.duplicates.read_text())['duplicates']
    registry = collections.defaultdict(dict)
    for slug, person in json.loads(args.registry.read_text())['rabbis'].items():
        canonical = slug
        visited = set()
        while canonical in duplicate:
            assert canonical not in visited
            visited.add(canonical)
            canonical = duplicate[canonical]
        label = name_key(person.get('canonicalHe', '').split(' (')[0])
        registry[label][canonical] = person.get('canonical', canonical)
    adjacency = collections.defaultdict(set)
    for a, b in pairs:
        adjacency[a].add(b)
        adjacency[b].add(a)
    category_adjacency = {}
    for category, links in category_pairs.items():
        graph = collections.defaultdict(set)
        for a, b in links:
            graph[a].add(b)
            graph[b].add(a)
        category_adjacency[category] = graph
    index_counts = collections.defaultdict(collections.Counter)
    index_hashes = {}
    for path in sorted(args.index.glob('*.json')):
        index_hashes[str(path)] = hashlib.sha256(path.read_bytes()).hexdigest()
        for rows in json.loads(path.read_text())['amudim'].values():
            for row in rows:
                if row[4] >= 0.9:
                    index_counts[name_key(row[2])][row[3]] += 1
    index_candidates = [
        {'name': name, 'people': dict(counts), 'mentions': sum(counts.values())}
        for name, counts in index_counts.items()
        if sum(count >= 3 for count in counts.values()) >= 2
    ]
    index_candidates.sort(key=lambda row: (-row['mentions'], row['name']))
    ranked = []
    for name, refs in names.items():
        repeated = {partner for partner in adjacency[name]
                    if len(pairs[tuple(sorted((name, partner)))]) >= 2}
        groups = components(repeated, adjacency)
        substantial = groups
        typed_groups = {}
        for category, graph in category_adjacency.items():
            partners = {partner for partner in graph[name]
                        if len(category_pairs[category][tuple(sorted((name, partner)))]) >= 2}
            typed_groups[category] = components(partners, graph)
        reasons = []
        if collisions[name]:
            reasons.append('A claim connects two local participants with the same written label')
        if sum(n >= 3 for n in index_counts[name].values()) >= 2:
            reasons.append('Existing page index assigns this written name to multiple people')
        if len(registry[name]) > 1:
            reasons.append('Multiple existing registry entries share this Hebrew label')
        if len(substantial) > 1 or any(len(g) > 1 for g in typed_groups.values()):
            reasons.append('Repeated partners form multiple disconnected groups in this sample')
        if len(refs) >= 20 and not registry[name]:
            reasons.append('Frequent label has no exact registry match; aliases may explain it')
        if reasons:
            ranked.append({'name': name, 'passages': len(refs), 'partners': len(adjacency[name]),
                           'registryCandidates': registry[name], 'indexAssignments': dict(index_counts[name]), 'reasons': reasons,
                           'partnerGroups': groups, 'groupsByEvidenceType': typed_groups, 'sameLabelClaims': sorted(collisions[name]), 'claimsToReconsider': len(concerns[name]),
                           'exampleRefs': sorted(refs)[:8]})
    ranked.sort(key=lambda row: (-len(row['reasons']), -row['passages'], row['name']))
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    payloads = {'candidates.json': ranked, 'existing-index-namesakes.json': index_candidates, 'name-pair-claims.json': records,
                'summary.json': {'claims': len(ids), 'exclusions': dict(exclusions), 'namedLabels': len(names),
                                 'namePairs': len(pairs), 'candidateLabels': len(ranked),
                                 'indexCandidateForms': len(index_candidates), 'indexHashes': index_hashes,
                                 'inputs': {str(p): hashlib.sha256(p.read_bytes()).hexdigest()
                                            for p in (args.claims, args.registry, args.duplicates)},
                                 'limitations': ['Screening only; no identity decisions or new people.',
                                     'Index probabilities are prior estimates, not verified identity evidence.',
                                     'Written forms with prefixes remain separate in this first pass.',
                                     'Disconnected groups may reflect missing passages, geography or subject matter.',
                                     'Partner labels can themselves contain multiple people.',
                                     'Named endpoints and named fathers enter; unnamed relatives are not included in this screening graph.',
                                     'Evidence categories are provisional; speech does not by itself prove a meeting.',
                                     'Exact registry matches only; aliases and variants need a separate pass.',
                                     'Uncertain or rejected claims remain available for reconsideration in the input.']}}
    for filename, payload in payloads.items():
        target = out / filename
        temporary = out / (filename + '.part')
        temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n')
        temporary.replace(target)
    print(json.dumps({k:v for k,v in payloads['summary.json'].items() if k not in ('indexHashes', 'inputs')}, ensure_ascii=False))
    print(json.dumps([{'name': r['name'], 'passages': r['passages'], 'reasons': r['reasons']}
                      for r in ranked[:15]], ensure_ascii=False))


if __name__ == '__main__':
    main()
