"""Read one source folder. The format is in docs/format.md."""
from __future__ import annotations

import csv
import gzip
import hashlib
import io
import json
import os
import re
import zipfile
from dataclasses import dataclass, field
from functools import lru_cache
from itertools import groupby
from pathlib import Path
from typing import Iterator

from engine import fence

ROOT = Path(__file__).resolve().parent.parent
PLACES = Path(os.environ.get("CIVIC_PLACES") or ROOT / "places").resolve()
CACHE = fence.cache()

RECORDS = ("officials", "meetings", "laws", "elections", "budget", "spending", "taxes",
           "payments", "services", "results", "audits", "lawsuits")
SOURCE_NAME = re.compile(r"(%s)(-[a-z0-9]+)*" % "|".join(RECORDS + ("about",)))
FIGURE_FIELDS = ("place", "measure", "category", "period_type", "period", "value", "status", "through", "doc")
ENTRY_FIELDS = ("id", "place", "record", "date", "until", "title", "text", "status", "url", "doc", "where")
VOTE_FIELDS = ("entry", "vote", "members")
WORD_FIELDS = ("bill", "period", "parts", "words")
MEMBER_FIELDS = ("member", "name", "place", "seat", "period")
CORRECTION_FIELDS = ("place", "measure", "category", "period_type", "period", "was", "now", "doc", "where",
                     "reason", "date")
# One line can stand for a whole kind of mistake. Then "count" says for how many numbers.
CORRECTIONS = (*CORRECTION_FIELDS, "count")
OPTIONAL = {"through", "doc", "until", "text", "count"}
KEY = FIGURE_FIELDS[:5]
HIDDEN = "hidden"      # In corrections.csv, for a number that may be the pay of one person. The site prints what a number was.
NOT_SOURCES = {"answers", "stories", "figures"}
BIGGEST_FILE = 200_000_000
BIGGEST_NATIONAL_FILE = 2_000_000_000


class SourceError(ValueError):
    """Something in a folder can't be read. The message names the file and the line."""

    def __init__(self, file, line, says):
        self.file, self.line, self.says = str(file), line, says
        super().__init__(f"{file}{f', line {line}' if line else ''}: {says}")

    def __reduce__(self):      # So that it can come back from another process as itself.
        return SourceError, (self.file, self.line, self.says)


class Row(dict):
    """A line of a table. It is a plain dict that also knows its file and line."""
    __slots__ = ("file", "line")


@dataclass
class Source:
    id: str
    place: str
    record: str
    folder: Path
    meta: dict
    measures: dict[str, dict]
    figures: list[dict] = field(default_factory=list)
    entries: list[dict] = field(default_factory=list)
    notes: list[dict] = field(default_factory=list)
    corrections: list[dict] = field(default_factory=list)
    proof: dict = field(default_factory=dict)


    def partial(self, record):
        if self.meta.get("partial") is not None:
            return record in self.meta["partial"]
        # One department's figures don't answer for the town. Older records have no explicit list.
        return ("/" in self.place and record in ("services", "spending") and bool(self.measures)
                and not any(m.get("record") == record and m.get("same_as") for m in self.measures.values()))


def folders(under: str = "") -> list[Path]:
    """Every source folder at or below places/<under>, sorted by address."""
    start = PLACES / under
    found = []
    for path, names, files in os.walk(start):
        here = Path(path)
        if SOURCE_NAME.fullmatch(here.name) or "source.json" in files:
            if here != PLACES:
                found.append(here)
                names[:] = []
                continue
        names[:] = sorted(n for n in names if n not in NOT_SOURCES and not n.startswith((".", "_")))
    return sorted(found)


def source_id(folder: Path) -> str:
    folder = Path(folder).resolve()
    try:
        return folder.relative_to(PLACES).as_posix()
    except ValueError:
        raise SourceError(folder, None, f"this folder is not inside {PLACES}") from None


def read(folder: Path, figures: bool = True) -> Source:
    """The whole folder. figures=False leaves out the numbers; use rows() to go through a big file."""
    folder = Path(folder)
    name = source_id(folder)
    place, _, last = name.rpartition("/")
    match = SOURCE_NAME.fullmatch(last)
    meta = _json(folder / "source.json", dict)
    if meta is None:
        raise SourceError(shown(folder / "source.json"), None, "this file is missing. Every source folder needs one")
    measures = {k: m for k, m in (meta.get("measures") or {}).items() if m is not None}
    return Source(
        id=name, place=place, record=match[1] if match else "", folder=folder, meta=meta, measures=measures,
        figures=list(rows(folder, meta)) if figures else [],
        entries=_table(folder / "entries.csv", ENTRY_FIELDS),
        notes=_json(folder / "notes.json", list) or [],
        corrections=_table(folder / "corrections.csv", CORRECTIONS),
        proof=_json(folder / "proof.json", dict) or {},
    )


TEXT, WORDS, NUMBER, BLOCK, YES = "text in quotes", "a list of words in quotes", "text or a number", "a { } block", "true or false, without quotes"
MARK = "the 64 letters and numbers that ./civic fingerprint prints"
_PLACE_IN_FILE = {**dict.fromkeys(("doc", "measure", "category", "period", "period_type", "place", "kind", "near", "says", "sheet", "file"), TEXT),
                  **dict.fromkeys(("page", "times", "as_printed", "cell", "row", "column"), NUMBER)}
_REPLAY = {**dict.fromkeys(("doc", "id_column", "matches", "period", "period_as", "period_column", "category_column", "sheet", "file", "kind"), TEXT),
           "categories": {"*": TEXT}, "times": NUMBER, "adds": YES, "header_row": NUMBER, "columns": {"*": TEXT}, "where": {"*": NUMBER}, "places": {"*": TEXT}, "fixed": BLOCK,
           "codes": {**dict.fromkeys(("doc", "id_column", "name_column", "sheet", "file"), TEXT), "header_row": NUMBER}}
SHAPES = {
    "source.json": {
        **dict.fromkeys(("title", "publisher", "url", "covers", "leaves_out", "updates", "next", "retrieved", "license", "year_ends",
                         "watch", "beside", "added_by", "none", "see", "adapter", "body", "wanted", "gap"), TEXT),
        "headline": {"asks": TEXT, "answers": TEXT},
        "records": WORDS, "partial": WORDS, "not_private": {"*": TEXT}, "files": {"url": TEXT, "sha256": MARK, "name": TEXT},
        "measures": {"*": dict.fromkeys(("record", "label", "unit", "basis", "definition", "same_as", "topic", "lists", "whose", "paid_to"), TEXT)},
    },
    "proof.json": {
        "examples": [dict.fromkeys(("ask", "answer", "measure", "period", "category", "place", "entry", "field"), TEXT)],
        "documents": [{**dict.fromkeys(("id", "url", "official", "official_url", "archived", "approved_by", "approved_url", "changes"), TEXT), "sha256": MARK}],
        "totals": [{**_PLACE_IN_FILE, "adds_up": _PLACE_IN_FILE}], "checks": [_PLACE_IN_FILE], "replay": _REPLAY,
        "words": [{**dict.fromkeys(("entry", "doc", "as_printed"), TEXT), "page": NUMBER}],
        "renewed": {"on": TEXT, "period": TEXT, "open": WORDS}, "not_missing": TEXT,
    },
    "notes.json": [dict.fromkeys(("place", "measure", "category", "period", "kind", "note"), TEXT)],
}


HEX = re.compile(r"[0-9a-fA-F]{64}")


def kept_document(doc: dict) -> Path | None:
    """Where an official document is kept on this computer, by its fingerprint. A stranger wrote the fingerprint, so
    nothing but a fingerprint may become the name of a file."""
    mark = str(doc.get("sha256") or "")
    return CACHE / "documents" / mark.lower() if HEX.fullmatch(mark) else None


def _shape(path, data, shape, name=""):
    """Stop at the first value of the wrong kind, so nothing after this has to wonder."""
    if data is None:
        return
    if isinstance(shape, dict):
        good, want = isinstance(data, dict), BLOCK
    elif isinstance(shape, list):
        good, want = isinstance(data, list), "a list of { } blocks"
    elif shape == WORDS:
        good, want = isinstance(data, list) and all(isinstance(d, str) for d in data), WORDS
    elif shape == BLOCK:
        good, want = isinstance(data, dict), BLOCK
    elif shape == YES:
        good, want = isinstance(data, bool), YES
    elif shape == MARK:      # Empty, or still the question from ./civic new, is said more kindly later.
        good, want = isinstance(data, str) and (data[:1] in ("", "?") or bool(HEX.fullmatch(data))), MARK
    else:
        good, want = isinstance(data, str) or shape == NUMBER and type(data) in (int, float), shape
    if not good:
        raise SourceError(shown(path), line_of(path, f'"{name}"') if name else 1, f'"{name}" has to be {want}' if name else f"this file has to be {want}")
    if isinstance(shape, list):
        for item in data:
            if not isinstance(item, dict):
                raise SourceError(shown(path), line_of(path, f'"{name}"'), f'"{name}" has to be a list of {{ }} blocks')
            _shape(path, item, shape[0], name)
    elif isinstance(shape, dict):
        for key, value in data.items():
            inside = shape.get("*", shape.get(key))
            if inside and value is not None:
                if key == "replay" and isinstance(value, list):
                    inside = [inside]
                _shape(path, value, inside, key)


def rows(folder: Path, meta: dict | None = None) -> Iterator[Row]:
    """The figures, one at a time, from figures.csv, figures.csv.gz, figures/<state>.csv.gz or the cache."""
    folder = Path(folder)
    if meta is None:
        meta = _json(folder / "source.json", dict) or {}
    national = source_id(folder).startswith("us/")
    limit = BIGGEST_NATIONAL_FILE if national else BIGGEST_FILE
    for path in figure_files(folder):
        with _open(path, limit) as stream:
            yield from _lines(stream, shown(path), FIGURE_FIELDS)
    if meta.get("files"):
        if not national:
            raise SourceError(shown(folder / "source.json"), line_of(folder / "source.json", '"files"'),
                              '"files" is only for the very large national files under places/us/')
        yield from public(folder, _cached_rows(folder, meta["files"], limit))


@lru_cache(maxsize=None)
def _said(folder: Path) -> dict[tuple, tuple[str, str]]:
    return {tuple(r[k] for k in KEY): (r["was"], r["now"]) for r in _table(folder / "corrections.csv", CORRECTIONS)}


def corrected(folder: Path, found) -> Iterator[Row]:
    """A large file stays in its release as it was, and nobody ever replaces it. So what corrections.csv says about a number in it
    holds here: it is gone, or it is another one. A newer file with another number isn't touched."""
    said = _said(Path(folder))
    places = {key[0] for key in said}
    for row in found:
        if row["place"] in places:
            was, now = said.get(tuple(row[k] for k in KEY), ("", ""))
            if was == HIDDEN:
                continue
            if was and float(was) == float(row["value"]):
                if not now:
                    continue
                row["value"] = now
        yield row


NAMES = re.compile(r"[a-z][a-z0-9_]*(?:\s*\+\s*[a-z][a-z0-9_]*)*")


def counted(measures: dict) -> dict[str, tuple[str, ...]]:
    """The measures that are pay, and the ones in the same table that count who gets it: {"payroll": ("employees",)}. "paid_to" says it,
    as "employees" or "full_time + part_time". It can also be a sentence, for a document that counts them somewhere else."""
    who = {name: str((m or {}).get("paid_to") or "") for name, m in measures.items()}
    return {name: tuple(re.split(r"\s*\+\s*", said)) for name, said in who.items() if NAMES.fullmatch(said)}


def pay_of_one(rows, measures: dict) -> dict[tuple, bool]:
    """The pay that says what one person earns, by its key. Where a table counts one employee, or less, the whole amount is theirs: True.
    Where it has the total, too, the other parts would still give it away. So others go with it, until what is missing is at least half as
    much again as that person's pay: False."""
    paid = counted(measures)
    staff, pay, hidden = {}, {}, {}
    for r in rows:
        at = r["place"], r["period_type"], r["period"]
        if r["measure"] in paid:
            pay.setdefault((r["measure"], at), {})[r["category"]] = float(r["value"])
        else:
            staff.setdefault(at, {})[r["measure"], r["category"]] = float(r["value"])
    for (measure, at), held in pay.items():
        place, *when = at
        working = dict.fromkeys(held)          # How many people get each part, or None when nobody says.
        for (name, part), some in staff.get(at, {}).items():
            if name in paid[measure]:
                working[part] = (working.get(part) or 0) + some
        gone = {part: True for part, amount in held.items() if amount and working[part] is not None and working[part] <= 1}
        if held.get("") and "" not in gone:
            gone.update(dict.fromkeys(_beside(held, working, set(gone)), False))
        hidden.update({(place, measure, part, *when): one for part, one in gone.items()})
    return hidden


def _beside(held, working, gone) -> list[str]:
    """The other parts to leave out, so that the total doesn't give away the pay of one: the smallest that is large enough. The police
    only when nothing else is left, because people ask about them most."""
    left = {part: amount for part, amount in held.items() if part and amount and part not in gone}
    missing = held[""] - sum(left.values())
    alone = [held[part] for part in gone]
    away = [part for part, some in working.items() if part and some and part not in held]          # Somebody left these out before us.
    if not alone and len(away) == 1 and working[away[0]] <= 1:
        alone = [missing]
    also = []
    while alone and left and missing - max(alone) < max(alone) / 2:
        some = {part: amount for part, amount in left.items() if part != "Police"} or left
        need = max(alone) * 1.5 - missing
        enough = [part for part, amount in some.items() if amount >= need]
        part = min(enough, key=lambda p: (some[p], p)) if enough else max(some, key=lambda p: (some[p], p))
        also.append(part)
        missing += left.pop(part)
    return also


@lru_cache(maxsize=None)
def _measured(folder: Path) -> dict:
    return (_json(folder / "source.json", dict) or {}).get("measures") or {}


def public(folder: Path, found) -> Iterator[Row]:
    """What anybody may get of a large table: with its corrections, and without the pay of one person. Whoever reads one comes through here."""
    measures = _measured(Path(folder))
    if not counted(measures):
        yield from corrected(folder, found)
        return
    for _, held in groupby(corrected(folder, found), key=lambda r: r["place"].partition("/")[0]):      # A state at a time, because a place's rows don't stand together.
        held = list(held)
        hidden = pay_of_one(held, measures)
        yield from (r for r in held if tuple(r[k] for k in KEY) not in hidden)


def votes(folder: Path) -> list[Row]:
    """Who voted which way on the entries of this folder, from votes.csv or votes.csv.gz. One line for each side."""
    return [row for name in ("votes.csv", "votes.csv.gz") for row in _table(Path(folder) / name, VOTE_FIELDS)]


def words(folder: Path) -> list[Row]:
    """What the official summary of each bill is about, from words.csv.gz, so that a question can find it."""
    return _table(Path(folder) / "words.csv.gz", WORD_FIELDS)


def members(folder: Path) -> list[Row]:
    """The people those votes name by number, from members.csv."""
    return _table(Path(folder) / "members.csv", MEMBER_FIELDS)


def parse(data: bytes, name: str) -> Iterator[Row]:
    """Figures that are already in memory, such as an older version from Git."""
    raw = io.BytesIO(data)
    yield from _lines(_text(gzip.open(raw) if data[:2] == b"\x1f\x8b" else raw, BIGGEST_FILE, name), name, FIGURE_FIELDS)


def parse_corrections(data: bytes, name: str) -> list[Row]:
    """corrections.csv, from a folder or from main."""
    return list(_lines(_text(io.BytesIO(data), BIGGEST_FILE, name), name, CORRECTIONS))


def parse_entries(data: bytes, name: str) -> list[Row]:
    """Dated items that are already in memory, such as those in a pull request."""
    return list(_lines(_text(io.BytesIO(data), BIGGEST_FILE, name), name, ENTRY_FIELDS))


def figure_files(folder: Path) -> list[Path]:
    found = [folder / n for n in ("figures.csv", "figures.csv.gz") if (folder / n).is_file()]
    return found + sorted(p for p in (folder / "figures").glob("*.csv*") if p.name.endswith((".csv", ".csv.gz")))


def cache_path(files: dict) -> Path:
    """Where a large national file is kept, outside the repository. Its name is its fingerprint, or, while a
    source is being made, CACHE/<source>/<name> with the same fingerprint."""
    mark = str(files.get("sha256", "")).lower()
    path = CACHE / mark
    if not path.is_file() and files.get("name"):
        for made in CACHE.glob("*/" + Path(str(files["name"])).name):
            if made.stat().st_size == files.get("size") and hashlib.sha256(made.read_bytes()).hexdigest() == mark:
                return made
    return path


def cached_state(folder: Path, files: dict, state: str) -> bytes | None:
    """One state's figures from a large file that is already on this computer, or None."""
    path = cache_path(files)
    if not path.is_file():
        return None
    if not zipfile.is_zipfile(path):
        return gzip.decompress(path.read_bytes())
    with zipfile.ZipFile(path) as archive:
        for item in archive.infolist():
            if Path(item.filename).name.split(".")[0] == state and item.file_size < BIGGEST_FILE:
                data = archive.read(item)
                return gzip.decompress(data) if item.filename.endswith(".gz") else data
    return None


def keep_large(folder: Path, files: dict) -> Path:
    """The large file of a national source, fetched once if it isn't on this computer yet."""
    where = shown(folder / "source.json")
    line = line_of(folder / "source.json", '"files"')
    if not isinstance(files, dict) or not re.fullmatch(r"[0-9a-fA-F]{64}", str(files.get("sha256", ""))):
        raise SourceError(where, line, '"files" needs "url" and "sha256", the 64-character fingerprint of the download')
    path = cache_path(files)
    if not path.is_file():
        from engine import download
        if not files.get("url"):
            raise SourceError(where, line, f"the large file for this source isn't on this computer, and it has no address yet. "
                                           f"Put it in {CACHE}/{folder.name}/, or set CIVIC_CACHE")
        if os.environ.get("CIVIC_OFFLINE"):
            raise SourceError(where, line, "the large file for this source isn't on this computer, and CIVIC_OFFLINE is set. "
                                           "Unset it and build once, and the file stays in " + str(CACHE))
        try:
            download.keep(files["url"], files["sha256"], path)
        except (KeyError, download.DownloadError) as error:
            raise SourceError(where, line, f"the large file for this source could not be fetched. {error}") from None
    return path


def _cached_rows(folder, files, limit):
    where, path = shown(folder / "source.json"), keep_large(folder, files)
    with path.open("rb") as raw:
        start = raw.read(4)
    if start[:2] == b"PK":
        with zipfile.ZipFile(path) as archive:
            for item in sorted(archive.infolist(), key=lambda i: i.filename):
                if not item.filename.endswith((".csv", ".csv.gz")):
                    continue
                with archive.open(item) as raw:
                    inner = gzip.open(raw) if item.filename.endswith(".gz") else raw
                    yield from _lines(_text(inner, limit, item.filename), item.filename, FIGURE_FIELDS)
    else:
        with (gzip.open(path) if start[:2] == b"\x1f\x8b" else path.open("rb")) as raw:
            yield from _lines(_text(raw, limit, where), where, FIGURE_FIELDS)


class _Limited(io.RawIOBase):
    """Stops a small file that unpacks into a huge one."""

    def __init__(self, raw, limit, name):
        self.raw, self.left, self.name = raw, limit, name

    def readable(self):
        return True

    def readinto(self, buffer):
        data = self.raw.read(len(buffer))
        self.left -= len(data)
        if self.left < 0:
            raise SourceError(self.name, None, "this file is too large to read. Keep only the years and rows you need")
        buffer[:len(data)] = data
        return len(data)

    def close(self):
        self.raw.close()
        super().close()


def _text(raw, limit, name):
    return io.TextIOWrapper(io.BufferedReader(_Limited(raw, limit, name), 1 << 16), encoding="utf-8-sig", newline="")


def _open(path, limit):
    if path.is_symlink():
        raise SourceError(shown(path), None, "this is a link to another file. Put the file itself here")
    return _text(gzip.open(path) if path.suffix == ".gz" else path.open("rb"), limit, shown(path))


def _table(path, fields):
    if not path.exists() and not path.is_symlink():
        return []
    with _open(path, BIGGEST_FILE) as stream:
        return list(_lines(stream, shown(path), fields))


def _lines(stream, name, fields):
    reader = csv.reader(stream, strict=True)
    line = 1
    try:
        header = next(reader, None)
        if header is None:
            raise SourceError(name, 1, "this file is empty. The first line has to be " + ",".join(fields))
        header = [h.strip() for h in header]
        unknown = [h for h in header if h not in fields]
        missing = [f for f in fields if f not in header and f not in OPTIONAL]
        if unknown or missing or len(set(header)) != len(header):
            says = "the first line has to be " + ",".join(fields)
            if missing:
                says += ". Missing: " + ", ".join(missing)
            if unknown:
                says += ". Not known: " + ", ".join(repr(h) for h in unknown)
            raise SourceError(name, 1, says)
        blank = dict.fromkeys(fields, "")
        width = len(header)
        line = reader.line_num + 1
        for cells in reader:
            if cells:
                if len(cells) != width:
                    raise SourceError(name, line, f"this line has {len(cells)} values, and the first line names "
                                                  f"{width}. Put quotes around text that has a comma in it")
                row = Row(blank)
                row.update(zip(header, cells))
                row.file, row.line = name, line
                yield row
            line = reader.line_num + 1
    except UnicodeDecodeError:
        raise SourceError(name, line, "this file isn't plain text in UTF-8. Save it again as a UTF-8 CSV") from None
    except csv.Error as error:
        raise SourceError(name, line, f"this line can't be read as a table ({error})") from None
    except (EOFError, OSError, zipfile.BadZipFile) as error:
        raise SourceError(name, None, f"this file is damaged ({error})") from None


def _json(path, kind):
    if path.is_symlink():
        raise SourceError(shown(path), None, "this is a link to another file. Put the file itself here")
    if not path.exists():
        return None
    if path.stat().st_size > 5_000_000:
        raise SourceError(shown(path), None, "this file is over 5 MB. It should be a short description")
    return parse_small(path.read_bytes(), path, kind)


def parse_small(raw: bytes, path, kind=dict):
    """source.json, proof.json or notes.json, from a folder or from a pull request. Everything after this can trust its shape."""
    path = Path(path)
    try:
        data = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_once)
    except UnicodeDecodeError:
        raise SourceError(shown(path), None, "this file isn't plain text in UTF-8") from None
    except json.JSONDecodeError as error:
        raise SourceError(shown(path), error.lineno, f"this isn't valid JSON ({error.msg}). "
                          "Look for a missing comma or quote on this line or the one above") from None
    except _Twice as error:
        raise SourceError(shown(path), None, f'"{error}" is written twice in the same block. Keep one') from None
    except RecursionError:
        raise SourceError(shown(path), None, "this file is nested too deeply to read") from None
    if not isinstance(data, kind):
        raise SourceError(shown(path), 1, f"this file has to start with {'{' if kind is dict else '['}")
    _shape(path, data, SHAPES[path.name])
    return data


class _Twice(Exception):
    pass


def _once(pairs):
    block = dict(pairs)
    if len(block) != len(pairs):
        names = [k for k, _ in pairs]
        raise _Twice(next(n for n in names if names.count(n) > 1))
    return block


def lines_of(path: Path) -> list[str]:
    try:
        return Path(path).read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []


def line_of(path: Path, text: str, lines: list[str] | None = None) -> int | None:
    """The first line of a small file that holds this text. Give it the file's `lines` when it is asked about one file many times."""
    return next((number for number, line in enumerate(lines_of(path) if lines is None else lines, 1) if text in line), None)


def shown(path: Path) -> str:
    """A path the way a person would write it, from the top of the repository."""
    path = Path(path)
    try:
        return "places/" + path.resolve().relative_to(PLACES).as_posix()
    except ValueError:
        return str(path)
