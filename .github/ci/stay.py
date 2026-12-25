"""Keeps the writer at work while things happen. If each record started a run of its own, GitHub would cancel most of them, and may mail that to whoever sent the record.

python3 -I .github/ci/stay.py ask   does the writer still come by? Then this run has nothing to do, and ends green
python3 -I .github/ci/stay.py       be the writer: run keep.py again and again, until nothing has happened for two and a half minutes

The writer promises until when it stays, and looks once more after that moment. So whatever happened while the promise held has been seen when it leaves."""
import os
import subprocess
import sys
import tempfile
import time
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from branch import git, remote
from ledger import now, stamp, when

REF = "refs/civic/until"           # Not a branch, so nobody has to look at it.
LOOK, CALM, MOST = timedelta(seconds=40), timedelta(seconds=150), timedelta(minutes=45)
ONE_LOOK = 600                     # Seconds. keep.py needs about 20.


def promise(until):
    """An empty commit with the moment as its message. When GitHub doesn't take it, each record starts a run of its own again, and nothing is lost."""
    with tempfile.TemporaryDirectory() as folder:
        try:
            git(folder, "init", "-q")
            commit = git(folder, "commit-tree", git(folder, "write-tree").stdout.decode().strip(), "-m", stamp(until)).stdout.decode().strip()
            git(folder, "push", "-q", "--force", remote(), f"{commit}:{REF}", token=True)
        except (OSError, subprocess.TimeoutExpired) as error:
            print(error)


def promised():
    with tempfile.TemporaryDirectory() as folder:
        try:
            git(folder, "init", "-q")
            git(folder, "fetch", "-q", "--depth=1", "--no-tags", remote(), REF, token=True)
            return when(git(folder, "log", "-1", "--format=%B", "FETCH_HEAD").stdout.decode().strip())
        except (OSError, ValueError, subprocess.TimeoutExpired) as error:
            print(error)
            return None


def ask(at=None):
    until = promised()
    needed = not until or until < (at or now()) + timedelta(seconds=5)          # Two computers don't have exactly the same time.
    print("This one is needed." if needed else f"The writer is at work and looks again after {stamp(until)}.")
    if needed:
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            print("needed=yes", file=output)


def longer(began, until, started, ended, busy):
    """Until when the writer stays, after a look from `started` to `ended`. None when it may go."""
    if busy and started - began < MOST:
        return ended + CALM
    return until if started < until else None


def look():
    """One run of keep.py, from the newest main. Did it find something to do?"""
    if os.environ.get("GITHUB_ACTIONS"):              # Never in somebody's own folder.
        git(".", "fetch", "-q", "--depth=1", "--no-tags", remote(), "refs/heads/main", token=True)
        git(".", "reset", "-q", "--hard", "FETCH_HEAD")
    with tempfile.TemporaryDirectory() as folder:
        busy = Path(folder) / "busy"
        subprocess.run([sys.executable, "-I", ".github/ci/keep.py"], env={**os.environ, "BUSY": str(busy)}, check=True, timeout=ONE_LOOK)
        return busy.exists()


def main():
    began = now()
    until, did = began, False
    if os.environ.get("GITHUB_EVENT_NAME") != "schedule":            # The clock most often comes for nothing. One look is enough then.
        until += CALM
        promise(until)
    while True:
        started = now()
        busy = look()
        did |= busy
        ended = now()
        held, until = until, longer(began, until, started, ended, busy)
        if not until:
            if did:
                with open(os.environ["GITHUB_OUTPUT"], "a") as output:
                    print("did=yes", file=output)
            return
        if until != held:
            promise(until)
        time.sleep(max(0, (min(ended + LOOK, until) - now()).total_seconds()))


if __name__ == "__main__":
    ask() if sys.argv[1:] == ["ask"] else main()
