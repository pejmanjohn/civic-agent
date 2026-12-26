"""The one job that writes. Checks and reads leave small files. This collects them, asks GitHub only about what changed since the last time, writes the ledger
and live.json, and answers everybody. What GitHub's limits don't allow now waits in keeper.json for the next run, and the most urgent goes first:
agents that wait for an answer, then authors who have something to fix, then the rest."""
import calendar
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from collections import defaultdict
from dataclasses import replace
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import graph
import ledger
import links
import live
import published
import read
import report
import sites
import standing
import weekly
from engine import download, registry, source
from engine.github import ROBOT
from ledger import stamp, when
from report import api

NOTES = "keeper.json"
FRESH = {"at": "", "pulls": {}, "files": [], "seen": [], "people": [], "since": {}, "wrote": [], "quiet": "", "replies": [], "room": {}, "owed": [], "rows": [], "renewed": [], "used": {}, "month": {}, "weekly": {}, "marks": [], "wipe": [], "looked": "", "told": 0, "labels": {}, "days": {}}
LINE_IS_IN = "**`{0}` in the list is better now.** The next agent that takes it starts from what you found out. Thank you."
USED = "https://civic.sh/served.json"
FILES = 100                        # Small files opened in one run. The rest wait for the next.
AN_HOUR, A_RUN = 380, 60           # GitHub allows 500 comments an hour and 80 a minute. The rest is for merges.
OWED = 10_000                      # Records that wait for a publish.
FULL_ROOM = 2000                   # GitHub closes an issue to comments at 2,500.
ENOUGH = 100                       # Points of this hour that stay free, so a merge can always ask.
fetched = {}
OURS = frozenset({*report.LABELS, *standing.READER})
REFUSED = (subprocess.CalledProcessError, subprocess.TimeoutExpired)


def notes(folder):
    """What we knew at the end of the last run, or nothing."""
    path = Path(folder) / NOTES
    held = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    return {**json.loads(json.dumps(FRESH)), **held, "pulls": {int(n): graph.from_plain(p) for n, p in held.get("pulls", {}).items()}}


def newest():
    """The notes, for the other workflows. They only read them."""
    with tempfile.TemporaryDirectory() as folder:
        return notes(branch.files(branch.fetch("live", folder), [NOTES]))


def bring(state, book_folder, at, shown=""):
    """Bring our picture of the pull requests up to date. Returns the ones that went in since the last time. `shown` is the last publish that
    everybody has heard about."""
    def count(day, what):
        state["days"].setdefault(day[:10], {"sent": 0, "merged": 0})[what] += 1

    if not state["at"]:
        found = graph.opened()
        state["people"] = sorted({p.author_id for p in graph.merged() if p.source and p.new and p.author_id and live.TEST not in p.labels})
    else:
        found = graph.changed(stamp(when(state["at"]) - timedelta(minutes=2)))
    merged = []
    for p in reversed(found):
        held = state["pulls"].pop(p.number, None)
        same = held and held.sha == p.sha
        if same:
            p = replace(held, draft=p.draft, labels=p.labels, touched=p.touched, open=p.open, merged=p.merged, commit=p.commit)
        else:
            p = replace(p, pushed=stamp(at) if held or not p.facts else p.checked, report=held.report if held else p.report)
            if p.facts:
                p = replace(p, result=next(iter(sorted(p.labels & set(report.LABELS))), ""), reads=standing.of(ledger.reads_of(book_folder, p.source), p.facts["tree"]))
        if not p.open and p.labels & OURS:
            state["wipe"].append({"id": p.id, "labels": sorted(p.labels & OURS)})
        if p.open:
            state["pulls"][p.number] = p
            if not held and (p.source or p.line):
                count(p.sent, "sent")
        elif p.merged and p.line:
            count(p.merged, "merged")
            if p.source and p.source not in {r["id"] for r in state["rows"]}:              # We knew which line it was before it went in.
                state["rows"].append({"id": p.source, "merged": p.merged})
                state["replies"].append({"subjectId": p.id, "body": LINE_IS_IN.format(p.source), "last": True})
        elif p.merged and p.source and p.author_id == ROBOT:
            count(p.merged, "merged")
            state["renewed"].append({"source": p.source, "merged": p.merged})              # Its first author hears of it, on their own pull request.
        elif p.merged and p.source and p.number not in {o["number"] for o in state["owed"]} and p.id not in state["marks"] and published.TOLD not in p.labels:
            merged.append(p)
            count(p.merged, "merged")
            if not held:
                count(p.sent, "sent")
            state["owed"].append({**{k: v for k, v in p.plain().items() if k in ("number", "id", "source", "new", "author", "author_id", "merged", "commit")}, "first": p.new and live.TEST not in p.labels and p.author_id not in state["people"]})
            if p.new and p.author_id and live.TEST not in p.labels and p.author_id not in state["people"]:
                state["people"].append(p.author_id)
    state["days"] = dict(sorted(state["days"].items())[-9:])
    # Whatever a publish didn't bring to the site within 30 days won't come any more. While nothing is published, everything still can.
    state["owed"] = [o for o in state["owed"] if o["merged"] > min(shown, stamp(at - timedelta(days=30)))][-OWED:]
    state["rows"] = [r for r in state["rows"] if when(r["merged"]) > at - timedelta(days=30)]
    return merged


def stored(state, at):
    """Look for new small files, and return all that wait: {"report": [(run, file number)], "read": [...]}. A file waits in the notes until it is dealt with, because
    it is stored some seconds before its run counts as finished, and because a busy minute or a tired GitHub can leave some over."""
    known = {f["id"] for f in state["files"]} | {int(n[1:]) for n in state["seen"]}
    # Without our notes nobody knows which of the older reads were answered, and answering twice is worse.
    since = stamp(when(state["at"]) - timedelta(minutes=20)) if state["at"] else ""
    for name in ("report", "read"):
        for page in range(1, 11):
            said = api(f"actions/artifacts?name={name}&per_page=100&page={page}")["artifacts"]
            for a in said:
                if a["id"] not in known and not a["expired"] and a["size_in_bytes"] < 400_000 and a["created_at"] >= (since or (stamp(at - timedelta(minutes=10)) if name == "read" else "")):
                    state["files"].append({"name": name, "run": a["workflow_run"]["id"], "id": a["id"], "at": a["created_at"]})
            if len(said) < 100 or said[-1]["created_at"] < since:
                break
    state["files"] = sorted((f for f in state["files"] if when(f["at"]) > at - timedelta(days=1)), key=lambda f: f["id"])
    return {name: [(f["run"], f["id"]) for f in state["files"] if f["name"] == name] for name in ("report", "read")}


def done_with(state, number):
    state["files"] = [f for f in state["files"] if f["id"] != number]
    state["seen"].append(f"a{number}")


def ours_first(state, files, runs, at):
    """As many files as one run may open, and only those that a finished run of ours left. The others don't use up the room. Their run may still be ending, and after
    an hour they were somebody else's."""
    old = {f["id"] for f in state["files"] if when(f["at"]) < at - timedelta(hours=1)}
    for run, number in files:
        if run not in runs and number in old:
            done_with(state, number)
    return [(run, number) for run, number in files if run in runs][:FILES]


def runs_of(workflow, events, wanted):
    """The finished runs of one workflow, back to the ones we want. Anybody can store a file under any name, so a file counts only when one of these runs left it."""
    runs = {}
    for page in range(1, 4):
        said = api(f"actions/workflows/{workflow}/runs?status=completed&per_page=100&page={page}")["workflow_runs"]
        runs.update({r["id"]: r for r in said if r["event"] in events})
        if len(said) < 100 or wanted <= runs.keys():
            break
    return runs


def opened(number, name):
    """The one small file inside. Each is fetched once in a run."""
    if number not in fetched:
        try:
            fetched[number] = api(f"actions/artifacts/{number}/zip", binary=True)
        except subprocess.CalledProcessError as error:
            # Gone, and that is about this one file. Anything else is GitHub asking us to wait.
            if re.search(rb'"status": ?"(404|410)"|HTTP (404|410)', (error.output or b"") + (error.stderr or b"")):
                raise ValueError("The file is gone.") from None
            raise
    raw = fetched[number]
    if name == "report.json":
        return report.unpack(raw)
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if archive.namelist() != [name] or archive.getinfo(name).file_size > 2_000_000:
            raise ValueError("Unexpected archive contents.")
        return json.loads(archive.read(name))


def believed(run, p, label):
    """Is a report our own? GitHub takes a pull_request_target run from main, so nobody else can have written its report. A pull_request run uses the workflow in the
    pull request, so its report counts only when that commit changes one source folder and nothing else. A report that says no is believed from anybody.
    A run that was started by name can only come from the owner or from our own weekly job, for the pull requests that job opens."""
    if run["event"] == "workflow_dispatch" and p.author_id != ROBOT:
        return False
    return run["event"] == "pull_request_target" or run["head_sha"] == p.sha and (bool(p.source) or p.line or label == report.LABELS[1])


def reports(state, book_folder, at, files):
    """Take in what the checks said. A check that ended without a report is only looked for when somebody has waited ten minutes."""
    late = [p for p in state["pulls"].values() if (p.source or p.line) and not p.result and when(p.pushed) < at - timedelta(minutes=10)]
    if not files and not late:
        return
    runs = runs_of("check.yml", ("pull_request_target", "pull_request", "workflow_dispatch"), {run for run, _ in files})
    silent = [r for r in runs.values() if r["conclusion"] in ("failure", "timed_out", "startup_failure")] if late else []
    for id, number in ours_first(state, files, runs, at):
        run = runs[id]
        try:
            doc = opened(number, "report.json")
        except (ValueError, KeyError, zipfile.BadZipFile):
            doc = None
            silent.append(run)
        done_with(state, number)
        if not doc:
            continue
        p = state["pulls"].get(doc["number"])
        if not p or p.sha != doc["sha"]:
            continue
        success = run["conclusion"] == "success"
        _, label = report.about(doc, success, p.ran, p.lines)
        # The newest report counts, because a new title or a second try can change it. While both events are on, the one from main wins.
        sure = run["event"] == "pull_request_target"
        if not believed(run, p, label) or p.sure and not sure:
            continue
        facts = {"sha": doc["sha"], "source": doc["sources"][0]["source"], **doc["sources"][0]["facts"]} if success and len(doc["sources"]) == 1 else {}
        if p.line and facts.get("kind") == "row" and facts["source"][:2] == p.files[0][-6:-4] and source.SOURCE_NAME.fullmatch(facts["source"].partition("/")[2]):
            p = replace(p, source=facts["source"])
        p = replace(p, doc=number, says=hashlib.sha256(report.about(doc, success)[0].encode()).hexdigest()[:12], sure=sure, checked=p.checked or stamp(at), result=label, facts=facts if facts.get("source") == p.source else {})
        if p.facts:
            p = replace(p, reads=standing.of(ledger.reads_of(book_folder, p.source), facts["tree"]))
        state["pulls"][p.number] = p
    for run in silent:
        for p in [p for p in late if p.sha == run["head_sha"] and not state["pulls"][p.number].result]:
            state["pulls"][p.number] = replace(p, doc=0, checked=stamp(at), result=report.LABELS[1])


def scripts(state):
    """What became of the extract.py files that still have to run. GitHub holds one back until the owner approves, when its author is new here.
    A script that didn't simply make the same tables left a small file that says what happened."""
    open_ones = {p.sha: p for p in state["pulls"].values() if p.facts.get("script") == 1 and p.ran != "success"}
    if not open_ones:
        return
    files = api("actions/artifacts?name=script&per_page=100")["artifacts"]
    left = {a["workflow_run"]["id"]: a for a in reversed(files)}
    newest = {run["head_sha"]: run for run in reversed(api("actions/workflows/code.yml/runs?event=pull_request&per_page=100")["workflow_runs"])}
    for sha, p in open_ones.items():
        run = newest.get(sha)
        if not run:
            continue
        ran, lines, file, made = "success" if run["conclusion"] == "success" else "failure", (), left.get(run["id"]), ""
        if not file and len(files) == 100 and files[-1]["created_at"] > run["run_started_at"]:              # Anybody can store a hundred files with this name.
            file = next(iter(api(f"actions/runs/{run['id']}/artifacts?name=script")["artifacts"]), None)
        if run["status"] != "completed":
            ran = "running"
        elif run["conclusion"] in ("action_required", "cancelled", "skipped"):
            ran = "none"
        elif file and file["created_at"] >= run["run_started_at"]:              # An older one is from the try before.
            if file["id"] == p.tried:
                continue
            try:
                ran, lines = report.outcome(opened(file["id"], "script.json") if file["size_in_bytes"] < 10_000 else None)
                made = p.sha if ran == "success" and run["conclusion"] == "success" else ""
            except (ValueError, KeyError, zipfile.BadZipFile):
                ran = "failure"
            p = replace(p, tried=file["id"])
        clear = not p.facts["warnings"] and not p.facts["changes"]
        result = report.LABELS[1] if ran in report.TO_FIX else report.LABELS[0] if ran in ("success", "site") and clear else report.LABELS[2]
        state["pulls"][p.number] = replace(p, ran=ran, lines=lines, result=result, made=made)


def readings(state, book, book_folder, at, lines, files):
    """Answer the agents that asked for a record or read one, and fill in the lines for the ledger. Each comment stands by itself: one that breaks
    something is answered and put away, and never keeps the others waiting."""
    runs, asked = runs_of("read.yml", ("issue_comment",), {run for run, _ in files}) if files else {}, {}
    for id, number in ours_first(state, files, runs, at):
        try:
            left = opened(number, "read.json")
            asked[str(left["comment"])] = {"verdict": left.get("verdict"), "print": left.get("print"), "file": number}
        except (ValueError, KeyError, TypeError, zipfile.BadZipFile):
            done_with(state, number)
    if not asked:
        return
    said = graph.comments(sorted(asked))
    for id, a in asked.items():
        if id not in said:                                                             # Deleted since.
            done_with(state, a["file"])
    knew = {int(k): v for k, v in state["since"].items()}
    new = {c["login"]: c["user"] for c in said.values() if c["user"] not in state["people"] and c["user"] not in knew}
    knew |= {new[login]: since for login, since in graph.since(sorted(new)).items()}
    state["since"] = {str(k): v for k, v in knew.items()}
    day = f"draws/{at.date().isoformat()}.jsonl"

    def answer(c, given):
        draw = read.meant(book, c["user"], given)
        p, verdict = state["pulls"].get(draw["pull"]), asked[c["id"]]["verdict"]
        if verdict is None:
            raise read.No("Something broke on our side while the document was being opened. Nothing is lost. Post the same answer again in a few minutes.")
        if asked[c["id"]]["print"] != read.print_of(c["body"]):
            raise read.No("You changed this comment after it was looked at. Post the answer again as a new one.")
        if draw["pull"] and not p:
            draw = {**draw, "pull": None}              # When it went in as it was, this is a read of a published record, and a doubt shows up on "Today".
        same = p.facts.get("tree") == draw["tree"] if draw["pull"] else read.stands(draw, ())
        if verdict.get("moved") or not same:
            raise read.No("The record changed after you were given it, so this read is about an older one. Write `/read` for a new one. You don't have to wait.")
        if not verdict.get("ok"):
            raise read.No("It can't count yet. Fix this and post it again:\n\n" + read.quoted("\n".join(map(str, verdict.get("problems", []))), draw))
        full, short = read.lines_for(verdict, draw, at)
        text = f"**Read by a second agent, picked by lot:** @{c['login']}. Thank you.\n\n{read.quoted(str(verdict['says']), draw)}"
        json.dumps([full, short], ensure_ascii=False).encode("utf-8")                  # Nothing is written before it is known to fit.
        lines[ledger.file_of(draw["source"])].append(full)
        lines[day].append(short)
        book["done"].append(short)
        if p:
            state["pulls"][p.number] = replace(p, reads=(*p.reads, *standing.of([full], draw["tree"])))
        return text

    def hand_out(c, want):
        known = c["user"] in state["people"] or when(knew.get(c["user"], stamp(at))) < at - timedelta(days=90)
        draw, again = read.lot(book_folder, book, list(state["pulls"].values()), c["user"], c["login"], known, want == "another", at)
        if not again:
            lines[day].append(draw)
            book["draws"].append(draw)
        return read.given(draw, again)

    for c in sorted(said.values(), key=lambda c: (c["at"], c["id"])):
        want, given = read.heard(c["body"])
        thread = state["pulls"].get(c["thread"])
        # On a pull request that went in while an agent read it, the agent still gets an answer. Everywhere else we stay out of it.
        subject = thread.id if thread else state["room"].get("id") if c["thread"] == state["room"].get("number") else c["pull"] if given else None
        parts = []
        for do, wanted in ((answer, given), (hand_out, want)):
            if not subject or not wanted:
                continue
            try:
                parts.append(do(c, wanted))
            except read.No as error:
                parts.append(f"@{c['login']}, {str(error)[0].lower() + str(error)[1:]}")
                if do is answer and thread and thread.facts:             # A run that broke halfway had written the read down, and not here.
                    state["pulls"][thread.number] = replace(thread, reads=standing.of(ledger.reads_of(book_folder, thread.source), thread.facts["tree"]))
            except REFUSED:
                if not parts:
                    return                                               # GitHub is tired. This one and the rest come next time.
                parts.append("There is nothing more to hand out this minute. Write `/read` again in a while.")
            except Exception as error:                                   # Whatever somebody wrote, the next one in line gets an answer.
                print(f"Comment {c['id']} broke something: {type(error).__name__}")
                parts.append(f"@{c['login']}, something in this broke our reader. Please post it again in another form.")
        if parts:
            state["replies"].append({"subjectId": subject, "body": "\n\n".join(parts)})
            state["room"]["count"] = state["room"].get("count", 0) + 2 * (subject == state["room"].get("id"))
        done_with(state, asked[c["id"]]["file"])


def on_the_site(state, book, at):
    """Which of the merged ones civic.sh shows now. The owner can publish from their own computer, and then no workflow knows. A new record's page is there or it
    isn't. A change to an old one can't be seen from here, so it counts once something that went in after it is there."""
    if state["looked"] > stamp(at - timedelta(minutes=9)):
        return []
    down, there = set(ledger.held(book)), []
    new = [o for o in state["owed"] if o["new"] and o["source"] not in down][:10]
    for o in new:
        try:
            with tempfile.TemporaryDirectory() as folder:
                download.fetch(f"https://civic.sh/{o['source']}", Path(folder), limit=5_000_000, seconds=10)
            there.append(o)
        except download.DownloadError:
            continue
    state["looked"] = stamp(at) if new else state["looked"]
    last = max((o["merged"] for o in there), default="")
    return [o["number"] for o in state["owed"] if o in there or not o["new"] and o["source"] not in down and o["merged"] <= last]


def thanks(state, book, at):
    """One comment for each person and publish, on the newest of their pull requests, however many of theirs went on."""
    on = {}
    for line in [*book["on"][state["told"]:], {"at": stamp(at), "pulls": on_the_site(state, book, at)}]:
        mine = [o for o in state["owed"] if o["number"] in line["pulls"]]
        on |= {o["source"]: line["at"] for o in mine if o["new"]}
        for author in dict.fromkeys(o["author_id"] for o in mine):
            theirs = sorted((o for o in mine if o["author_id"] == author), key=lambda o: o["merged"])
            body = published.message(theirs, state["people"])
            if body:
                state["replies"].append({"subjectId": theirs[-1]["id"], "body": body, "last": True})
        state["owed"] = [o for o in state["owed"] if o["number"] not in line["pulls"]]
        state["marks"] += [o["id"] for o in mine]
    state["told"] = len(book["on"])
    return on


def tell_authors(state, room=25):
    """Somebody's record has a new year, and they did nothing for it. One comment on the pull request they sent."""
    now, state["renewed"] = state["renewed"][:room], state["renewed"][room:]
    theirs = graph.sent([one["source"] for one in now])
    for name in dict.fromkeys(one["source"] for one in now):
        if name in theirs and theirs[name]["login"] != os.environ.get("GITHUB_REPOSITORY_OWNER"):
            state["replies"].append({"subjectId": theirs[name]["id"], "last": True, "body": f"**{published.named(registry.place(name.rpartition('/')[0]))} has newer numbers now,** and nobody had to do anything. A program found the "
                                     f"publisher's next file and ran the script you left with this record.\n\n`{name}`"})


def used(state, book, at, lines):
    """In the first days of a month, everybody hears once what their records answered in the last one: on the newest pull request they sent, and nowhere else."""
    month = f"{at.replace(day=1) - timedelta(days=1):%Y-%m}"
    if at.day < 2 or month in {told["month"] for told in book["months"]}:
        return
    held = state["used"] if state["used"].get("month") == month else {"month": month, "looked": "", "left": None, "theirs": {}}
    state["used"] = held
    if held["left"] is None:
        if held["looked"] > stamp(at - timedelta(hours=6)):
            return
        held["looked"] = stamp(at)
        with tempfile.TemporaryDirectory() as folder:
            said = json.loads(download.fetch(f"{USED}?month={month}", Path(folder), limit=2_000_000, seconds=10).path.read_text(encoding="utf-8"))
        if said["month"] != month:
            raise ValueError("Another month.")
        # A count under 5 could point to one person, so nobody hears it.
        held["left"] = {name: n for name, n in said["served"].items() if graph.SOURCE.fullmatch(f"places/{name}") and type(n) is int and n >= 5}
    some = list(held["left"])[:100]
    theirs = graph.sent(some)
    for name in some:
        n, one = held["left"].pop(name), theirs.get(name)
        if one and one["login"] != os.environ.get("GITHUB_REPOSITORY_OWNER"):
            mine = held["theirs"].setdefault(str(one["author_id"]), {"id": one["id"], "number": one["number"], "records": {}})
            mine["records"][name] = n
            if one["number"] > mine["number"]:
                mine.update(id=one["id"], number=one["number"])
    if not held["left"]:              # Written down first. Hearing nothing once is better than hearing it twice.
        lines["months.jsonl"].append({"month": month, "at": stamp(at), "people": len(held["theirs"])})
        state["replies"] += [{"subjectId": mine["id"], "body": answered(mine["records"], month), "last": True} for mine in held["theirs"].values()]
        state["used"] = {}


def answered(records, month):
    """What somebody hears once a month about what they added."""
    best, when_ = sorted(records.items(), key=lambda r: (-r[1], r[0])), f"{calendar.month_name[int(month[5:])]} {month[:4]}"
    if len(best) == 1:
        return f"**Your record was used in {best[0][1]:,} answers in {when_}.** https://civic.sh/{best[0][0]}"
    return "\n".join([f"**Your {len(best):,} records were used in answers in {when_}.** The most used:", "", *(f"- {n:,} answers: https://civic.sh/{name}" for name, n in best[:10])])


def from_the_weekly_job(state, at):
    """What the weekly job saw of the list and of files that are newer than ours. It is one small file, and it is asked for at most every six hours."""
    if state["weekly"].get("looked", "") > stamp(at - timedelta(hours=6)):
        return
    found = {"looked": stamp(at)}
    lines = weekly.lines_left()
    if lines is not None:
        found |= {"gone": sorted(id for id, said in lines.items() if said["misses"] >= 2), "seen": {id: said["seen"] for id, said in sorted(lines.items()) if said["seen"]}}
    stuck = weekly.renewals_left()
    if stuck is not None:
        found["newer"] = stuck
    state["weekly"] = {**{k: v for k, v in state["weekly"].items() if k in ("gone", "seen", "newer")}, **found}


def ours(p):
    """Do we speak on it? The owner's own changes to the code need no comment and no label from us. Somebody else's do, because they have to hear what to change."""
    return bool(p.source) or p.line or p.author != os.environ.get("GITHUB_REPOSITORY_OWNER") and p.result == report.LABELS[1]


def news(p):
    """What our comment would say now, in short. As long as it is what it said last time, nothing is written."""
    return ":".join([p.sha, p.result, p.ran, *([hashlib.sha256(json.dumps([p.says, *p.lines]).encode()).hexdigest()[:12]] if p.says else [])])


def comments(state):
    """The reports that nobody has seen yet: those with something to fix first."""
    due = [p for p in state["pulls"].values() if ours(p) and p.result and p.told != news(p)]
    return sorted(due, key=lambda p: (p.result != report.LABELS[1], p.checked))


def body(p):
    """The whole comment for a pull request. GitHub keeps the report for three days, and extract.py may be let go on later than that."""
    try:
        return report.about(opened(p.doc, "report.json") if p.doc else None, p.result != report.LABELS[1] or p.ran in report.TO_FIX, p.ran, p.lines)[0]
    except (ValueError, KeyError, zipfile.BadZipFile):
        facts = "<!-- civic-facts " + json.dumps(p.facts) + " -->\n" if p.facts else ""
        return (f"{report.MARK}\n{facts}The checks of commit {p.sha[:7]} came out as **{p.result}**. The full report isn't kept any more. Push again for a new one.\n\n"
                + (report.script(p.ran, p.lines) if p.facts.get("script") == 1 else ""))


def speak(state, at):
    """Say as much as GitHub allows, in few requests. What stays unsaid is still in the notes, so the next run goes on with it."""
    hour = stamp(at - timedelta(hours=1))
    state["wrote"] = [w for w in state["wrote"] if w > hour]
    if state["quiet"] > stamp(at):
        return
    room = min(A_RUN, AN_HOUR - len(state["wrote"]))
    urgent = [r for r in state["replies"] if not r.get("last")][:max(0, room)]
    due = comments(state)[:max(0, room - len(urgent))]
    late = [r for r in state["replies"] if r.get("last")][:max(0, room - len(urgent) - len(due))]
    try:
        for some in _tens([*urgent, *late]):
            graph.say([("comment", {"subjectId": r["subjectId"], "body": r["body"]}) for r in some])
            state["replies"] = [r for r in state["replies"] if r not in some]
            state["wrote"] += [stamp(at)] * len(some)
        for some in _tens(due):
            bodies = [body(p) for p in some]
            said = graph.say([("edit", {"id": p.report, "body": b}) if p.report else ("comment", {"subjectId": p.id, "body": b}) for p, b in zip(some, bodies)])
            for p, answer in zip(some, said):
                node = ((answer or {}).get("commentEdge") or {}).get("node") or (answer or {}).get("issueComment") or {}
                if node.get("id"):
                    state["pulls"][p.number] = replace(p, report=node["id"], told=news(p))
            state["wrote"] += [stamp(at)] * len(some)
        mark(state)
    except REFUSED as error:
        # GitHub said slow down. It asks for at least a minute, and more when it happens again.
        state["quiet"] = stamp(at + timedelta(minutes=5))
        print("GitHub asked us to slow down.", str(getattr(error, "output", b"") or b"")[:300])


def _tens(items):
    return [items[n:n + 10] for n in range(0, len(items), 10)]


def mark(state):
    """Make the labels say what we know. They are for whoever looks at the page. No decision here reads them."""
    names, things, after = {*OURS, published.TOLD}, [], []
    pulls = [p for p in state["pulls"].values() if ours(p)]
    if not state["marks"] and not state["wipe"] and all(standing.labels(p) == p.labels & names for p in pulls):
        return
    if not names <= state["labels"].keys():
        there = graph.labels()
        for name in sorted(names - there.keys()):
            api("labels", "POST", {"name": name, "color": "ededed"})
        state["labels"] = {n: i for n, i in graph.labels().items() if n in names}
    for p in pulls:
        want, have = standing.labels(p), p.labels & names
        if want != have:
            things += [("label", {"labelableId": p.id, "labelIds": [state["labels"][n] for n in sorted(want - have)]})] * bool(want - have)
            things += [("unlabel", {"labelableId": p.id, "labelIds": [state["labels"][n] for n in sorted(have - want)]})] * bool(have - want)
            after.append(replace(p, labels=p.labels - names | want))
        if len(things) > 60:
            break
    for id in state["marks"]:
        things.append(("label", {"labelableId": id, "labelIds": [state["labels"][published.TOLD]]}))
    for w in state["wipe"]:                      # It is closed, and nobody waits for anything there any more.
        things.append(("unlabel", {"labelableId": w["id"], "labelIds": [state["labels"][n] for n in w["labels"]]}))
    for some in [things[n:n + 25] for n in range(0, len(things), 25)]:
        graph.say(some)
    state["marks"], state["wipe"] = [], []
    state["pulls"].update({p.number: p for p in after})


def reading_room(state):
    """The issue where an agent without a pull request asks for a record. It is made when the first record is on its way, and a full one is closed for a new one."""
    if not state["room"] and not any(p.source for p in state["pulls"].values()) and not state["people"]:
        return
    if not state["room"] or state["room"]["count"] >= FULL_ROOM:
        old = state["room"]
        held = None if old else next((i for i in report.pages("issues?state=open&creator=github-actions%5Bbot%5D") if (i["body"] or "").startswith(read.ROOM)), None)
        made = held or api("issues", "POST", {"title": "Reading room", "body": published.ROOM_SAYS})
        state["room"] = {"number": made["number"], "id": made["node_id"], "count": made.get("comments") or 0}
        if old:
            api(f"issues/{old['number']}", "PATCH", {"state": "closed"})


def main(at=None):
    at = at or ledger.now()
    with tempfile.TemporaryDirectory() as notes_folder, tempfile.TemporaryDirectory() as book_folder:
        branch.files(branch.fetch("live", notes_folder), [NOTES, "live.json", "history.csv"])
        state = notes(notes_folder)
        book = ledger.load(branch.fetch(ledger.NAME, book_folder), at)
        merged = bring(state, book_folder, at, max((line["at"] for line in book["on"][:state["told"]]), default=""))
        results = {p.number: p.checked for p in state["pulls"].values()}
        if graph.left["points"] < ENOUGH:
            return print("GitHub's limit for this hour is close. The next run goes on from here.")
        reading_room(state)
        lines = defaultdict(list)
        fetched.clear()
        files = {}
        for do in (lambda: files.update(stored(state, at)), lambda: readings(state, book, book_folder, at, lines, files.get("read", [])),          # Agents that wait come first.
                   lambda: reports(state, book_folder, at, files.get("report", [])), lambda: scripts(state)):
            try:
                do()
            except REFUSED as error:
                print("GitHub's limit for this hour is used up. The rest waits.", str(getattr(error, "output", b"") or b"")[:200])
        for do in (lambda: used(state, book, at, lines), lambda: tell_authors(state), lambda: from_the_weekly_job(state, at), lambda: sites.from_the_month(state, at)):
            try:
                do()
            except (*REFUSED, ValueError, KeyError, TypeError, AttributeError, zipfile.BadZipFile, download.DownloadError) as error:
                print(f"Something that isn't urgent has to wait: {type(error).__name__}.")
        if lines:
            # Before the answers, so nobody is told about a draw that isn't written down.
            branch.add(ledger.NAME, "Records were handed out and read", lambda folder: [ledger.write(folder, file, *some) for file, some in lines.items()])
        on = thanks(state, book, at)
        sent = False
        for do in (lambda: sites.collect(state, book, at, opened), lambda: links.collect(state, set(ledger.held(book)), at)):
            try:
                sent |= do()
            except REFUSED as error:
                print("What people sent for their towns has to wait.", str(getattr(error, "output", b"") or b"")[:200])
        speak(state, at)
        try:              # After the agents that wait for an answer.
            if state["quiet"] <= stamp(at):
                state["wrote"] += [stamp(at)] * links.answer(state, at, min(10, AN_HOUR - len(state["wrote"])))
        except REFUSED as error:
            print("The senders have to wait.", str(getattr(error, "output", b"") or b"")[:200])
        state["at"], state["seen"] = stamp(at), state["seen"][-5000:]
        live.write(notes_folder, at, state, merged, book, on)
        (Path(notes_folder) / NOTES).write_text(json.dumps({**state, "pulls": {n: p.plain() for n, p in state["pulls"].items()}}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        # For whoever opens the run to see what it did.
        checked = sum(p.checked != results.get(p.number, "") for p in state["pulls"].values())
        day = [line for file, some in lines.items() if file.startswith("draws/") for line in some]
        read_again = sum("done" in line for line in day)
        print(f"{len(state['pulls'])} open, {len(merged)} went in, {checked} reports, {len(day) - read_again} handed out to read, {read_again} read again, "
              f"{sum(w == stamp(at) for w in state['wrote'])} comments written, {len(state['replies']) + len(comments(state))} still to write, {len(state['owed'])} not on the site yet, "
              f"{graph.left['points']} points left this hour.")
        if "BUSY" in os.environ and (merged or lines or checked or sent or stamp(at) in state["wrote"] or any(p.pushed == stamp(at) for p in state["pulls"].values())):
            Path(os.environ["BUSY"]).touch()             # stay.py looks again soon.
        return branch.save("live", notes_folder, "What is happening now", alone=True)


if __name__ == "__main__":
    ledger.calmly(main)
