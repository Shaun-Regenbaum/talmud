"""Derive passage-local in-law connections with both supporting steps retained."""
import argparse
import json
from pathlib import Path


def derive(connections):
    eligible = [r for r in connections if r.get('type') == 'family'
                and r.get('decision') == 'supported' and r.get('mode') == 'stated'
                and r.get('outcome') == 'established']
    children = [r for r in eligible if r.get('relation') == 'child_of']
    spouses = [r for r in eligible if r.get('relation') == 'spouse_of']
    results = []
    seen = set()
    for child in children:
        for marriage in spouses:
            if child['passageId'] != marriage['passageId']:
                continue
            if child['a'] == marriage['a']:
                spouse = marriage['b']
            elif child['a'] == marriage['b']:
                spouse = marriage['a']
            else:
                continue
            parent = child['b']
            if parent == spouse:
                continue
            premises = sorted([child['id'], marriage['id']])
            key = (parent, spouse, tuple(premises))
            if key in seen:
                continue
            seen.add(key)
            results.append(dict(a=parent, b=spouse, relation='parent_in_law_of',
                                passageId=child['passageId'], type='family', mode='stated',
                                decision='supported', basis='derived',
                                premiseConnectionIds=premises,
                                historicalIdentityResolved=False))
    return results


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('corrections', type=Path)
    p.add_argument('--out', type=Path, required=True)
    args = p.parse_args()
    data = json.loads(args.corrections.read_text())
    result = dict(graphReady=False, connections=derive(data['connections']))
    payload = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.out.exists() and args.out.read_text() != payload:
        raise ValueError('Refusing to replace a different saved deduction')
    temporary = args.out.with_suffix('.part')
    temporary.write_text(payload)
    temporary.replace(args.out)
    print(f"Derived {len(result['connections'])} passage-local family connection(s)")
