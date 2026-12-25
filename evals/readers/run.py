"""Do readers find what was wrong? We know the answers for nine records.

    python3 evals/readers/run.py prepare <empty folder> [readers]    a folder for each reader, with one record and BRIEF.md
    python3 evals/readers/run.py score <that folder>                 what they found, and how long it took

Another set of records is another folder with places/ and key.json: --set <folder>. A sealed one is checked against its line in sealed.txt.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import io
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT))

from engine import read, source  # noqa: E402

ORDER = ["id/boise/budget", "or/portland/budget", "pr/guaynabo/budget", "az/schools/maricopa-county-community-college/taxes", "ma/amherst-town/laws",
         "oh/cuyahoga-county/payments", "tx/results", "tx/taxes", "tx/marfa/taxes", "id/boise/budget", "or/portland/budget", "tx/taxes"]
SET = HERE
KEY = {}


def use(folder: Path) -> None:
    """Take the records and the key from this folder. A sealed set has to be the one that was sealed."""
    global SET, KEY, ORDER
    SET = folder.resolve()
    for line in (HERE / "sealed.txt").read_text(encoding="utf-8").splitlines() if (HERE / "sealed.txt").is_file() else ():
        name, _, seal = line.partition("  ")
        if name == SET.name and seal != fingerprint(SET):
            sys.exit(f"{SET} was changed after it was sealed. Its results wouldn't mean anything.")
    KEY = json.loads((SET / "key.json").read_text(encoding="utf-8"))
    if any(not read.SOURCE.fullmatch(name) for name in KEY):
        sys.exit("A name in key.json isn't the address of a record, such as id/boise/budget.")
    if SET != HERE:
        ORDER = list(KEY)


def fingerprint(folder: Path) -> str:
    """One mark for every byte of a set."""
    digest = hashlib.sha256()
    for path in sorted(p for p in folder.rglob("*") if p.is_file() and p.name != ".DS_Store"):
        digest.update(path.relative_to(folder).as_posix().encode() + b"\0" + hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def prepare(home: Path, readers: int = 10) -> None:
    """Each reader gets the newest commit without this folder, so the answers aren't lying next to the questions."""
    if home.exists() and any(home.iterdir()):
        sys.exit(f"{home} isn't empty.")
    packed = subprocess.run(["git", "-C", str(ROOT), "archive", _as_it_is(), "--", ".", ":!evals", ":!places/wa", ":!places/us", ":!site", ":!mcp"], check=True, capture_output=True).stdout
    brief = (HERE / "BRIEF.md").read_text(encoding="utf-8")
    for n in range(1, readers + 1):
        name = ORDER[(n - 1) % len(ORDER)]
        draw = hashlib.sha256(f"{home.name} {n}".encode()).hexdigest()[:16]
        folder = home / f"r{n:02}"
        clone = folder / "civic-agent"
        clone.mkdir(parents=True)
        with tarfile.open(fileobj=io.BytesIO(packed)) as archive:
            archive.extractall(clone, **({"filter": "data"} if sys.version_info >= (3, 12) else {}))
        shutil.rmtree(clone / "places" / name, ignore_errors=True)      # The project can have the record by now, without its mistakes.
        shutil.copytree(SET / "places" / name, clone / "places" / name)
        _lend(name, folder / "cache" / "documents")
        (folder / "BRIEF.md").write_text(brief.replace("FOLDER", str(folder)).replace("SOURCE", name).replace("DRAW", draw), encoding="utf-8")
        (folder / "given.json").write_text(json.dumps({"source": name, "draw": draw}), encoding="utf-8")
        print(f"r{n:02}  {name}  {folder / 'BRIEF.md'}")


def _as_it_is() -> str:
    """The files as they are now, committed or not, without touching Git's own list of them."""
    with tempfile.TemporaryDirectory() as folder:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(folder) / "index")}
        run = lambda *args: subprocess.run(["git", "-C", str(ROOT), *args], check=True, capture_output=True, text=True, env=env).stdout.strip()
        run("read-tree", "HEAD")
        run("add", "-A")
        return run("write-tree")


def _lend(name: str, cache: Path) -> None:
    """Documents this computer already has, so the test times reading and not a slow website."""
    cache.mkdir(parents=True)
    for doc in json.loads((SET / "places" / name / "proof.json").read_text(encoding="utf-8"))["documents"]:
        kept = source.CACHE / "documents" / str(doc.get("sha256") or "none").lower()
        if kept.is_file() and not (cache / kept.name).exists():      # Two documents of a record can be the same file.
            try:
                os.link(kept, cache / kept.name)
            except OSError:
                shutil.copyfile(kept, cache / kept.name)


def _reach(problem, seen):
    """Did this reader see the words or the row where the problem is?"""
    if problem.get("places"):
        return any(r["key"].split("/rate/")[0] in problem["places"] for r in seen["rows"])
    return not problem.get("ours") or any(re.search(problem["ours"], w["ours"]) for w in seen["words"])


def _found(problem, seen):
    """The reader's own reason for the flag that shows this problem, or ""."""
    if problem.get("places"):
        return next((f"read {r['as_printed']}" for r in seen["rows"] if r["matches"] is False and r["key"].split("/rate/")[0] in problem["places"]), "")
    flagged = sorted((w for w in seen["words"] if w["says"] in read.FLAGS.values()), key=lambda w: w["says"] != "misleads")
    if problem.get("anywhere"):
        said = [f"{w['theirs']} {w['why']}" for w in flagged] + [r.get("what", "") for r in seen["rows"]] + ["; ".join(r.get("missing", [])) for r in seen["rows"]]
        hit = next((text for text in said if re.search(problem["anywhere"], text, re.I)), "")
        if hit or not problem.get("ours"):
            return hit
    for w in flagged:
        said = f"{w['theirs']} {w['why']}" if w["what"] in ("noticed", "counted") else w["why"]
        # Something they noticed isn't about one phrase of ours, so it has to give the reason in the key.
        if (problem.get("why") if w["what"] in ("noticed", "counted") else re.search(problem["ours"], w["ours"])) and re.search(problem.get("why", ""), said, re.I):
            return said or "flagged"
    return ""


def _serious(problem, seen) -> bool:
    """Did they say that a neighbor would believe something false?"""
    return bool(_found(problem, {**seen, "words": [w for w in seen["words"] if w["says"] == "misleads"]}))


def _about(word, problems):
    """Is this word one that the key says has a problem?"""
    return any(_found(p, {"rows": [], "words": [word]}) for p in problems)


def score(home: Path) -> None:
    lines, new, sums = [], [], dict.fromkeys(("big", "big_all", "all", "all_all", "seen", "rows", "rows_all", "false", "flags", "quick", "done", "serious", "clean", "clean_held"), 0)
    rulings = json.loads((home / "rulings.json").read_text(encoding="utf-8")) if (home / "rulings.json").is_file() else {}
    readers = sorted(p for p in home.iterdir() if (p / "given.json").is_file())
    for folder in readers:
        given = json.loads((folder / "given.json").read_text(encoding="utf-8"))
        name, desk = given["source"], folder / "civic-agent" / ".civic"
        source.PLACES = (SET / "places").resolve()
        if not (desk / "read.md").is_file():
            lines.append(f"{folder.name}\t{name}\tdidn't finish")
            continue
        seen = read.judge((desk / "read.md").read_text(encoding="utf-8"), read.load(name), given["draw"])
        held = json.loads((desk / "read.json").read_text(encoding="utf-8"))
        minutes = (held["done"] - held["began"]) / 60
        problems, fair = KEY[name]["problems"], KEY[name]["fair"]
        why = {p["id"]: _found(p, seen) for p in problems}
        found = [p for p in problems if why[p["id"]] and rulings.get(f"{folder.name} > {p['id']}") != "false"]
        big, big_found = [p for p in problems if p["big"]], [p for p in found if p["big"]]
        flags = [w for w in seen["words"] if w["says"] in read.FLAGS.values()]
        held_back = any(w["says"] == "misleads" for w in flags)
        about = lambda w: f"{folder.name}: {(w['ours'] or w['theirs'])[:60]}"
        extra = [w for w in flags if not _about(w, found) and rulings.get(about(w)) != "real"]
        wrong = [w for w in extra if w["ours"] and any(re.search(f, w["ours"]) for f in fair) or rulings.get(about(w)) == "false"]
        open_ones = [w for w in extra if w not in wrong]
        numbers = [r for r in seen["rows"] if r["kind"] != "elsewhere"]
        lines.append(f"{folder.name}\t{name}\t{minutes:.1f} min\trows {sum(bool(r['found']) for r in numbers)}/{len(numbers)}\tbig {len(big_found)}/{len(big)}\t"
                     f"all {len(found)}/{len(problems)} ({sum(_reach(p, seen) for p in problems)} in view)\tfalse {len(wrong)}\topen {len(open_ones)}\t{seen['verdict']}\t{'counts' if seen['ok'] else seen['problems'][0]}")
        lines += [f"\tfound{'!' * p['big']} {p['id']}, as {'false' if _serious(p, seen) else 'something missing'}: {' '.join(why[p['id']].split())[:150]}" for p in found] + [f"\tmissed: {', '.join(p['id'] for p in problems if p not in found) or 'none'}"]
        new += [f"{about(w)}\n    {'FALSE' if w['says'] == 'misleads' else 'misses'}, why: {w['why'] or w['theirs']} (page {w['page']}, {'quote found' if w['found'] else 'quote not found'})" for w in open_ones]
        for k, v in (("big", len(big_found)), ("big_all", len(big)), ("all", len(found)), ("all_all", len(problems)), ("seen", sum(_reach(p, seen) for p in problems)),
                     ("rows", sum(bool(r["found"]) for r in numbers)), ("rows_all", len(numbers)), ("false", len(wrong)), ("flags", len(flags)), ("quick", minutes < 5), ("done", 1), ("serious", sum(_serious(p, seen) for p in big_found)), ("clean", not problems), ("clean_held", not problems and held_back)):
            sums[k] += v
    print("\n".join(lines))
    print(f"\n{sums['done']} of {len(readers)} finished, {sums['quick']} in under 5 minutes (bar: 8 of 10).")
    print(f"Rows the machine found where they said: {sums['rows']} of {sums['rows_all']} (bar: 9 in 10).")
    print(f"Known problems found: {sums['big']} of {sums['big_all']} that had to be fixed (bar: half), {sums['all']} of {sums['all_all']} in all, of which {sums['seen']} were in view.")
    print(f"Of those that had to be fixed, {sums['serious']} were called false, so the record is held. Records with nothing wrong: {sums['clean']}, and {sums['clean_held']} of them would be held too.")
    print("Read each reason above. A find with the wrong reason doesn't count: put \"r01 > its name\": \"false\" in rulings.json.")
    print(f"False alarms: {sums['false']} of {sums['flags']} words flagged. {len(new)} more aren't in the key. Open the document for each.")
    if new:
        print(f"\nNot in the key. Put each in {home / 'rulings.json'} as \"real\" or \"false\", by the line that starts with the reader:\n" + "\n".join(new))


if __name__ == "__main__":
    args = sys.argv[1:]
    where = Path(args.pop(args.index("--set") + 1)) if "--set" in args else HERE
    args = [a for a in args if a != "--set"]
    if len(args) < 2 or args[0] not in ("prepare", "score"):
        sys.exit(__doc__)
    use(where)
    home = Path(args[1]).resolve()
    prepare(home, int(args[2]) if len(args) > 2 else 10) if args[0] == "prepare" else score(home)
