"""Pull requests, 50 at a time. A workflow may ask GitHub 1,000 things an hour, and 300 pull requests asked about one by one would use that up."""
import json
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from engine import registry, source
from report import MARK, PUBLISHED, facts_in

SOURCE = re.compile(r"places/(?:[a-z0-9-]+/){1,4}[a-z0-9-]+")
FIELDS = """number isDraft createdAt updatedAt mergedAt headRefOid mergeCommit { oid }
  author { __typename login ... on User { databaseId } }
  labels(first: 20) { nodes { name } }
  files(first: 20) { totalCount nodes { path changeType } }
  comments(first: 20) @include(if: $talk) { nodes { author { __typename login } body createdAt } }"""
PULLS = """query($owner: String!, $name: String!, $after: String, $talk: Boolean!, $states: [PullRequestState!], $order: IssueOrder!) {
  rateLimit { remaining cost }
  repository(owner: $owner, name: $name) {
    pullRequests(states: $states, baseRefName: "main", first: 50, after: $after, orderBy: $order) {
      pageInfo { hasNextPage endCursor }
      nodes { %s } } } }""" % FIELDS
MINE = """query($login: String!, $search: String!) {
  user(login: $login) { createdAt }
  search(query: $search, type: ISSUE, first: 100) { nodes { ... on PullRequest { mergedAt files(first: 20) { totalCount nodes { path } } } } } }"""
AUTHORS = """query($owner: String!, $name: String!, $path: String!) {
  repository(owner: $owner, name: $name) { ref(qualifiedName: "refs/heads/main") { target { ... on Commit {
    history(first: 20, path: $path) { nodes { associatedPullRequests(first: 1) { nodes { author { ... on User { databaseId } } } } } } } } } } }"""
left = {"points": 1000}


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
    merged: str
    commit: str
    facts: dict              # {} until the newest commit has been checked
    checked: str
    on: str

    @property
    def place(self):
        return registry.place(self.source.rpartition("/")[0])

    @property
    def record(self):
        return source.SOURCE_NAME.fullmatch(self.source.rpartition("/")[2])[1]


def ask(query, **values):
    if "$owner" in query:
        values["owner"], values["name"] = os.environ["GITHUB_REPOSITORY"].split("/")
    said = json.loads(subprocess.run(["gh", "api", "graphql", "--input", "-"], stdout=subprocess.PIPE, timeout=60, check=True,
                                     input=json.dumps({"query": query, "variables": values}).encode()).stdout)
    if said.get("errors"):
        raise ValueError("GitHub answered with an error.")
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
    author = node["author"] or {}
    ours = [c for c in (node.get("comments") or {"nodes": []})["nodes"]
            if c["author"] and (c["author"]["__typename"], c["author"]["login"]) == ("Bot", "github-actions")]
    said = next((c for c in ours if c["body"].startswith(MARK)), None)
    found = facts_in(said["body"]) if said else {}
    name = source_of(node["files"])
    return Pull(node["number"], author.get("login") or "", author.get("databaseId") or 0, name,
                any(f["path"].endswith("/source.json") and f.get("changeType") == "ADDED" for f in node["files"]["nodes"]), tuple(f["path"] for f in node["files"]["nodes"]), node["headRefOid"], node["isDraft"], frozenset(l["name"] for l in node["labels"]["nodes"]),
                node["createdAt"], node["updatedAt"], node["mergedAt"] or "", (node["mergeCommit"] or {}).get("oid") or "",
                found if found.get("sha") == node["headRefOid"] and found.get("source") == name else {}, said["createdAt"] if said else "",
                next((c["createdAt"] for c in ours if c["body"].startswith(PUBLISHED)), ""))


def _pages(states, order, talk):
    after = None
    while True:
        found = ask(PULLS, states=states, order=order, talk=talk, after=after)["repository"]["pullRequests"]
        yield from map(_pull, found["nodes"])
        if not found["pageInfo"]["hasNextPage"]:
            return
        after = found["pageInfo"]["endCursor"]


def opened(talk=True):
    """Every open pull request, the oldest first."""
    return list(_pages(["OPEN"], {"field": "CREATED_AT", "direction": "ASC"}, talk))


def merged(since="", talk=True):
    """Merged ones that anything happened to since then, the newest first."""
    found = []
    for pull in _pages(["MERGED"], {"field": "UPDATED_AT", "direction": "DESC"}, talk):
        if pull.touched < since:
            break
        found.append(pull)
    return found


def person(login):
    """When somebody's account was made, and the sources they have sent and got in."""
    if not re.fullmatch(r"[A-Za-z0-9-]{1,39}", login):
        raise ValueError("That isn't a GitHub name.")
    said = ask(MINE, login=login, search=f"repo:{os.environ['GITHUB_REPOSITORY']} is:pr author:{login}")
    sent = [(source_of(n["files"]), bool(n["mergedAt"])) for n in said["search"]["nodes"] if n]
    return {"since": said["user"]["createdAt"], "sent": {s for s, _ in sent if s}, "in": {s for s, there in sent if s and there}}


def authors(name):
    """The account numbers of everybody whose pull request changed a published source."""
    history = ask(AUTHORS, path=f"places/{name}")["repository"]["ref"]["target"]["history"]["nodes"]
    return {(p["author"] or {}).get("databaseId") for commit in history for p in commit["associatedPullRequests"]["nodes"]} - {None}
