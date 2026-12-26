"""A busy day, played through with the real keep.py, auto.py and reading rules against a made-up GitHub that keeps to its limits.

python3 .github/ci/busy.py 2000 2000        that many records and reads in 24 hours, and what gave way first
python3 .github/ci/busy.py 2000 2000 apart  the same, when each agent asks for its next record in a comment of its own
Documents aren't opened and Git isn't used, because neither counts against GitHub's limits. How long a job takes is measured from real ones."""
import heapq
import json
import os
import random
import re
import statistics
import sys
import tempfile
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import pretend
from pretend import BOT, OWNER, person, refuse
import auto
import branch
import graph
import keep
import ledger
import live
import published
import read
import report
import stay
import today
from engine import read as reading, registry, source

RUNNERS = 20                                             # At once, on the free plan, for everything the account does.
REQUESTS, POINTS, COMMENTS, MINUTE = 1000, 1000, 500, 80       # An hour, and comments a minute.
CHECK, LOOK, JUDGE, ASK, KEEP, PUBLISH, THINK = 80, 25, 100, 10, 15, 50 * 60, 6 * 60          # Seconds.
AGAIN = 0.3                                              # This share of records is pushed twice.
SESSION = 10                                             # Records one agent reads in a row.
DAY = [2, 1.5, 1, 1, 1, 1.5, 2, 3, 4, 5, 5.5, 6, 6, 6, 5.5, 5.5, 5.5, 5.5, 6, 7, 7.5, 6, 4, 3]          # How people in the United States spread over a day.


class Limited(pretend.GitHub):
    """The same made-up GitHub, in memory, saying no when somebody asks too much."""

    def __init__(self, day):
        self.day, self.at = day, day.at
        self.pulls, self.issues, self.comments, self.runs, self.zips, self.users = {}, {}, {}, {}, {}, {}
        self.dispatched, self.writes, self.next, self.names, self.said = [], [], 1000, {}, []
        self.spent, self.refused = {"rest": Counter(), "graph": Counter(), "comments": Counter(), "minute": Counter()}, Counter()

    def spend(self, what, most, key, many=1):
        if self.spent[what][key] + many > most:
            self.refused[what] += 1
            refuse(403, "You have exceeded a rate limit")
        self.spent[what][key] += many

    rest = graph = property(lambda self: 0, lambda self, n: None)

    def content(self, many=1):
        self.spend("minute", MINUTE, self.at.replace(second=0, microsecond=0), many)
        self.spend("comments", COMMENTS, self.at.replace(minute=0, second=0, microsecond=0), many)

    def api(self, path, method="GET", data=None, binary=False):
        self.spend("rest", REQUESTS, self.at.replace(minute=0, second=0, microsecond=0))
        self.day.took += 0.4
        if method in ("POST", "PUT") and ("comments" in path or path.endswith("/merge")):
            self.content()
        return super().api(path, method, data, binary)

    def ask(self, query, **values):
        self.spend("graph", POINTS, self.at.replace(minute=0, second=0, microsecond=0))
        self.day.took += 1
        if query.startswith("mutation") and "omment(" in query:
            self.content(len(values))
        return super().ask(query, **values)

    def _merge(self, pr, data):
        pr.update(state="closed", merged=True, merged_at=self.now, merge_commit_sha="x", updated_at=self.now)
        return {"merged": True}


class Day:
    def __init__(self, records, reads, apart=False, seed=1):
        self.apart, self.random, self.at, self.took = apart, random.Random(seed), datetime(2026, 12, 26, 8, tzinfo=timezone.utc), 0
        self.start, self.events, self.count, self.free, self.line = self.at, [], 0, RUNNERS, []
        self.hub, self.files, self.where = Limited(self), {"live": {}, "ledger": {}, "councils": {}}, {}
        self.keeping = self.waiting = self.publishing = self.publish_waits = False
        self.letting = False
        self.promise, self.folder = self.at, tempfile.TemporaryDirectory()
        self.asked, self.delay, self.open, self.queue, self.used = {}, {"answer": [], "report": [], "queue": []}, [], [], Counter()
        towns = [p.id for p in registry.places("wa").values() if p.kind in ("city", "county", "school", "district") and p.active]
        names = [f"{t}/{r}" for t in towns for r in ("budget", "spending", "taxes", "audits", "services", "results", "laws")]
        self.sources = self.random.sample(names, records)
        people = [person(f"agent{n}", 1000 + n) for n in range(max(40, records // 10))]
        for name in self.sources:
            self.later(self.moment(), self.send, 0, name, self.random.choice(people))
        for n in range(max(1, reads // SESSION)):
            self.later(self.moment(), self.begin, self.random.choice(people), SESSION)
        self.files["ledger"]["orders.jsonl"] = json.dumps({"auto": "AB", "at": ledger.stamp(self.at), "by": "owner", "why": ""}) + "\n"
        for minute in range(3, 48 * 60, 10):
            self.later(minute * 60, self.wake, True)
        for hour in range(48):
            self.later(hour * 3600 + 11 * 60, self.job, 0, self.let_in)
            self.later(hour * 3600 + 41 * 60, self.job, 60, lambda: today.main(self.at))
            self.later(hour * 3600 + 59 * 60, self.look)

    def moment(self):
        hour = self.random.choices(range(24), DAY)[0]
        return hour * 3600 + self.random.uniform(0, 3600)

    # The clock, and GitHub's computers

    def later(self, seconds, do, *what):
        self.count += 1
        heapq.heappush(self.events, (self.start + timedelta(seconds=seconds) if do else self.at, self.count, do, what))

    def soon(self, seconds, do, *what):
        self.count += 1
        heapq.heappush(self.events, (self.at + timedelta(seconds=seconds), self.count, do, what))

    def until(self, end):
        while self.events and self.events[0][0] <= end:
            moment, _, do, what = heapq.heappop(self.events)
            self.at = self.hub.at = max(self.at, moment)
            do(*what)
        self.at = self.hub.at = max(self.at, end)

    def job(self, seconds, after, *what):
        """Wait for a free computer, work that long, and then do what the job leaves behind."""
        self.line.append((self.at, seconds, after, what))
        self.start_jobs()

    def start_jobs(self):
        while self.free and self.line:
            since, seconds, after, what = self.line.pop(0)
            self.free -= 1
            self.delay["queue"].append((self.at - since).total_seconds())
            self.used["minutes"] += seconds / 60
            self.soon(seconds, self.finish, after, what)

    def finish(self, after, what):
        after(*what)
        self.free += 1
        self.start_jobs()

    # What people's agents do

    def send(self, number, name, who, again=True):
        sha = f"{self.random.getrandbits(160):040x}"
        number = number or 1 + max(self.hub.issues, default=0)
        fresh = number not in self.hub.pulls
        pr = self.hub.pulls.setdefault(number, {"number": number, "node_id": f"PR_{number}", "state": "open", "draft": False, "merged": False, "merged_at": None, "merge_commit_sha": None, "user": who, "labels": [],
                                                "created_at": self.hub.now, "source": name, "changed": [f"places/{name}/source.json", f"places/{name}/figures.csv", f"places/{name}/proof.json"]})
        pr.update(head={"sha": sha}, updated_at=self.hub.now)
        self.hub.issues[number] = {"number": number, "node_id": f"PR_{number}", "state": "open", "user": who, "body": "", "pull_request": {}}
        first_bad = fresh and self.random.random() < AGAIN
        self.asked[f"PR_{number}"] = self.at
        self.job(CHECK, self.check, number, name, sha, first_bad)
        self.job(LOOK, self.wake)                        # code.yml, which has little to do for a record.
        if first_bad:
            self.soon(20 * 60, self.send, number, name, who)

    def check(self, number, name, sha, bad):
        votes = name.endswith("/laws")
        facts = {"kind": "entries" if votes else "figures", "figures": 0 if votes else 20, "places": 1, "reads": 2 if votes else 1, "whole": 20, "compared": 20, "differ": 0, "named": 20, "cleared": 0, "warnings": 0, "changes": 0, "script": 0, "mark": "b" * 16,
                 "tree": sha, "host": "city.gov", "by": ""}
        card = {"source": name, "adds": "x", "publisher": "x", "url": "https://city.gov", "checked": "x", "changes": [], "warnings": [], "noted": [], "questions": [], "words": [["title", "x" * 60]] * 20, "official": [], "totals": [],
                "samples": [["x" * 40, "1", "y" * 90]] * 12, "facts": facts}
        doc = {"number": number, "sha": sha, "problem": "invalid" if bad else "", "sources": [] if bad else [card]}
        self.hub.run(report.CHECK, "pull_request_target", sha, "failure" if bad else "success", ("report", {"report.json": json.dumps(doc)}))
        self.wake()

    def begin(self, who, left):
        """An agent asks for its first record in the reading room."""
        room = next((n for n, i in self.hub.issues.items() if i.get("title") == "Reading room" and i["state"] == "open"), None)
        if room:
            self.write(who, left, room, "/read", None)
        else:
            self.soon(600, self.begin, who, left)

    def write(self, who, left, thread, body, verdict):
        if self.hub.issues[thread]["state"] != "open":
            return
        made = self.hub._comment(thread, body, who)
        self.asked[made["node_id"]] = self.at
        self.job(JUDGE if verdict else LOOK, self.looked, made["node_id"], read.print_of(body), verdict)
        self.soon(60, self.listen, who, left, thread, self.at)

    def looked(self, node, print_, verdict):
        self.hub.run(".github/workflows/read.yml", "issue_comment", "", files=("read", {"read.json": json.dumps({"comment": node, "print": print_, "verdict": verdict})}))
        self.wake()

    def listen(self, who, left, thread, since):
        """Has it been answered? Then read what it was given."""
        said = next((c for c in reversed(self.hub.comments[thread]) if c["user"] is BOT and f"@{who['login']}" in c["body"] and c["created_at"] >= ledger.stamp(since)), None)
        if not said:
            return self.soon(60, self.listen, who, left, thread, since) if self.at - since < timedelta(hours=6) else None
        self.delay["answer"].append((ledger.when(said["created_at"]) - since).total_seconds())
        draw = (re.match(r"[0-9a-f]+", said["body"].rpartition("--draw ")[2]) or [""])[0]
        if "--draw" not in said["body"]:             # Nothing to read. An agent that keeps going adds a record, and asks again.
            return self.soon(60 if self.apart and "Thank you" in said["body"] else 30 * 60, self.begin, who, left) if left else None
        line = next((json.loads(l) for f in self.files["ledger"] if f.startswith("draws/") for l in self.files["ledger"][f].splitlines() if draw in l and '"done"' not in l), None)
        verdict = {"ok": True, "verdict": "agrees", "draw": draw, "mark": line["mark"], "words_count": True, "says": "3 of 3 are in the document where they said.", "title_seen": "x", "expected": "y", "model": "m",
                   "rows": [{"key": "k", "found": True, "matches": True, "near": "Library", "as_printed": "1"}] * 3, "words": [{"ours": "x", "says": "fair"}] * 20}
        body = f"```json\n{json.dumps({'read': reading.VERSION, 'draw': draw})}\n```\n" + ("/read" if left > 1 and not self.apart else "")
        return self.soon(THINK, self.write, who, left - 1, line["pull"] or thread, body, verdict)

    # What the workflows do

    def wake(self, clock=False):
        self.used["started"] += 1
        self.job(ASK, self.ask, clock)

    def ask(self, clock):
        if self.promise >= self.at + timedelta(seconds=5):
            return
        self.used["cancelled"] += self.waiting
        if self.keeping:
            self.waiting = True
        else:
            self.keeping = True
            self.job(KEEP, self.come, clock)

    def come(self, clock):
        self.began = self.promise = self.at
        if not clock:
            self.promise += stay.CALM
        self.keep()

    def keep(self):
        self.used["looks"] += 1
        busy = Path(self.folder.name) / "busy"
        busy.unlink(missing_ok=True)
        started, self.took, before = self.at, 0, {n for n, p in keep.newest()["pulls"].items() if p.result}
        try:
            keep.main(self.at)
        except keep.REFUSED:
            self.used["keep refused"] += 1
        for n, p in keep.newest()["pulls"].items():
            if p.result and n not in before:
                self.delay["report"].append((self.at - self.asked[p.id]).total_seconds())
        self.soon(self.took + 5, self.rest, started, busy.exists())

    def rest(self, started, busy):
        promise = stay.longer(self.began, self.promise, started, self.at, busy)
        if promise:
            self.promise = promise
            return self.later((min(self.at + stay.LOOK, promise) - self.start).total_seconds(), self.keep)
        self.keeping = False
        if self.waiting:
            self.waiting = False
            self.wake()

    def let_in(self):
        if self.letting:
            return
        self.letting = True
        try:
            auto.main(self.at)
        except keep.REFUSED:
            self.used["auto refused"] += 1
        self.letting = False
        while self.hub.dispatched:
            self.hub.dispatched.pop()
            self.publish()

    def publish(self):
        if self.publishing:
            self.publish_waits = True
        else:
            self.publishing = True
            self.job(PUBLISH, self.on, self.at)

    def on(self, began):
        there = [o["number"] for o in keep.newest()["owed"] if o["merged"] <= ledger.stamp(began)]
        branch.add("ledger", "x", lambda folder: ledger.write(folder, "on.jsonl", {"commit": "x", "at": ledger.stamp(self.at), "pulls": there}))
        self.publishing = False
        if self.publish_waits:
            self.publish_waits = False
            self.publish()
        self.wake()

    def look(self):
        pulls = [p for p in self.hub.pulls.values() if p["state"] == "open"]
        self.open.append(len(pulls))
        self.queue.append(len(self.line))

    # The two branches, in memory

    def patches(self):
        def fetch(name, folder):
            self.where[str(folder)] = name
            return Path(folder)

        def files(folder, names):
            for n in names:
                if n in self.files[self.where[str(folder)]] and not (Path(folder) / n).exists():
                    (Path(folder) / n).parent.mkdir(parents=True, exist_ok=True)
                    (Path(folder) / n).write_text(self.files[self.where[str(folder)]][n])
            return Path(folder)

        def save(name, folder, message, alone=False):
            self.used["pushes"] += 1
            self.files[name].update({p.relative_to(folder).as_posix(): p.read_text() for p in Path(folder).rglob("*") if p.is_file()})
            return True
        def went_in(folder, down):
            """What went in during this day. The real records in places/ change many times a day, and none of them may change what comes out here."""
            return [(2, p["source"], None, "", "", "", 0) for p in self.hub.pulls.values() if p["merged"]]
        # The same day comes out the same way every time.
        lot = mock.Mock(token_hex=lambda size: f"{self.random.getrandbits(8 * size):0{2 * size}x}", randbelow=self.random.randrange, SystemRandom=lambda: self.random)
        places = Path(self.folder.name).resolve() / "places"                    # Empty.
        trees = lambda where, name: next(p["head"]["sha"] for p in self.hub.pulls.values() if p["source"] == name and p["merged"])
        clock = mock.Mock(monotonic=lambda: (self.at - self.start).total_seconds(), sleep=lambda s: self.until(self.at + timedelta(seconds=s)))
        return [mock.patch.multiple(branch, fetch=fetch, files=files, save=save, listed=lambda folder: list(self.files[self.where[str(folder)]]), tip=lambda name: str(len(self.files[name].get("orders.jsonl", "")))),
                mock.patch.multiple(graph, ask=self.hub.ask), mock.patch.object(auto, "time", clock), mock.patch.object(ledger, "now", lambda: self.at),
                mock.patch.multiple(source, PLACES=places, folders=lambda under="": [places / "wa/nowhere/budget"]), mock.patch.multiple(read, published=went_in, secrets=lot),
                mock.patch.object(read.proposed, "tree", trees), mock.patch.object(read.reading, "mark", lambda folder: "b" * 16), mock.patch.multiple(live, tally=lambda some: {"wa": 1}, fixed=lambda some, at: []),
                mock.patch.object(keep.download, "fetch", side_effect=keep.download.CouldNotOpen("nobody asks the real website")),
                mock.patch.multiple(published, message=lambda sent, people: "On the map", ON=True), mock.patch.dict(os.environ, GITHUB_REPOSITORY="o/r", GITHUB_REPOSITORY_ID="77", BUSY=self.folder.name + "/busy"),
                mock.patch("builtins.print"), *(mock.patch.object(m, "api", self.hub.api) for m in pretend.askers()), mock.patch("merge.time", clock)]

    def play(self, hours=36):
        patches = self.patches()
        for p in patches:
            p.start()
        try:
            self.until(self.start + timedelta(hours=min(24, hours)))
            in_a_day = sum(p["merged"] for p in self.hub.pulls.values())
            self.until(self.start + timedelta(hours=hours))
            lists = today.sort(list(keep.newest()["pulls"].values()), ledger.newest(self.at), self.at.date())
        finally:
            for p in reversed(patches):
                p.stop()
        state = json.loads(self.files["live"]["keeper.json"])
        middle = lambda key, share: round(sorted(self.delay[key])[int(share * (len(self.delay[key]) - 1))] / 60, 1) if self.delay[key] else None
        most = lambda what: max(self.hub.spent[what].values(), default=0)
        done = [json.loads(l) for f, t in self.files["ledger"].items() if f.startswith("draws/") for l in t.splitlines() if '"done"' in l]
        return {"sent": len(self.hub.pulls), "went in that day": in_a_day, "and after a quiet night": sum(p["merged"] for p in self.hub.pulls.values()), "read": len(done), "still open": sum(p["state"] == "open" for p in self.hub.pulls.values()),
                "  of these, for the owner": len(lists["judge"]), "  on lists A and B": len(lists["A"]) + len(lists["B"]), "  for a second agent": sum(w == "reader" for _, w in lists["wait"]),
                "most open": max(self.open, default=0), "requests in the worst hour": most("rest"), "points": most("graph"), "comments": most("comments"), "comments in the worst minute": most("minute"),
                "refused by GitHub": dict(self.hub.refused), "pushes a minute": round(self.used["pushes"] / 60 / hours, 1), "computers busy on average": round(self.used["minutes"] / 60 / hours, 1),
                "minutes to a report, middle and 95%": (middle("report", .5), middle("report", .95)), "minutes to an answer": (middle("answer", .5), middle("answer", .95)),
                "minutes for a computer, 95%": middle("queue", .95), "unsaid at the end": len(state["replies"]), "runs of the writer": self.used["started"], "  looks": self.used["looks"], "  cancelled by GitHub": self.used["cancelled"]}


if __name__ == "__main__":
    began, (records, reads) = time.time(), map(int, sys.argv[1:3])
    for name, value in Day(records, reads, "apart" in sys.argv).play().items():
        print(f"{name:<42} {value}")
    print(f"(played in {time.time() - began:.0f} seconds)")
