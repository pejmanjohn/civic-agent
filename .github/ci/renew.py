"""The weekly job that brings records up to date by itself. engine/renew.py finds the next file and says how to read it. Here the record's own kept script runs in its
closed container, our check opens everything again, and what came out is written down for the job that may write.

python3 -I .github/ci/renew.py find renewals.json newer.json       no token: open websites, run scripts, count. The second file is for the list: what is out and couldn't be brought in
python3 -I .github/ci/renew.py open renewals.json                  with a token: take that file as a stranger's, and open one pull request for each record"""
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import date
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import extract
from engine import renew, rows as listed, source, wanted
from report import api

ENOUGH = 60 * 70                   # Seconds for the whole round. What it doesn't reach waits a week.
BIGGEST = 100_000_000              # Bytes of figures from one script.


def scripted():
    """Every record whose script was kept and that says when its next version is due, the one that is due first first."""
    found = []
    for folder in source.folders():
        meta = json.loads((folder / "source.json").read_text(encoding="utf-8"))
        if meta.get("next") and (folder / "extract.py").is_file() and not meta.get("adapter") and source.source_id(folder) not in wanted.waits():
            found.append((meta["next"], folder))
    return [folder for _, folder in sorted(found)]


def rows(folder):
    return [dict(r) for r in source.read(folder).figures]


def tables(folder):
    """The figures, as bytes. A script may have left anything under these names, so only a plain file of a fair size counts."""
    found = {}
    for name in ("figures.csv", "figures.csv.gz"):
        path = folder / name
        if path.is_symlink() or path.exists() and not path.is_file():
            raise renew.Stopped("script", "Its script left something else in place of the figures.")
        if path.is_file():
            if path.stat().st_size > BIGGEST:
                raise renew.Stopped("script", "Its figures are far too long.")
            found[name] = path.read_bytes()
    return found


def civic(*args):
    return subprocess.run(["./civic", *args], capture_output=True, text=True, timeout=900, env={**os.environ, "CIVIC_EXISTING_PR": "1"})


def checked(name):
    """Our own check with every document opened: (what has to be fixed, what is worth a look)."""
    done = civic("check", "--online", "--json", name)
    try:
        found = json.loads(done.stdout)["sources"][0]["findings"]
    except (ValueError, KeyError, IndexError):
        return [f"The check stopped: {(done.stderr or done.stdout)[-200:]}"], []
    return [f["says"] for f in found if f["level"] == "fix"], [f["says"] for f in found if f["level"] == "look"]


def one(folder, into, today, by=1, given=None, run=None, get=None, check=checked):
    """Try to bring one record up to date, in this copy of the repository: {"state": "ready", "look", "stopped" or "nothing", "why", "lines", "trips", "period", "files"}."""
    name, began = source.source_id(folder), time.monotonic()
    said = {"source": name, "state": "stopped", "why": "", "lines": [], "trips": [], "period": "", "found": {}, "seconds": 0}
    try:
        if name.startswith("us/") and re.search(r"\bregistry\b", (folder / "extract.py").read_text(encoding="utf-8")):
            raise renew.Stopped("national", renew.WHY["national"])
        proof, meta = (json.loads((folder / f).read_text(encoding="utf-8")) for f in ("proof.json", "source.json"))
        if not renew.replays(proof):
            raise renew.Stopped("script", "Its proof doesn't say how to read a table, so only somebody who reads the script can go on.")
        new = given or renew.find(folder, proof, meta, into, by, get)
        said["found"] = {id: [n.url, n.how] for id, n in new.items()}
        last = renew.newest(proof)
        ahead, period, renamed, notes = renew.advance(proof, new, into, by)
        ours_now = renew.record(source.read(folder))
        before, docs = ours_now.rows, {d["id"]: d for d in proof["documents"]}
        olds = {id: path for id in renamed if (path := kept(docs[id], into))}              # Last time's files, when they can still be had.
        lost = renew.cells(ahead, olds, new, renamed, last, by)
        gone, fresh = names(proof, ahead, new, renamed, olds, into, last)
        ahead["renewed"] = {"on": today.isoformat(), **({"period": period} if period else {}), "open": [extract.clean(t, 400) for t in renew.undated(proof, new) + renew.unsettled(gone, fresh, lost, len({r["place"] for r in before}))]}
        copy = into / "source"
        extract.alone(folder, copy)
        ours = dict(meta)
        if period:
            ours = renew.words(meta, max((p for p in last.values()), key=lambda p: renew.parts(p)[1:]), period, today)
        else:
            ours["retrieved"] = today.isoformat()
        written = {"source.json": json.dumps(ours, indent=2, ensure_ascii=False) + "\n", "proof.json": json.dumps(ahead, indent=1, ensure_ascii=False) + "\n"}
        for file, text in written.items():
            (copy / file).write_text(text, encoding="utf-8")
        try:
            (run or script)(copy)
        except extract.Stopped as stopped:
            raise renew.Stopped("site" if stopped.why == "site" else "script", f"{extract.WORDS[stopped.why]} {' '.join(stopped.lines)}") from None
        made = tables(copy)
        if not made:
            raise renew.Stopped("script", "The kept script wrote no figures.")
        for old in tables(folder):
            (folder / old).unlink()
        for file, text in written.items():              # What we wrote, and never what the script may have made of it.
            (folder / file).write_text(text, encoding="utf-8")
        for file, data in made.items():
            (folder / file).write_bytes(data)
        after = rows(folder)
        if {(r["measure"], r["period"]) for r in after} <= {(r["measure"], r["period"]) for r in before}:
            if renamed:
                raise renew.Stopped("shape", "The script found no numbers of the next period in the new file.")
            raise renew.Stopped("nothing", "The file with every year in it has no new one yet.")
        told = renew.told(ours_now, renew.Record(after, ours, ahead, ours_now.notes))
        # A script can have the years written in, and make the right numbers beside a proof that is wrong. Our check reads the official file with the proof alone.
        fixes, looks = check(name)
        if fixes:
            raise renew.Stopped("check", " ".join(fixes[:4]))
        said.update(period=period or max({r["period"] for r in after} - {r["period"] for r in before}, default=""), lines=[*notes, *told.lines, *(f"Worth a look: {says}" for says in looks[:6])], trips=told.trips, state="look" if told.trips else "ready")
    except renew.Stopped as stopped:
        said.update(state="nothing" if stopped.why == "nothing" else "stopped", why=stopped.why, lines=[str(stopped)])
    except Exception as error:              # Whatever one odd file does, the other records get their week.
        said.update(why="shape", lines=[f"{type(error).__name__}: {error}"])
    said.update(lines=[extract.clean(line, 400) for line in said["lines"][:30]], trips=[extract.clean(line, 400) for line in said["trips"]][:10])
    if said["period"] and not renew.parts(said["period"]):
        said["period"] = extract.clean(said["period"], 20)
    said["seconds"] = round(time.monotonic() - began)
    return said


def script(copy):
    """Twice when it stopped, because most often a website didn't answer in time."""
    try:
        extract.run(copy)
    except extract.Stopped as stopped:
        if stopped.why not in ("site", "slow"):
            raise
        time.sleep(extract.PAUSE)
        extract.run(copy)


def names(old, new, files, renamed, olds, into, last):
    """The names of last time that are gone, and those that are new: only for tables whose places are written in the proof."""
    gone, fresh = set(), set()
    origin = {now: was for was, now in renamed.items()}
    for block in renew.replays(new):
        if block["doc"] in origin and str(block.get("period")) not in {str(b.get("period")) for b in renew.replays(old)} and block.get("places") and block.get("matches") in (None, "nces_id", "id"):
            id = origin[block["doc"]]
            was = next((b for b in renew.replays(old) if b["doc"] == id and str(b.get("period")) == last[id] and b["places"] == block["places"] and b["columns"].keys() == block["columns"].keys()), None)
            now = renew.names(files[id].path, block, into)
            before = renew.names(olds[id], was, into) if was and id in olds else None
            gone |= (set(block["places"]) if before is None else set(block["places"]) & before) - now
            if before is not None:
                fresh |= now - before - set(block["places"])
    return sorted(gone), sorted(fresh)


def kept(doc, into):
    """Last time's file, when it can still be had."""
    new = renew._get(doc["url"], into, "")
    return new.path if new and new.sha256 == doc.get("sha256") else None


def main(out, newer):
    ends, found, today, room = time.monotonic() + ENOUGH, [], date.today(), MOST // 2
    for folder in scripted():
        if time.monotonic() > ends:
            break
        with tempfile.TemporaryDirectory() as temp:
            said = one(folder, Path(temp), today)
        if said["state"] in ("ready", "look"):
            files = {f: base64.b64encode((folder / f).read_bytes()).decode() for f in FILES if (folder / f).is_file()}
            room -= sum(map(len, files.values()))
            if room > 0:              # The rest waits a week. Nothing large goes from one job to the next.
                said["files"] = files
        found.append(said)
        print(f"{found[-1]['source']}: {found[-1]['state']} {found[-1]['why']} {found[-1]['period']}", flush=True)
        subprocess.run(["git", "checkout", "-q", "--", str(folder)], check=True)
        # After each one, so nothing that comes later can take it away.
        Path(out).write_text(json.dumps([f for f in found if "files" in f]))
        Path(newer).write_text(json.dumps([{"id": f["source"], "file": next(iter(f["found"].values()))[0]} for f in found if f["state"] == "stopped" and f["found"]]))


# The job that may write

FILES = ("source.json", "proof.json", "figures.csv", "figures.csv.gz")
MOST = 40_000_000                                # Bytes of the file between the two jobs.


class Odd(Exception):
    """The first job left something that isn't a renewal."""


def take(said):
    """Lay one renewal over our folder: only a record we have, only the four files, only what a year may change, and only the publisher's own website."""
    folder = {source.source_id(f): f for f in scripted()}.get(said.get("source"))
    files = said.get("files")
    if folder is None or said.get("state") not in ("ready", "look") or type(files) is not dict or not set(files) <= set(FILES) or not {"source.json", "proof.json"} <= set(files):
        raise Odd("It isn't a renewal of a record we have.")
    files = {name: base64.b64decode(text, validate=True) for name, text in files.items()}
    ours, theirs = json.loads((folder / "source.json").read_text(encoding="utf-8")), json.loads(files["source.json"])
    if any(theirs.get(k) != ours.get(k) for k in {*ours, *theirs} - set(renew.MOVES)) or any(type(theirs.get(k, "")) is not str for k in renew.MOVES):
        raise Odd("It changes more words than a year does.")
    old, new = json.loads((folder / "proof.json").read_text(encoding="utf-8")), json.loads(files["proof.json"])
    had = {d["url"] for d in old["documents"]}
    if set(new) != {*old, "renewed"} or not renew.hosts(new) <= renew.hosts(old) or any(listed._orders(d["url"]) for d in new["documents"] if d["url"] not in had):
        raise Odd("Its new file is on another website than the old one, or its address reads like an order.")
    before = {(r["place"], r["measure"], r["category"], r["period"]) for r in rows(folder)}
    for name in FILES[2:]:
        (folder / name).unlink(missing_ok=True)
    for name, data in files.items():
        (folder / name).write_bytes(data)
    after = {(r["place"], r["measure"], r["category"], r["period"]) for r in rows(folder)}
    if not before <= after or len(after) == len(before):
        raise Odd("It takes away something that is published, or adds nothing.")
    return folder


def words(said):
    """The text of the pull request. Our own words, and lines that were cleaned."""
    name, code = said["source"], lambda text: "\x60" + str(text).replace("\x60", "'") + "\x60"
    lines = [f"**A program brought {name} up to date.** It found the publisher's next file, ran the script that this record's author left, in a closed container, and compared the years.", "",
             *(f"- New file: {code(url)}, {extract.clean(how, 120)}" for url, how in list(said["found"].values())[:6]), "", *(f"- {code(line.strip())}" for line in said["lines"][:20])]
    if said["trips"]:
        lines += ["", "**It couldn't settle this by itself,** so check these before merging.", "", *(f"- {code(line)}" for line in said["trips"][:8])]
    return "\n".join(lines)


def open_one(said):
    """One branch and one pull request for each record. The same branch is used again, so there is never a second one."""
    folder, name, title = take(said), "renew/" + said["source"].replace("/", "__"), f"Renew {said['source']}: {said['period']}"
    last = next(iter(api(f"pulls?state=all&per_page=1&head={os.environ['GITHUB_REPOSITORY'].partition('/')[0]}:{name}")), None)
    if last and last["title"] == title and (last["state"] == "closed" or same(folder, name, said["source"])):
        return print(f"{said['source']}: pull request {last['number']} has it already" + ", and it was closed" * (last["state"] == "closed"))
    if civic("check", said["source"]).returncode:
        raise Odd("Our own check refuses it.")
    with tempfile.TemporaryDirectory() as copy:
        branch.fetch("main", copy)
        for file in FILES:
            if (folder / file).is_file():
                to = Path(copy) / "places" / said["source"] / file
                to.parent.mkdir(parents=True, exist_ok=True)
                to.write_bytes((folder / file).read_bytes())
        branch.git(copy, "add", "-f", "--ignore-removal", ".")
        branch.git(copy, "commit", "-q", "-m", title)
        sha = branch.git(copy, "rev-parse", "HEAD").stdout.decode().strip()
        branch.git(copy, "push", "-q", "--force", branch.remote(), f"HEAD:refs/heads/{name}", token=True)
    if last and last["state"] == "open":
        number = last["number"]
        api(f"pulls/{number}", "PATCH", {"title": title, "body": words(said)})
    else:
        number = api("pulls", "POST", {"title": title, "head": name, "base": "main", "body": words(said)})["number"]
    # What a workflow opens gets no check by itself. A run that is started by name does, and it reports on the same commit.
    api("actions/workflows/check.yml/dispatches", "POST", {"ref": name, "inputs": {"number": str(number), "sha": sha}})
    print(f"{said['source']}: pull request {number}")


def same(folder, name, id):
    """Are the numbers the ones that its open pull request has? Then a new commit would only throw away the read that somebody may be doing."""
    with tempfile.TemporaryDirectory() as copy:
        theirs = Path(copy) / "places" / id
        branch.files(branch.fetch(name, copy), [f"places/{id}/{f}" for f in FILES])
        return (theirs / "source.json").is_file() and extract.rows(folder, "figures") == extract.rows(theirs, "figures")


def write(path):
    if Path(path).stat().st_size > MOST:
        raise SystemExit("The file with the renewals is far too long, so nothing was taken from it.")
    for said in json.loads(Path(path).read_text(encoding="utf-8")):
        try:
            open_one(said)
        except (Odd, ValueError, KeyError, TypeError, AttributeError, OSError, source.SourceError, subprocess.SubprocessError) as error:
            if b"not permitted to create" in (getattr(error, "output", b"") or b""):
                return print("::notice::GitHub doesn't let a workflow open pull requests here yet. docs/owner.md says which box to tick.")
            print(f"Left out: {extract.clean(said.get('source') if type(said) is dict else '', 80)}. {type(error).__name__}: {extract.clean(str(error), 200)}")
        finally:
            subprocess.run(["git", "checkout", "-q", "--", "places"], check=True)
            subprocess.run(["git", "clean", "-qfd", "places"], check=True)


if __name__ == "__main__":
    {"find": main, "open": write}[sys.argv[1]](*sys.argv[2:])
