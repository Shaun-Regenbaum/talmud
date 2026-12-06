"""Build a personal, source-linked review page from validated saved results."""
import argparse
import html
import json
import re
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument('--evidence', type=Path, required=True)
p.add_argument('--run', type=Path, required=True)
p.add_argument('--styles', type=Path, required=True)
p.add_argument('--out', type=Path, required=True)
a = p.parse_args()
data = json.loads(a.evidence.read_text())
assert data['complete'] and data['graphReady'] is False
names = ['Huna','Kahana','Yochanan','Eleazar','Yosei','Yehuda','Shimon','Hanina','Yirmeyah']
coverage = []
for i, name in enumerate(names):
    job = f'name-{i:02d}'
    pack = json.loads((a.run/'inputs'/job/'PACK.md').read_text())
    coverage.append(dict(id=job,name=name,selected=len(pack['passages']),available=pack['totalFirstNamePassages']))
manifest = json.loads((a.run/'manifest.json').read_text())
result = json.loads((a.run/'result.json').read_text())
view = dict(evidence=data,coverage=coverage,batchCredits=manifest['prior_stage_estimated_credits']+result['known_usage_credit_estimate_upper'],creditCap=manifest['approved_total_credits'])
a.out.parent.mkdir(parents=True,exist_ok=True)
(a.out.parent/'report-data.json').write_text(json.dumps(view,ensure_ascii=False,indent=2)+'\n')
css = a.styles.read_text()
dark = re.search(r'\[data-theme="dark"\]\{[^}]+\}',css).group(0)
css += '@media(prefers-color-scheme:dark){'+dark.replace('[data-theme="dark"]',':root:not([data-theme="light"])')+'}'
page = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sage identity review</title><style>CSS
body{font-size:14px}main{max-width:1000px;margin:auto;padding:32px 24px}h1{font:600 32px var(--font-display);margin:12px 0}h2{font:600 22px var(--font-display);margin:28px 0 12px}h3{font-weight:600;font-size:16px}p{margin:8px 0 16px;max-width:78ch}a{color:var(--green)}.panel{padding:18px;margin:12px 0;background:var(--paper-card);border:1px solid var(--rule);border-radius:var(--radius)}.family{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.person{padding:12px;border:1px solid var(--rule-strong);border-radius:var(--radius);background:var(--paper-card)}.relation{color:var(--ink-mid)}.number{font-family:var(--font-mono);font-variant-numeric:tabular-nums}.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--rule);vertical-align:top}th{font:500 11px var(--font-mono);background:var(--paper-tint)}.bar{height:10px;background:var(--paper-tint);min-width:140px}.bar span{display:block;height:100%;background:var(--green)}select{padding:8px;border:1px solid var(--rule-strong);border-radius:var(--radius);background:var(--paper-card);color:var(--ink);font:inherit}details{border-bottom:1px solid var(--rule);padding:12px 0}summary{cursor:pointer;font-weight:600}blockquote{direction:rtl;text-align:right;font-size:18px;border-inline-start:2px solid var(--green);padding:12px;background:var(--paper-tint);margin:12px 0}header{display:flex;justify-content:space-between;align-items:center}.muted{color:var(--ink-mid)}.pill{font:12px var(--font-mono);color:var(--green)}@media(max-width:600px){main{padding:20px 16px}h1{font-size:27px}.family{flex-direction:column;align-items:stretch}td,th{padding:8px}.name-coverage{min-width:540px}}
</style><main><header><span class="eyebrow">Personal research · 7 October 2026</span><button class="btn sm" id="theme">Change theme</button></header>
<h1>The same name can mean different people</h1><p>We are checking who each passage means before adding connections to the graph.</p>
<div class="panel"><h3>One family connection we should keep</h3><div class="family"><div class="person">Rav Pappa</div><div class="relation">father of →</div><div class="person">His unnamed daughter</div><div class="relation">wife of →</div><div class="person">Huna, son of Rav Naḥman</div></div><p><strong>So Rav Pappa is Huna’s father-in-law.</strong> We keep both steps and the source words.</p><blockquote>קם נשקיה ברישיה ויהיב ליה ברתיה</blockquote><a href="https://www.sefaria.org/Horayot.12b.13">Horayot 12b:13</a><p class="muted">This records the connection between the people in this passage. Choosing their historical person records is a separate step.</p></div>
<h2>What this round checked</h2><p><strong id="totals"></strong> Each name comparison read 80 selected passages. Some passages appear in more than one comparison. This is a first pass, not every occurrence in the texts.</p><div class="scroll"><table class="dense name-coverage"><thead><tr><th>Name</th><th>Selected / found</th><th>Share selected</th></tr></thead><tbody id="coverage"></tbody></table></div>
<p><span class="number" id="credits"></span> estimated batch credits used out of the approved <span class="number">1,500</span>. This includes the earlier sample. Chat and review-session usage is not measured here.</p>
<h2>Known people were sometimes missed by the name search</h2><p>Short names and spelling changes hid existing records. The corrections below prevent those search misses from being mistaken for newly discovered people.</p><div id="corrections"></div>
<h2>Inspect the people and their source passages</h2><p>These are proposed identities. Two groups may describe the same person. A group count is not a count of historical people. Dates and generations are not confirmed by this review.</p><label for="name">Choose a name </label><select id="name"></select><div id="groups"></div>
<h2>What is ready and what comes next</h2><p>The reader fix passed desktop and phone checks on staging. It keeps the saved person ID when a name is clicked. The new identity results have not been imported into the live graph.</p><ol><li>Resolve the remaining duplicate records and uncertain names.</li><li>Attach accepted identities to the exact words on each page.</li><li>Build the reader links, family connections and graph from those same accepted records.</li></ol><p><a href="https://github.com/Shaun-Regenbaum/talmud/pull/727">Reader fix</a> · <a href="https://github.com/Shaun-Regenbaum/talmud/actions/runs/37593038143">Production approval</a> · <a href="report-data.json">Saved evidence behind this page</a></p><p class="muted">Review checked selected strong claims and candidate matches against the saved text. It did not independently verify every assignment. Original readings and corrections are preserved separately. This personal report is not published to company research.</p>
</main><script>const D=DATA;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
document.querySelector('#credits').textContent=Math.round(D.batchCredits);
const E=D.evidence;const passages=Object.fromEntries(E.passages.map(p=>[p.id,p]));const corrections=E.reviewOverlays.registryCorrections;
document.querySelector('#totals').textContent=`Nine names, ${E.passages.length} different passages, ${E.localPersonAssignments.length} local person assignments.`;
document.querySelector('#coverage').innerHTML=D.coverage.map(r=>`<tr><td>${esc(r.name)}</td><td class="number">${r.selected} / ${r.available.toLocaleString()}</td><td><div class="bar"><span style="width:${100*r.selected/r.available}%"></span></div></td></tr>`).join('');
const quote=e=>`<p>${esc(passages[e.passageId]?.ref??e.passageId)} · ${esc(e.location==='passage'?'passage':e.location==='before'?'preceding text':'following text')}</p><blockquote>${esc(e.quote)}</blockquote>`;
document.querySelector('#corrections').innerHTML=corrections.map(c=>{const g=E.proposedGroups.find(g=>g.id===c.dossierId+'/'+c.groupId);return `<details name="review"><summary>${esc(g.label)}</summary><p>${esc(c.reason)}</p><p class="muted">${esc(c.registrySlug?'Existing record: '+c.registrySlug:'Choice still open: '+c.registryCandidates.join(' / '))}</p>${c.evidence.map(quote).join('')}</details>`}).join('');
const select=document.querySelector('#name');select.innerHTML=D.coverage.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join('');
function show(){document.querySelector('#groups').innerHTML=E.proposedGroups.filter(g=>g.dossierId===select.value).map(g=>{const c=corrections.find(c=>c.dossierId+'/'+c.groupId===g.id);const slug=c?c.registrySlug:g.registrySlug;return `<details name="person"><summary>${esc(g.label)}</summary><p class="muted">${esc(slug?'Proposed record: '+slug:'No single record chosen')}</p><p>${esc(c?.reason??g.reason)}</p>${g.evidence.map(quote).join('')}</details>`}).join('')};select.onchange=show;show();
document.querySelector('#theme').onclick=()=>{const r=document.documentElement;r.dataset.theme=(r.dataset.theme??(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'))==='dark'?'light':'dark'};
</script></html>'''
page=page.replace('CSS',css,1).replace('const D=DATA;', 'const D='+json.dumps(view,ensure_ascii=False).replace('<','\\u003c')+';',1)
a.out.write_text(page)
print(a.out)
