"""A made-up GitHub for the tests. It answers in the shapes GitHub's documentation gives, from a small world in memory and real Git repositories on this disk."""
import contextlib
import io
import json
import os
import subprocess
import tempfile
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from engine.tests import sample            # First, because it drops the Git variables a hook sets.
from engine import cli, download, read as reading, source
from engine.tests.test_read import BOOK, ROWS, TOTALS, number
import branch
import contribution
import graph
import ledger
import merge
import proposed
import published
import read
import report
import today

OWNER = {"login": "owner", "id": 1, "type": "User"}
BOT = {"login": "github-actions[bot]", "id": 41898282, "type": "Bot"}
START = datetime(2026, 12, 26, 9, 0, tzinfo=timezone.utc)
BOISE = "id/boise/budget"


def person(login, id):
    return {"login": login, "id": id, "type": "User"}


NEIGHBOR, READER = person("neighbor", 100), person("reader", 200)


def git(folder, *args, **more):
    who = ["-c", "user.name=Somebody", "-c", "user.email=somebody@example.invalid", "-c", "core.hooksPath=/dev/null"]
    return subprocess.run(["git", "-C", str(folder), *who, *args], check=True, capture_output=True, text=True, **more).stdout.strip()


def refuse(status, message):
    raise subprocess.CalledProcessError(1, "gh", output=json.dumps({"message": message, "status": str(status)}).encode())


class GitHub:
    def __init__(self, home):
        self.remote, self.at = home / "remote.git", START
        self.pulls, self.issues, self.comments, self.runs, self.zips = {}, {}, {}, {}, {}
        self.users, self.dispatched, self.writes, self.asked, self.next = {}, [], [], 0, 1000
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(self.remote)], check=True)
        for setting in ("uploadpack.allowFilter", "uploadpack.allowAnySHA1InWant"):
            git(self.remote, "config", setting, "true")

    @property
    def now(self):
        return ledger.stamp(self.at)

    def later(self, **time):
        self.at += timedelta(**time)

    def id(self):
        self.next += 1
        return self.next

    # The world

    def push(self, files, onto="main", to="refs/heads/main", links=()):
        """One commit with these files. None takes one out."""
        with tempfile.TemporaryDirectory() as folder:
            git(folder, "init", "-q")
            if git(self.remote, "for-each-ref", f"refs/heads/{onto}"):
                git(folder, "fetch", "-q", str(self.remote), onto)
                git(folder, "reset", "-q", "--hard", "FETCH_HEAD")
            for name, data in files.items():
                path = Path(folder) / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.unlink() if data is None else path.write_bytes(data if isinstance(data, bytes) else data.encode())
            for name, target in links:
                (Path(folder) / name).parent.mkdir(parents=True, exist_ok=True)
                (Path(folder) / name).symlink_to(target)
            git(folder, "add", "-Af")
            git(folder, "commit", "-qm", "work", "--allow-empty")
            git(folder, "push", "-qf", str(self.remote), f"HEAD:{to}")
            return git(folder, "rev-parse", "HEAD")

    def pull(self, number, files, user=NEIGHBOR, links=(), **more):
        """Open one, or push to it again."""
        sha = self.push(files, to=f"refs/pull/{number}/head", links=links)
        held = self.pulls.setdefault(number, {
            "number": number, "state": "open", "draft": False, "merged": False, "merged_at": None, "user": user, "labels": [], "base": {"ref": "main"},
            "title": "Add a record", "created_at": self.now, "author_association": "FIRST_TIME_CONTRIBUTOR", "merge_commit_sha": None,
            "head": {"ref": "add/$(curl nowhere)", "sha": sha, "repo": {"id": user["id"]}}})
        held["head"]["sha"], held["updated_at"], held["changed"] = sha, self.now, [*files, *(name for name, _ in links)]
        held.update(more)
        self.issues[number] = {"number": number, "state": "open", "user": user, "body": "", "pull_request": {"url": f"https://api.github.com/repos/o/r/pulls/{number}"}}
        return held

    def label(self, number, *names):
        self.pulls[number]["labels"] = [{"name": n} for n in sorted({l["name"] for l in self.pulls[number]["labels"]} | set(names))]

    def labels(self, number):
        return {l["name"] for l in self.pulls[number]["labels"]}

    def says(self, number, body, user=READER, association="NONE", **more):
        """The event GitHub sends when somebody writes a comment."""
        made = self._comment(number, body, user)
        return {"action": "created", "issue": dict(self.issues[number], body=self.issues[number]["body"]), "repository": {"owner": OWNER},
                "comment": {**made, "author_association": association}, **more}

    def _comment(self, number, body, user):
        made = {"id": self.id(), "body": body, "user": user, "created_at": self.now}
        self.comments.setdefault(number, []).append(made)
        if number in self.pulls:
            self.pulls[number]["updated_at"] = self.now
        return made

    def last(self, number, user=BOT):
        return [c["body"] for c in self.comments.get(number, []) if c["user"]["id"] == user["id"]][-1]

    def run(self, path, event, sha, conclusion="success", files=None, status="completed", **more):
        id = self.id()
        self.runs[id] = {"id": id, "run_attempt": 1, "path": path, "event": event, "head_sha": sha, "conclusion": conclusion, "status": status, "head_branch": "add/$(curl nowhere)",
                         "head_repository": {"id": NEIGHBOR["id"], "owner": {"login": NEIGHBOR["login"]}}, **more}
        if files:
            packed = io.BytesIO()
            with zipfile.ZipFile(packed, "w", zipfile.ZIP_DEFLATED) as archive:
                for name, data in files[1].items():
                    archive.writestr(name, data)
            self.zips[id] = (files[0], packed.getvalue())
        return self.runs[id]

    # What `gh api` answers

    def api(self, path, method="GET", data=None, binary=False):
        self.asked += 1
        path, _, query = path.partition("?")
        query = dict(q.split("=", 1) for q in query.split("&") if q)
        parts = path.split("/")
        if method != "GET":
            self.writes.append((method, path, data))
        if parts[0] == "pulls" and len(parts) == 1:
            return [p for p in self.pulls.values() if p["state"] == "open"]
        if parts[0] == "pulls":
            pr = self.pulls.get(int(parts[1])) or refuse(404, "Not Found")
            return self._merge(pr, data) if parts[2:] == ["merge"] else json.loads(json.dumps(pr))
        if parts[:2] == ["issues", "comments"]:
            held = next(c for cs in self.comments.values() for c in cs if c["id"] == int(parts[2]))
            return held.update(body=data["body"]) if method == "PATCH" else None
        if parts[0] == "issues":
            return self._issue(parts, method, data, query)
        if parts[:2] == ["actions", "workflows"]:
            if parts[3] == "dispatches":
                return self.dispatched.append(parts[2])
            return {"workflow_runs": [r for r in reversed(self.runs.values()) if r["path"].endswith("/" + parts[2]) and query.get("head_sha") in (None, r["head_sha"])]}
        if parts[:2] == ["actions", "runs"]:
            name, blob = self.zips.get(int(parts[2]), ("", b""))
            return {"artifacts": [{"id": int(parts[2]), "size_in_bytes": len(blob), "expired": False}] if name == query["name"] else []}
        if parts[:2] == ["actions", "artifacts"]:
            return self.zips[int(parts[2])][1]
        raise AssertionError(f"Nobody expected {method} {path}")

    def _issue(self, parts, method, data, query):
        if len(parts) == 1 and method == "GET":
            return [i for i in self.issues.values() if i["state"] == "open" and "pull_request" not in i] if query.get("page", "1") == "1" else []
        if len(parts) == 1:
            number = 1 + max(self.issues, default=0)
            self.issues[number] = {"number": number, "state": "open", "user": BOT, "body": data["body"], "title": data["title"]}
            return self.issues[number]
        number = int(parts[1])
        if len(parts) == 2:
            return self.issues[number].update(data)
        if parts[2] == "comments":
            return self._comment(number, data["body"], BOT) if method == "POST" else self.comments.get(number, []) if query.get("page", "1") == "1" else []
        if method == "POST":
            return self.label(number, *data["labels"])
        if method == "DELETE":
            self.pulls[number]["labels"] = [l for l in self.pulls[number]["labels"] if l["name"] != parts[3].replace("%20", " ")]
            return None
        return self.pulls[number]["labels"] if query.get("page", "1") == "1" else []

    def _merge(self, pr, data):
        if data["sha"] != pr["head"]["sha"]:
            refuse(409, "Head branch was modified. Review and try the merge again.")
        if pr.pop("busy", 0):
            refuse(405, "Base branch was modified. Review and try the merge again.")
        if pr.get("blocked"):
            refuse(405, "Pull Request is not mergeable")
        tree = git(self.remote, "merge-tree", "--write-tree", "main", pr["head"]["sha"])
        made = git(self.remote, "commit-tree", tree, "-p", "main", "-m", data["commit_title"])
        git(self.remote, "update-ref", "refs/heads/main", made)
        pr.update(state="closed", merged=True, merged_at=self.now, merge_commit_sha=made, updated_at=self.now)
        self.issues[pr["number"]]["state"] = "closed"
        return {"merged": True, "sha": made}

    # What the GraphQL questions answer

    def ask(self, query, **values):
        self.asked += 1
        if query is graph.MINE:
            mine = [p for p in self.pulls.values() if p["user"]["login"] == values["login"]]
            return {"user": {"createdAt": self.users.get(values["login"], "2020-01-01T00:00:00Z")}, "search": {"nodes": [self._node(p, False) for p in mine]}}
        if query is graph.AUTHORS:
            wrote = [p for p in self.pulls.values() if p["merged"] and any(f.startswith(values["path"] + "/") for f in p["changed"])]
            return {"repository": {"ref": {"target": {"history": {"nodes": [{"associatedPullRequests": {"nodes": [{"author": {"databaseId": p["user"]["id"]}}]}} for p in wrote]}}}}}
        states = {"OPEN": lambda p: p["state"] == "open", "MERGED": lambda p: p["merged"]}
        found = [p for p in self.pulls.values() if any(states[s](p) for s in values["states"])]
        key = {"CREATED_AT": "created_at", "UPDATED_AT": "updated_at"}[values["order"]["field"]]
        found.sort(key=lambda p: p[key], reverse=values["order"]["direction"] == "DESC")
        first = int(values["after"] or 0)
        return {"rateLimit": {"remaining": 900, "cost": 2}, "repository": {"pullRequests": {
            "pageInfo": {"hasNextPage": len(found) > first + 50, "endCursor": str(first + 50)}, "nodes": [self._node(p, values["talk"]) for p in found[first:first + 50]]}}}

    def _node(self, p, talk):
        kind = lambda u: "Bot" if u["type"] == "Bot" else "User"
        there = lambda f: subprocess.run(["git", "-C", str(self.remote), "cat-file", "-e", f"{p.get('based', 'main')}:{f}"], capture_output=True).returncode == 0
        node = {"number": p["number"], "isDraft": p["draft"], "createdAt": p["created_at"], "updatedAt": p["updated_at"], "mergedAt": p["merged_at"], "headRefOid": p["head"]["sha"],
                "mergeCommit": {"oid": p["merge_commit_sha"]} if p["merged"] else None, "author": {"__typename": "User", "login": p["user"]["login"], "databaseId": p["user"]["id"]},
                "labels": {"nodes": p["labels"]},
                "files": {"totalCount": len(p["changed"]), "nodes": [{"path": f, "changeType": "MODIFIED" if p.get("update") else "ADDED"} for f in p["changed"][:20]]}}
        if talk:
            node["comments"] = {"nodes": [{"author": {"__typename": kind(c["user"]), "login": c["user"]["login"].removesuffix("[bot]")}, "body": c["body"], "createdAt": c["created_at"]}
                                          for c in self.comments.get(p["number"], [])[:20]]}
        return node


class World(sample.Case):
    """A clone of main at trusted/, one true Boise budget to send, and everything that would reach GitHub made up."""

    def setUp(self):
        super().setUp()
        self.hub = GitHub(self.home)
        old = os.getcwd()
        self.addCleanup(os.chdir, old)
        patch = mock.patch.dict(os.environ, GITHUB_REPOSITORY="somebody/records", GITHUB_REPOSITORY_ID="77")
        patch.start()
        self.addCleanup(patch.stop)
        for target, values in [(m, {"api": self.hub.api}) for m in (report, read, merge, today, published)] + [
                (graph, {"ask": self.hub.ask}), (branch, {"remote": lambda: str(self.hub.remote)}), (contribution, {"civic": self.civic}), (merge.time, {"sleep": lambda s: None}),
                (ledger, {"now": lambda: self.hub.at})]:
            patch = mock.patch.multiple(target, **values)
            patch.start()
            self.addCleanup(patch.stop)
        self.rows = [["id/boise", "approved", name, "fiscal_year", period, str(number(value)), "final", "", "book"]
                     for name, a, b in [("", *TOTALS), *((r[0], r[2], r[3]) for r in ROWS)] for period, value in (("FY2026", a), ("FY2027", b))]
        for total, printed in zip(self.proof["totals"], TOTALS):
            total["as_printed"] = printed
        self.proof["checks"] = [c for c in self.proof["checks"] if c["category"] in ("Police", "Library")] + [sample.single("Trash", "Solid Waste", "FY2027", "55,927,083")]
        self.publish(sample.pdf(BOOK))
        self.hub.push({"README.md": "main\n"})
        self.sync()

    def sync(self):
        """What actions/checkout does with ref: main."""
        os.chdir(self.home)
        subprocess.run(["rm", "-rf", "trusted", "proposed", "report.json", "verdict.json"], check=True)
        subprocess.run(["git", "clone", "-q", "--branch", "main", str(self.hub.remote), "trusted"], check=True)
        os.chdir("trusted")
        self.places = self.home / "trusted/places"
        self.places.mkdir(exist_ok=True)
        source.PLACES = self.places
        self.forget()
        from engine import show
        show.reaches.cache_clear()

    def civic(self, *args):
        """./civic without starting a program for each call."""
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            failed = cli.main(list(args))
        if failed:
            raise contribution.Refusal("online" if "--online" in args else "invalid")
        return out.getvalue()

    def folder(self, name=BOISE, **files):
        """The files of the Boise budget, as they are in a pull request."""
        written = self.write(name, **files)
        found = {f"places/{name}/{f.name}": f.read_bytes() for f in written.iterdir()}
        subprocess.run(["rm", "-rf", str(written)], check=True)
        return found

    def checked(self, number, conclusion=None):
        """The check, and then the report about it. Returns what the check said when it refused."""
        self.sync()
        pr = self.hub.pulls[number]
        event = {"number": number, "pull_request": pr}
        (self.home / "event.json").write_text(json.dumps(event))
        said = ""
        with mock.patch.dict(os.environ, {"GITHUB_EVENT_PATH": str(self.home / "event.json"), "CIVIC_BASE": "HEAD"}):
            try:
                proposed.main()
                contribution.main()
            except SystemExit as error:
                said = str(error)
        done = self.hub.run(report.CHECK, "pull_request_target", pr["head"]["sha"], conclusion or ("failure" if said else "success"),
                            ("report-1", {"report.json": (self.home / "report.json").read_text()}))
        report.post(done)
        return said

    def commented(self, event):
        """The three jobs of read.yml."""
        self.sync()
        out = io.StringIO()
        read.hear(event, out)
        if "judge=yes" in out.getvalue():
            read.judge(event)
        if "kind=" in out.getvalue():
            read.write(event)
        return out.getvalue()

    def drawn(self, thread, user=READER, words="/read"):
        self.commented(self.hub.says(thread, words, user))
        return ledger.newest()["draws"][-1]

    def answer(self, draw, rows=None, words=None, **more):
        """An honest answer to a draw for the Boise budget, unless the test changes it."""
        self.write()
        s = reading.load(draw["source"])
        given = []
        for q in reading.questions(s, draw["draw"]):
            name, near, a, b = next(r for r in ROWS if r[0] == q.row["category"])
            given.append({"key": q.key, "page": "2", "near": near, "as_printed": b if q.row["period"] == "FY2027" else a})
        for n, change in (rows or {}).items():
            given[n].update(change)
        judged = [{"ours": item["ours"], "says": "fair"} for item in reading.statements(s)]
        for n, change in (words or {}).items():
            judged[n].update(change)
        said = {"read": reading.VERSION, "source": s.id, "draw": draw["draw"], "practice": False, "model": "claude-opus-5-6", "mark": reading.mark(s.folder), "title_seen": "FY 2027 Adopted Budget", "rows": given,
                "expected": "What was spent", "words": judged, "by_hand": 1, **more}
        return f"Here it is.\n\n```json\n{json.dumps(said)}\n```\n"
