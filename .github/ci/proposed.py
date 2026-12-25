"""Bring in what a pull request changes, as data. Nothing of it is checked out or run: Git's objects are fetched, and the files under places/
that differ from main are written out one by one, as plain files."""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
from engine.github import ROBOT
from report import FIX

MOST = 2000
LINE = re.compile(r"registry/wanted/[a-z]{2}\.csv")              # The list of files that nobody has added yet. One line of it can be sent, too.


class Conflict(Exception):
    """GitHub couldn't merge it either."""


class Unrelated(Exception):
    """It has no commit in common with main, so there is nothing to compare it with."""


class Moved(Exception):
    """Somebody pushed since. The check of the newer commit is on its way."""


def event():
    """The pull request this run is about. Our weekly job starts the check for its own by name, because GitHub starts none for what a workflow opens."""
    said = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    asked = said.get("inputs") or {}
    if "pull_request" in said or not re.fullmatch(r"\d{1,9}", str(asked.get("number", ""))) or not re.fullmatch("[0-9a-f]{40}", str(asked.get("sha", ""))):
        return said
    return {"number": int(asked["number"]), "pull_request": {"head": {"sha": asked["sha"]}, "user": {"login": "github-actions[bot]", "id": ROBOT}, "author_association": "NONE", "title": ""}}


def _plain(name):
    parts = name.split("/")
    return bool(LINE.fullmatch(name)) or parts[0] == "places" and not any(p in ("", ".", "..") or p.lower() == ".git" or re.search(r"[\x00-\x1f\\]", p) for p in parts)


def fetch(number, sha, main, into):
    """Make `into` a repository whose HEAD is the pull request merged into the commit `main`, with the changed files beside it."""
    git = lambda *args, **more: branch.git(into, *args, **more)
    say = lambda *args: git(*args).stdout.decode().strip()
    into.mkdir()
    git("init", "-q")
    git("remote", "add", "origin", branch.remote())
    git("fetch", "-q", "--no-tags", "--filter=blob:none", "origin", "+refs/heads/main:refs/civic/main", f"+refs/pull/{int(number)}/head:refs/civic/head")
    if say("rev-parse", "refs/civic/head") != sha:
        raise Moved("There is a newer commit.")
    if git("merge-base", main, sha, ok=(0, 1)).returncode:
        raise Unrelated("It has no commit in common with main.")
    merged = git("merge-tree", "--write-tree", "--no-messages", main, sha, ok=(0, 1))
    if merged.returncode:
        raise Conflict("Somebody else changed the same lines.")
    tree = merged.stdout.decode().strip()
    git("update-ref", "HEAD", say("commit-tree", tree, "-p", main, "-p", sha, "-m", "The pull request, merged"))
    changed = git("diff", "--raw", "-z", "--no-renames", "--no-abbrev", "HEAD^1", "HEAD").stdout.decode("utf-8", "surrogateescape").split("\0")[:-1]
    files = [(info.split(" "), name) for info, name in zip(changed[::2], changed[1::2]) if _plain(name)]
    if len(files) > MOST:
        raise ValueError("Too many files.")
    blobs = [info[3] for info, _ in files if info[1].startswith("100")]
    if blobs:
        subprocess.run(["git", "-C", str(into), "-c", "fetch.negotiationAlgorithm=noop", "fetch", "-q", "--no-tags", "--no-write-fetch-head", "--stdin", "origin"],
                       input="\n".join(blobs).encode(), check=True, timeout=300)
    for (_, mode, _, blob, _), name in files:
        path = into / name
        if mode == "000000":
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        if mode.startswith("100"):
            with path.open("wb") as out:
                subprocess.run(["git", "-C", str(into), "cat-file", "blob", blob], stdout=out, check=True, timeout=120)
        elif mode == "120000":
            path.symlink_to("a-link-is-never-followed")
        else:
            path.mkdir()


def names(into):
    """Every file the pull request changes, also the ones it takes away."""
    return branch.git(into, "diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD").stdout.decode().split("\0")[:-1]


def tree(repository, source):
    """Git's fingerprint of a source folder and everything in it."""
    return branch.git(repository, "rev-parse", f"HEAD:places/{source}").stdout.decode().strip()


def main():
    said = event()
    number, sha = said["number"], said["pull_request"]["head"]["sha"]
    try:
        fetch(number, sha, branch.git(".", "rev-parse", "HEAD").stdout.decode().strip(), Path("../proposed"))
    except (Conflict, Unrelated) as error:
        problem = "conflict" if isinstance(error, Conflict) else "unrelated"
        Path("../report.json").write_text(json.dumps({"number": number, "sha": sha, "problem": problem, "sources": []}))
        raise SystemExit(FIX[problem])


if __name__ == "__main__":
    main()
