"""Around a publish. `out` puts the ledger beside the code, so the pages can say who read a record again, and takes the records the owner is holding back out of
this copy before anything is built. `still` asks, just before it goes live, whether
anything was taken away since. Something new in main is no reason to stop, because on a busy day there always is."""
import json
import os
import shutil
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import ledger
from engine import source

SEEN = Path("build/held.json")
LEDGER = Path("ledger")             # What CIVIC_LEDGER points to. Empty until the first record was read.


def out():
    shutil.rmtree(LEDGER, ignore_errors=True)
    LEDGER.mkdir()
    branch.fetch(ledger.NAME, LEDGER)
    branch.files(LEDGER, branch.listed(LEDGER))
    names = ledger.held(ledger.load(LEDGER))
    for name in names:
        folder = source.PLACES / name
        if source.SOURCE_NAME.fullmatch(folder.name) and (folder / "source.json").is_file() and folder.resolve().is_relative_to(source.PLACES):
            shutil.rmtree(folder)
            print("Held back:", name)
    SEEN.parent.mkdir(exist_ok=True)
    SEEN.write_text(json.dumps(names))


def still():
    """True when nothing in this build has been held back or deleted since it began."""
    if set(ledger.held(ledger.newest())) - set(json.loads(SEEN.read_text())):
        return False
    branch.git(".", "fetch", "-q", "--depth=1", "--no-tags", branch.remote(), "refs/heads/main")
    return not branch.git(".", "diff", "--name-only", "--diff-filter=D", "HEAD", "FETCH_HEAD", "--", "places").stdout


if __name__ == "__main__":
    if sys.argv[1] == "out":
        out()
    elif still():
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            print("current=yes", file=output)
    else:
        print("Something was taken away since this was built. The publish that is waiting leaves it out.")
