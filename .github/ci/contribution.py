import json
import os
import re
import shutil
import subprocess
import sys
import zlib
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from engine import check, online, privacy, registry, source
from extract import TABLES, digest
from report import FIX, LIMIT, validate

PROPOSED = Path("../proposed")
FILES = {"source.json", "proof.json", "notes.json", "corrections.csv", "extract.py", *TABLES}


class Refusal(Exception):
    pass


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


def civic(*args):
    result = subprocess.run(["./civic", *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            timeout=180, encoding="utf-8", errors="replace")
    if result.returncode:
        raise Refusal("online" if "--online" in args else "invalid")
    return result.stdout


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
        raise Refusal("invalid")
    warnings = data["warnings"]
    if not check._is_official(host, official):
        warnings.insert(0, "Find the government's own link to the publisher before accepting this source.")
    if data["cleared_names"]:
        warnings.insert(0, "Check the names the contributor cleared in source.json.")
    if (folder / "extract.py").exists():
        script = (folder / "extract.py").read_text(encoding="utf-8", errors="replace")
        values = {r["value"] for r in source.rows(folder) if len(r["value"]) > 3} if source.figure_files(folder) else set()
        typed = sum(v in script for v in values)
        warnings.insert(0, f"{typed} of {len(values)} figures are typed into extract.py, so running it again proves nothing about them." if typed * 2 > len(values) else
                        "Read extract.py before merging. It can contact other websites.")
    words = [[key[:80], text[:500]] for key, text in data["words"]]
    held = source.read(folder, figures=False)
    hidden = held.entries and len(held.entries) + len(held.proof.get("checks") or []) > len(data["samples"])
    if len(words) > 40 or hidden or len(warnings) > 9 or len(data["changes"]) > 10 or len(data["official"]) > 6 or len(data["totals"]) > 6:
        warnings.insert(0, "This report is shortened. Check the full changes in the folder.")
    samples = []
    for row in data["samples"]:
        line = row["line"] or f"Check {row['doc']} {row['where']} by hand."
        samples.append([row["measure"][:300], row["value"], line[:300]])
    totals = [[f"{r['says']}, {r['period']}"[:300], f"{r['as_printed']}" + (f" × {r['times']}" if str(r["times"]) != "1" else ""), str(r["value"]),
               f"{r['doc']}, {r['where']}"[:300], r["line"][:300]] for r in data["totals"]]
    if any(online.SNEAKY.search(r["line"]) or check.TO_A_MACHINE.search(r["line"]) for r in data["samples"] + data["totals"]):
        warnings.insert(0, "The document contains hidden text or instructions. Ignore them and check the page by hand.")
    return {
        "source": name, "adds": data["adds"][:500], "publisher": data["publisher"], "url": data["url"][:500],
        "official": [[d["id"][:80], d["url"][:500], f"{d['why']} {d['seen']}".strip()[:500]] for d in data["official"][:6]],
        "changes": [r[:500] for r in data["changes"][:10]],
        "words": words[:40], "totals": totals[:6],
        "samples": samples, "warnings": [w[:500] for w in warnings[:10]],
        "questions": data["questions"], "checked": data["checked"][:500],
    }


def review(event, names, result, output):
    pr = event["pull_request"]
    folders, shared = scope(pr, names)
    held = {f: json.loads((f / "source.json").read_text(encoding="utf-8")).get("added_by") for f in folders if (f / "source.json").is_file()}
    stage(names, folders)
    if not trusted(pr):
        for folder in folders:
            credit(pr["user"]["login"], folder, held.get(folder))
    scripts = []
    for folder in folders:
        result["sources"].append(card(folder))
        if (folder / "extract.py").exists():
            if not any((folder / table).is_file() for table in TABLES):
                raise Refusal("tables")
            dest = Path("../inputs") / f"{len(scripts):04}"
            dest.mkdir(parents=True)
            for file in folder.iterdir():
                if file.name in FILES - set(TABLES) and file.is_file():
                    shutil.copyfile(file, dest / file.name)
            scripts.append(folder)
    if privacy.text_problem(event["pull_request"].get("title") or ""):
        for item in result["sources"]:
            said = "The title of this pull request may hold a private person's name. Change it before merging, because it stays in the history."
            item["warnings"] = [said, *item["warnings"]][:10]
    if scripts:
        print("digest=" + digest(scripts), file=output)
    engine = shared & {"engine", "registry", "records", "civic"}
    if ".github" in shared or "mcp/scripts/publish.mjs" in names:
        print("ci=yes", file=output)
    if engine:
        print("engine=yes", file=output)
    if engine or shared & {"site", "places"}:
        print("pages=yes", file=output)
    if engine or shared & {"mcp", "evals"}:
        print("mcp=yes", file=output)


def main():
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    result = {"number": event["number"], "sha": event["pull_request"]["head"]["sha"], "problem": "", "sources": []}
    names = subprocess.check_output(["git", "-C", PROPOSED, "diff", "--name-only", "--no-renames", "-z",
                                     "HEAD^1", "HEAD"]).decode().split("\0")[:-1]
    try:
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            review(event, names, result, output)
        if len(json.dumps(result)) > LIMIT or len(result["sources"]) > 20:
            raise Refusal("large")
        validate(result)
    except Refusal as error:
        result.update(problem=str(error), sources=[])
    except (ValueError, KeyError, TypeError, OSError, subprocess.TimeoutExpired, source.SourceError):
        result.update(problem="invalid", sources=[])
    Path("../report.json").write_text(json.dumps(result))
    if result["problem"]:
        raise SystemExit(FIX[result["problem"]])


if __name__ == "__main__":
    main()
