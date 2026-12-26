"""Pull requests, 50 at a time and only the ones that changed. A workflow may ask GitHub 1,000 things an hour, and 1,000 open pull requests asked about one by one
would use that up."""
import json
import os
import re
import subprocess
from dataclasses import asdict, dataclass, field
from pathlib import Path

from engine import registry, source
from report import MARK, facts_in

SOURCE = re.compile(r"places/(?:[a-z0-9-]+/){1,4}[a-z0-9-]+")
NAMELESS = "<!-- civic no name -->"          # `./civic send --no-name` writes this.
PULLS = """query($owner: String!, $name: String!, $after: String, $talk: Boolean!, $states: [PullRequestState!], $order: IssueOrder!) {
  rateLimit { remaining cost }
  repository(owner: $owner, name: $name) {
    pullRequests(states: $states, baseRefName: "main", first: 50, after: $after, orderBy: $order) {
      pageInfo { hasNextPage endCursor }
      nodes { id number state isDraft createdAt updatedAt mergedAt headRefOid body mergeCommit { oid }
        author { __typename login ... on User { databaseId } ... on Bot { databaseId } }
        labels(first: 20) { nodes { name } }
        files(first: 20) { totalCount nodes { path changeType } }
        comments(first: 20) @include(if: $talk) { nodes { id author { __typename login } body createdAt } } } } } }"""
COMMENTS = """query($ids: [ID!]!) { rateLimit { remaining } nodes(ids: $ids) { ... on IssueComment { id url body createdAt pullRequest { id }
  author { __typename login ... on User { databaseId } } } } }"""
LABELS = """query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { labels(first: 100) { nodes { id name } } } }"""
AUTHORS = """query($owner: String!, $name: String!, $path: String!) {
  repository(owner: $owner, name: $name) { ref(qualifiedName: "refs/heads/main") { target { ... on Commit {
    history(first: 20, path: $path) { nodes { associatedPullRequests(first: 1) { nodes { author { ... on User { databaseId } } } } } } } } } } }"""
left = {"points": 1000}


LINE = re.compile(r"registry/wanted/[a-z]{2}\.csv")


@dataclass(frozen=True)
class Pull:
    number: int
    author: str
    author_id: int
    source: str              # "" when it isn't one source folder
    new: bool                # it starts a source, and doesn't change one that is there
    files: tuple
    sha: str
    draft: bool
    labels: frozenset
    sent: str
    touched: str
    id: str = ""             # GitHub's own name for it, for answers
    open: bool = True
    merged: str = ""
    commit: str = ""
    named: bool = True       # its author's GitHub name may be shown
    pushed: str = ""         # when we first saw this commit. The date in a commit is whatever its author wrote.
    facts: dict = field(default_factory=dict)              # {} until the newest commit has passed
    checked: str = ""
    result: str = ""         # the label its report earned
    ran: str = "none"        # what became of extract.py, one of report.RAN
    lines: tuple = ()        # and what it said, or the numbers that differ
    tried: int = 0           # the small file that says so
    made: str = ""           # the commit whose script the closed container ran to the end, with the same tables coming out
    says: str = ""           # a fingerprint of what that report says. The same commit can be checked again, and fail for another reason
    doc: int = 0             # the file with its report, as long as GitHub keeps it
    sure: bool = False       # that report came from the workflow on main
    report: str = ""         # our comment on it
    told: str = ""           # what that comment is about
    reads: tuple = ()        # the reads that still hold, in short
    flows: bool = False      # it changes a workflow, or so many files that GitHub doesn't show us all of them

    @property
    def line(self):
        """One line of the list, and no folder. `source` is the line's id once the check has said which."""
        return len(self.files) == 1 and bool(LINE.fullmatch(self.files[0]))

    @property
    def place(self):
        return registry.place(self.source.rpartition("/")[0])

    @property
    def record(self):
        return source.SOURCE_NAME.fullmatch(self.source.rpartition("/")[2])[1]

    def plain(self):
        return {**asdict(self), "files": list(self.files), "labels": sorted(self.labels), "reads": list(self.reads), "lines": list(self.lines)}


def from_plain(kept):
    return Pull(**{**kept, "files": tuple(kept["files"]), "labels": frozenset(kept["labels"]), "reads": tuple(kept["reads"]), "lines": tuple(kept.get("lines", ()))})


def ask(query, **values):
    if "$owner" in query:
        values["owner"], values["name"] = os.environ["GITHUB_REPOSITORY"].split("/")
    done = subprocess.run(["gh", "api", "graphql", "--input", "-"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60,
                          input=json.dumps({"query": query, "variables": values}).encode())
    said = json.loads(done.stdout or b"{}")
    # One comment that was deleted, or one label that is gone, is no reason to throw the other answers away.
    partly = query.startswith("mutation") or query is COMMENTS and all(e.get("type") == "NOT_FOUND" for e in said.get("errors") or [])
    if not isinstance(said.get("data"), dict) or said.get("errors") and not partly:
        raise subprocess.CalledProcessError(done.returncode or 1, "gh api graphql", done.stdout, done.stderr)
    if said["data"].get("rateLimit"):
        left["points"] = said["data"]["rateLimit"]["remaining"]
    return said["data"]


def source_of(files):
    """The one source folder these files are in, or ""."""
    folders = {Path(p).parent.parent if Path(p).parent.name == "figures" else Path(p).parent for p in (f["path"] for f in files["nodes"])}
    if files["totalCount"] > 20 or len(folders) != 1:
        return ""
    folder = str(folders.pop())
    name = folder.removeprefix("places/")
    known = SOURCE.fullmatch(folder) and source.SOURCE_NAME.fullmatch(name.rpartition("/")[2]) and registry.place(name.rpartition("/")[0])
    return name if known else ""


def _pull(node):
    author, name = node["author"] or {}, source_of(node["files"])
    said = next((c for c in (node.get("comments") or {"nodes": []})["nodes"] if c["author"] and (c["author"]["__typename"], c["author"]["login"]) == ("Bot", "github-actions")
                 and c["body"].startswith(MARK)), None)
    found = facts_in(said["body"]) if said else {}
    return Pull(node["number"], author.get("login") or "", author.get("databaseId") or 0, name,
                any(f["path"].endswith("/source.json") and f.get("changeType") == "ADDED" for f in node["files"]["nodes"]), tuple(f["path"] for f in node["files"]["nodes"]),
                node["headRefOid"], node["isDraft"], frozenset(l["name"] for l in node["labels"]["nodes"]), node["createdAt"], node["updatedAt"], node["id"], node["state"] == "OPEN",
                node["mergedAt"] or "", (node["mergeCommit"] or {}).get("oid") or "", NAMELESS not in (node["body"] or ""), "",
                found if found.get("sha") == node["headRefOid"] and found.get("source") == name and not found.get("kind") == "row" else {}, said["createdAt"] if said else "", report=said["id"] if said else "",
                flows=node["files"]["totalCount"] > len(node["files"]["nodes"]) or any(f["path"].startswith(".github/") for f in node["files"]["nodes"]))


def _pages(states, order, talk):
    after = None
    while True:
        found = ask(PULLS, states=states, order=order, talk=talk, after=after)["repository"]["pullRequests"]
        yield from map(_pull, found["nodes"])
        if not found["pageInfo"]["hasNextPage"]:
            return
        after = found["pageInfo"]["endCursor"]


def opened():
    """Every open pull request with what we said on it, the oldest first. Only for when our own notes are gone."""
    return list(_pages(["OPEN"], {"field": "CREATED_AT", "direction": "ASC"}, True))


def changed(since):
    """Everything that anything happened to since then: opened, pushed, closed, merged. The newest first."""
    found = []
    for pull in _pages(["OPEN", "CLOSED", "MERGED"], {"field": "UPDATED_AT", "direction": "DESC"}, False):
        if pull.touched < since:
            break
        found.append(pull)
    return found


def merged():
    """Everything ever merged. Only for when our own notes are gone."""
    return list(_pages(["MERGED"], {"field": "CREATED_AT", "direction": "ASC"}, False))


def comments(ids):
    """What was written and by whom, from GitHub itself, 100 comments at a time."""
    found = {}
    for n in range(0, len(ids), 100):
        for c in ask(COMMENTS, ids=ids[n:n + 100])["nodes"]:
            thread = re.search(r"/(pull|issues)/(\d+)#", c["url"]) if c and c.get("url") else None
            if thread and c["author"] and c["author"]["__typename"] == "User":
                found[c["id"]] = {"id": c["id"], "thread": int(thread[2]), "body": c["body"], "at": c["createdAt"], "login": c["author"]["login"], "user": c["author"]["databaseId"],
                                  "pull": (c["pullRequest"] or {}).get("id")}
    return found


def heads(numbers):
    """What these pull requests are right now, in one question."""
    if not numbers:
        return {}
    each = " ".join(f"p{int(n)}: pullRequest(number: {int(n)}) {{ state isDraft headRefOid baseRefName }}" for n in numbers)
    said = ask("query($owner: String!, $name: String!) { rateLimit { remaining } repository(owner: $owner, name: $name) { %s } }" % each)["repository"]
    return {int(k[1:]): v for k, v in said.items() if v}


def since(logins):
    """When these accounts were made."""
    if any(not re.fullmatch(r"[A-Za-z0-9-]{1,39}", l) for l in logins):
        raise ValueError("That isn't a GitHub name.")
    each = " ".join(f"u{n}: user(login: $l{n}) {{ createdAt }}" for n in range(len(logins)))
    said = ask("query(%s) { %s }" % (", ".join(f"$l{n}: String!" for n in range(len(logins))), each), **{f"l{n}": l for n, l in enumerate(logins)}) if logins else {}
    return {l: said[f"u{n}"]["createdAt"] for n, l in enumerate(logins) if said.get(f"u{n}")}


def labels():
    return {l["name"]: l["id"] for l in ask(LABELS)["repository"]["labels"]["nodes"]}


def authors(name):
    """The account numbers of everybody whose pull request changed a published source."""
    history = ask(AUTHORS, path=f"places/{name}")["repository"]["ref"]["target"]["history"]["nodes"]
    return {(p["author"] or {}).get("databaseId") for commit in history for p in commit["associatedPullRequests"]["nodes"]} - {None}


def sent(names):
    """For each source, the last pull request with which a person changed it: {"tx/taxes": {"id", "number", "login", "author_id"}}. A program's are left out."""
    found, names = {}, [n for n in names if SOURCE.fullmatch(f"places/{n}")]
    for some in [names[n:n + 25] for n in range(0, len(names), 25)]:
        each = " ".join(f's{n}: history(first: 20, path: "places/{name}") {{ nodes {{ associatedPullRequests(first: 1) {{ nodes {{ id number author {{ login ... on User {{ databaseId }} }} }} }} }} }}' for n, name in enumerate(some))
        said = ask('query($owner: String!, $name: String!) { rateLimit { remaining } repository(owner: $owner, name: $name) { ref(qualifiedName: "refs/heads/main") { target { ... on Commit { %s } } } } }' % each)
        for key, history in said["repository"]["ref"]["target"].items():
            theirs = [p for commit in history["nodes"] for p in commit["associatedPullRequests"]["nodes"] if (p["author"] or {}).get("databaseId")]
            if theirs:
                found[some[int(key[1:])]] = {"id": theirs[0]["id"], "number": theirs[0]["number"], "login": theirs[0]["author"]["login"], "author_id": theirs[0]["author"]["databaseId"]}
    return found


SAY = {"comment": ("addComment", "AddCommentInput!", "commentEdge { node { id } }"), "edit": ("updateIssueComment", "UpdateIssueCommentInput!", "issueComment { id }"),
       "label": ("addLabelsToLabelable", "AddLabelsToLabelableInput!", "clientMutationId"), "unlabel": ("removeLabelsFromLabelable", "RemoveLabelsFromLabelableInput!", "clientMutationId")}


def say(things):
    """Do many things in one request: [(kind, input)]. Returns for each what GitHub made of it, or None when it refused that one."""
    head = ", ".join(f"$v{n}: {SAY[kind][1]}" for n, (kind, _) in enumerate(things))
    body = " ".join(f"m{n}: {SAY[kind][0]}(input: $v{n}) {{ {SAY[kind][2]} }}" for n, (kind, _) in enumerate(things))
    said = ask(f"mutation({head}) {{ {body} }}", **{f"v{n}": given for n, (_, given) in enumerate(things)})
    return [said.get(f"m{n}") for n in range(len(things))]
