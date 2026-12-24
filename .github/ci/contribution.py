import json
import os
import re
import shutil
import subprocess
import sys
import zlib
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from engine import check, documents, privacy, registry, source
from extract import TABLES, digest
from report import FIX, LIMIT, validate

PROPOSED = Path("../proposed")
FILES = {"source.json", "proof.json", "notes.json", "corrections.csv", "extract.py", *TABLES}


class Refusal(Exception):
    pass


def scope(pr, names):
    trusted = pr["author_association"] in {"OWNER", "MEMBER", "COLLABORATOR"}
    folders, shared = set(), set()
    for name in names:
        parts = name.split("/")
        if parts[0] != "places" or {"answers", "stories"}.intersection(parts[2:-1]):
            shared.add(parts[0])
            continue
        folder = Path(name).parent
        if folder.name == "figures" and trusted:
            folder = folder.parent
        if (not re.fullmatch(r"places/(?:[a-z0-9-]+/){1,4}[a-z0-9-]+", str(folder))
                or not source.SOURCE_NAME.fullmatch(folder.name)):
            raise Refusal("folder")
        if not trusted and parts[-1] not in FILES:
            raise Refusal("files")
        folders.add(folder)
    if not trusted:
        if shared:
            raise Refusal("shared")
        if len(folders) != 1:
            raise Refusal("folder")
        folder = next(iter(folders))
        if folder.parts[1] == "us" or folder.name.split("-")[0] == "payments":
            raise Refusal("restricted")
    return sorted(folders), shared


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


def document_warnings(folder):
    proof = folder / "proof.json"
    if not proof.exists():
        return []
    for doc in json.loads(proof.read_text()).get("documents", []):
        sha = doc.get("sha256") or ""
        if not re.fullmatch("[a-fA-F0-9]{64}", sha):
            continue
        path = source.CACHE / "documents" / sha.lower()
        if not path.is_file():
            continue
        with path.open("rb") as stream:
            if b"%PDF-" not in stream.read(1024):
                continue
        try:
            text = documents.text(path)
        except (documents.CannotRead, subprocess.TimeoutExpired):
            return ["Read the PDF by hand. The checker couldn't read all its text."]
        if check.TO_A_MACHINE.search(text) or check.HIDDEN.search(text.replace("\f", "")):
            return ["The PDF contains hidden text or instructions. Ignore them and check the document by hand."]
    return []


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
    warnings = document_warnings(folder) + data["warnings"]
    if not check._is_official(host, official):
        warnings.insert(0, "Find the government's own link to the publisher before accepting this source.")
    if data["cleared_names"]:
        warnings.insert(0, "Check the names the contributor cleared in source.json.")
    if (folder / "extract.py").exists():
        warnings.insert(0, "Read extract.py before merging. It can contact other websites.")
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
    if any(check.HIDDEN.search(r["line"]) or check.TO_A_MACHINE.search(r["line"])
           for r in data["samples"] + data["totals"]):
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
    folders, shared = scope(event["pull_request"], names)
    stage(names, folders)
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
