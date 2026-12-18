"""Write one markdown file per sampled row for blind judging.
usage: python3 -I make-judge-files.py pool.json outdir N seed"""
import json, random, sys, os, collections
pool, out, n, seed = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
rows = json.load(open(pool))
rnd = random.Random(seed)
by = collections.defaultdict(list)
for r in rows: by[(r['tractate'], r['page'])].append(r)
sample = []
daf = list(by); rnd.shuffle(daf)
# round-robin: up to 3 per daf, so every daf appears
while len(sample) < n and any(by[d] for d in daf):
    for d in daf:
        if by[d] and len(sample) < n:
            sample.append(by[d].pop(rnd.randrange(len(by[d]))))
os.makedirs(out, exist_ok=True)
CAP_HE, CAP_EN = 12000, 16000
for r in sample:
    inst = r['instance']['fields']
    parts = [f"# {r['id']}\n", "## SUMMARY UNDER REVIEW\n", r['summary'], "\n\n## COMMENTARY TEXT THE SUMMARY WAS BUILT FROM (segment %d)\n" % r['segIdx']]
    for c in inst['comments']:
        parts.append(f"\n### {c['work']} ({c['sourceRef']})\nHEBREW:\n{c['textHe'][:CAP_HE]}\nENGLISH:\n{c['textEn'][:CAP_EN]}\n")
    parts.append("\n## THE DAF'S OWN GEMARA/MISHNAH TEXT (the model also saw this)\n")
    for i,(h) in enumerate(r['gemaraHe']): parts.append(f"[{i}] {h}\n")
    parts.append("\nENGLISH:\n")
    for i,(e) in enumerate(r['gemaraEn']): parts.append(f"[{i}] {e}\n")
    open(os.path.join(out, r['id'].replace('/','_') + '.md'), 'w').write(''.join(parts))
json.dump([r['id'] for r in sample], open(os.path.join(out,'_index.json'),'w'))
print(len(sample), 'files;', len(set((r['tractate'],r['page']) for r in sample)), 'dapim')
