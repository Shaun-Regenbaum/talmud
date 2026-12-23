#!/usr/bin/env python3
"""
Add Talmud-era people from Sefaria that rabbi-places.json is missing. Add-only:
existing entries, aliases and generations are never changed.

Why this exists: build-rabbi-places.py asks Sefaria for `type=person`, but the
list endpoint ignores that filter, so it cannot tell people from other topics
("Torah", "Shabbat"). Each topic's own page carries `subclass: person`, so this
script reads those pages instead.

A person qualifies when Sefaria marks them as a person AND either their
generation is a Talmud era (T = tanna, A = amora, Z = zugot) or their Hebrew
name starts with a rabbinic title. Bio is optional: several sages, such as
Rav Avira, have no bio on Sefaria.

Run:  python3 scripts/add-sefaria-people.py [--cache DIR] [--dry]
"""
import argparse, concurrent.futures as cf, importlib.util, json, re, time, urllib.parse, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'src' / 'lib' / 'data' / 'rabbi-places.json'
spec = importlib.util.spec_from_file_location('brp', HERE / 'build-rabbi-places.py')
brp = importlib.util.module_from_spec(spec); spec.loader.exec_module(brp)

PROVENANCE = 'sefaria-person-topics-2026-11-30'
RABBINIC = re.compile(r"^(רבי|רב|רבן|ר'|רבה|אביי|רבא|מר)(\s|$)")


def get(url, retries=3):
    for i in range(retries):
        try:
            return urllib.request.urlopen(url, timeout=40).read()
        except Exception:
            time.sleep(1 + i)
    raise RuntimeError(url)


def topic(slug, cache):
    fn = cache / (urllib.parse.quote(slug, safe='') + '.json') if cache else None
    if fn and fn.exists():
        return json.loads(fn.read_text())
    raw = get('https://www.sefaria.org/api/topics/' + urllib.parse.quote(slug) + '?with_links=0&annotate_links=0&with_refs=0')
    if fn:
        fn.write_bytes(raw)
    return json.loads(raw)


# Same man under two slugs that name matching cannot see (checked against the bios).
SAME_AS = {'rav-kahana-(iii)': 'rav-kahana-of-pum-nahara', 'rabbi-yeshevav': 'rabbi-yeshavav-the-scribe'}
# Sefaria's unnumbered entry is a different man from the one we already hold.
KEEP = {'rabban-shimon-b-gamliel'}  # Gamliel I's son; we hold the later Shimon b. Gamliel (II)
NUMERAL = re.compile(r'\(([ivx]+)\)\s*$', re.I)


def name_key(n):
    n = n.lower().replace("'", '').replace('\u2019', '')
    n = re.sub(r'\([ivx\d]+\)', '', n)
    n = re.sub(r'\b(rabbi|rebbi|rav|r)\b\.?', '', n)
    n = n.replace('.', ' ').replace('bar', 'b').replace('ben', 'b')
    return ' '.join(w for w in re.sub(r'[^a-z ]', '', n).split() if w != 'b')


def he_key(h):
    h = re.sub(r'[\u0591-\u05c7]', '', h or '')
    h = re.sub(r'\([^)]*\)', '', h).replace("ר'", 'רבי').replace('"', '')
    return re.sub(r'^(רבי|רב|רבן)\s+', '', re.sub(r'\s+', ' ', h.strip()))


def prop(t, key):
    v = (t.get('properties') or {}).get(key)
    return v.get('value') if isinstance(v, dict) else v


def app_generation(code, region):
    # Tanna and zugot codes map one to one. Amora codes need the land, which Sefaria does not give,
    # so they are set only when the bio names it. A range such as A3/A4 stays unset.
    m = re.fullmatch(r'([TAZ])(\d)', code or '')
    if not m:
        return None
    if m.group(1) == 'T':
        return f'tanna-{m.group(2)}'
    if m.group(1) == 'A' and region in ('israel', 'bavel'):
        return f"amora-{'ey' if region == 'israel' else 'bavel'}-{m.group(2)}"
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache'); ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    cache = Path(a.cache) if a.cache else None
    if cache: cache.mkdir(parents=True, exist_ok=True)
    data = json.loads(OUT.read_text())
    reg, alias_index = data['rabbis'], data['aliasIndex']
    slugs = [t['slug'] for t in json.loads(get('https://www.sefaria.org/api/topics?limit=0'))]
    todo = [s for s in slugs if s not in reg]
    print(f'{len(slugs)} Sefaria topics, {len(todo)} not in registry; reading each page')
    with cf.ThreadPoolExecutor(12) as ex:
        pages = list(ex.map(lambda s: topic(s, cache), todo))
    old_keys = {}
    for sl, v in reg.items():
        for nm in [v['canonical'], *v.get('aliases', [])]:
            old_keys.setdefault(name_key(nm), sl)
        if v.get('canonicalHe'):
            old_keys.setdefault('he:' + he_key(v['canonicalHe']), sl)
    added, skipped = [], []
    for t in pages:
        if t.get('subclass') != 'person':
            continue
        gen = prop(t, 'generation')
        if not ((gen and gen[0] in 'TAZ') or RABBINIC.match(t.get('he') or '')):
            continue
        slug = t['slug']
        canon = (t.get('primaryTitle') or {}).get('en') or slug
        twin = SAME_AS.get(slug) or (None if slug in KEEP else old_keys.get(name_key(canon)) or old_keys.get('he:' + he_key((t.get('primaryTitle') or {}).get('he'))))
        if twin:
            m_new = NUMERAL.search(canon)
            m_old = NUMERAL.search(reg[twin]['canonical'])
            if not (m_new and m_old and m_new.group(1).lower() != m_old.group(1).lower() and slug not in SAME_AS):
                skipped.append((slug, canon, twin, bool(m_new)))
                alias_index.setdefault(canon.lower().strip(), twin)
                continue
        desc = (t.get('description') or {}).get('en') or ''
        cities, region = brp.extract_places(desc)
        aliases = []
        for title in t.get('titles') or []:
            txt = (title.get('text') or '').strip()
            if title.get('lang') == 'en' and txt and txt not in aliases:
                aliases.append(txt)
        reg[slug] = {
            'canonical': (t.get('primaryTitle') or {}).get('en') or slug,
            'canonicalHe': (t.get('primaryTitle') or {}).get('he'),
            'aliases': aliases, 'places': cities, 'region': region,
            'numSources': t.get('numSources'), 'generation': app_generation(gen, region), 'sefariaGeneration': gen,
            'bio': desc[:800] or None,
            'image': (t.get('image') or {}).get('image_uri'),
            'wiki': prop(t, 'enWikiLink'),
            'provenance': PROVENANCE,
        }
        for k in [reg[slug]['canonical'], *aliases, slug.replace('-', ' ')]:
            if k.lower().strip():
                alias_index.setdefault(k.lower().strip(), slug)  # first-wins: never steal an existing name
        added.append(slug)
    print(f'skipped {len(skipped)} already held under another slug (their names now point at the held entry):')
    for sl, c, tw, num in skipped:
        print('  ', c, '->', tw, '(numbered namesake: check by hand)' if num else '')
    print(f'adding {len(added)}:')
    for s in added:
        print('  ', s, '|', reg[s]['canonical'], '|', reg[s]['generation'], '| bio' if reg[s]['bio'] else '| no bio')
    if not a.dry:
        data['rabbis'], data['aliasIndex'] = reg, alias_index
        OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
        print('wrote', OUT)


if __name__ == '__main__':
    main()
