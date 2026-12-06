"""Run a bounded identity sample using saved attempts and a run-specific ledger."""
import concurrent.futures as cf
import fcntl
from pathlib import Path
import signal
import sys
import threading
import time
import runtime as r
from accounting import install
from check import check

r.ROOT=Path(__file__).resolve().parent
r.check=check
r.PROMPT='Read GUIDE.md and PACK.md. Write the complete answer.json. Do no other work.'
r.RESERVATION=50
install(r)


def summary(manifest):
    good=[j for j in manifest['jobs'] if r.valid_previous(j)]
    return dict(valid_jobs=len(good),total_jobs=len(manifest['jobs']),
                valid_passages=sum(j['passages'] for j in good),complete=len(good)==len(manifest['jobs']),
                pilot_credit_ceiling=r.BUDGET,approved_total_credits=1500,**r.usage_summary())


def main():
    manifest=r.read(r.ROOT/'manifest.json');r.BUDGET=manifest['pilot_credit_ceiling']
    assert r.BUDGET<=manifest['approved_total_credits']==1500
    assert r.digest(r.ROOT/'check.py')==manifest['checker_sha256']
    assert r.digest(Path(r.__file__))==r.read(r.ROOT/'runtime-receipt.json')['sha256']
    lease=(r.ROOT/'runner.lock').open('a');fcntl.flock(lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
    for sig in (signal.SIGINT,signal.SIGTERM):signal.signal(sig,r.shutdown)
    assert not (r.ROOT/'stop').exists()
    r.recover_attempts(manifest)
    all_jobs=manifest['jobs'];jobs=all_jobs[:4] if '--first-wave' in sys.argv else all_jobs
    if '--first-wave' not in sys.argv:
        review=r.read(r.ROOT/'first-wave-review.json')
        assert review['decision']=='continue'
        for job in all_jobs[:4]:
            assert r.valid_previous(job)
            assert review['answer_hashes'][job['id']]==r.digest(r.ROOT/'back'/job['id']/'answer.json')
    initial=r.account();r.save(r.ROOT/'account-start.json',initial)
    jobs=[j for j in jobs if not r.valid_previous(j)]
    r.log(f'START identity sample jobs={len(jobs)} cap={r.BUDGET} concurrency=4')
    watcher=threading.Thread(target=r.monitor_balance,daemon=True);watcher.start()
    failures=0
    try:
        with cf.ThreadPoolExecutor(max_workers=4) as pool:
            offset=0
            while offset<len(jobs) and not r.STOP.is_set():
                state=r.account();used=r.budget_used(state['balance'])
                slots=min(4,int(max(0,r.BUDGET-used)//r.RESERVATION),int(state['balance']//r.RESERVATION))
                if not slots:r.log('BUDGET STOP: no remaining reservation');break
                wave=jobs[offset:offset+slots];offset+=len(wave)
                futures={pool.submit(r.run_job,j):j for j in wave}
                for future in cf.as_completed(futures):
                    try:
                        _,status=future.result()
                        failures+=status=='failed'
                        if status not in ('done','skip','failed'):r.STOP.set()
                    except Exception as exc:
                        r.log(f'JOB ERROR {type(exc).__name__}: {exc}');r.STOP.set()
                    r.save(r.ROOT/'progress.json',dict(summary(manifest),updated_at=time.time()))
                if failures>=3:r.log('QUALITY STOP: three failed packs');r.STOP.set()
    finally:
        r.WATCH_DONE.set();watcher.join(timeout=2)
        r.save(r.ROOT/'result.json',summary(manifest));r.log('END identity sample')


if __name__=='__main__':
    try:main()
    finally:r.shutdown()
