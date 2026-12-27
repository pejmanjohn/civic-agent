"""A made-up GitHub for the tests. It answers in the shapes GitHub's documentation gives, from a small world in memory and real Git repositories on this disk."""
import contextlib
import copy
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock
from urllib.parse import urlsplit

from engine.tests import sample            # First, because it drops the Git variables a hook sets.
from engine import check, cli, download, read as reading, registry, source
from engine.tests.test_read import BOOK, ROWS, TOTALS, number
import auto
import branch
import clock
import contribution
import graph
import keep
import ledger
import links
import merge
import proposed
import published
import read
import report
import stay
import today

REAL = report.api


def askers():
    """Every module that asks GitHub. They are found and not listed, because one that nobody had listed asked the real GitHub from a test, a thousand times."""
    return [m for m in list(sys.modules.values()) if getattr(m, "api", None) is REAL]


def memories():
    """Every dict, list and set of the modules here, as it is now."""
    here = Path(__file__).resolve().parent
    return {f"{m.__name__}.{name}": copy.deepcopy(value) for m in list(sys.modules.values()) if Path(getattr(m, "__file__", None) or "/").resolve().parent == here
            for name, value in vars(m).items() if isinstance(value, (dict, list, set)) and not name.startswith("__")}


def remembered(before):
    """Which of them something was left in since."""
    return sorted(name for name, value in memories().items() if name in before and value != before[name])


class Nobody:
    """Stands where `gh` would be started. A test that gets here fails, and nothing takes this for a GitHub that is tired."""
    def __getattr__(self, name):
        return getattr(subprocess, name)

    def run(self, command, *args, **more):
        raise AssertionError(f"A test asked the real GitHub: {' '.join(command[:6])}")
    check_output = Popen = run


def nowhere(*said):
    raise AssertionError(f"A test sent something to the real civic.sh: {said[:2]}")


report.subprocess = graph.subprocess = Nobody()
SEND, links.send = links.send, nowhere            # The real one is only for the test of how it speaks.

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


class Door:
    """civic.sh/send, with the rules of mcp/src/links.ts. The official websites are asked of engine/check.py, which keeps the same rule."""
    def __init__(self, live):
        self.asks = {}              # What waits for a program to see if the town's own website leads there. No agent gets those.
        self.live, self.rows, self.asked, self.down = live, {}, [], ""          # {(place, record, link): "" on the list, "waits" for the town's website, or why an agent gave it up}

    def _whose(self, place, link):
        """(is it official, or proven by our program, the town's own website as far as anybody knows)."""
        there, host, live = registry.place(place), urlsplit(link).hostname, self.live()
        own = next((w["website"] for w in live.get("websites", []) if w["place"] == place and w["website"]), there.website)
        near = [own, *(p.website for p in (*map(registry.place, there.counties), registry.place(there.state)) if p)]
        return check._is_official(host, {check._host(w): "" for w in near if w}) or not check._is_shared(host) and self.print(place, link) in live.get("pages_proven", []), own

    @staticmethod
    def print(place, link):
        return hashlib.sha256(f"{place} {link}".encode()).hexdigest()[:16]

    def handed(self):
        """What agents get: what is on the list, and still has something that speaks for it."""
        return [row for row, state in self.rows.items() if state == "" and self._whose(row[0], row[2])[0]]

    def send(self, place, record, link):
        link = re.sub(r"^http:", "https:", link)
        row = place, record, link
        self.asked.append(row)
        if self.down:
            return self.down
        if not link.startswith("https://") or re.search(r"\s", link):
            return 422, {"ok": False, "why": "address"}
        good, own = self._whose(place, link)
        if not good and (own or check._is_shared(urlsplit(link).hostname)):
            if self.rows.get(row) in ("", "waits"):              # Nothing speaks for it any more, so no agent gets it.
                del self.rows[row]
            tried = self.live().get("pages_tried", {}).get(self.print(place, link), [0])[0]
            if own and tried < 3 and not check._is_shared(urlsplit(link).hostname) and not re.search(r"\.(?:gov|mil)\.", urlsplit(link).hostname):
                self.asks[row] = {"place": place, "host": urlsplit(link).hostname, "print": self.print(place, link)}
                return 200, {"ok": True, "needs": "link", "print": self.print(place, link)}
            self.asks.pop(row, None)
            return 422, {"ok": False, "why": "official", "print": self.print(place, link)}
        state = "" if good else "waits"
        if row not in self.rows and sum(r[:2] == (place, record) and s == state for r, s in self.rows.items()) >= 3:
            return 200, {"ok": True, "enough": True}
        if self.rows.get(row, "") in ("", "waits"):
            self.rows[row] = state
            return 200, {"ok": True, **({} if good else {"needs": "website"})}
        return 409, {"ok": False, "why": "opened", "word": self.rows[row]}


class GitHub:
    def __init__(self, home):
        self.remote, self.at = home / "remote.git", START
        self.pulls, self.issues, self.comments, self.runs, self.zips = {}, {}, {}, {}, {}
        self.users, self.dispatched, self.writes, self.next = {}, [], [], 1000
        self.may_not_open = False
        self.names, self.rest, self.graph, self.said = {}, 0, 0, []          # What was spent: requests, points, and comments with their time.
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
        held.setdefault("node_id", f"PR_{number}")
        self.issues[number] = {"number": number, "state": "open", "user": user, "body": "", "node_id": f"PR_{number}", "pull_request": {"url": f"https://api.github.com/repos/o/r/pulls/{number}"}}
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
        id = self.id()
        made = {"id": id, "node_id": f"IC_{id}", "body": body, "user": user, "created_at": self.now, "thread": number}
        if user is BOT:
            self.said.append(self.now)
        self.comments.setdefault(number, []).append(made)
        if number in self.pulls:
            self.pulls[number]["updated_at"] = self.now
        return made

    def last(self, number, user=BOT):
        return [c["body"] for c in self.comments.get(number, []) if c["user"]["id"] == user["id"]][-1]

    def run(self, path, event, sha, conclusion="success", files=None, status="completed", **more):
        id = self.id()
        self.runs[id] = {"id": id, "run_attempt": 1, "path": path, "event": event, "head_sha": sha, "conclusion": conclusion, "status": status, "head_branch": "add/$(curl nowhere)",
                         "head_repository": {"id": NEIGHBOR["id"], "owner": {"login": NEIGHBOR["login"]}}, "at": self.now, "run_started_at": self.now, "created_at": self.now, **more}
        if files:
            packed = io.BytesIO()
            with zipfile.ZipFile(packed, "w", zipfile.ZIP_DEFLATED) as archive:
                for name, data in files[1].items():
                    archive.writestr(name, data)
            self.zips[id] = (files[0], packed.getvalue())
        self.runs[id]["head_repository"].setdefault("id", 0)
        return self.runs[id]

    def comment(self, node):
        return next((c for cs in self.comments.values() for c in cs if c["node_id"] == node), None)

    def number(self, node):
        return next(n for n, i in self.issues.items() if i["node_id"] == node)

    # What `gh api` answers

    def api(self, path, method="GET", data=None, binary=False):
        self.rest += 1
        path, _, query = path.partition("?")
        query = dict(q.split("=", 1) for q in query.split("&") if q)
        parts, first = path.split("/"), query.get("page", "1") == "1"
        if method != "GET":
            self.writes.append((method, path, data))
        if parts == ["labels"]:
            self.names[data["name"]] = f"LA_{len(self.names)}"
            return None
        if parts == ["pulls"]:
            return self._open(data) if method == "POST" else [p for p in sorted(self.pulls.values(), key=lambda p: -p["number"]) if p["head"]["ref"] == query["head"].partition(":")[2]]
        if parts[0] == "pulls" and method == "PATCH":
            return self.pulls[int(parts[1])].update(data)
        if parts[0] == "pulls":
            pr = self.pulls.get(int(parts[1])) or refuse(404, "Not Found")
            return self._merge(pr, data) if parts[2:] == ["merge"] else json.loads(json.dumps(pr))
        if parts[:2] == ["issues", "comments"]:
            return next(c for cs in self.comments.values() for c in cs if c["id"] == int(parts[2])).update(data) if method == "PATCH" else None
        if parts[0] == "issues":
            return self._issue(parts, method, data, first, query)
        if parts[:2] == ["actions", "workflows"]:
            if parts[3] == "dispatches":
                if parts[2] == "check.yml":
                    self._pushed(int(data["inputs"]["number"]))
                return self.dispatched.append(parts[2])
            found = [r for r in reversed(self.runs.values()) if r["path"].endswith("/" + parts[2]) and query.get("event") in (None, r["event"])
                     and query.get("status") in (None, r["status"], r["conclusion"])]
            many = int(query["per_page"])
            return {"workflow_runs": found[many * (int(query.get("page", 1)) - 1):][:many]}
        if parts[:2] == ["actions", "runs"]:
            name, blob = self.zips.get(int(parts[2]), ("", b""))
            return {"artifacts": [{"id": int(parts[2]), "size_in_bytes": len(blob), "expired": False, "created_at": self.runs[int(parts[2])]["at"]}] if name == query["name"] else []}
        if parts == ["actions", "artifacts"]:
            start = 100 * (int(query.get("page", 1)) - 1)
            return {"artifacts": [{"id": n, "name": name, "size_in_bytes": len(blob), "expired": False, "created_at": self.runs[n]["at"], "workflow_run": {"id": n}} for n, (name, blob) in [z for z in reversed(self.zips.items()) if z[1][0] == query["name"]][start:start + 100]]}
        if parts[:2] == ["actions", "artifacts"]:
            return self.zips[int(parts[2])][1]
        raise AssertionError(f"Nobody expected {method} {path}")

    def filled(self, number, user, title="[link] ", labels=("link",), **fields):
        """Somebody opens an issue with a form. GitHub leaves off a label that the repository doesn't have."""
        body = "\n\n".join(f"### {head.replace('_', ' ')}\n\n{said or '_No response_'}" for head, said in fields.items())
        if number in self.issues:              # Its author changes it. The labels stay.
            self.issues[number].update(user=user, body=body, edited=self.now)
            return self.issues[number]
        self.issues[number] = {"number": number, "node_id": f"I_{number}", "state": "open", "user": user, "title": title, "body": body, "comments": 0, "created_at": self.now, "edited": None, "given": [],
                               "labels": [{"name": n} for n in labels if n in self.names]}
        return self.issues[number]

    def give(self, number, name):
        """The owner gives an issue a label."""
        self.issues[number]["labels"].append({"name": name})
        self.issues[number]["given"].append({"createdAt": self.now, "label": {"name": name}})

    def _issue(self, parts, method, data, first, query):
        if method == "DELETE" and parts[2] == "labels":
            self.issues[int(parts[1])]["labels"] = [l for l in self.issues[int(parts[1])]["labels"] if l["name"] != parts[3]]
            return self.issues[int(parts[1])]["labels"]
        if len(parts) == 1 and method == "GET" and "labels" in query:
            found = [i for i in self.issues.values() if i["state"] == "open" and query["labels"] in {l["name"] for l in i.get("labels", ())}]
            many = int(query["per_page"])
            return sorted(found, key=lambda i: (i["created_at"], i["number"]), reverse=True)[many * (int(query["page"]) - 1):][:many]
        if len(parts) == 1 and method == "GET":
            return [i for i in self.issues.values() if i["state"] == "open" and "pull_request" not in i] if first else []
        if len(parts) == 1:
            number = 1 + max(self.issues, default=0)
            self.issues[number] = {"number": number, "node_id": f"I_{number}", "state": "open", "user": BOT, "body": data["body"], "title": data["title"], "comments": 0}
            return self.issues[number]
        if len(parts) == 2:
            return self.issues[int(parts[1])].update(data)
        return self._comment(int(parts[1]), data["body"], BOT)

    def _open(self, data):
        """A workflow opens a pull request, when the owner allows it."""
        if self.may_not_open:
            refuse(403, "GitHub Actions is not permitted to create or approve pull requests.")
        number = 1 + max([*self.issues, *self.pulls], default=0)
        self.pull(number, {}, BOT, title=data["title"], body=data["body"], author_association="CONTRIBUTOR", update=True)
        self.pulls[number]["head"].update(ref=data["head"], repo={"id": 77})
        self._pushed(number)
        return self.pulls[number]

    def _pushed(self, number):
        """What GitHub does when the branch of a pull request moves."""
        p, at = self.pulls[number], self.now
        sha = git(self.remote, "rev-parse", f"refs/heads/{p['head']['ref']}")
        git(self.remote, "update-ref", f"refs/pull/{number}/head", sha)
        p["head"]["sha"], p["updated_at"], p["changed"] = sha, at, git(self.remote, "diff", "--name-only", f"main...{sha}").split()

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
        self.graph += 1
        if query.startswith("mutation"):
            return {f"m{n}": self._say(kind, values[f"v{n}"]) for n, kind in enumerate(re.findall(r"m\d+: (\w+)\(", query))}
        if query is graph.COMMENTS:
            found = [self.comment(i) for i in values["ids"]]
            return {"nodes": [c and {"id": c["node_id"], "body": c["body"], "createdAt": c["created_at"], "pullRequest": {"id": self.pulls[c["thread"]]["node_id"]} if c["thread"] in self.pulls else None, "author": {"__typename": c["user"]["type"], "login": c["user"]["login"], "databaseId": c["user"]["id"]},
                                     "url": f"https://github.com/o/r/{'pull' if c['thread'] in self.pulls else 'issues'}/{c['thread']}#issuecomment-{c['id']}"} for c in found]}
        if query is graph.LABELS:
            return {"repository": {"labels": {"nodes": [{"id": i, "name": n} for n, i in self.names.items()]}}}
        if query is graph.AUTHORS:
            wrote = [p for p in self.pulls.values() if p["merged"] and any(f.startswith(values["path"] + "/") for f in p["changed"])]
            return {"repository": {"ref": {"target": {"history": {"nodes": [{"associatedPullRequests": {"nodes": [{"author": {"databaseId": p["user"]["id"]}}]}} for p in wrote]}}}}}
        if query is links.APPROVED:
            i = self.issues[values["number"]]
            return {"repository": {"issue": {"createdAt": i["created_at"], "lastEditedAt": i["edited"], "timelineItems": {"nodes": i["given"]}}}}
        if ": history(" in query:
            wrote = lambda path: sorted((p for p in self.pulls.values() if p["merged"] and any(f.startswith(path + "/") for f in p["changed"])), key=lambda p: p["merged_at"], reverse=True)
            node = lambda p: {"id": p["node_id"], "number": p["number"], "author": {"login": p["user"]["login"], **({"databaseId": p["user"]["id"]} if p["user"]["type"] == "User" else {})}}
            return {"repository": {"ref": {"target": {key: {"nodes": [{"associatedPullRequests": {"nodes": [node(p)]}} for p in wrote(path)]} for key, path in re.findall(r'(s\d+): history\(first: 20, path: "([^"]+)"', query)}}}}
        if "pullRequest(number:" in query:
            found = {n: self.pulls.get(int(n)) for n in re.findall(r"p(\d+): pullRequest", query)}
            return {"repository": {f"p{n}": p and {"state": "MERGED" if p["merged"] else p["state"].upper(), "isDraft": p["draft"], "headRefOid": p["head"]["sha"], "baseRefName": "main"} for n, p in found.items()}}
        if "user(login:" in query:
            return {f"u{k[1:]}": {"createdAt": self.users.get(login, "2020-01-01T00:00:00Z")} for k, login in values.items()}
        assert query is graph.PULLS, query
        state = lambda p: "MERGED" if p["merged"] else p["state"].upper()
        found = [p for p in self.pulls.values() if state(p) in values["states"]]
        key = {"CREATED_AT": "created_at", "UPDATED_AT": "updated_at"}[values["order"]["field"]]
        found.sort(key=lambda p: p[key], reverse=values["order"]["direction"] == "DESC")
        first = int(values["after"] or 0)
        return {"rateLimit": {"remaining": 900, "cost": 2}, "repository": {"pullRequests": {
            "pageInfo": {"hasNextPage": len(found) > first + 50, "endCursor": str(first + 50)}, "nodes": [self._node(p, state(p), values["talk"], query) for p in found[first:first + 50]]}}}

    def _say(self, kind, given):
        if kind == "addComment":
            return {"commentEdge": {"node": {"id": self._comment(self.number(given["subjectId"]), given["body"], BOT)["node_id"]}}}
        if kind == "updateIssueComment":
            self.comment(given["id"]).update(body=given["body"])
            self.said.append(self.now)
            return {"issueComment": {"id": given["id"]}}
        pr = self.pulls[self.number(given["labelableId"])]
        named = {n for n, i in self.names.items() if i in given["labelIds"]}
        had = {l["name"] for l in pr["labels"]}
        pr["labels"] = [{"name": n} for n in sorted(had | named if kind == "addLabelsToLabelable" else had - named)]
        pr["updated_at"] = self.now
        return {"clientMutationId": None}

    def _node(self, p, state, talk, query):
        user = p["user"]
        author = {"__typename": user["type"], "login": user["login"].removesuffix("[bot]")}
        if f"... on {user['type']} {{ databaseId }}" in query[:query.index("labels(")]:              # GitHub gives a number only for the kinds that were asked for.
            author["databaseId"] = user["id"]
        node = {"id": p["node_id"], "number": p["number"], "state": state, "isDraft": p["draft"], "createdAt": p["created_at"], "updatedAt": p["updated_at"], "mergedAt": p["merged_at"], "headRefOid": p["head"]["sha"],
                "body": p.get("body", ""), "mergeCommit": {"oid": p["merge_commit_sha"]} if p["merged"] else None, "author": author,
                "labels": {"nodes": p["labels"]},
                "files": {"totalCount": len(p["changed"]), "nodes": [{"path": f, "changeType": "MODIFIED" if p.get("update") else "ADDED"} for f in p["changed"][:20]]}}
        if talk:
            node["comments"] = {"nodes": [{"id": c["node_id"], "author": {"__typename": c["user"]["type"], "login": c["user"]["login"].removesuffix("[bot]")}, "body": c["body"], "createdAt": c["created_at"]}
                                          for c in self.comments.get(p["number"], [])[:20]]}
        return node


class World(sample.Case):
    """A clone of main at trusted/, one true Boise budget to send, and everything that would reach GitHub made up."""

    def setUp(self):
        super().setUp()
        self.addCleanup(lambda before: self.assertEqual(remembered(before), [], "The next test would find what this one left there. Give it a fresh one in World.setUp."), memories())
        self.hub = GitHub(self.home)
        self.door = Door(lambda: json.loads(git(self.hub.remote, "show", "live:live.json")) if git(self.hub.remote, "for-each-ref", "refs/heads/live") else {})
        old = os.getcwd()
        self.addCleanup(os.chdir, old)
        patch = mock.patch.dict(os.environ, GITHUB_REPOSITORY="somebody/records", GITHUB_REPOSITORY_ID="77")
        patch.start()
        self.addCleanup(patch.stop)
        # What the program remembers for one run. Every made-up GitHub counts its files from the same number, so a test would get an earlier one's.
        for memory, fresh in ((keep.fetched, {}), (graph.left, {"points": 1000})):
            patch = mock.patch.dict(memory, fresh, clear=True)
            patch.start()
            self.addCleanup(patch.stop)
        for target, values in [(m, {"api": self.hub.api}) for m in askers()] + [
                (graph, {"ask": self.hub.ask}), (links, {"send": self.door.send}), (branch, {"remote": lambda: str(self.hub.remote)}), (stay, {"remote": lambda: str(self.hub.remote)}), (published, {"ON": True}), (contribution, {"civic": self.civic}), (merge.time, {"sleep": lambda s: None}),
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
        subprocess.run(["rm", "-rf", "trusted", "proposed", "report.json", "read.json"], check=True)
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
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            failed = cli.main(list(args))
        if failed:
            raise contribution.said_no(args, out.getvalue() + err.getvalue())
        return out.getvalue()

    def folder(self, name=BOISE, **files):
        """The files of the Boise budget, as they are in a pull request."""
        written = self.write(name, **files)
        found = {f"places/{name}/{f.name}": f.read_bytes() for f in written.iterdir()}
        subprocess.run(["rm", "-rf", str(written)], check=True)
        return found

    def check(self, number, conclusion=None):
        """The check, which leaves its report. Returns what it said when it refused."""
        self.sync()
        pr = self.hub.pulls[number]
        ours = pr["user"] is BOT              # Then our weekly job started the check by name.
        (self.home / "event.json").write_text(json.dumps({"inputs": {"number": str(number), "sha": pr["head"]["sha"]}} if ours else {"number": number, "pull_request": pr}))
        said = ""
        with mock.patch.dict(os.environ, {"GITHUB_EVENT_PATH": str(self.home / "event.json"), "CIVIC_BASE": "HEAD"}):
            try:
                proposed.main()
                contribution.main()
            except SystemExit as error:
                said = str(error)
        self.hub.run(report.CHECK, "workflow_dispatch" if ours else "pull_request_target", pr["head"]["sha"], conclusion or ("failure" if said else "success"), ("report", {"report.json": (self.home / "report.json").read_text()}))
        return said

    def keep(self):
        """One run of keep.yml. Returns live.json."""
        self.sync()
        keep.main()
        return json.loads(git(self.hub.remote, "show", "live:live.json"))

    def checked(self, number, conclusion=None):
        said = self.check(number, conclusion)
        self.keep()
        return said

    def notes(self):
        return keep.newest()

    def commented(self, *events):
        """read.yml for each comment, then one run of keep.yml."""
        for event in events:
            self.sync()
            out = io.StringIO()
            read.look(event, out)
            if "answer=yes" in out.getvalue():
                read.judge(event)
            if read.FOUND.is_file():
                self.hub.run(".github/workflows/read.yml", "issue_comment", "", files=("read", {"read.json": read.FOUND.read_text()}))
        self.keep()

    def book(self):
        return ledger.newest(self.hub.at)

    def reads(self, name=BOISE):
        with tempfile.TemporaryDirectory() as folder:
            return ledger.reads_of(branch.fetch(ledger.NAME, folder), name)

    def today(self):
        """The owner's issue, freshly written."""
        self.sync()
        with mock.patch.dict(os.environ, GITHUB_EVENT_NAME="workflow_dispatch"):          # Asked for by hand, so it is made even when nothing is on it.
            today.main(self.hub.at)
        return next(i for i in self.hub.issues.values() if i["body"].startswith(today.MARK))

    def order(self, words, user=OWNER, association="OWNER"):
        """The owner writes on "Today". Returns the answer, or None when there was none."""
        issue = next(i for i in self.hub.issues.values() if i["body"].startswith(today.MARK))
        before = len(self.hub.comments.get(issue["number"], []))
        (self.home / "event.json").write_text(json.dumps(self.hub.says(issue["number"], words, user, association)))
        out = self.home / "output"
        out.write_text("")
        with mock.patch.dict(os.environ, GITHUB_EVENT_PATH=str(self.home / "event.json"), GITHUB_OUTPUT=str(out)):
            self.sync()
            merge.main("hear")
            if "merge=yes" in out.read_text():
                merge.main("merge")
        said = [c for c in self.hub.comments[issue["number"]][before:] if c["user"] is BOT]
        return said[-1]["body"] if said else None

    def published(self):
        """A publish that reached the site, and the next run of keep.yml."""
        self.sync()
        import published
        published.main()
        self.hub.dispatched.clear()
        return self.keep()

    def drawn(self, thread, user=READER, words="/read"):
        # One draw in ten goes to any record at all. The tests want the other nine, or one of them fails by chance.
        with mock.patch.object(read.secrets, "randbelow", return_value=1):
            self.commented(self.hub.says(thread, words, user))
        draws = self.book()["draws"]
        if not draws:
            raise AssertionError(f"Nobody was given anything to read. It said: {self.hub.last(thread)}")
        return draws[-1]

    def answer(self, draw, rows=None, words=None, **more):
        """An honest answer to a draw for the Boise budget, unless the test changes it."""
        self.write(draw["source"])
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
        said = {"read": reading.VERSION, "source": s.id, "draw": draw["draw"], "practice": False, "model": "claude-opus-5-6", "mark": reading.mark(s.folder), "rows": given,
                "expected": "What was spent", "words": judged, **more}
        return f"Here it is.\n\n```json\n{json.dumps(said)}\n```\n"
