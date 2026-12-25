"""A pretend GitHub for tests: real Git repositories in a folder, and small stand-ins for `gh` and `git` on the PATH.

The answers have the shapes GitHub's documentation gives. Nothing here can reach the real one."""
import atexit
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qs

REPO = "pejmanjohn/civic-agent"
BOT = "github-actions[bot]"
REAL_GIT = shutil.which("git")

PYTHON = """#!{python}
import sys
sys.path.insert(0, {root!r})
from engine.tests import hub
sys.exit(hub.{name}({home!r}, sys.argv[1:]))
"""
# Only a call that would reach GitHub is worth starting Python for.
SHELL = """#!/bin/sh
case "$*" in *https://github.com/*) exec "{bin}/git.py" "$@" ;; esac
exec "{git}" "$@"
"""


class Hub:
    """The test's side: set up accounts, forks and pull requests, and see what was made."""

    def __init__(self, home: Path):
        self.home = home
        self.bin = home / "bin"
        self.bin.mkdir(parents=True)
        root = str(Path(__file__).resolve().parents[2])
        for file, text in (("gh", PYTHON.format(python=sys.executable, root=root, name="gh", home=str(home))),
                           ("git.py", PYTHON.format(python=sys.executable, root=root, name="git", home=str(home))), ("git", SHELL.format(bin=self.bin, git=REAL_GIT))):
            (self.bin / file).write_text(text)
            (self.bin / file).chmod(0o755)
        self.save({"me": {"login": "sam", "id": 4321, "name": "Sam Example"}, "forks": {}, "pulls": [], "comments": [], "lose": [], "refuse": {}, "not_ready": 0, "calls": [], "lot": [], "slow": 0, "room": 0})
        shutil.copytree(_start(), self.bare(REPO))

    def bare(self, repo):
        return self.home / "github.com" / repo

    @property
    def state(self):
        return json.loads((self.home / "state.json").read_text())

    def save(self, state):
        (self.home / "state.json").write_text(json.dumps(state, indent=1))

    def set(self, **more):
        self.save({**self.state, **more})

    def clone(self, into: Path):
        run("clone", "-q", "--depth", "1", f"file://{self.bare(REPO)}", str(into))
        run("-C", str(into), "remote", "set-url", "origin", f"https://github.com/{REPO}")
        return into

    def land(self, files: dict, words="somebody else's change", repo=REPO, branch="main"):
        """Put a commit straight on a branch."""
        work = self.home / "land"
        shutil.rmtree(work, ignore_errors=True)
        run("clone", "-q", "--branch", branch, str(self.bare(repo)), str(work))
        for name, text in files.items():
            (work / name).parent.mkdir(parents=True, exist_ok=True)
            (work / name).write_text(text)
        run("-C", str(work), "add", "-A")
        run("-C", str(work), *AS, "commit", "-q", "-m", words)
        run("-C", str(work), "push", "-q", "origin", branch)

    def fork(self, login, old=False):
        """An existing fork. An old one was made before the newest commit on main, which it doesn't have."""
        where = self.bare(f"{login}/civic-agent")
        run("clone", "-q", "--bare", "--no-local", "--branch", "main", str(self.bare(REPO)), str(where))
        if old:
            self.land({"README.md": "Newer.\n"}, "newer")
        state = self.state
        state["forks"][login] = f"{login}/civic-agent"
        self.save(state)

    def pull(self, login, files: dict, draft=False, days=0.0, name="id/boise/budget", labels=()):
        """Somebody's open pull request with these files in one folder."""
        if login not in self.state["forks"]:
            self.fork(login)
        work, branch = self.home / f"work-{login}", f"add/{name}"
        shutil.rmtree(work, ignore_errors=True)
        run("clone", "-q", str(self.bare(f"{login}/civic-agent")), str(work))
        for file, text in files.items():
            path = work / "places" / name / file
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
        run("-C", str(work), "add", "-A")
        run("-C", str(work), *AS, "commit", "-q", "-m", "mine")
        run("-C", str(work), "push", "-q", "origin", f"HEAD:refs/heads/{branch}")
        state = self.state
        found = _new_pull(self.home, state, login, {"head": f"{login}:{branch}", "title": "Theirs", "body": "", "draft": draft})
        then = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
        found.update(created_at=then, updated_at=then, labels=[{"name": n} for n in labels])
        self.save(state)
        return found["number"]

    def files_in(self, number):
        """What a pull request changes, as GitHub would list it."""
        return _files(self.home, f"refs/pull/{number}/head")

    def branch(self, name, repo="sam/civic-agent"):
        done = subprocess.run([REAL_GIT, "-C", str(self.bare(repo)), "rev-parse", "--verify", "--quiet", f"refs/heads/{name}"], capture_output=True, text=True)
        return done.stdout.strip()

    def show(self, what, repo="sam/civic-agent"):
        return run("-C", str(self.bare(repo)), "show", what)


AS = ("-c", "user.name=Somebody", "-c", "user.email=somebody@example.com")


@lru_cache(maxsize=1)
def _start() -> Path:
    """The project before anybody does anything: two versions of it, made once."""
    home = Path(tempfile.mkdtemp())
    atexit.register(shutil.rmtree, home, True)
    work = home / "work"
    run("init", "-q", "-b", "main", str(work))
    (work / "places").mkdir()
    (work / "places" / "README.md").write_text("The records.\n")
    for n in (1, 2):
        (work / "README.md").write_text(f"The project, {n}.\n")
        run("-C", str(work), "add", ".")
        run("-C", str(work), *AS, "commit", "-q", "-m", f"version {n}")
    run("clone", "-q", "--bare", str(work), str(home / "bare"))
    return home / "bare"


def run(*args):
    done = subprocess.run([REAL_GIT, *args], capture_output=True, text=True)
    if done.returncode:
        raise AssertionError(f"git {args}: {done.stderr}")
    return done.stdout


def _files(home, commit):
    bare = str(home / "github.com" / REPO)
    start = run("-C", bare, "merge-base", "main", commit).strip()
    return run("-C", bare, "diff", "--name-only", start, commit).split()


def _new_pull(home, state, login, asked):
    owner, _, branch = asked["head"].partition(":")
    number = len(state["pulls"]) + 1
    run("-C", str(home / "github.com" / REPO), "fetch", "-q", str(home / "github.com" / (state["forks"].get(owner) or REPO)), f"refs/heads/{branch}:refs/pull/{number}/head")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    state["pulls"].append({"number": number, "node_id": f"PR_{number}", "html_url": f"https://github.com/{REPO}/pull/{number}", "state": "open", "title": asked["title"],
                           "body": asked["body"], "draft": asked["draft"], "user": {"login": login}, "labels": [], "created_at": now, "updated_at": now,
                           "head": {"ref": branch, "label": asked["head"]}})
    return state["pulls"][-1]


# What runs instead of the real commands

def git(home, args):
    """The real Git, with github.com standing in a folder. It can lose the network or refuse, as the test asks."""
    home = Path(home)
    state = json.loads((home / "state.json").read_text())
    what = next((a for a in args if a in ("push", "fetch", "ls-remote")), "")
    at_github = what and any(a.startswith("https://github.com/") for a in args)
    if at_github:
        state["calls"].append("git " + what)
        (home / "state.json").write_text(json.dumps(state, indent=1))
        if "git " + what in state["lose"]:
            print("fatal: unable to access 'https://github.com/': Could not resolve host: github.com", file=sys.stderr)
            return 128
        if state["refuse"].get("git " + what):
            print(state["refuse"]["git " + what], file=sys.stderr)
            return 1
    return subprocess.run([REAL_GIT, *(a.replace("https://github.com/", f"file://{home}/github.com/") for a in args)]).returncode


def gh(home, args):
    home = Path(home)
    state = json.loads((home / "state.json").read_text())
    if args[:1] != ["api"]:
        print(f"unknown command {args}", file=sys.stderr)
        return 1
    if not state["me"]:
        print("To get started with GitHub CLI, please run:  gh auth login", file=sys.stderr)
        return 4
    method, raw = args[args.index("--method") + 1], "Accept: application/vnd.github.raw" in args
    path = args[args.index("--method") + 2]
    body = json.loads(sys.stdin.buffer.read()) if "--input" in args else None
    call = f"{method} {path}"
    state["calls"].append(call)
    try:
        for part in state["lose"]:
            if part in call:
                print("error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com", file=sys.stderr)
                return 1
        for part, (status, words) in ((k, v) for k, v in state["refuse"].items() if isinstance(v, list)):
            if part in call:
                raise No(status, words)
        answer = _answer(home, state, method, path, body)
        sys.stdout.buffer.write(answer if raw else json.dumps(answer).encode())
        return 0
    except No as no:
        print(json.dumps({"message": no.words, "errors": no.errors, "documentation_url": "https://docs.github.com/rest", "status": str(no.status)}), end="")
        print(f"gh: {no.words} (HTTP {no.status})", file=sys.stderr)
        return 1
    finally:
        (home / "state.json").write_text(json.dumps(state, indent=1))


class No(Exception):
    def __init__(self, status, words, errors=()):
        self.status, self.words, self.errors = status, words, list(errors)


def _answer(home, state, method, path, body):
    me, (path, _, query) = state["me"], path.partition("?")
    query = {k: v[0] for k, v in parse_qs(query).items()}
    if path == "user":
        return me
    if path == "graphql":
        return _graphql(home, state, body)
    if path == f"repos/{REPO}" and method == "GET":
        return {"full_name": REPO, "permissions": {"push": bool(state.get("maintainer"))}}
    if path == f"repos/{REPO}/forks" and method == "POST":
        name = state["forks"].get(me["login"]) or f"{me['login']}/civic-agent" + "-1" * bool(state.get("name_taken"))
        if me["login"] not in state["forks"]:
            run("clone", "-q", "--bare", "--no-local", str(home / "github.com" / REPO), str(home / "github.com" / name))
            state["forks"][me["login"]] = name
        return {"full_name": name, "owner": {"login": me["login"]}, "default_branch": "main"}
    if re.fullmatch(r"repos/[^/]+/[^/]+/branches/main", path):
        if state["not_ready"] > 0:
            state["not_ready"] -= 1
            raise No(404, "Not Found")
        return {"name": "main"}
    if path == f"repos/{REPO}/pulls" and method == "POST":
        if not body["title"] or any(p["head"]["label"] == body["head"] and p["state"] == "open" for p in state["pulls"]):
            raise No(422, "Validation Failed", [{"resource": "PullRequest", "code": "custom", "message": f"A pull request already exists for {body['head']}."}])
        return _new_pull(home, state, me["login"], body)
    if path == f"repos/{REPO}/issues" and method == "GET":
        room = {"number": state["room"], "body": "<!-- civic-reading-room -->\nHere people read.", "user": {"login": BOT}}
        return [room] * bool(state["room"])
    if path == f"repos/{REPO}/pulls":
        return [p for p in state["pulls"] if p["state"] == "open" and p["head"]["label"] == query["head"]]
    found = re.fullmatch(rf"repos/{REPO}/pulls/(\d+)", path)
    if found:
        pull = state["pulls"][int(found[1]) - 1]
        if method == "PATCH":
            pull.update(body)
        return pull
    found = re.fullmatch(rf"repos/{REPO}/issues/(\d+)/comments", path)
    if found:
        if method == "GET":
            if state.get("waiting"):
                state["slow"] -= 1
                if state["slow"] < 0:
                    comment(state, *state.pop("waiting"))
            return [c for c in state["comments"] if c["on"] == int(found[1]) and c["created_at"] >= query.get("since", "")]
        said = comment(state, int(found[1]), me["login"], body["body"])
        if body["body"] == "/read":
            state["waiting"] = [int(found[1]), BOT, f"@{me['login']}, " + (state["lot"].pop(0) if state["lot"] else "there is nothing here for you to read right now. Look again tomorrow.")]
        return said
    found = re.fullmatch(rf"repos/{REPO}/issues/comments/(\d+)", path)
    if found and method == "PATCH":
        state["comments"][int(found[1]) - 1].update(body)
        return state["comments"][int(found[1]) - 1]
    found = re.fullmatch(rf"repos/{REPO}/contents/(.+)", path)
    if found:
        bare, spot = str(home / "github.com" / REPO), f"{query['ref']}:{found[1]}"
        try:
            if run("-C", bare, "cat-file", "-t", spot).strip() == "blob":
                return run("-C", bare, "show", spot).encode()
            return [{"name": line.split("\t")[1], "size": int(line.split()[3])} for line in run("-C", bare, "ls-tree", "-l", spot).splitlines()]
        except AssertionError:
            raise No(404, "Not Found") from None
    if method == "GET" and path in {f"repos/{f}" for f in state["forks"].values()}:
        return {"full_name": path[6:], "fork": True, "parent": {"full_name": REPO}, "source": {"full_name": REPO}}
    raise No(404, "Not Found")


def comment(state, on, by, body):
    number = len(state["comments"]) + 1
    state["comments"].append({"id": number, "on": on, "user": {"login": by}, "body": body, "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                              "html_url": f"https://github.com/{REPO}/pull/{on}#issuecomment-{number}"})
    return state["comments"][-1]


def _graphql(home, state, body):
    if "markPullRequestReadyForReview" in body["query"]:
        next(p for p in state["pulls"] if p["node_id"] == body["variables"]["id"])["draft"] = False
        return {"data": {"markPullRequestReadyForReview": {"clientMutationId": None}}}
    bare, nodes = str(home / "github.com" / REPO), []
    refs = lambda repo: dict(line.split(" ")[::-1] for line in run("-C", str(home / "github.com" / repo), "for-each-ref", "--format=%(objectname) %(refname)").splitlines())
    here, theirs, files = refs(REPO), {}, state.setdefault("files", {})
    for p in [p for p in state["pulls"] if p["state"] == "open"]:
        owner, _, branch = p["head"]["label"].partition(":")
        fork, head = state["forks"].get(owner, REPO), f"refs/pull/{p['number']}/head"
        theirs.setdefault(fork, refs(fork))
        sha = theirs[fork][f"refs/heads/{branch}"]
        if here.get(head) != sha:                        # A push to the branch moves the pull request with it.
            run("-C", bare, "fetch", "-q", str(home / "github.com" / fork), f"+refs/heads/{branch}:{head}")
        files[sha] = files.get(sha) or _files(home, sha)[:5]
        nodes.append({"number": p["number"], "url": p["html_url"], "isDraft": p["draft"], "createdAt": p["created_at"], "updatedAt": p["updated_at"], "headRefName": branch,
                      "headRefOid": sha, "author": p["user"], "labels": {"nodes": p["labels"]},
                      "files": {"nodes": [{"path": f} for f in files[sha]]}})
    size, start = state.get("page", 100), int(body["variables"]["after"] or 0)
    return {"data": {"repository": {"pullRequests": {"pageInfo": {"hasNextPage": start + size < len(nodes), "endCursor": str(start + size)}, "nodes": nodes[start:start + size]}}}}
