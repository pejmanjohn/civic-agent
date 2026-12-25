"""Who read what, what the owner said, and what went in by itself. Lines in the branch `ledger`, which are never changed once written.

reads/<source>.jsonl   every read of a record, in full. The build uses these
draws/<day>.jsonl      what was handed out that day, and what was answered that day in short
orders.jsonl           the owner's `hold`, `release`, `auto on` and `auto off`, and when the machine turned itself off
auto.jsonl             what went in by itself
on.jsonl               each time the site was published
months.jsonl           the months for which everybody was told what their records answered"""
import json
import os
import sys
import tempfile
import traceback
from datetime import datetime, timedelta, timezone
from pathlib import Path

import branch

NAME = "ledger"
LOUD = 16                  # The hour of the day, by the clock in Greenwich, when a problem may send a mail.
WINDOW = 31                # Days. Nobody's turn depends on anything older.
BOOKS = ("orders", "auto", "on", "months")


def now():
    return datetime.now(timezone.utc).replace(microsecond=0)


def by_the_owner():
    """Did a person press "Run workflow"? clock.py presses it too, in the name of GitHub's robot."""
    return os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch" and os.environ.get("GITHUB_ACTOR") != "github-actions[bot]"


def calmly(work):
    """Run something that comes back by the clock. GitHub mails the owner about each run by the clock that fails, and one that comes every ten minutes would send
    144 a day about one problem. So a problem is written into the run each time, and fails it, with its mail, once a day."""
    try:
        work()
    except Exception as error:
        traceback.print_exc()
        print(f"::warning::{type(error).__name__}. This run did nothing. The next one tries again.")
        if by_the_owner() or now().hour == LOUD and (now().minute < 13 or Path(sys.argv[0]).name != "keep.py"):
            raise


def stamp(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def when(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def _lines(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line] if path.is_file() else []


def load(folder, at=None, days=WINDOW):
    """The book of the last days. `draws` are what was handed out, `done` what was answered."""
    folder, first = Path(folder), ((at or now()) - timedelta(days=days)).date().isoformat()
    wanted = [n for n in branch.listed(folder) if n.startswith("draws/") and n[6:16] >= first] + [f"{b}.jsonl" for b in BOOKS]
    branch.files(folder, wanted)
    lines = [line for path in sorted((folder / "draws").glob("*.jsonl")) for line in _lines(path)]
    return {"draws": [l for l in lines if "done" not in l], "done": [l for l in lines if "done" in l], **{b: _lines(folder / f"{b}.jsonl") for b in BOOKS}}


def newest(at=None, days=WINDOW):
    with tempfile.TemporaryDirectory() as folder:
        return load(branch.fetch(NAME, folder), at, days)


def write(folder, file, *lines):
    branch.files(folder, [file])
    path = Path(folder) / file
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as out:
        out.writelines(json.dumps(line, ensure_ascii=False, separators=(",", ":")) + "\n" for line in lines)


def file_of(source):
    return f"reads/{source.replace('/', '__')}.jsonl"


def reads_of(folder, source):
    """Every read of one record, in full."""
    branch.files(folder, [file_of(source)])
    return _lines(Path(folder) / file_of(source))


def held(book):
    """The records the owner is holding back now. The last word on each one counts."""
    last = {o["source"]: o["held"] for o in book["orders"] if "source" in o}
    return sorted(source for source, down in last.items() if down)


def hidden(book):
    """The single lines the owner took off the site, such as {"wi/milwaukee/laws": ["item-500394"]}. The last word on each one counts."""
    last, found = {(o["line_of"], o["line"]): o["hidden"] for o in book["orders"] if "line_of" in o}, {}
    for name, line in sorted(n for n, away in last.items() if away):
        found.setdefault(name, []).append(line)
    return found


def switch(book):
    """The newest word on whether records go in by themselves: {"auto": "" or the letters of the lists, "at", "by", "why"}. Off until the owner says otherwise."""
    return next((o for o in reversed(book["orders"]) if "auto" in o), {"auto": "", "at": "", "by": "", "why": ""})


def recent(lines, key, days, at):
    return [line for line in lines if when(line[key]) > at - timedelta(days=days)]
