"""Who read what. Lines in the branch `ledger`, which are never changed once written."""
import json
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import branch

NAME = "ledger"


def now():
    return datetime.now(timezone.utc).replace(microsecond=0)


def stamp(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def when(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def _lines(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line] if path.is_file() else []


def load(folder):
    folder = Path(folder)
    reads = sorted((r for path in sorted((folder / "reads").glob("*.jsonl")) for r in _lines(path)), key=lambda r: r["read"])
    return {"reads": reads, "draws": _lines(folder / "draws.jsonl"), "holds": _lines(folder / "holds.jsonl")}


def newest():
    with tempfile.TemporaryDirectory() as folder:
        return load(branch.fetch(NAME, folder))


def write(folder, file, line):
    path = Path(folder) / file
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as out:
        out.write(json.dumps(line, ensure_ascii=False, separators=(",", ":")) + "\n")


def file_of(source):
    return f"reads/{source.replace('/', '__')}.jsonl"


def held(book):
    """The sources that are taken down now. The last word on each one counts."""
    last = {h["source"]: h["held"] for h in book["holds"]}
    return sorted(source for source, down in last.items() if down)


def recent(lines, key, days, at):
    return [line for line in lines if when(line[key]) > at - timedelta(days=days)]
