"""Keep one job's spending separate from the balance shared by other jobs."""


def install(runner):
    def budget_used(_account_balance):
        # Reservations and completed attempts belong to this run. A shared
        # balance drop cannot identify which job consumed those credits.
        return runner.spent() - runner.HISTORICAL_BOOKING

    def monitor_balance():
        while not runner.WATCH_DONE.wait(60):
            try:
                state = runner.account()
                runner.save(runner.ROOT / 'account-monitor.json', state)
                used = budget_used(state['balance'])
                with runner.LOCK:
                    active_reserve = len(runner.ACTIVE_DIRS) * runner.RESERVATION
                if used > runner.BUDGET:
                    runner.STOP.set()
                    runner.ABORT.set()
                    runner.log('BUDGET STOP: this run exceeded its booked spending limit')
                elif state['balance'] < max(runner.RESERVATION, active_reserve):
                    runner.STOP.set()
                    runner.ABORT.set()
                    runner.log('ACCOUNT STOP: available credits cannot cover active reservations')
            except Exception as exc:
                runner.STOP.set()
                runner.log(f'ACCOUNT STOP: cannot confirm usage: {type(exc).__name__}')

    runner.budget_used = budget_used
    runner.monitor_balance = monitor_balance
