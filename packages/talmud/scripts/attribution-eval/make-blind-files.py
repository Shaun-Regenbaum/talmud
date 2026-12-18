"""Build blind side-by-side judging files: one source, several unlabeled summaries.
usage: python3 -I make-blind-files.py pool.json out_dir mapping.json eval-out.json [eval-out2.json ...]"""
import json, os, random, sys
pool_path, out, mapping_path, *outs = sys.argv[1:]
pool = {r['id']: r for r in json.load(open(pool_path))}
os.makedirs(out, exist_ok=True)
rnd = random.Random(11)
CAP_HE, CAP_EN = 12000, 16000
MODES = [('baseline','baseline'),('promptOnly','prompt-only'),('quotes','quotes'),('verify','verify')]
mapping = {}
for path in outs:
    for res in json.load(open(path)):
        row = pool[res['id']]
        # one entry per distinct text; identical texts share a label
        texts = {}
        for key, name in MODES:
            t = (res.get(key) or '').strip()
            texts.setdefault(t, []).append(name)
        items = list(texts.items()); rnd.shuffle(items)
        labels = 'ABCD'
        mapping[res['id']] = {}
        parts = [f"# {res['id']}\n\n## SUMMARIES UNDER REVIEW (independent; judge each on its own)\n"]
        for i, (t, names) in enumerate(items):
            mapping[res['id']][labels[i]] = names
            parts.append(f"\n### Summary {labels[i]}\n{t if t else '(empty)'}\n")
        inst = row['instance']['fields']
        parts.append("\n## COMMENTARY TEXT THE SUMMARIES WERE BUILT FROM (segment %d)\n" % row['segIdx'])
        for c in inst['comments']:
            parts.append(f"\n### {c['work']} ({c['sourceRef']})\nHEBREW:\n{c['textHe'][:CAP_HE]}\nENGLISH:\n{c['textEn'][:CAP_EN]}\n")
        parts.append("\n## THE DAF'S OWN GEMARA/MISHNAH TEXT\n")
        for i, h in enumerate(row['gemaraHe']): parts.append(f"[{i}] {h}\n")
        parts.append("\nENGLISH:\n")
        for i, e in enumerate(row['gemaraEn']): parts.append(f"[{i}] {e}\n")
        open(os.path.join(out, res['id'] + '.md'), 'w').write(''.join(parts))
json.dump(mapping, open(mapping_path, 'w'), indent=1)
print(len(mapping), 'files')
