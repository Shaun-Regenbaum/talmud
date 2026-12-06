"""Run source-bound classification with the existing account and spending ledger."""
import concurrent.futures as cf
import fcntl
import json
from pathlib import Path
import signal
import sys
import threading
import time

import runtime as r
from classify import check
from export import export
from accounting import install

r.ROOT = Path(__file__).resolve().parent
r.check = check
r.blocks = lambda path: {p['id']: p for p in r.read(path)['passages']}
r.PROMPT = 'Read GUIDE.md, then PACK.md. Classify every supplied claim. Write the complete compact JSON to answer.json. Do not regenerate the readings. No other work is needed.'
r.BUDGET = r.read(r.ROOT/"budget.json")["totalCreditCeiling"] if (r.ROOT/"budget.json").exists() else 500
r.RESERVATION = 50
install(r)

def status(manifest):
    good = [j for j in manifest['jobs'] if r.valid_previous(j)]
    return {'total_jobs':len(manifest['jobs']), 'valid_jobs':len(good),
            'valid_passages':sum(j['passages'] for j in good),
            'valid_claims':sum(j['claims'] for j in good),
            'total_passages':manifest['total_passages'],
            'withheld_passages':len(manifest['withheld']),
            'budget_basis':'This run only: completed attempt estimates plus active reservations.',
            'credit_ceiling':r.BUDGET, **r.usage_summary()}

def main():
    manifest = r.read(r.ROOT/'manifest.json')
    if r.digest(Path(r.__file__)) != r.read(r.ROOT/'runtime-receipt.json')['sha256']:
        raise RuntimeError('Run support code differs from its reviewed version')
    if r.digest(r.ROOT/'classify.py') != manifest['classifier_sha256']:
        raise RuntimeError('Classification checker changed; use a new run version.')
    if len(sys.argv)>1 and sys.argv[1]=='status':
        lease = (r.ROOT/'runner.lock').open('a')
        try:
            fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            progress = r.ROOT/'progress.json'
            value = r.read(progress) if progress.exists() else {'progress_available':False}
            value['running'] = True
            value['note'] = 'Last completed-job checkpoint; active attempts retain their spending reservations.'
        else:
            value = dict(status(manifest),running=False)
        finally:
            lease.close()
        print(json.dumps(value,indent=2))
        return
    lease = (r.ROOT/'runner.lock').open('w')
    fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
    for sig in [signal.SIGTERM,signal.SIGINT]:
        signal.signal(sig,r.shutdown)
    if (r.ROOT/'stop').exists():
        raise RuntimeError('Stop file present')
    r.recover_attempts(manifest)
    if '--first-wave' not in sys.argv:
        review = r.read(r.ROOT/'first-wave-review.json')
        first = manifest['jobs'][:4]
        if review.get('decision') != 'continue' or set(review.get('jobs', [])) != {j['id'] for j in first}:
            raise RuntimeError('First-wave content check is missing')
        for job in first:
            answer = r.ROOT/'back'/job['id']/'answer.json'
            if not r.valid_previous(job) or review['answer_hashes'].get(job['id']) != r.digest(answer):
                raise RuntimeError('First-wave answers changed after review')
    baseline_path = r.ROOT/'account-baseline.json'
    initial = r.account()
    if not baseline_path.exists():
        r.save(baseline_path,initial)
    r.BASELINE = r.read(baseline_path)['balance']
    r.save(r.ROOT/'account-start-latest.json',initial)
    pending = [j for j in manifest['jobs'] if not r.valid_previous(j)]
    if '--first-wave' in sys.argv:
        pending = pending[:4]
    r.log(f'START classification jobs={len(pending)} cap={r.BUDGET} concurrency=4')
    watcher = threading.Thread(target=r.monitor_balance,daemon=True)
    watcher.start()
    results = []
    try:
        with cf.ThreadPoolExecutor(max_workers=4) as pool:
            offset = 0
            while offset < len(pending):
                if r.STOP.is_set() or (r.ROOT/'stop').exists():
                    break
                state = r.account()
                r.save(r.ROOT/'account-latest.json',state)
                used = r.budget_used(state['balance'])
                slots = min(4, int(max(0, r.BUDGET-used)//r.RESERVATION), int(state['balance']//r.RESERVATION))
                wave = pending[offset:offset+slots]
                reserve = r.RESERVATION*len(wave)
                if not wave or used+reserve > r.BUDGET or state['balance']<reserve:
                    r.log(f'BUDGET STOP used={used:.3f} reserve={reserve} cap={r.BUDGET}')
                    r.STOP.set()
                    break
                offset += len(wave)
                futures = {pool.submit(r.run_job,j):j for j in wave}
                for future in cf.as_completed(futures):
                    try:
                        results.append(future.result())
                    except Exception as exc:
                        results.append((futures[future]['id'],'error'))
                        r.log(f'JOB ERROR {futures[future]["id"]}: {type(exc).__name__}: {exc}')
                        r.STOP.set()
                    r.save(r.ROOT/'progress.json',dict(status(manifest),updated_at=time.time()))
                export(r.ROOT, r.ROOT/'export')
                if any(s not in ['done','skip','failed'] for _,s in results):
                    r.STOP.set()
                if sum(s=='failed' for _,s in results)>=5:
                    r.log('QUALITY STOP: five packs failed both attempts')
                    r.STOP.set()
    finally:
        r.WATCH_DONE.set()
        watcher.join(timeout=2)
        try:
            end = r.account()
            r.save(r.ROOT/'account-end.json',end)
        except Exception as exc:
            r.save(r.ROOT/'account-end-error.json',{'error':str(exc)})
        summary=status(manifest)
        summary.update(results=results,complete=summary['valid_jobs']==len(manifest['jobs']))
        r.save(r.ROOT/'result.json',summary)
        r.log(f'END complete={summary["complete"]} valid_jobs={summary["valid_jobs"]}')

if __name__=='__main__':
    try:
        main()
    finally:
        r.shutdown()
