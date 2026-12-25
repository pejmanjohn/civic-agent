"""Start what the clock should have started. GitHub's own clock comes late or not at all, and on the first evening it never came. So when the writer leaves after
it had something to do, this starts "Today", the switch when it is on, the daily run for councils, the look at websites that people sent, and the weekly look at every record when the last one is more than a week old."""
import sys
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import ledger
import sites
from report import api
from today import WEEKLY, our_runs

DAILY = ".github/workflows/councils.yml"
DAY = timedelta(hours=25)
WEEK = timedelta(days=8)           # One day more than the clock's, so this only steps in when that one didn't come.


def due(at):
    """The workflows to start now."""
    yield "today.yml"
    if ledger.switch(ledger.newest(at))["auto"] and all(r["status"] == "completed" for r in our_runs(".github/workflows/auto.yml")):
        yield "auto.yml"
    if Path(DAILY).is_file() and not any(ledger.when(r["created_at"]) > at - DAY for r in our_runs(DAILY)):
        yield "councils.yml"
    # Somebody's town may wait for its own website. The clock never came for this one either, and it ends in seconds when there is nothing to open.
    if Path(sites.FLOW).is_file() and not any(ledger.when(r["created_at"]) > at - timedelta(minutes=10) for r in our_runs(sites.FLOW)):
        yield "addresses.yml"
    # One that failed is tried again the next day.
    if not any(ledger.when(r["created_at"]) > at - (WEEK if r["conclusion"] == "success" else timedelta(days=1)) for r in our_runs(WEEKLY)):
        yield "weekly.yml"


def main():
    for name in list(due(ledger.now())):
        api(f"actions/workflows/{name}/dispatches", "POST", {"ref": "main"})
        print("Started", name)


if __name__ == "__main__":
    main()
