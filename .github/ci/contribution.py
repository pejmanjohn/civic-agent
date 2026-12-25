import json
import os
import re
import shutil
import subprocess
import sys
import time
import zlib
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from engine import check, github, online, privacy, read, registry, send, source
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
        if not known and parts[-1] not in FILES:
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


def stage(names, folders):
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
    for folder in folders:
        if not (folder / "source.json").is_file():
            raise Refusal("missing")
        if folder.parts[1] != "us" and sum(len(zlib.compress(f.read_bytes(), 1)) for f in folder.iterdir()
                                           if f.is_file() and f.name in FILES) > 5_000_000:
            raise Refusal("size")


def said_no(args, text):
    """./civic wants something fixed. Take the first three things it names, or its last line when it stopped before that."""
    fixes = re.findall(r"(?m)^\d+\. (.+)\n   (.+)$", text.partition("\nTO FIX\n")[2].partition("\nWORTH A LOOK")[0])
    lines = [f"{where}: {says}" for where, says in fixes[:3]] or [line for line in text.splitlines() if line.strip()][-1:]
    return Refusal("online" if "--online" in args else "invalid", lines + [f"And {len(fixes) - 3} more."] * (len(fixes) > 3))


def released(folder):
    """A national record's large table is in this project's own GitHub release, and the check has already compared its fingerprint."""
    files = source.read(folder, figures=False).meta.get("files") or {}
    return folder.parts[1] == "us" and str(files.get("url", "")).startswith(f"https://github.com/{github.REPO}/releases/download/")


def civic(*args):
    result = subprocess.run(["./civic", *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            timeout=max(1, began + MINUTES * 60 - time.monotonic()), encoding="utf-8", errors="replace")
    if result.returncode:
        raise said_no(args, result.stdout)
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


def shorten(items, most):
    return items if len(items) <= most else [*items[:most - 1], f"And {len(items) - most + 1} more. Run ./civic check --online on the folder to read them all."]


COMPANY = re.compile(r"\b(?:L\.?L\.?C|INC|CORP|LTD|L\.?L\.?P|P\.?L\.?L\.?C|COMPANY)\b\.?", re.I)


def unsaid_payees(folder):
    """A list of who got paid that doesn't say it is one. Three companies among the names of what money went to is enough to look."""
    s = source.read(folder)
    money = {name for name, m in s.measures.items() if m.get("unit") == "usd"}
    return not send.lists_payees(s) and len({r["category"] for r in s.figures if r["measure"] in money and COMPANY.search(r["category"])}) >= 3


def doubts(folder, data, host, official):
    """Why this one needs a closer look than the three questions every contribution gets. One line for one problem."""
    found, notes = list(data["warnings"]), list(data["noted"])
    if not check._is_official(host, official) and not any(host in w for w in found):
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
    if any(len(data[part]) > most for part, most in SHOWN.items()) or len(data["entries"]) + len([w for w in data["samples"] if w["doc"]]) > SHOWN["samples"]:
        found.insert(0, "This report is shortened. Check the full changes in the folder.")
    return found, notes


def card(folder):
    name = source.source_id(folder)
    civic("check", name)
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
    samples = [[row["measure"][:300], row["value"], (row["line"] or f"Not opened. It is in {row['doc']}, {row['where']}.")[:300]] for row in data["samples"]]
    totals = [[f"{r['says']}, {r['period']}"[:300], f"{r['as_printed']}" + (f" × {r['times']}" if str(r["times"]) != "1" else ""), str(r["value"]),
               f"{r['doc']}, {r['where']}"[:300], r["line"][:300]] for r in data["totals"]]
    return {
        "source": name, "adds": data["adds"][:500], "publisher": data["publisher"], "url": data["url"][:500],
        "official": [[d["id"][:80], d["url"][:500], " ".join(filter(None, (d["why"], d["approved_by"], d["seen"])))[:500]] for d in data["official"][:SHOWN["official"]]],
        "changes": [r[:500] for r in data["changes"][:SHOWN["changes"]]],
        "words": [[key[:80], text[:600]] for key, text in data["words"][:SHOWN["words"]]], "totals": totals[:SHOWN["totals"]],
        "samples": samples[:SHOWN["samples"]], "warnings": [w[:500] for w in shorten(found, SHOWN["warnings"])], "noted": [w[:300] for w in shorten(notes, SHOWN["noted"])],
        "questions": data["questions"], "checked": data["checked"][:500],
    }


def facts(card, names):
    """What the later workflows need to know, worked out here because only this job has the folder."""
    name = card["source"]
    folder = Path("places") / name
    held, counted = source.read(folder, figures=False), json.loads(civic("check", "--json", name))["sources"][0]
    script = 0 if not (folder / "extract.py").exists() else 1 if f"{folder}/extract.py" in names else 2
    tree = proposed.tree(PROPOSED, name)
    host = check._host(held.meta["url"]) or ""
    return standing.facts(held.meta, held.record, held.entries, counted["figures"], counted["places"], len(card["warnings"]), len(card["changes"]),
                          script, read.mark(folder), tree, host if re.fullmatch(r"[a-z0-9.-]{1,200}", host) else "", held.meta.get("added_by") or "")


def review(event, names, result):
    pr = event["pull_request"]
    folders, shared = scope(pr, names)
    # Only a maintainer gets this far with shared files. Their records may need the new code, and this job runs the old one.
    # "Data, answers and website" in code.yml builds every record with the code the pull request brings, and main requires it too.
    if shared:
        return
    held = {f: json.loads((f / "source.json").read_text(encoding="utf-8")).get("added_by") for f in folders if (f / "source.json").is_file()}
    stage(names, folders)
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
        item["facts"] = facts(item, names)


def main():
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    result = {"number": event["number"], "sha": event["pull_request"]["head"]["sha"], "problem": "", "sources": []}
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
