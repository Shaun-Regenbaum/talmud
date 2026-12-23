"""Scores a layout variant's line breaks against TorahLM's printed lines."""
import json, re, sys, difflib, unicodedata, collections, statistics
base='/private/tmp/claude-501/s/148368194613/scratchpad/bench/'
variant=sys.argv[1]
def norm(text):
    t=unicodedata.normalize('NFD', text or '')
    t=''.join(ch for ch in t if not unicodedata.combining(ch)).replace('״','"').replace('׳',"'")
    t=re.sub(r'[^\u05d0-\u05ea\s"\']',' ',t)
    return [w for w in t.split() if re.search(r'[\u05d0-\u05ea]',w)]
def truth_blocks(slug):
    d=json.load(open(base+f'tlm/{slug}.json'))['data']
    out=[]
    for b in d['blocks']:
        words=[]; lines=0
        for s in b['sections']:
            for l in s['lines']:
                ws=norm(l.get('text'))
                if not ws: continue
                words += [(w, lines) for w in ws]; lines += 1
        out.append({'words':words,'lines':lines})
    return out
def score(ours_lines, truth):
    ow=[]; 
    for li,l in enumerate(ours_lines):
        for w in norm(' '.join(l['words'])): ow.append((w,li))
    if not ow or not truth['words']: return None
    a=[w for w,_ in ow]; b=[w for w,_ in truth['words']]
    sm=difflib.SequenceMatcher(None,a,b,autojunk=False)
    m=[None]*len(a)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size): m[blk.a+k]=blk.b+k
    # fill gaps by interpolation between matched neighbours
    known=[i for i,x in enumerate(m) if x is not None]
    if not known: return None
    for i in range(len(m)):
        if m[i] is None:
            lo=max([k for k in known if k<i],default=None); hi=min([k for k in known if k>i],default=None)
            if lo is None: m[i]=m[hi]
            elif hi is None: m[i]=m[lo]
            else: m[i]=round(m[lo]+(m[hi]-m[lo])*(i-lo)/(hi-lo))
    tl=[truth['words'][j][1] for j in m]; ol=[l for _,l in ow]
    tb={i for i in range(1,len(a)) if tl[i]!=tl[i-1]}; ob={i for i in range(1,len(a)) if ol[i]!=ol[i-1]}
    hit=len(tb&ob); prec=hit/len(ob) if ob else 1; rec=hit/len(tb) if tb else 1
    f1=0 if prec+rec==0 else 2*prec*rec/(prec+rec)
    off=tl[0]-ol[0]
    same=sum(1 for i in range(len(a)) if tl[i]-off==ol[i])/len(a)
    matched=sum(1 for x in m if x is not None)
    return {'f1':f1,'sameLine':same,'oursLines':len(set(ol)),'truthLines':len(set(tl)),'words':len(a),'match':sum(bl.size for bl in sm.get_matching_blocks())/len(a)}
rows=[json.loads(l) for l in open(base+f'{variant}/lines.ndjson')]
results=[]
for r in rows:
    slug=f"{r['tractate'].replace(' ','_')}-{r['page']}"
    try: tb=truth_blocks(slug)
    except Exception: continue
    page={'slug':slug,'why':r['why'],'cols':{}}
    used=set()
    for col in ('main','inner','outer'):
        ours=r.get(col) or []
        if not ours: continue
        # pick the printed block that shares the most words with this column
        ow=set(w for l in ours for w in norm(' '.join(l['words'])))
        best=max(((len(ow & set(w for w,_ in t['words'])), i) for i,t in enumerate(tb) if i not in used), default=(0,None))
        if best[1] is None or best[0]==0: continue
        used.add(best[1])
        s=score(ours, tb[best[1]])
        if s: page['cols'][col]=s
    results.append(page)
json.dump(results, open(base+f'{variant}/scores.json','w'))
def agg(sel):
    vals=collections.defaultdict(list)
    for p in sel:
        for c,s in p['cols'].items():
            if s['match']<0.8: continue  # text too different to judge line breaks
            vals[c].append(s)
    out={}
    for c in ('main','inner','outer'):
        v=vals.get(c,[])
        if v: out[c]=(round(100*statistics.mean(x['f1'] for x in v)), round(100*statistics.mean(x['sameLine'] for x in v)), round(statistics.mean(abs(x['oursLines']-x['truthLines']) for x in v),1), len(v))
    return out
print(f'variant {variant}: line breaks matching %, words on the right line %, mean |line count error|, columns')
print('ALL', agg(results))
for why in sorted({p['why'] for p in results}):
    print(f'  {why:45}', agg([p for p in results if p['why']==why]))
