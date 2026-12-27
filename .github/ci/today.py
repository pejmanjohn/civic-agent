"""The owner's one issue, "Today", written again when something happens. It lists what went in by itself, what can go in together, what is the owner's to judge, and what can wait."""
import csv
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import auto
import branch
import handed
import keep
import ledger
import links
import live
import sites
import standing
from engine import registry, source
from ledger import stamp, when
from report import api, literal, pages, table

MARK = "<!-- civic-today -->"
LISTS = re.compile(r"<!-- civic-lists (\{[^<>]*\}) -->")
WEEKLY = ".github/workflows/weekly.yml"
MONTHLY = ".github/workflows/monthly.yml"
CORRECTED = {"figures.csv", "figures.csv.gz", "proof.json", "corrections.csv"}
MOST = 100                 # One batch takes a few minutes to merge.
QUIET = timedelta(days=3)

# Which list a pull request goes in

def near_election(day):
    """The 60 days before a November election. Other election days differ by town, and nothing here knows them."""
    first = date(day.year, 11, 1)
    votes = first + timedelta(days=(7 - first.weekday()) % 7 + 1)
    return timedelta(0) <= votes - day <= timedelta(days=60)


def sort(pulls, book, day):
    """{"A": links, "B": figures a second agent read, "C": corrections, "judge": the owner's, "wait": why each of the others waits}"""
    found = {"A": [], "B": [], "C": [], "judge": [], "wait": []}
    doubles, down = Counter(p.source for p in pulls if p.source and not p.draft), set(ledger.held(book))
    states = {source.source_id(f).split("/")[0] for f in source.folders()}
    for p in pulls:
        want = standing.labels(p)
        if p.flows and not p.draft:              # GitHub runs the check that the pull request brings. Its green says what it wants to say.
            found["judge"].append((p, "It changes something in .github, where the checks are, or more files than we are shown. Its green check can be its own. Read those lines before you merge it, or close it."))
        elif p.draft or "waiting on contributor" in want:
            found["wait"].append((p, "author"))
        elif not p.result:
            found["wait"].append((p, "check"))
        elif not p.source or p.source.startswith("us/"):
            found["judge"].append((p, "It changes shared files." if not p.source else "A national file."))
        elif p.source in down:
            found["judge"].append((p, f"You are holding it. To let it go on: \x60release {p.source}\x60"))
        elif not p.facts:
            found["judge"].append((p, "Its check ran out of time, or its report is too long to show here."))
        elif want & {"two numbers", "disputed"}:
            found["judge"].append((p, "The document has two different numbers." if "two numbers" in want else "The second agent found something else in the document, or a label that misleads."))
        elif "waiting for a reader" in want:
            found["wait"].append((p, "reader"))
        else:
            letter, why = batch(p, p.facts, "ready" in want, doubles[p.source], states, day)
            found[letter].append((p, why))
    return found


def batch(p, facts, ready, doubles, states, day):
    touched = {f.rpartition("/")[2] for f in p.files}
    correction = not p.new and "corrections.csv" in touched and touched <= CORRECTED and 0 < facts["changes"] <= 10
    if facts["kind"] == "row":
        return ("B", "") if ready and not facts["warnings"] else ("judge", "A line of the list with something to look at.")
    if facts["kind"] == "entries" or p.record in ("officials", "meetings"):
        return "judge", "It names people in office."
    if p.record == "payments":
        return "judge", "Payments can hold private people's names."
    if p.place.kind == "tribe":
        return "judge", "A tribal nation's own record."
    if doubles > 1:
        return "judge", "Two were sent for the same record."
    if p.place.state not in states:
        return "judge", f"The first record from {registry.place(p.place.state).name}."
    # What a program couldn't settle, an agent has answered by now. Its places and its script are the ones that are in already, so a large one goes on the list, too.
    if facts.get("renewal") and ready and not facts["warnings"] and not facts["changes"] and not near_election(day):
        return "B", ""
    if facts["places"] >= 1000:
        return "judge", f"It covers {facts['places']:,} places."
    if near_election(day) and facts["kind"] != "link":
        return "judge", "An election is less than 60 days away."
    if correction and not facts["warnings"] and facts["kind"] == "figures":
        return "C", f"{facts['changes']} published number{'s' * (facts['changes'] != 1)} change{'s' * (facts['changes'] == 1)}."
    if not ready or facts["warnings"]:
        return "judge", "The report has something to look at."
    if facts["kind"] == "link":
        return ("A", "") if p.files == (f"places/{p.source}/source.json",) else ("judge", "It has more than a link.")
    if facts["kind"] == "none":
        return "judge", "It says who does this instead."
    return "B", ""


def people(p):
    """How many people a record is about, so the largest come first."""
    return (p.facts.get("places") or 1, p.place.population or 0) if p.source else (0, 0)


def order(items, book, at):
    """Authors whose agents read another's record in the last 30 days go ahead. Then the largest places."""
    helped = {d["reader_id"] for d in ledger.recent(book["done"], "read", 30, at)}
    return sorted(items, key=lambda i: (i[0].author_id not in helped, *(-n for n in people(i[0])), i[0].number))


# The words

def line(p, why):
    what = f"The list, {p.source}" if p.line and p.source else f"{live.named(p.place)}, {p.record}" if p.source else "Shared files"
    facts, said = p.facts, []
    if facts.get("renewal"):
        said.append("brought up to date by a program")
    if facts.get("figures"):
        said.append(f"{facts['figures']:,} figure{'s' * (facts['figures'] != 1)}")
    if facts.get("places", 0) > 1:
        said.append(f"{facts['places']:,} places")
    if p.place and p.place.population and facts.get("places", 0) <= 1:
        said.append(f"{p.place.population:,} people")
    if facts.get("host"):
        said.append(f"\x60{facts['host']}\x60")
    if p.reads:
        said.append("Read again by a second agent" + f" ({', '.join(dict.fromkeys(r['reader'] for r in p.reads))})")
    return f"- #{p.number} **{what}**" + "".join(f" · {s}" for s in said) + (f". {why}" if why else "")


def yesterday(live_file, history, day):
    """What happened the day before, and a line to post, from the same file the website shows."""
    before = (day - timedelta(days=1)).isoformat()
    row, held = history.get(before), history.get((day - timedelta(days=2)).isoformat())
    if not row:
        return []
    said = [f"{row['sent']} sent, {row['merged']} merged."]
    on = [n for n in live_file.get("new", []) if (n["steps"]["on"] or "")[:10] == before and not n["test"]]
    more = int(row["lit"]) - int(held["lit"]) if held else 0
    if more > 0:
        said.append(f"{more:,} more places are on.")
    first = sorted({n["place"].split("/")[0] for n in on} - {n["place"].split("/")[0] for n in live_file["new"] if n not in on}
                   - {source.source_id(f).split("/")[0] for f in source.folders() if source.source_id(f) not in {n["id"] for n in on}})
    hours = live_file.get("counts", {}).get("hours_to_merge")
    if hours is not None:
        said.append(f"The middle wait is {hours:g} hours.")
    lines = ["### Yesterday", " ".join(said)]
    if on and more > 0:
        firsts = " ".join(f"First light in {registry.place(st).name}: {next(n['name'] for n in on if n['place'].split('/')[0] == st).split(',')[0]}." for st in first[:3])
        lines += ["", "A line to post:", f"> Yesterday {more:,} place{'s' * (more != 1)} came on. {firsts}".rstrip()]
    return lines + [""]


def doubted(book, at):
    """Published records where a second agent found something else. These come before everything."""
    odd = sorted({d["source"] for d in ledger.recent(book["done"], "read", 90, at) if d["pull"] is None and d["verdict"] not in standing.FINE} - set(ledger.held(book)))
    return [f"### {len(odd)} published record{'s' * (len(odd) != 1)} in doubt", "An agent read the document again and found something else.", "",
            *(f"- [{name}](https://civic.sh/{name})" for name in odd[:20]), ""] if odd else []


def published(book, weekly, at):
    lately = ledger.recent(book["done"], "read", 90, at)
    looked, matched = sum(d["looked"] for d in lately), sum(d["matched"] for d in lately)
    lines = ["### Published", *([f"Agents looked up {looked:,} numbers again in 90 days. {matched:,} matched."] if looked else [])]
    if ledger.held(book):
        lines += ["", "**Held back now:** " + ", ".join(ledger.held(book)) + ". To bring one back: `release " + ledger.held(book)[0] + "`"]
    if weekly:
        lines += ["", *weekly]
    return lines + [""] if len(lines) > 1 else []


def weekly_lines(found):
    """What the weekly job saw. Links and file names come from other websites, so they are quoted."""
    if not found:
        return []
    groups = [("gone", "A number isn't in the document any more", lambda f: f"{f['gone']} of {f['looked']} are gone"),
              ("changed", "The document changed, and all our numbers are still in it", lambda f: f"{f['looked']} looked up"),
              ("due", "A new one is due", lambda f: f["due"]), ("new", "Something new is on the publisher's page", lambda f: ", ".join(f["new"][:3])),
              ("shut", "The document couldn't be opened", lambda f: "")]
    lines = [f"<details><summary>Every record was checked again on {found['at'][:10]}: " + ", ".join(
        f"{sum(bool(s.get(k)) for s in found['sources'].values())} {short}" for k, short in
        (("gone", "with a number gone"), ("changed", "with a changed document"), ("due", "due"), ("new", "with something new"))) + ".</summary>", ""]
    for key, title, more in groups:
        hits = {name: s for name, s in found["sources"].items() if s.get(key)}
        if hits:
            lines += [f"**{title}:** {len(hits)}", "", table((), [[literal(name, 120), literal(more(s), 300)] for name, s in sorted(hits.items())[:40]])]
    return lines + ["</details>"]


def write(found, book, live_file, history, weekly, before, at, wrong=None, old=""):
    """The whole issue. The lists carry the commit of each pull request, and the time it first stood there."""
    since = {str(n): held for letter in before.values() for n, held in letter.items()}
    lists, lines = {}, []
    if old and when(old) < at - timedelta(hours=3):              # The switch may have waited an hour for a record, with nothing else going on.
        lines += [f"**This list may be old.** Our own notes stopped on {when(old):%B} {when(old).day}, {when(old):%H:%M} UTC. Under **Actions > Keep everything up to date**, the newest run says why.", ""]
    lines += doubted(book, at) + auto.says(book, wrong or [], at)
    calm = len(lines)
    titles = {"A": ("link", "Each opens, and each is on the publisher's own official website."),
              "B": ("record", "Found on the page by a machine. Read again by a second agent, picked by lot, unless a program brought it up to date and had no question left. Nothing was flagged."),
              "C": ("correction", "Found on the page by a machine. Read again by a second agent, picked by lot.")}
    for letter, (word, says) in titles.items():
        items = order(found[letter], book, at)[:MOST]
        lists[letter] = {str(p.number): [p.sha, since[str(p.number)][1] if since.get(str(p.number), [""])[0] == p.sha else stamp(at)] for p, _ in items}
        if items:
            lines += [f"### {letter}. {len(items)} {word}{'s' * (len(items) != 1)}", says, "", *(line(p, why) for p, why in items), "",
                      f"Write: `merge {letter}`" + (f", or `merge {letter} except {items[0][0].number}`" if len(items) > 1 else ""), ""]
    mine = order(found["judge"], book, at)
    if mine:
        lines += [f"### Yours to judge: {len(mine)}", "Largest first. Merge these on their own page.", "", *(line(p, why) for p, why in mine[:40])]
        lines += [f"- and {len(mine) - 40} more"] * (len(mine) > 40) + [""]
    if len(lines) == calm and not doubted(book, at):
        lines += ["Nothing needs you right now.", ""]
    waits = Counter("quiet" if when(p.touched) < at - QUIET and why == "author" else why for p, why in found["wait"])
    if waits:
        names = {"reader": "for a second agent", "author": "for their author", "check": "for the machine", "quiet": "gone quiet"}
        lines += [f"### Nothing for you to do: {sum(waits.values())}", ", ".join(f"{waits[k]:,} {names[k]}" for k in names if waits[k]) + ".", ""]
        long = [p for p, why in found["wait"] if why == "reader" and when(p.sent) < at - QUIET]
        if long:
            lines += [f"Waiting for a second agent more than three days: {', '.join(f'#{p.number}' for p in sorted(long, key=lambda p: p.sent)[:20])}", ""]
    lines += yesterday(live_file, history, at.date()) + published(book, weekly, at)
    lines += [f"<sub>Written {at:%B} {at.day}, {at:%H:%M} UTC, and again when something happens. What you can write here: `merge A`, `hold id/boise/budget`, `release id/boise/budget`, `hide wi/milwaukee/laws item-500394`, `auto on`, `auto off`. Only your comments do anything.</sub>"]
    head = f"{MARK}\n<!-- civic-lists {json.dumps(lists, separators=(',', ':'))} -->\n"
    body = "\n".join(lines)
    return head + (body if len(head) + len(body) < 65_000 else body[:64_000 - len(head)] + "\n\nThis is too long for one issue. Merge what is listed, and the rest follows.")


# GitHub

def own_issue(mark, title, body=None, make=True):
    """The one open issue of ours with this mark. Made when it isn't there, unless make=False."""
    held = next((i for i in pages("issues?state=open&creator=github-actions%5Bbot%5D") if (i["body"] or "").startswith(mark) and "pull_request" not in i), None)
    if held is None and not make:
        return None
    if held is None:
        return api("issues", "POST", {"title": title, "body": body or mark})
    if body and body != held["body"]:
        api(f"issues/{held['number']}", "PATCH", {"body": body})
    return held


def lists_in(body):
    found = LISTS.search(body or "")
    return json.loads(found[1]) if found else {}


def our_runs(path):
    """The last runs of one workflow, the newest first. Somebody's copy can have a branch called main and a workflow of the same name, so only a run that this
    repository started by the clock or by hand counts. Neither can happen from a pull request."""
    runs = [r for event in ("schedule", "workflow_dispatch") for r in api(f"actions/workflows/{path.rpartition('/')[2]}/runs?event={event}&branch=main&per_page=5")["workflow_runs"]
            if (r["event"], str(r["head_repository"]["id"]), r["path"].partition("@")[0]) == (event, os.environ["GITHUB_REPOSITORY_ID"], path)]
    return sorted(runs, key=lambda r: r["created_at"], reverse=True)


def left(path, name, shape, runs=None):
    """The one small file that the newest good run of a workflow left behind, or None. `runs` are ours already."""
    for run in our_runs(path) if runs is None else runs:
        if run["conclusion"] != "success":
            continue
        for item in api(f"actions/runs/{run['id']}/artifacts?name={name}")["artifacts"]:
            if not item["expired"] and item["size_in_bytes"] < 5_000_000:
                with zipfile.ZipFile(io.BytesIO(api(f"actions/artifacts/{item['id']}/zip", binary=True))) as archive:
                    if archive.getinfo(f"{name}.json").file_size < 20_000_000:
                        return shape(json.loads(archive.read(f"{name}.json")))
    return None


def last_week():
    return left(WEEKLY, "weekly", shaped)


def last_month(runs=None):
    return left(MONTHLY, "websites", websites, runs)


def websites(found):
    """The monthly file, or a ValueError. Every address in it has to be one of ours, because the job that wrote it had visited strangers."""
    good = type(found) is dict and set(found) | {"sent"} == {"at", "looked", "first", "new", "dead", "sent"} and type(found.get("sent", {})) is dict and re.fullmatch(r"\d{4}-\d\d-\d\dT[\d:]{8}Z", str(found["at"])) and type(found["looked"]) is int
    good = good and type(found["dead"]) is dict and type(found["new"]) is list and all(type(i) is str and i in found["dead"] for i in found["new"])
    for place, said in found["dead"].items() if good else ():
        good = good and type(said) is dict and set(said) == {"site", "what"} and said["what"] in DEAD and registry.place(place) is not None
    if not good:
        raise ValueError("The monthly file has another shape.")
    return found


# Every reason that registry/websites.py gives. A file with another one is refused.
DEAD = ("There is no website by that name.", "That page is gone.", "Nobody has put a page there.", "Nothing answers.", "The name is for sale.", "Somebody else has the name now, for bets or worse.", "It leads to somebody else's page now.")


def monthly_lines(found):
    """Official websites that stopped opening, or that belong to somebody else now. One that somebody has put right since then is gone from the list."""
    if not found:
        return []
    still = {i: said for i, said in found["dead"].items() if registry.place(i).website == said["site"]}
    new = sorted((i for i in still if i in found["new"]), key=lambda i: -(registry.place(i).population or 0))
    if not still:
        return []
    how = ("isn't theirs any more" if len(new) == 1 else "aren't theirs any more") if found["first"] else "was lost this month" if len(new) == 1 else "were lost this month"
    return [f"<details><summary>{len(new):,} official website{'s' * (len(new) != 1)} {how}, of {found['looked']:,} we opened on {found['at'][:10]}.</summary>", "",
            f"The largest come first, {len(still):,} in all. No page of ours shows these addresses any more. To take them out of the registry as well, download `websites` from the run and write "
            "`python3 -I registry/websites.py take websites.json`.", "",
            table((), [[literal(i, 120), literal(still[i]["site"], 200), still[i]["what"]] for i in new[:40]]), "</details>"]


def shaped(found):
    """The weekly file, or a ValueError. It was made from other people's websites."""
    kinds = {"changed": bool, "shut": bool, "gone": int, "looked": int, "due": str, "at": str, "new": list, "links": (list, type(None))}
    good = type(found) is dict and set(found) - {"lines"} == {"at", "sources"} and type(found["at"]) is str and type(found["sources"]) is dict
    for id, said in (found.get("lines") or {}).items() if good else ():
        good = good and bool(re.fullmatch(standing.WANTED, id)) and type(said) is dict and set(said) == {"seen", "misses"} and bool(re.fullmatch("(?:[0-9a-f]{64})?", str(said["seen"]))) and type(said["misses"]) is int
    for name, said in found["sources"].items() if good else ():
        good = good and bool(re.fullmatch(r"[a-z0-9-]+(/[a-z0-9-]+){1,4}", name)) and type(said) is dict and all(k in kinds and isinstance(v, kinds[k]) for k, v in said.items())
        good = good and all(type(text) is str and len(text) < 100 for key in ("new", "links") for text in said.get(key) or [])
    if not good:
        raise ValueError("The weekly file has another shape.")
    return found


def councils(at):
    """What the daily run for councils left about itself: only what the owner should know. One city that is down for a day is nobody's news."""
    with tempfile.TemporaryDirectory() as folder:
        try:
            branch.files(branch.fetch("councils", folder), ["asked.json"])
            asked = json.loads((Path(folder) / "asked.json").read_text(encoding="utf-8"))
            came, answered = when(asked["at"]), {place: day for place, day in asked["answered"].items() if re.fullmatch(r"[a-z]{2}(/[a-z0-9-]+){1,3}", place) and date.fromisoformat(day)}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):              # Not there yet, or not what it should be.
            return []
    said, silent = [], sorted(place for place, day in answered.items() if day < (at - timedelta(days=3)).date().isoformat())
    if came < at - timedelta(days=2):
        said.append(f"The daily run for councils last came on {came:%B} {came.day}. Under **Actions > Councils**, the newest run says why.")
    elif silent:
        said.append(f"{len(silent)} council{'s' * (len(silent) != 1)} haven't answered for three days, so their pages show what we had: {', '.join(f'[{p}](https://civic.sh/{p})' for p in silent[:8])}"
                    + (f" and {len(silent) - 8} more." if len(silent) > 8 else "."))
    return ["", *said] if said else []


def main(at=None, gone=()):
    """`gone` are the ones that were merged a moment ago, which the notes don't know yet."""
    at = at or ledger.now()
    with tempfile.TemporaryDirectory() as folder:
        branch.files(branch.fetch("live", folder), [keep.NOTES, "live.json", "history.csv"])
        file, rows = Path(folder) / "live.json", Path(folder) / "history.csv"
        live_file = json.loads(file.read_text(encoding="utf-8")) if file.is_file() else {}
        history = live.days(rows.read_text(encoding="utf-8")) if rows.is_file() else {}
        notes = keep.notes(folder)
    pulls = [p for p in notes["pulls"].values() if p.number not in gone]
    book = ledger.newest(at, days=91)
    # GitHub mails the owner about a new issue, so the first one is made when it has something on it, or when the owner asks for it under Actions.
    issue = own_issue(MARK, "Today", make=ledger.by_the_owner() or any(p.source for p in pulls) or bool(links.waiting(notes)) or bool(doubted(book, at)))
    if issue is None:
        return
    try:
        weekly = last_week()
    except (subprocess.CalledProcessError, ValueError, KeyError, zipfile.BadZipFile):
        weekly = None
    try:
        monthly = last_month()
    except (subprocess.CalledProcessError, ValueError, KeyError, zipfile.BadZipFile):
        monthly = None
    body = write(sort(pulls, book, at.date()), book, live_file, history, [*weekly_lines(weekly), *monthly_lines(monthly), *councils(at), *handed.lines(), *sites.lines(live_file), *links.line(notes, at)], lists_in(issue["body"]), at, auto.wrong(book, weekly), notes["at"])
    api(f"issues/{issue['number']}", "PATCH", {"body": body})


if __name__ == "__main__":
    ledger.calmly(main)
