import csv
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import time
import zlib
from collections import defaultdict
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from engine import check, councils, evidence, github, online, privacy, read, registry, renew, rowread, rows, send, source, wanted
from extract import clean
from report import FIX, LIMIT, SHOWN, validate
from script import unusual
import proposed
import standing

PROPOSED = Path("../proposed")
TABLES = ("figures.csv", "entries.csv", "figures.csv.gz")
FILES = {"source.json", "proof.json", "notes.json", "corrections.csv", "extract.py", *TABLES}


MINUTES = 12               # For everything ./civic does here. The job ends after 15, and then nobody would get an answer.
began = time.monotonic()


class Refusal(Exception):
    """Which sentence of report.FIX the author gets, and what ./civic said, in up to four lines."""

    def __init__(self, problem, said=()):
        super().__init__(problem)
        self.said = [clean(line, 400) if not privacy.text_problem(line) else "One line is left out here, because it may name a private person." for line in said]


def trusted(pr):
    return pr["author_association"] in {"OWNER", "MEMBER", "COLLABORATOR"}


def scope(pr, names):
    known = trusted(pr)
    folders, shared = set(), set()
    for name in names:
        parts = name.split("/")
        if parts[0] != "places" or {"answers", "stories"}.intersection(parts[2:-1]):
            shared.add(parts[0])
            continue
        folder = Path(name).parent
        if folder.name == "figures" and known:
            folder = folder.parent
        if re.search(r"[^\x00-\x7f]|[A-Z]", str(folder)):
            raise Refusal("letters")
        if (not re.fullmatch(r"places/(?:[a-z0-9-]+/){1,4}[a-z0-9-]+", str(folder))
                or not source.SOURCE_NAME.fullmatch(folder.name)):
            raise Refusal("folder")
        if not known and parts[-1] not in FILES and not (parts[-1] in councils.ROLL and councils.has_a_roll("/".join(folder.parts[1:]))):
            raise Refusal("files")
        folders.add(folder)
    if not known:
        if shared:
            raise Refusal("shared")
        if len(folders) != 1:
            raise Refusal("folder")
        folder = next(iter(folders))
        if folder.parts[1] == "us" or folder.name.split("-")[0] == "payments":
            raise Refusal("restricted")
    return sorted(folders), shared


def credit(login, folder, before):
    """A new name in added_by has to be the sender's own. Whoever updates a folder leaves the first person's name in it."""
    by = json.loads((folder / "source.json").read_text(encoding="utf-8")).get("added_by")
    if by and by != before and str(by).lower() != login.lower():
        raise Refusal("credit")


def stage(names, folders, whole=True):
    for name in names:
        path = Path(name)
        if not any(folder in path.parents for folder in folders):
            continue
        incoming = PROPOSED / path
        if any((PROPOSED / p).is_symlink() for p in (path, *path.parents)) or incoming.is_dir():
            raise Refusal("files")
        if incoming.exists():
            if not incoming.is_file() or incoming.stat().st_size > 100_000_000:
                raise Refusal("size")
            path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(incoming, path)
        elif path.is_file():
            path.unlink()
    for folder in folders if whole else ():
        if not (folder / "source.json").is_file():
            raise Refusal("missing")
        if folder.parts[1] != "us" and sum(len(zlib.compress(f.read_bytes(), 1)) for f in folder.iterdir()
                                           if f.is_file() and f.name in {*FILES, *councils.ROLL}) > 5_000_000:
            raise Refusal("size")


def said_no(args, text):
    """./civic wants something fixed. Take the first three things it names, or its last line when it stopped before that."""
    fixes = re.findall(r"(?m)^\d+\. (.+)\n   (.+)(?:\n   (.+))?$", text.partition("\nTO FIX\n")[2].partition("\nWORTH A LOOK")[0])
    lines = [f"{where}: {says} {do}".rstrip() for where, says, do in fixes[:3]] or [line for line in text.splitlines() if line.strip()][-1:]
    return Refusal("online" if "--online" in args else "invalid", lines + [f"And {len(fixes) - 3} more."] * (len(fixes) > 3))


def released(folder):
    """A national record's large table is in this project's own GitHub release, and the check has already compared its fingerprint."""
    files = source.read(folder, figures=False).meta.get("files") or {}
    return folder.parts[1] == "us" and str(files.get("url", "")).startswith(f"https://github.com/{github.REPO}/releases/download/")


def civic(*args):
    """What it prints. Warnings are kept apart, because one of them would spoil the JSON."""
    result = subprocess.run(["./civic", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            timeout=max(1, began + MINUTES * 60 - time.monotonic()), encoding="utf-8", errors="replace")
    if result.returncode:
        raise said_no(args, result.stdout + result.stderr)
    return result.stdout


def about_script(folder, addresses):
    """What the reviewer should know about extract.py: doubts, then notes."""
    text = (folder / "extract.py").read_text(encoding="utf-8", errors="replace")
    odd = unusual(text, {check._host(url) for url in addresses})
    values = {r["value"] for r in source.rows(folder) if len(r["value"]) > 3} if source.figure_files(folder) else set()
    typed = sum(v in text for v in values)
    doubts = ["Read extract.py before merging. It " + ", ".join(odd[:4]) + "."] if odd else []
    if typed * 2 > len(values):
        doubts.append(f"{typed} of {len(values)} figures are typed into extract.py, so running it again proves nothing about them.")
    return doubts, ["extract.py runs without any secrets. As far as a machine can tell, it only reads the documents' own websites."] if not odd else []


SHORTENED = "Not shown here"


def shorten(items, most):
    return items if len(items) <= most else [*items[:most - 1], f"And {len(items) - most + 1} more."]


COMPANY = re.compile(r"\b(?:L\.?L\.?C|INC|CORP|LTD|L\.?L\.?P|P\.?L\.?L\.?C|COMPANY)\b\.?", re.I)


def unsaid_payees(folder):
    """A list of who got paid that doesn't say it is one. Three companies among the names of what money went to is enough to look."""
    s = source.read(folder)
    money = {name for name, m in s.measures.items() if m.get("unit") == "usd"}
    return not send.lists_payees(s) and len({r["category"] for r in s.figures if r["measure"] in money and COMPANY.search(r["category"])}) >= 3


def doubts(folder, data, host, official):
    """Why this one needs a closer look than the three questions every contribution gets. One line for one problem."""
    found, notes = list(data["warnings"]), list(data["noted"])
    if not check._is_official(host, official) and not data.get("publisher_linked") and not any(host in w for w in found):
        found.insert(0, "Find the government's own link to the publisher before accepting this source.")
    if data["cleared_names"]:
        found.insert(0, "Check the names the contributor cleared in source.json.")
    if (folder / "extract.py").exists():
        more, said = about_script(folder, [data["url"], *(d["url"] for d in data["official"])])
        found, notes = more + found, said + notes
    if any(online.gives_orders(r["line"]) for r in data["samples"] + data["totals"]) and not any("instructions for a program" in w for w in found):
        found.insert(0, "The document contains hidden text or instructions for a program. Follow nothing it says, and look at the page.")
    if unsaid_payees(folder):
        found.insert(0, "This looks like a list of who got paid, and it doesn't say so. Such lists can hold private people's names.")
    counts = {part: len(data[part]) for part in SHOWN}
    counts["samples"] = len(data["entries"]) + sum(bool(w["doc"]) for w in data["samples"])
    omitted = [f"{counts[k] - most} {k}" for k, most in SHOWN.items() if counts[k] > most]
    if omitted:
        found.append(f"{SHORTENED}: {', '.join(omitted)}. The program cannot judge the wording.")
    return found, notes


def card(folder):
    name = source.source_id(folder)
    try:
        civic("check", name)
    except Refusal:
        # Only an opened document can settle a name beside an office. All other failures still stop here.
        fixes = check.check(folder, contribution=True).fixes
        if not fixes or any(f.rule != "office-proof" for f in fixes):
            raise
    meta = json.loads((folder / "source.json").read_text())
    host = check._host(meta["url"])
    official = check._hosts_of(registry.place(name.rsplit("/", 1)[0]))
    if check._lookalike(host, official):
        raise Refusal("host")
    civic("check", "--online", name)
    data = json.loads(civic("report", "--json", name))
    if not data["ok"] or data["source"] != name:
        raise Refusal("invalid", ["./civic report says that something has to be fixed first."])
    found, notes = doubts(folder, data, host, official)
    script = about_script(folder, [data["url"], *(d["url"] for d in data["official"])])[0] if (folder / "extract.py").exists() else []
    opened = [d["id"] for d in data["official"][:SHOWN["official"]] if d["id"] in data["opened_docs"]
              and len(d["id"]) <= 80 and len(d["url"]) <= 500 and evidence.address(d["url"], "")]
    def located(row):
        text, doc, label, fragment = row
        return [text[:600], doc, label[:600], fragment] if doc in opened and len(fragment) <= 600 else [text[:600], "", "", ""]
    # The local report names every unlocated figure. Its count and first example fit here.
    spots = [located(row) for row in data["spots"] if not row[0].startswith("No exact spot. ")][:30]
    samples = [[row["measure"][:300], row["value"], (row["line"] or f"Not opened. It is in {row['doc']}, {row['where']}.")[:300]] for row in data["samples"]]
    totals = [[f"{r['says']}, {r['period']}"[:300], f"{r['as_printed']}" + (f" × {r['times']}" if str(r["times"]) != "1" else ""), str(r["value"]),
               f"{r['doc']}, {r['where']}"[:300], r["line"][:300]] for r in data["totals"]]
    return {
        "source": name, "adds": data["adds"][:500], "publisher": data["publisher"], "url": data["url"][:500],
        "official": [[d["id"][:80], d["url"][:500], " ".join(filter(None, (d["why"], d["approved_by"], d["seen"])))[:500]] for d in data["official"][:SHOWN["official"]]],
        "changes": [r[:500] for r in data["changes"][:SHOWN["changes"]]],
        "words": [[key[:80], text[:600]] for key, text in data["words"][:SHOWN["words"]]], "totals": totals[:SHOWN["totals"]],
        "samples": samples[:SHOWN["samples"]], "warnings": [w[:500] for w in shorten(found, SHOWN["warnings"])], "noted": [w[:300] for w in shorten(notes, SHOWN["noted"])],
        "opened": opened,
        "examples": [located(row) for row in data["examples"]],
        "spots": spots,
        "questions": [q[:600] for q in data["questions"]], "checked": data["checked"][:500], "counted": {"numbers": data["numbers"], "cleared": data["cleared_names"]},
        # Not in the report: what would still be a warning if a program had only added a year. See renewed(), which looks that extract.py is the one in main.
        "odd": [w[:500] for w in shorten([w for w in found if not w.startswith(SHORTENED + ":") and w not in {*data["yearly"], *script}], SHOWN["warnings"])],
    }


def facts(card, names):
    """What the later workflows need to know, worked out here because only this job has the folder."""
    name, seen = card["source"], card.pop("counted")
    folder = Path("places") / name
    held, counted = source.read(folder, figures=False), json.loads(civic("check", "--json", name))["sources"][0]
    script = 0 if not (folder / "extract.py").exists() else 1 if f"{folder}/extract.py" in names else 2
    tree = proposed.tree(PROPOSED, name)
    host = check._host(held.meta["url"]) or ""
    odd = len(about_script(folder, [card["url"], *(address for _, address, *_ in card["official"])])[0]) if script == 1 else 0
    return {"odd": odd, **standing.facts(held.meta, held.record, held.entries, counted["figures"], counted["places"], len(card["warnings"]), len(card["changes"]),
                          script, read.mark(folder), tree, host if re.fullmatch(r"[a-z0-9.-]{1,200}", host) else "", held.meta.get("added_by") or "", seen["numbers"], seen["cleared"])}


def line(name):
    """One line of the list that says where a state's file is. Its page and its file are opened."""
    before, incoming = Path(name).read_text(encoding="utf-8"), PROPOSED / name
    if incoming.is_symlink() or not incoming.is_file() or incoming.stat().st_size > 1_000_000:
        raise Refusal("row")
    after = incoming.read_text(encoding="utf-8")
    try:
        id = rows.only(before, after)
    except rows.Refused as error:
        raise Refusal("row", [str(error)]) from None
    Path(name).write_text(after, encoding="utf-8")
    wanted.rows.cache_clear()
    data, row = rows.as_data(id, before), rows.load(id)
    if not data["ok"]:
        raise Refusal("row", data["fix"][:4])
    if not source.SOURCE_NAME.fullmatch(id.partition("/")[2]):
        raise Refusal("row", ["The id has to be a state and a record, such as mn/spending-jobs."])
    official, warnings = check._hosts_of(registry.place(id[:2])), []
    more = row["also"].split()
    for what, url in (("page", row["url"]), ("file", row["file"]), *(("other file", a) for a in more)):
        host = check._host(url) if url else ""
        if host and check._lookalike(host, official):
            raise Refusal("host")
        if host and not check._is_official(host, official):
            warnings.append(f"Its {what} is on {host}. No machine can say that this belongs to the state. Every agent that takes the line will open it.")
    host = check._host(row["url"]) or ""
    return {"source": id, "adds": data["title"][:500], "publisher": row["publisher"][:500], "url": row["url"][:500], "official": [["file", a[:500], ""] for a in (row["file"], *more) if a][:SHOWN["official"]],
            "changes": [], "warnings": [w[:500] for w in warnings], "noted": [s[:300] for s in data["seen"][:SHOWN["noted"]]], "questions": [], "totals": [], "samples": [], "checked": "The page and the file were opened.",
            "words": [[k, v[:600]] for k, v in data["columns"].items() if v and k not in ("source", "url", "file", "publisher")][:SHOWN["words"]],
            "facts": standing.line(len(warnings), rowread.tree(row)[:16], rowread.tree(row), host if re.fullmatch(r"[a-z0-9.-]{1,200}", host) else "")}


def by_the_table(folder, before):
    """What changed among the published numbers, for a record that the code in main can't read yet. Its table is compared as it stands there. One that can't be, is refused.
    A correction counts as in check.py: it names the published number, the new one and a reason. "hidden", and a line that stands for many numbers, don't: those depend on what the code can't read."""
    now, fixed = defaultdict(set), {}
    try:
        for file in [*source.figure_files(folder), *(f for f in [folder / "corrections.csv"] if f.is_file())]:
            with (gzip.open if file.suffix == ".gz" else open)(file, "rt", encoding="utf-8", newline="") as stream:
                for row in csv.DictReader(stream):
                    key = tuple(row[k] for k in source.KEY)
                    if file.name == "corrections.csv":
                        fixed[key] = [str(row[k] or "").strip() for k in ("was", "now", "reason")]
                    else:
                        now[key].add(str(row["value"] or "").strip())
    except (KeyError, OSError, EOFError, ValueError, csv.Error, zlib.error) as error:
        return [f"{folder}: its table can't be compared with what is published ({type(error).__name__})."]
    same = lambda a, b: a == b or check._number(a) is not None and check._number(a) == check._number(b)

    def stands(key, published):
        values = now.get(key) or {""}
        if len(values) > 1:
            return False
        ours, (was, is_now, reason) = *values, fixed.get(key, ("", "", ""))
        return bool(ours) and same(ours, published) or bool(reason) and same(was, published) and same(is_now, ours)
    odd = [key for key, was in before.items() if not stands(key, was[0])]
    return [f"{folder}: a published number changed without a correction, or is gone: {', '.join(p or 'total' for p in odd[0])}. That is one of {len(odd):,}."] if odd else []


def numbers(names, folders):
    """The published numbers that a maintainer's pull request changes or takes out, when it changes shared files, too. Compared with the real main, by the code in main.
    Everything else about these records may need the code that comes with them, so the build in code.yml checks that."""
    folders = [f for f in folders if f.parts[1] != "us" and check.is_published(f)]
    before = {f: check.published(f) for f in folders}
    stage(names, folders, whole=False)
    there = [f for f in folders if (f / "source.json").is_file()]
    found = []
    for folder, result in zip(there, check.many(there)):
        found += [f"{f.where}: {f.says}" for f in result.fixes if f.rule in ("changed", "correction")] or (by_the_table(folder, before[folder]) if any(f.rule == "read" for f in result.fixes) else [])
    return found + [f"{f}: the whole record is gone, with {len(before[f]):,} published numbers." for f in folders if f not in there and before[f]]


def review(event, names, result):
    if check.blind():
        raise Refusal("blind", list(check.blind())[:1])
    pr = event["pull_request"]
    if len(names) == 1 and proposed.LINE.fullmatch(names[0]) and Path(names[0]).is_file():
        try:
            result["sources"].append(line(names[0]))
            return
        except Refusal:
            if not trusted(pr):              # The owner can change more than one line at once.
                raise
    folders, shared = scope(pr, names)
    # Only a maintainer gets this far with shared files. Their records may need the new code, and this job runs the old one.
    # "Data, answers and website" in code.yml builds every record with the code the pull request brings, and main requires it too.
    if shared:
        found = numbers(names, folders)
        if found:
            raise Refusal("numbers", shorten(found, 4))
        return
    held = {f: json.loads((f / "source.json").read_text(encoding="utf-8")).get("added_by") for f in folders if (f / "source.json").is_file()}
    robot, mark = pr["user"].get("id") == github.ROBOT, lambda f: (json.loads((f / "proof.json").read_text(encoding="utf-8")) if (f / "proof.json").is_file() else {}).get("renewed")
    marks = {f: mark(f) for f in folders}
    before = {f: source.read(f) for f in held} if robot else {}
    stage(names, folders)
    if not robot and any(mark(f) != marks[f] for f in folders):
        raise Refusal("renewed")
    if not trusted(pr):
        for folder in folders:
            credit(pr["user"]["login"], folder, held.get(folder))
            # Whatever the folder is called. Lists of who got paid can hold private people's names.
            if send.lists_payees(source.read(folder, figures=False)):
                raise Refusal("restricted")
    for folder in folders:
        result["sources"].append(card(folder))
        if (folder / "extract.py").exists() and not any((folder / table).is_file() for table in TABLES) and not released(folder):
            raise Refusal("tables")
    if privacy.text_problem(event["pull_request"].get("title") or ""):
        for item in result["sources"]:
            said = "The title of this pull request may hold a private person's name. Change it before merging, because it stays in the history."
            item["warnings"] = shorten([said, *item["warnings"]], SHOWN["warnings"])
    for item in result["sources"]:
        odd = item.pop("odd")
        item["facts"] = facts(item, names)
        folder = Path("places") / item["source"]
        if folder in before:
            renewed(item, odd, before[folder], folder, names)


def renewed(item, odd, before, folder, names):
    """What our weekly job brought up to date.
    A remark that doesn't come back every year stays a warning, so the owner looks."""
    now, key = source.read(folder), lambda r: (r["place"], r["measure"], r["category"], r["period"])
    there = {key(r): (r["value"], r["status"], r["through"]) for r in now.figures}
    if any(Path(n).name not in ("source.json", "proof.json", "figures.csv", "figures.csv.gz") for n in names) or any(there.get(key(r)) != (r["value"], r["status"], r["through"]) for r in before.figures) \
            or any(now.meta.get(k) != before.meta.get(k) for k in {*now.meta, *before.meta} - set(renew.MOVES)):
        return              # Then it goes the way of everybody's.
    told = renew.told(renew.record(before), renew.record(now))
    said = [*(f"A program couldn't settle: {t}" for t in told.trips), *told.lines, *item["changes"], *item["warnings"], *item["noted"]]
    item["noted"], item["warnings"], item["changes"] = [s[:300] for s in said[:SHOWN["noted"]]], odd, []
    item["facts"].update(warnings=len(item["warnings"]), changes=0, renewal=2 if told.trips else 1)


def main():
    event = proposed.event()
    result = {"number": event["number"], "sha": event["pull_request"]["head"]["sha"], "problem": "", "sources": []}
    pr = event["pull_request"]
    if pr.get("created_at", "9999") < "2026-12-27T21:00:00Z" or pr["user"].get("id") == github.ROBOT:
        os.environ["CIVIC_EXISTING_PR"] = "1"
    refusal = None
    try:
        review(event, proposed.names(PROPOSED), result)
        if len(json.dumps(result)) > LIMIT or len(result["sources"]) > 20:
            raise Refusal("large")
        validate(result)
    except Refusal as error:
        refusal = error
    except subprocess.TimeoutExpired:
        refusal = Refusal("slow")
    except source.SourceError as error:
        refusal = Refusal("invalid", [str(error)])
    except (ValueError, KeyError, TypeError, AttributeError, OSError) as error:
        refusal = Refusal("invalid", [f"{type(error).__name__}: {error}"])
    if refusal:
        result.update(problem=str(refusal), said=refusal.said, sources=[])
    Path("../report.json").write_text(json.dumps(result))
    if refusal:
        raise SystemExit("\n".join([FIX[result["problem"]], *("  | " + line for line in refusal.said)]))


if __name__ == "__main__":
    main()
