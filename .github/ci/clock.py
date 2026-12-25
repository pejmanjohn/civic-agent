"""Start what the clock should have started. GitHub's own clock comes late or not at all, and on the first evening it never came. So when the writer leaves after
it had something to do, this starts "Today", the switch when it is on, and the weekly look at every record when the last one is more than a week old."""
import sys
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import ledger
from report import api

WEEK = timedelta(days=8)           # One day more than the clock's, so this only steps in when that one didn't come.


def due(newest, at):
    """The workflows to start now. `newest` gives the last run of one, or None."""
    yield "today.yml"
    if ledger.switch(ledger.newest(at))["auto"] and (newest("auto.yml") or {"status": "completed"})["status"] == "completed":
        yield "auto.yml"
    last = newest("weekly.yml")
    if not last or ledger.when(last["created_at"]) < at - WEEK:
        yield "weekly.yml"


def main():
    newest = lambda name: next(iter(api(f"actions/workflows/{name}/runs?per_page=1")["workflow_runs"]), None)
    for name in list(due(newest, ledger.now())):
        api(f"actions/workflows/{name}/dispatches", "POST", {"ref": "main"})
        print("Started", name)


if __name__ == "__main__":
    main()
