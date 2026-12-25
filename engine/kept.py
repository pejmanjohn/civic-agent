"""What one build keeps for the next, in build/kept.

Each thing is kept beside a line that says what it was made from: a fingerprint of the records, the registry and the
engine, and a fingerprint of the thing itself. When today's files give the same fingerprint and the thing is still what
was kept, it is used again. When anything differs it is made again. Nothing here is ever changed in place.

    checked        the folders that passed their check, each as a fingerprint of everything its check reads
    national.db    the directory of places and every national publication
    facts.db       the sentences about each place, which are made from national.db alone
    us-answers/    the pages about the whole country, which are made from national.db and what loaded.json told them
    loaded.json    the places whose own record of each kind is loaded. Not kept: every build writes it again

Anything the build reads to make one of these has to be in its fingerprint. engine/tests/test_kept.py watches what is read.
"""
from __future__ import annotations

import hashlib
import os
import shutil
import sqlite3
import sys
from pathlib import Path

from engine import source

ROOT = Path(__file__).resolve().parents[1]
KEPT = ROOT / "build" / "kept"
NATIONAL, FACTS, US_ANSWERS, CHECKED = KEPT / "national.db", KEPT / "facts.db", KEPT / "us-answers", KEPT / "checked"
LOADED = KEPT / "loaded.json"


def mark(*parts) -> str:
    """One fingerprint for these texts, in this order."""
    digest = hashlib.sha256()
    for part in parts:
        raw = part if isinstance(part, bytes) else str(part).encode()
        digest.update(len(raw).to_bytes(8, "big") + raw)
    return digest.hexdigest()[:32]


def of_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()[:32]


def tree(folder: Path) -> str:
    """A fingerprint of every file under a folder: its name and what is in it. Only Python's own __pycache__ is left out.
    A link counts as where it points and, when that is a file, what is in it. A linked folder is not looked into."""
    found = []
    for path, names, files in os.walk(folder):
        here = Path(path)
        links = [n for n in names if (here / n).is_symlink()]
        names[:] = sorted(n for n in names if n not in links and n != "__pycache__")
        for name in sorted([*files, *links]):
            file = here / name
            found.append(mark(file.relative_to(folder).as_posix(), "link to " + os.readlink(file) if file.is_symlink() else "file",
                              of_file(file) if file.is_file() else ""))
    return mark(*found)


def shared() -> str:
    """What every part of a build is made with: this Python, its SQLite, the engine, the registry and the twelve records."""
    return mark(sys.version, sqlite3.sqlite_version, *(tree(ROOT / name) for name in ("engine", "registry", "records")))


def large_files() -> list[str]:
    """What is in each large national file that is kept outside the repository. source.json names it by its fingerprint,
    and nothing looks at the file again after the download, so a damaged one has to count as another file."""
    found = []
    for folder in source.folders("us"):
        files = (source.read(folder, figures=False).meta.get("files") or {}) if (folder / "source.json").is_file() else {}
        path = source.cache_path(files) if isinstance(files, dict) and files.get("sha256") else None
        if path:
            found.append(hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else str(files["sha256"]).lower())
    return found


def national(common: str) -> str:
    """What the national tables and the sentences on each place's page are made from. The marks in the tables hold some states' own numbers
    beside a national one, and some sentences say a state's number."""
    from engine import contradict, own
    states = sorted({*contradict.of_states(), *own.of_states()})
    return mark(common, tree(source.PLACES / "us"), *large_files(), *(tree(source.PLACES / name) for name in states))


def verdicts(folders: list[Path], common: str) -> dict[Path, str]:
    """For each folder, a fingerprint of everything its check reads. A national folder is checked against the national
    folders and what main has of it. Any other folder may also be held against every other folder and against the
    national numbers for its place, so one change anywhere means they are all checked again."""
    from engine import check
    on_main = (check._git("ls-tree", "-r", "-z", check.base(), "--", "places") or "").split("\0") if check.base() else []
    whole = {True: national(common), False: mark(common, tree(source.PLACES), *large_files())}
    found = {}
    for folder in folders:
        name = source.source_id(folder)
        had = [line for line in on_main if line.partition("\t")[2].startswith(f"places/{name}/")]
        found[folder] = mark(whole[name.startswith("us/")], name, *had)
    return found


def passed() -> set[str]:
    return set(CHECKED.read_text(encoding="utf-8").split()) if CHECKED.is_file() else set()


def remember_passed(keys) -> None:
    KEPT.mkdir(parents=True, exist_ok=True)
    new = CHECKED.with_name("checked.new")
    new.write_text("\n".join(sorted(keys)) + "\n", encoding="utf-8")
    new.replace(CHECKED)


def without(key: str, left_out) -> str:
    """What national.db is made from when some national folders didn't pass. Only a build that isn't a release goes on without them."""
    return key + "".join(f" without {name}" for name in sorted(left_out))


def national_kept(common: str, left_out=()) -> str:
    """What the kept national tables were made from, when that is exactly what today's files give. Otherwise ""."""
    made = made_from(NATIONAL)
    return made if made == without(national(common), left_out) else ""


def _note(path: Path) -> Path:
    return path.with_name(path.name + ".made_from")


def _itself(path: Path) -> str:
    return tree(path) if path.is_dir() else of_file(path) if path.is_file() else ""


def made_from(path: Path) -> str:
    """What a kept database or folder was made from, or "" when it isn't there, isn't whole, or isn't what was kept."""
    try:
        key, _, itself = _note(path).read_text(encoding="utf-8").strip().rpartition("\t")
    except OSError:
        return ""
    return key if key and itself == _itself(path) else ""


def forget(path: Path) -> None:
    """Before a kept thing is made again. Then a build that stops halfway leaves nothing that looks whole."""
    _note(path).unlink(missing_ok=True)


def keep(path: Path, key: str) -> None:
    """Say what this finished database or folder was made from, and what is in it now."""
    new = _note(path).with_name(_note(path).name + ".new")
    new.write_text(f"{key}\t{_itself(path)}\n", encoding="utf-8")
    new.replace(_note(path))
