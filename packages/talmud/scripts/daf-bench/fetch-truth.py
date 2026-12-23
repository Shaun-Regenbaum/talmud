import json, os, re, subprocess, sys, time, concurrent.futures as cf
base='/private/tmp/claude-501/s/148368194613/scratchpad/bench/'
pages=json.load(open(base+'pages.json')); ids=json.load(open(base+'hb-ids.json'))
os.makedirs(base+'tlm',exist_ok=True); os.makedirs(base+'scan',exist_ok=True)
UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
def curl(url, out=None):
    cmd=['curl','-s','-m','40','-A',UA,url]+(['-o',out] if out else [])
    r=subprocess.run(cmd,capture_output=True)
    return r.stdout.decode('utf-8','ignore') if not out else None
def one(p):
    slug=f"{p['tractate'].replace(' ','_')}-{p['page']}"
    res={'slug':slug}
    tf=base+f'tlm/{slug}.json'
    if not os.path.exists(tf):
        body=curl(f"https://torahlm.org/json/daf/{p['tractate'].lower().replace(' ','_')}/{p['page']}")
        open(tf,'w').write(body or '')
    try: res['tlm']=bool(json.load(open(tf)).get('data'))
    except Exception: res['tlm']=False
    png=base+f'scan/{slug}.png'
    if not os.path.exists(png):
        m=ids.get(p['tractate'])
        daf=p['page'][:-1] if p['page'].endswith('a') else p['page']
        html=curl(f"https://hebrewbooks.org/shas.aspx?mesechta={m}&daf={daf}&format=pdf") if m else ''
        u=re.search(r'(https://[^"\']+/pagefeed/[^"\'#]+\.pdf)', html or '')
        if u:
            pdf=base+f'scan/{slug}.pdf'; curl(u.group(1), pdf)
            subprocess.run(['pdftoppm','-r','110','-png','-singlefile',pdf,base+f'scan/{slug}'],capture_output=True)
            os.remove(pdf)
        time.sleep(20.0)
    res['scan']=os.path.exists(png)
    return res
with cf.ThreadPoolExecutor(1) as ex: out=list(ex.map(one,pages))
print('TorahLM pages', sum(r['tlm'] for r in out), 'of', len(out), '| scans', sum(r['scan'] for r in out))
print('missing TorahLM:', [r['slug'] for r in out if not r['tlm']][:10]); print('missing scans:', [r['slug'] for r in out if not r['scan']][:10])
