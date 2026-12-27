"""Around a publish. `out` takes the records the owner is holding back out of
this copy before anything is built. `lines` takes the words out of single lines the owner hides, in every table that is here then. `still` asks, just before it goes live, whether
anything was taken away since. Something new in main is no reason to stop, because on a busy day there always is."""
import csv
import io
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import ledger
from engine import council, source

SEEN = Path("build/held.json")
LIVE = Path("build/live.json")         # What CIVIC_LIVE_JSON points to.
NOT_SHOWN = "A line that isn't shown"
LEDGER = Path("ledger")


def by_a_program(folder):
    """A council's folder is filled from its meeting system every day, so main's copy is an old one."""
    try:
        return bool(json.loads((folder / "source.json").read_text(encoding="utf-8")).get("adapter"))
    except (OSError, ValueError, AttributeError):
        return False


def out():
    shutil.rmtree(LEDGER, ignore_errors=True)
    LEDGER.mkdir()
    branch.fetch(ledger.NAME, LEDGER)
    book = ledger.load(LEDGER)
    names = ledger.held(book)
    for name in names:
        folder = source.PLACES / name
        if source.SOURCE_NAME.fullmatch(folder.name) and (folder / "source.json").is_file() and folder.resolve().is_relative_to(source.PLACES):
            shutil.rmtree(folder)
            print("Held back:", name)
    SEEN.parent.mkdir(exist_ok=True)
    LIVE.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory() as copy:              # What the weekly job and the pull requests say about the list of files that nobody has added.
        branch.files(branch.fetch("live", copy), ["live.json"])
        LIVE.write_bytes(now.read_bytes() if (now := Path(copy) / "live.json").is_file() else b"{}")
    SEEN.write_text(json.dumps({"held": names, "hidden": ledger.hidden(book)}))


def lines():
    """The line stays, so nothing that counts them or points to it breaks. Its words don't."""
    for name, ids in json.loads(SEEN.read_text())["hidden"].items():
        table = source.PLACES / name / "entries.csv"
        if not table.is_file() or not table.resolve().is_relative_to(source.PLACES):
            continue
        rows = source.parse_entries(table.read_bytes(), name)              # Read the way the build reads it, so both see the same lines.
        ids = council.goes_with(rows, ids) if by_a_program(table.parent) else set(ids)
        gone = {"title": NOT_SHOWN, "text": "", **({} if by_a_program(table.parent) else {"where": NOT_SHOWN})}              # Somebody's own "where" can quote the page.
        out = io.StringIO()
        kept = csv.DictWriter(out, source.ENTRY_FIELDS, lineterminator="\n")
        kept.writeheader()
        kept.writerows({**row, **gone} if row["id"] in ids else row for row in rows)
        table.write_text(out.getvalue(), encoding="utf-8")
        print(f"Hidden in {name}:", ", ".join(row["id"] for row in rows if row["id"] in ids) or "nothing, because it isn't there")


def still():
    """True when nothing in this build has been held back, hidden or deleted since it began."""
    seen, book = json.loads(SEEN.read_text()), ledger.newest()
    if set(ledger.held(book)) - set(seen["held"]) or any(set(ids) - set(seen["hidden"].get(name, [])) for name, ids in ledger.hidden(book).items()):
        return False
    branch.git(".", "fetch", "-q", "--depth=1", "--no-tags", branch.remote(), "refs/heads/main")
    return not branch.git(".", "diff", "--name-only", "--diff-filter=D", "HEAD", "FETCH_HEAD", "--", "places").stdout


if __name__ == "__main__":
    if sys.argv[1] == "out":
        out()
    elif sys.argv[1] == "lines":
        lines()
    elif still():
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            print("current=yes", file=output)
    else:
        print("Something was taken away since this was built. The publish that is waiting leaves it out.")
