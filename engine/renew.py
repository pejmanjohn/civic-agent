"""Bring a record up to date without anybody's work. The publisher puts out the next file, and nearly always it looks like the last one.

    find()     the next file: the same address with the next year in it, a link on the publisher's page, or a new version at the old address
    advance()  proof.json one period further: the newest blocks again, with the sheet, header row and columns looked up in the new file
    compare()  the years side by side, and everything that is reason enough for somebody to look

The record's own extract.py makes the figures. .github/ci/renew.py runs it in its closed container, and ./civic check --online reads the official file a second time.
What a program can't do for certain it says, and stops there. It never guesses which place a new name is.
"""
from __future__ import annotations

import copy
import difflib
import hashlib
import json
import re
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from html import unescape
from pathlib import Path
from urllib.parse import quote, unquote, urldefrag, urljoin, urlsplit

from engine import check, documents, download, online, records, registry, source, still

MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
MOVES = ("covers", "retrieved", "next")          # All that a year may change in source.json.
GUESSES = 6                 # Addresses tried for one file. Each is one question to the publisher.
BIGGEST = 400_000_000
HEADER = 40                 # A table's column names stand in the first rows.


KEYS = {"adds", "categories", "category_column", "columns", "doc", "file", "fixed", "header_row", "id_column", "kind", "matches", "period", "period_as", "period_column", "places", "sheet", "times", "where"}


class Stopped(Exception):
    """`why` is one word from WHY, and the text says it for whoever takes over."""

    def __init__(self, why: str, says: str):
        super().__init__(says)
        self.why = why


WHY = {"nothing": "There is no newer file yet.", "script": "The kept script can't read the next year by itself.", "shape": "The new file has another shape.", "national": "Its script reads our list of places, which the container doesn't have.", "check": "Our own check refuses the result.",
       "numbers": "The numbers need somebody's eyes."}


# Periods

def parts(period: str) -> tuple[str, int, int] | None:
    """("quarter", 2026, 4) for 2026-Q4, ("year", 2025, 0) for FY2025 and 2025, ("school", 2025, 0) for 2024-25. None for anything else."""
    if m := re.fullmatch(r"(\d{4})-Q([1-4])", period):
        return "quarter", int(m[1]), int(m[2])
    if m := re.fullmatch(r"(?:FY)?(\d{4})", period):
        return "year", int(m[1]), 0
    if (m := re.fullmatch(r"(\d{4})-(\d\d)", period)) and (int(m[1]) + 1) % 100 == int(m[2]):
        return "school", int(m[1]) + 1, 0
    return None


def step(period: str, by: int = 1) -> str:
    """The period after this one, or before it."""
    kind, year, quarter = parts(period)
    if kind == "quarter":
        n = year * 4 + quarter - 1 + by
        return f"{n // 4}-Q{n % 4 + 1}"
    if kind == "school":
        return f"{year - 1 + by}-{(year + by) % 100:02}"
    return period[:-4] + str(year + by)


def moved(text: str, period: str, by: int = 1) -> list[str]:
    """The ways this address, sheet or column may be written for the next period, the likeliest first. Never the text itself."""
    kind, year, quarter = parts(period)
    found = []
    if kind == "quarter":
        _, later, q = parts(step(period, by))
        old, new = _dated(year, quarter), _dated(later, q)
        for (one, _), (_, two) in zip(old, new):
            hits = re.sub(re.escape(one), lambda m: _cased(m[0], two), text, flags=re.I)
            if hits != text:
                found += [_years(hits, year, later - year, {year}) if later != year else hits, hits]
        for one, short in ((MONTHS[quarter * 3 - 3], MONTHS[q * 3 - 3][:3]), (MONTHS[quarter * 3 - 3][:3], MONTHS[q * 3 - 3])):      # october2026.xlsx, and then jan2027.xlsx
            hits = re.sub(rf"{one}(?=[ _-]?(?:{year}|{year % 100:02})(?!\d))", lambda m: _cased(m[0], short), text, flags=re.I)
            if hits != text:
                found.append(_years(hits, year, later - year, {year}))
    else:
        near = {year - 1, year, year + 1}
        found += [_short(_years(text, year, by, near), year, by, near), _years(text, year, by, near), _short(_years(text, year, by, {year - 1, year}), year, by, {year - 1, year}), _years(text, year, by, {year - 1, year}),
                  _short(text, year, by, near)]
    return [t for t in dict.fromkeys(found) if t != text]


def _dated(year, quarter):
    m, yy = quarter * 3 - 2, f"{year % 100:02}"
    name = MONTHS[m - 1]
    ways = (f"{year}-Q{quarter}", f"{year}Q{quarter}", f"Q{quarter}-{year}", f"Q{quarter} {year}", f"{yy}q{quarter}", f"Q{quarter}{yy}", f"{name} {year}", f"{name}{year}", f"{name[:3]} {year}", f"{name[:3]}{yy}", f"{name[:3]} {yy}",
            f"{m}-1-{yy}", f"{m}-1-{year}", f"{m:02}-01-{year}", f"{m:02}{yy}", f"{m}/1/{year}")
    return [(w, w) for w in ways]


def _cased(was, now):
    return now.lower() if was == was.lower() else now.upper() if was == was.upper() and re.search("[A-Z]{2}", was) else now


def _years(text, year, by, near):
    """2025 becomes 2026, and 2024-25 becomes 2025-26. Years further back are part of the story and stay."""
    both = lambda m: f"{int(m[1]) + by}{m[2]}{(int(m[3]) + by) % 100:02}" if int(m[1]) in near and (int(m[1]) + 1) % 100 == int(m[3]) else m[0]
    text = re.sub(r"(?:(?<!\d)|(?<=%20))(20\d\d)([-–_/]|%20|-%20)(\d\d)(?!\d)", lambda m: both(m).replace("20", "\x0020", 1) if both(m) != m[0] else m[0], text)
    text = re.sub(r"(?:(?<![\d\x00])|(?<=%20))(20\d\d)(?!\d)", lambda m: str(int(m[1]) + by) if int(m[1]) in near else m[0], text)
    return text.replace("\x00", "")


def _short(text, year, by, near):
    """acgr26 becomes acgr27, SY25-26 becomes SY26-27, and 2627 becomes 2728."""
    small = {y % 100 for y in near}
    text = re.sub(r"(?<!\d)(\d\d)(\d\d)(?!\d)", lambda m: f"{(int(m[1]) + by) % 100:02}{(int(m[2]) + by) % 100:02}" if (int(m[1]) + 1) % 100 == int(m[2]) and int(m[1]) in small and int(m[2]) in small else m[0], text)
    return re.sub(r"(?:(?<=[A-Za-z_])|(?<=[A-Za-z _]\d\d-))(\d\d)(?![\d%])", lambda m: f"{(int(m[1]) + by) % 100:02}" if int(m[1]) in small else m[0], text)


# The next file

SAME_PLACE = "a new version at the same address"


@dataclass
class New:
    """A file that is newer than the one we have. `how` says how it was found."""
    url: str
    path: Path
    sha256: str
    how: str


def replays(proof) -> list[dict]:
    return online._replays(proof)


def hosts(proof) -> set[str]:
    """The websites its documents are on. A next file on another one isn't taken, and isn't even opened."""
    return {check._host(d["url"]) for d in proof.get("documents") or [] if d.get("url")}


def newest(proof) -> dict[str, str]:
    """The last period that each document of the proof gives, for the documents that the newest figures come from."""
    by_doc = defaultdict(list)
    for block in replays(proof):
        if block.get("period") and parts(str(block["period"])):
            by_doc[block["doc"]].append(str(block["period"]))
    if not by_doc:
        return {}
    last = {doc: max(periods, key=lambda p: parts(p)[1:]) for doc, periods in by_doc.items()}
    top = max(parts(p)[1:] for p in last.values())
    return {doc: p for doc, p in last.items() if parts(p)[1:] == top or parts(p)[1] == top[0] and parts(p)[0] != "quarter"}


def rolling(proof) -> list[str]:
    """The documents whose rows say their own year. The next year appears in them by itself."""
    return list(dict.fromkeys(b["doc"] for b in replays(proof) if b.get("period_column")))


def links(page: str, into: Path) -> list[tuple[str, str]]:
    """Every address on a page with the words of its link. Empty when the page can't be read."""
    try:
        got = download.read(page, into, limit=20_000_000, seconds=40)
        if documents.kind(got.path) != "html":
            return []
        text = got.path.read_bytes()[:6_000_000].decode("utf-8", "replace")
    except (download.DownloadError, documents.CannotRead, OSError):
        return []
    found = []
    for piece in text.split("<a ")[1:20_000]:
        head, _, rest = piece[:6000].partition(">")
        href = re.search(r"""href\s*=\s*["']?([^"'\s>]{1,2000})""", head, re.I)
        if href:
            words = " ".join(unescape(re.sub(r"<[^>]{0,2000}>", " ", rest.partition("</a>")[0])).split())[:300]
            found.append((urldefrag(urljoin(got.url, unescape(href[1])))[0], words))
    return found


def _plain(text):
    return re.sub(r"[^a-z0-9]+", " ", unquote(text).lower()).strip()


def _words(text):
    """The words of a link without the size of its file, which differs each year: "2025 (101.26 KB) .xlsx"."""
    return _plain(re.sub(r"\(?\s*(?:xlsx?|csv|zip|txt)?,?\s*[\d.,]+\s*[KMG]B\s*\)?(?:\s*\.\w{3,4})?", " ", text, flags=re.I))


def _name(url):
    """A file's name in an address, or all of it when the name says nothing, as in /media/12669/download?inline."""
    last = urlsplit(url).path.rsplit("/", 1)[-1]
    return last if re.search(r"[A-Za-z]{2}.*\.\w{2,5}$|\d{4}", last) else url


def on_page(doc: dict, period: str, listed: list[tuple[str, str]], have: set[str], by: int = 1) -> list[tuple[str, str]]:
    """Links that look like the next one of this file, the likeliest first."""
    ours, found = _name(doc["url"]), []
    at, said = next(((n, _words(words)) for n, (url, words) in enumerate(listed) if url == doc["url"] or _name(url) == ours), (0, ""))
    want_names = [_plain(t) for t in moved(ours, period, by)]
    want_words = [_plain(t) for t in moved(said, period, by)]
    kind, year, quarter = parts(step(period, by))
    marks = {str(year), f"{year % 100:02}"} if kind != "quarter" else {_plain(w) for w, _ in _dated(year, quarter)}
    for n, (url, words) in enumerate(listed):
        if url in have or download.address_problem(url):
            continue
        name = _plain(_name(url))
        near = max((difflib.SequenceMatcher(None, name, w).ratio() for w in want_names), default=0) if want_names else 0
        letters = lambda text: set(re.findall(r"[a-z]{3,}", text))
        if name in want_names:
            found.append((4, url, "a link with the same name and the next year"))
        elif words and _words(words) in want_words:              # Several lists on one page can say just "2026". Ours is the one beside the last year's link.
            found.append((3 - abs(n - at) / 1e4, url, "a link with the same words and the next year"))
        elif said and _words(words) == said and any(re.search(rf"(?<![a-z0-9]){re.escape(m)}(?![0-9])", name) for m in marks):
            found.append((2 - abs(n - at) / 1e4, url, "a link with the same words, and the next period in its name"))
        elif near > 0.86 and letters(name) <= letters(_plain(ours)) and any(m in name for m in marks) and re.search(r"\.(?:xlsx|csv|txt|zip|xls)\b|download", url, re.I):
            found.append((near, url, "a link with nearly the same name"))
    return [(url, how) for _, url, how in sorted(found, key=lambda f: -f[0])]


def find(folder: Path, proof: dict, meta: dict, into: Path, by: int = 1, get=None) -> dict[str, New]:
    """For each document of the newest period, the one that comes after it. Raises Stopped("nothing") when there is none yet."""
    get = get or _get
    docs = {d["id"]: d for d in proof.get("documents") or []}
    have, marks = {d["url"] for d in docs.values()}, {d.get("sha256") for d in docs.values()}
    found, listed, known = {}, None, hosts(proof)
    ours = lambda page: [(url, words) for url, words in page if not download.address_problem(url) and check._host(url) in known]
    for id, period in newest(proof).items():
        doc = docs[id]
        listed = ours(links(meta["url"], into)) if listed is None else listed
        # The page first, because a guess can be right and still be an older version of the file.
        for url, how in [*on_page(doc, period, listed, have, by)[:3], *((url, "the same address with the next year in it") for url in moved(doc["url"], period, by)[:GUESSES])]:
            new = get(url, into, how) if url not in have and not download.address_problem(url) else None
            if new and new.sha256 not in marks and _alike(new):
                found[id] = new
                break
        if id not in found and by == 1 and doc.get("sha256"):
            new = get(doc["url"], into, SAME_PLACE)
            if new and new.sha256 != doc["sha256"] and _alike(new):
                found[id] = new
    for id in rolling(proof):
        if id not in found:
            listed = ours(links(meta["url"], into)) if listed is None else listed
            again = [u for u, _ in listed if u != docs[id]["url"] and _name(u) == _name(docs[id]["url"]) and not download.address_problem(u)][:2]
            urls = [longer(docs[id]["url"]), *again, docs[id]["url"]]
            new = next((n for u in dict.fromkeys(urls) if (n := get(u, into, "the address that always has the newest"))), None)
            if new and new.sha256 != docs[id].get("sha256"):
                found[id] = new
    if not found:
        raise Stopped("nothing", "No newer file at the address, on the publisher's page, or in place of the old one.")
    return found


def longer(url: str) -> str:
    """An address that asks for some years, such as in (2024,2025) or between 2013 and 2026, asks for one more."""
    plus = lambda m: f"{m[1]}{m[2]},{int(m[2]) + 1})"
    return re.sub(r"(in(?:%20|\+)?\((?:20\d\d,)*)(20\d\d)\)", plus, re.sub(r"(between%2020\d\d%20and%20)(20\d\d)(?!\d)", lambda m: m[1] + str(int(m[2]) + 1), url))


def says_when(block: dict) -> bool:
    """Does a name in it say which period its numbers are for?"""
    period = str(block.get("period", ""))
    said = [str(x) for x in (*block["columns"].values(), *(block.get("where") or {}).values(), block.get("sheet") or "", block.get("file") or "", *list(block.get("places") or {})[:3])]
    return bool(parts(period)) and any(_dated_value(x, period) or moved(x, period) for x in said)


def undated(proof: dict, new: dict[str, New]) -> list[str]:
    """A file at the old address can be the next one, or this one with a mistake put right. When nothing in it says which, somebody has to look."""
    return [f"The publisher put a new file at the old address, and nothing in it says which period it is for: {file.url}. It may be the old one with something put right."
            for id, file in new.items() if file.how == SAME_PLACE and not any(says_when(b) for b in replays(proof) if b.get("doc") == id)]


def _get(url, into, how):
    try:
        got = download.read(url, into, limit=BIGGEST)
    except download.DownloadError:
        return None
    return New(url, got.path, got.sha256, how)


def _alike(new):
    """The same kind of file. A page that says "not found" with a friendly face isn't."""
    try:
        kind = documents.kind(new.path)
    except (documents.CannotRead, OSError):
        return False
    return kind in ("xlsx", "zip", "text", "json") and new.path.stat().st_size > 500


# proof.json, one period further

def advance(proof: dict, new: dict[str, New], into: Path, by: int = 1) -> tuple[dict, str, dict[str, str], list[str]]:
    """The proof with the new files in it: (proof, the new period, the new name of each document, what was looked up). Old documents and blocks stay as they are."""
    proof, notes, renamed = copy.deepcopy(proof), [], {}
    docs, blocks, period = proof["documents"], replays(proof), ""
    last = newest(proof)
    for id, file in new.items():
        doc = next(d for d in docs if d["id"] == id)
        if id not in last:
            doc["url"] = file.url
            if doc.get("sha256"):
                doc["sha256"] = file.sha256
            continue
        now = step(last[id], by)
        period = now if not period or parts(now)[1:] > parts(period)[1:] else period
        if by > 0 and _grows([b for b in blocks if b.get("doc") == id]):              # One file with all the years. The new one takes its place, and its older years have to be the same.
            for block in _latest([b for b in blocks if b.get("doc") == id], by):
                blocks.append({**_block(block, file, str(block["period"]), by, into, notes), "period": step(str(block["period"]), by)})
            for block in [b for b in blocks if b.get("doc") == id and b.get("sheet") and str(b["period"]) != now]:
                block["sheet"] = next((s for s in documents.sheets(file.path) if s in (block["sheet"], *moved(block["sheet"], last[id], by))), block["sheet"])
            doc.update(url=file.url, sha256=file.sha256)
            renamed[id] = id
            continue
        fresh = next((t for t in moved(id, last[id], by) if t not in {d["id"] for d in docs}), f"{id}-{now.lower()}")
        for block in _latest([b for b in blocks if b.get("doc") == id and parts(str(b.get("period", "")))], by):
            blocks.append({**_block(block, file, str(block["period"]), by, into, notes), "doc": fresh, "period": step(str(block["period"]), by)})
        renamed[id] = fresh
        docs.insert(0, {**{k: v for k, v in doc.items() if k not in ("url", "sha256", "changes", "official_url")}, "id": fresh, "url": file.url, "sha256": file.sha256})
    proof["replay"] = blocks
    return proof, period, renamed, list(dict.fromkeys(notes))


def _grows(blocks) -> bool:
    """Has this file every year in it, each under its own name? New Jersey's has three years side by side in columns without one, so there the next file says something else."""
    return len({str(b.get("period")) for b in blocks}) > 1 and all(says_when(b) for b in blocks)


def _latest(blocks, by):
    """For each measure the blocks of its own last period. Going back, of its first."""
    kinds = lambda b: {(t.partition("/")[0], parts(str(b["period"]))[0]) for t in b["columns"]}
    best = {}
    for block in blocks:
        at = parts(str(block["period"]))[1:]
        for kind in kinds(block):
            best[kind] = at if kind not in best else max(best[kind], at) if by > 0 else min(best[kind], at)
    return [b for b in blocks if any(best[kind] == parts(str(b["period"]))[1:] for kind in kinds(b))]


def _block(block, file, period, by, into, notes) -> dict:
    """The same block for the next period. Only names with a year in them may change, and only to a name that the new file has."""
    by_hand = block.keys() - KEYS
    if by_hand:
        raise Stopped("script", f"Its author settled some places by hand for each year, under \"{min(by_hand)}\" in proof.json.")
    path, made = file.path, copy.deepcopy(block)
    if made.get("file") or documents.kind(path) == "zip":
        with zipfile.ZipFile(path) as archive:
            names = [n for n in archive.namelist() if not n.endswith("/")]
        if made.get("file"):
            made["file"] = _pick(names, made["file"], period, by, "file inside the ZIP", notes)
        path, _ = online._inside(path, made, into)
    if documents.kind(path) == "xlsx" and made.get("sheet"):
        made["sheet"] = _pick(list(documents.sheets(path)), made["sheet"], period, by, "sheet", notes)
    for key, value in (made.get("where") or {}).items():
        made["where"][key] = next(iter(moved(str(value), period, by)), value) if _dated_value(str(value), period) else value
    # The state's own row can be named by its year: {"2025": "ok"}.
    if isinstance(made.get("places"), dict):
        made["places"] = {next(iter(moved(k, period, by)), k) if re.fullmatch(r"20\d\d(?:[-/]\d\d(?:\d\d)?)?", k) and _dated_value(k, period) else k: v for k, v in made["places"].items()}
    if made.get("fixed"):
        return made
    wanted = [*str(made["id_column"]).split(" + "), *(made.get("where") or {}), *([made["category_column"]] if made.get("category_column") else []), *made["columns"].values()]
    row, names = _header(path, made, wanted, period, by)
    if row != int(made.get("header_row") or 1):
        notes.append(f"The column names stand in row {row} now, and were in row {made.get('header_row') or 1}.")
        made["header_row"] = row
    pick = lambda column: _pick(names, column, period, by, "column", notes)
    if made["id_column"] not in names:
        made["id_column"] = " + ".join(pick(c) for c in str(made["id_column"]).split(" + "))
    made["columns"] = {target: pick(column) for target, column in made["columns"].items()}
    if made.get("where"):
        made["where"] = {pick(key): value for key, value in made["where"].items()}
    if made.get("category_column"):
        made["category_column"] = pick(made["category_column"])
    return made


def _dated_value(value, period):
    kind, year, _ = parts(period)
    return bool(re.search(rf"(?<!\d)(?:{year}|{year - 1}|{year + 1})(?!\d)", value))


def _squeeze(text):
    return " ".join(str(text).split())


def _pick(names, old, period, by, what, notes) -> str:
    """This name in the new file. A name with the year in it has to move with the year. Otherwise it is the same, or the only one that differs in nothing but digits and spaces."""
    dated = moved(old, period, by)
    for way in dated:
        for name in names:
            if _squeeze(name).lower() == _squeeze(way).lower():
                return name
    here = [n for n in names if _squeeze(n).lower() == _squeeze(old).lower()]
    if here and not dated:
        return here[0]
    blank = lambda t: re.sub(r"[\W_]+", "", re.sub(r"\d+", "#", str(t).lower()))
    alike = [n for n in names if n and blank(n) == blank(old) and n != old and n not in here]
    if len(alike) == 1 and not (dated and here and not re.search(r"\d", alike[0])):
        notes.append(f"The {what} \"{_squeeze(old)}\" is called \"{_squeeze(alike[0])}\" now.")
        return alike[0]
    if what == "sheet" and len(names) == 1:              # If it is another table, its columns say so.
        notes.append(f"The only sheet is called \"{_squeeze(names[0])}\" now, and it was \"{_squeeze(old)}\".")
        return names[0]
    if what == "sheet" and here:              # Its name still says last year. If its numbers do as well, compare() sees that nothing moved.
        return here[0]
    raise Stopped("shape", f"The new file has no {what} for \"{_squeeze(old)[:80]}\". It has: {', '.join(_squeeze(n)[:40] for n in names if n)[:400]}")


def _header(path, block, wanted, period, by) -> tuple[int, list[str]]:
    """The row with the columns' names, and all names in it. The old row first."""
    ways = {c: {_squeeze(t).lower() for t in [c, *moved(c, period, by)]} for c in wanted}
    best = 0, 1, []
    tries = [int(block.get("header_row") or 1), *(n for n in range(1, HEADER) if n != int(block.get("header_row") or 1))]
    rows = _first_rows(path, block)
    for n in tries:
        names = rows.get(n) or []
        plain = {_squeeze(v).lower() for v in names}
        hits = sum(bool(w & plain) for w in ways.values())
        if hits == len(ways):
            return n, names
        if hits > best[0]:
            best = hits, n, names
    if not best[2]:
        raise Stopped("shape", f"None of our columns is in the first {HEADER} rows of the new file.")
    return best[1], best[2]


def _first_rows(path, block) -> dict[int, list[str]]:
    kind, found = documents.kind(path), {}
    if kind == "xlsx":
        for number, cells in documents._sheet(path, block.get("sheet") or ""):
            if number > HEADER:
                break
            found[number] = [_squeeze(v) for v in cells.values()] + list(cells)
        return found
    if kind == "json":
        return {int(block.get("header_row") or 1): list(next(documents.table(path, block), {}))}
    for n in range(1, HEADER):
        try:
            found[n] = list(next(documents.table(path, {**block, "header_row": n}), {}))
        except (documents.CannotRead, StopIteration):
            break
    return found


# The totals and single figures that the publisher prints

def cells(proof: dict, old: dict[str, Path], new: dict[str, New], renamed: dict[str, str], last: dict[str, str], by: int) -> list[str]:
    """Add the printed totals and single figures of the new file to the proof, found by the words beside them. Returns the totals that can't be found."""
    lost = []
    for key in ("totals", "checks"):
        for item in [t for t in proof.get(key) or [] if t.get("doc") in renamed and (t.get("cell") or t.get("row") and t.get("column"))]:
            said = item.get("period") or (item.get("adds_up") or {}).get("period")
            if item["doc"] not in old or said and parts(str(said)) and str(said) != last[item["doc"]]:
                continue
            made = (_cell if item.get("cell") else _beside)(item, old[item["doc"]], new[item["doc"]].path, renamed, last[item["doc"]], by)
            if made:
                proof[key].append(made)
            elif key == "totals":
                lost.append(item.get("says") or item.get("near") or item["cell"])
    return lost


def _beside(item, before, after, renamed, period, by):
    """A number that the proof finds by its row and its column: the same row in the new file."""
    ways = lambda said: [*moved(said, period, by), *([] if _dated_value(said, period) else [said])]              # A row that names last year is last year's row, also in the new file.
    for row in ways(str(item["row"])):
        for column in ways(str(item["column"])):
            try:
                value, _ = documents.row_value(after, {**item, "row": row, "column": column})
            except (documents.NotThere, documents.CannotRead, ValueError, KeyError):
                continue
            return _forward(item, {"row": row, "column": column}, value, renamed, by) if re.search(r"\d", value) else None
    return None


def _forward(item, where, value, renamed, by):
    """The item for the next period, with the number written the way the last one was."""
    made = {**item, **where, "doc": renamed[item["doc"]], "as_printed": _number(value)}
    # One quarter a state writes 0.08891, and the next one 8.8910%.
    if ("%" in made["as_printed"]) != ("%" in str(item["as_printed"])):
        made["times"] = 1 if "%" in made["as_printed"] else 100
    elif "%" not in made["as_printed"] and (m := re.fullmatch(r"-?\d+\.(\d+)", made["as_printed"])) and (was := re.fullmatch(r"-?[\d,]+(?:\.(\d+))?", str(item["as_printed"]))):
        places = max(len(was[1] or ""), 2 if was[1] else 0)
        if len(m[1]) > places and was[1]:
            made["as_printed"] = str(round(Decimal(made["as_printed"]), places))
    if "period" in made:
        made["period"] = step(made["period"], by) if parts(made["period"]) else made["period"]
    if isinstance(made.get("adds_up"), dict) and parts(str(made["adds_up"].get("period", ""))):
        made["adds_up"] = {**made["adds_up"], "period": step(made["adds_up"]["period"], by)}
    return made


def _cell(item, before, after, renamed, period, by):
    """The same cell in the new sheet: the row with the same words, and the column with the same heading."""
    letters, row = re.fullmatch(r"\$?([A-Z]+)\$?(\d+)", item["cell"]).groups()
    try:
        was = dict(documents._rows(before, item.get("sheet") or ""))
        sheet = _pick(list(documents.sheets(after)), item.get("sheet") or next(iter(documents.sheets(before))), period, by, "sheet", [])
        now = dict(documents._rows(after, sheet))
    except (documents.CannotRead, documents.NotThere, Stopped, StopIteration):
        return None
    here = was.get(int(row), {})
    label = next(((c, _squeeze(v)) for c, v in here.items() if re.search(r"[A-Za-z]{3}", v)), None) or next(((c, _squeeze(v)) for c, v in here.items() if _dated_value(v, period)), None)
    if not label:
        return None
    said = {t.lower() for t in moved(label[1], period, by)} or {label[1].lower()}
    rows = [n for n, held in now.items() if _squeeze(held.get(label[0], "")).lower() in said]
    if len(rows) > 1:              # Pennsylvania writes "Statewide Total" beside the names, too.
        rows = [n for n in rows if not re.search(r"[A-Za-z]{3}", now[n].get(letters, ""))]
    heads = lambda table, column, end: [_squeeze(table[n][column]).lower() for n in sorted(table) if n < min(end, HEADER) and re.search(r"[A-Za-z]{3}", table[n].get(column, ""))][-2:]
    mine = heads(was, letters, int(row))
    if len(rows) != 1 or not mine:
        return None
    ways = [{_squeeze(t).lower() for t in [h, *moved(h, period, by)]} for h in mine]
    same = [c for c in now.get(rows[0], {}) if (theirs := heads(now, c, rows[0])) and len(theirs) == len(ways) and all(t in w for t, w in zip(theirs, ways))]
    same = [letters] if len(same) > 1 and letters in same else same              # "Cohort" stands above one column for each group of students.
    if len(same) != 1 or not re.search(r"\d", now[rows[0]][same[0]]):
        return None
    return _forward(item, {"sheet": sheet, "cell": f"{same[0]}{rows[0]}"}, now[rows[0]][same[0]], renamed, by)


def _number(text):
    """A spreadsheet keeps 10.25 as 10.250000000000002."""
    return format(Decimal(format(float(text), ".12g")), "f") if re.fullmatch(r"-?\d+\.\d{9,}(?:E-?\d+)?|-?\d(?:\.\d+)?E[+-]?\d+", text) else text


# The years side by side

ALLOWED = {"usd": (4, 1_000_000, 0.35), "percent": (30, 0, 6), "": (4, 200, 0.25)}          # One place: how many times (or points) it may move, below which size nobody looks. Then the middle place.


@dataclass
class Compared:
    lines: list[str] = field(default_factory=list)      # For the agent and for the pull request.
    trips: list[str] = field(default_factory=list)      # Each is reason enough that it doesn't go in by itself.
    far: tuple = (0, 0)                                 # How many places moved further than usual in the last measure, and how many of them ten times.
    stale: list[str] = field(default_factory=list)      # Those of the trips that are about our own words: sentences that nobody has shown to be true of the new numbers.


def unsettled(gone, fresh, lost, many) -> list[str]:
    """What only shows with both files open: names that are gone, new names that nobody has matched, and printed totals that moved out of sight. It is written into
    proof.json, so our check and the agent that is asked can see it too. `many` is how many places the record has."""
    some = lambda names: f"{', '.join(list(names)[:5])}" + ", …" * (len(names) > 5)
    said = []
    if len(gone) > max(2, many * 0.02):
        said.append(f"{len(gone):,} names of last time aren't in the new file: {some(gone)}.")
    if len(fresh) > max(5, many * 0.03):
        said.append(f"{len(fresh):,} names in the new file weren't there last time, and nobody has matched them to a place: {some(fresh)}.")
    if lost:
        said.append(f"The new file has no line for the printed total \"{lost[0][:80]}\"" + f" and {len(lost) - 1} more" * (len(lost) > 1) + ".")
    return said


def compare(before: list[dict], after: list[dict], measures: dict, period: str, usual: dict | None = None) -> Compared:
    """`before` and `after` are rows of figures.csv."""
    told, was, now = Compared(), defaultdict(dict), defaultdict(dict)
    for rows, held in ((before, was), (after, now)):
        for r in rows:
            held[r["measure"], r["period"]][r["place"], r["category"]] = Decimal(r["value"])
    changed = [(m, p, k) for (m, p), held in was.items() for k, v in held.items() if now.get((m, p), {}).get(k) != v]
    if changed:
        m, p, k = changed[0]
        told.trips.append(f"{len(changed):,} published numbers would change, such as {_who((k[0], m, k[1]))} in {p}: {was[m, p][k]} to {now.get((m, p), {}).get(k, 'nothing')}.")
    slipped = [(m, p, k) for (m, p), held in now.items() if (m, p) in was for k in held if k not in was[m, p]]
    if slipped:
        m, p, k = min(slipped)
        told.trips.append(f"{len(slipped):,} numbers would be added to years that are published already, such as {_who((k[0], m, k[1]))} in {p}: {now[m, p][k]}.")
    order = lambda p: parts(p)[1:] if parts(p) else (0, 0)
    news = sorted((x for x in now if x not in was), key=lambda x: (order(x[1]), x[0]))
    if not news:
        told.trips.append(f"The script made nothing for {period}.")
        return told
    for measure, p in news:
        old = max((q for m, q in was if m == measure and _same_kind(p, q)), key=order, default=None)
        if old is None:
            told.trips.append(f"{_label(measures.get(measure, {}), measure)}, {p}: there is no year before it to compare with.")
        else:
            _measure(told, measure, measures.get(measure, {}), p, old, was[measure, old], now[measure, p], (usual or {}).get(measure, (0, 0)))
    return told


def _same_kind(p, q):
    return not parts(p) or not parts(q) or parts(p)[0] == parts(q)[0]


def _who(key):
    place = registry.place(key[0])
    return f"{place.name if place else key[0]}, {key[1]}" + f", {key[2]}" * bool(key[2])


def _label(about, measure):
    return str(about.get("label", measure)).split(",")[0]


def _measure(told, measure, about, period, old, there, here, usual):
    """One measure: how many places, what they did in the middle, and who moved the most."""
    unit, label = about.get("unit", ""), _label(about, measure)
    points = unit in records.CANNOT_ADD and unit != "usd" and about.get("record") != "taxes"
    most, floor, middle = ALLOWED["percent" if points else unit if unit in ALLOWED else ""]
    most = 1.7 if about.get("record") == "taxes" and unit in records.CANNOT_ADD else most
    whole = lambda held: {place for place, category in held if not category} or {place for place, _ in held}
    both = [(k, there[k], v) for k, v in here.items() if k in there]
    told.lines.append(f"{label}: {len(whole(there)):,} places in {old}, {len(whole(here)):,} in {period}.")
    if len(whole(here)) < 0.95 * len(whole(there)) and len(whole(there)) - len(whole(here)) > 2:
        told.trips.append(f"{label}: {len(whole(there)) - len(whole(here)):,} fewer places than in {old}.")
    lost = there.keys() - here.keys()
    if len(lost) > max(2, 0.03 * len(there)):
        told.trips.append(f"{label}: {len(lost):,} of {len(there):,} lines of {old} have no number in {period}, such as {_who((min(lost)[0], measure, min(lost)[1]))}.")
    if len(here.keys() - there.keys()) > max(5, 0.1 * len(there)):
        told.trips.append(f"{label}: {len(here.keys() - there.keys()):,} lines of {period} weren't there in {old}, such as {_who((min(here.keys() - there.keys())[0], measure, min(here.keys() - there.keys())[1]))}.")
    if not both:
        return
    if len(both) > 5 and all(a == b for _, a, b in both):
        told.trips.append(f"{label}: every number is the same as in {old}.")
    # Illinois writes 0 where the rate depends on the street. A column that never had a 0 doesn't get its first one for a good reason.
    empty = [(k, a) for k, a, b in both if a and not b]
    if empty and all(there.values()):
        told.trips.append(f"{label}: {_who((empty[0][0][0], measure, empty[0][0][1]))}, went from {empty[0][1]} to 0, and no place had a 0 in {old}" + f". {len(empty) - 1:,} more did the same" * (len(empty) > 1) + ".")
    moves = sorted((float(b - a) if points else float(b / a) if a else 1.0) for k, a, b in both if points or a)
    mid = moves[len(moves) // 2] if moves else (0 if points else 1)
    told.lines.append(f"  In the middle it {'moved' if points else 'changed'} by {mid:+.1f} points." if points else f"  In the middle it is {(mid - 1) * 100:+.1f}%.")
    if abs(mid if points else mid - 1) > middle and len(both) > 5:
        told.trips.append(f"{label}: the middle place moved more than it ever should in one year.")
    size = lambda a, b: abs(float(b - a)) if points else max(float(b / a), float(a / b)) if a and b and a * b > 0 else 0
    far = sorted(((size(a, b), k, a, b) for k, a, b in both if size(a, b) >= most and (points or max(abs(a), abs(b)) >= floor)), key=lambda f: -f[0])
    if far:
        _, k, a, b = far[0]
        told.lines.append(f"  {len(far):,} moved further than usual. The most: {_who((k[0], measure, k[1]))}, {a} to {b}.")
        # One place whose number is ten times what it was is enough, unless some always do: a small town sells its first bonds. Most often it is a unit that changed.
        absurd = [f for f in far if not points and f[0] >= 10 and (max(abs(f[2]), abs(f[3])) >= 10 * floor)]
        told.far = len(far), len(absurd)
        if len(absurd) > usual[1]:
            told.trips.append(f"{label}: {_who((absurd[0][1][0], measure, absurd[0][1][1]))}, went from {absurd[0][2]} to {absurd[0][3]}" + f", and {len(absurd) - 1:,} more moved ten times or further" * (len(absurd) > 1) + ".")
        if len(far) > max(2, 2 * usual[0] if usual[0] else 0.02 * len(both), 0.005 * len(both)):
            told.trips.append(f"{label}: {len(far):,} places moved further than usual.")


def jumps(rows, measures) -> dict[str, tuple[int, int]]:
    """How many places moved further than usual, and ten times, between the years we already have: the most in any one year. A file that always has forty isn't broken when it has forty."""
    periods, most = sorted({r["period"] for r in rows if parts(r["period"])}, key=lambda p: parts(p)[1:]), {}
    held = defaultdict(dict)
    for r in rows:
        held[r["measure"], r["period"]][r["place"], r["category"]] = Decimal(r["value"])
    for measure in measures:
        have = [p for p in periods if (measure, p) in held]
        for a, b in zip(have, have[1:]):
            if _same_kind(a, b):
                quiet = Compared()
                _measure(quiet, measure, measures[measure], b, a, held[measure, a], held[measure, b], (0, 0))
                most[measure] = tuple(map(max, most.get(measure, (0, 0)), quiet.far))
    return most


@dataclass
class Record:
    """What a record says, before a renewal or after it."""
    rows: list[dict]              # of figures.csv
    meta: dict                    # source.json
    proof: dict
    notes: list[dict]


def record(s: source.Source) -> Record:
    return Record([dict(r) for r in s.figures], s.meta, s.proof, s.notes)


def told(old: Record, new: Record) -> Compared:
    """The same comparison for whoever didn't make the renewal: our check, and the agent that is asked about it. It opens no file.
    Without a trip, nothing but numbers, periods and dates changed, and every sentence with a number or an order in it still holds."""
    measures = new.meta.get("measures") or {}
    periods = {r["period"] for r in new.rows} - {r["period"] for r in old.rows}
    top = max(periods, key=lambda p: parts(p)[1:] if parts(p) else (0, 0), default="the new file")
    found = compare(old.rows, new.rows, measures, top, jumps(old.rows, measures))
    found.trips += [str(t)[:400] for t in ((new.proof.get("renewed") or {}).get("open") or [])[:4]] + reread(old.proof, new.proof)
    found.stale = still.stale(old.rows, new.rows, new.meta, new.notes) + _rewritten(old.meta, new.meta, {r["period"] for r in old.rows}, periods)
    found.trips += found.stale
    return found


SAID = {"sheet": "sheet", "file": "file", "columns": "columns", "id_column": "column with the places", "category_column": "column with the parts", "where": "lines it takes", "places": "places", "matches": "places", "times": "size of the numbers",
        "adds": "lines it adds up", "categories": "parts", "fixed": "layout", "kind": "kind of file"}
FREE = ("doc", "period", "header_row")          # The new file, its year, and the line where the names stand.


def reread(was: dict, now: dict) -> list[str]:
    """Is the new period read the way the last one was? Whatever says how to read the table may differ in its year only. Anything else may be another table."""
    def same(a, b, ways):
        """Is `b` what `a` is called in the new period?"""
        if a == b:
            return True
        if isinstance(a, dict) and isinstance(b, dict):
            left = {k: v for k, v in b.items() if k not in a or a[k] != v}
            return len(a) == len(b) and all(any(k in left and same(v, left[k], ways) for k in (key, *ways(key))) for key, v in a.items() if key not in b or b[key] != v)
        if isinstance(a, list) and isinstance(b, list):
            return len(a) == len(b) and all(same(x, y, ways) for x, y in zip(a, b))
        return isinstance(a, str) and isinstance(b, str) and _squeeze(b).lower() in {_squeeze(w).lower() for w in (a, *ways(a))}

    def odd(a, b, again):
        ways = lambda text: moved(str(text), str(a["period"])) if parts(str(a.get("period", ""))) else []
        none = lambda text: []
        stands = {c for t, c in (b.get("columns") or {}).items() if (a.get("columns") or {}).get(t) == c and ways(c)} if not again else ()          # "Levy 2026" for 2027 is last year's.
        return [k for k in sorted({*a, *b} - set(FREE)) if not same(a.get(k), b.get(k), none if again and k not in ("sheet", "file") else ways) or k == "columns" and stands]

    old, found = replays(was), []
    for block in replays(now):
        period = str(block.get("period", ""))
        kept = [b for b in old if str(b.get("period", "")) == period]
        last = kept or [b for b in old if parts(str(b.get("period", ""))) and parts(period) and step(str(b["period"])) == period]
        if not last:
            found.append(f"A table for {period or 'every year'} is read, and none was read this way before.")
        elif differs := min((odd(b, block, bool(kept)) for b in last), key=len):
            found += [f"The {SAID.get(k, k)} of the table for {period or 'every year'} {'are' if SAID.get(k, k).endswith('s') and k != 'times' else 'is'} not what the last one had: {_squeeze(json.dumps(block.get(k), ensure_ascii=False))[:120]}." for k in differs]
    gone = {str(b.get("period", "")) for b in old} - {str(b.get("period", "")) for b in replays(now)}
    found += [f"No table is read for {min(gone) or 'every year'} any more."] if gone else []
    return list(dict.fromkeys(found))


def _rewritten(was, now, old, fresh) -> list[str]:
    """In our words only the years may be new. Everything else was written by somebody, and nobody has read it."""
    others = [k for k in sorted({*was, *now} - set(MOVES)) if was.get(k) != now.get(k)]
    if was.get("covers") != now.get("covers") and now.get("covers") not in {words(was, a, b, date.min)["covers"] for a in old for b in fresh}:
        others.append("covers")
    return [f"The words of \"{k}\" changed, and more than their year." for k in others]


def names(path: Path, block: dict, into: Path) -> set[str]:
    """Every name or number the file has in the column that says which place a row is about."""
    path, _ = online._inside(path, block, into)
    where = block.get("where") or {}
    return {said for row in documents.table(path, block) if all(str(row.get(k, "")).strip() == str(v) for k, v in where.items()) and (said := online.joined(row, block["id_column"])).strip("|")}


# The words

def words(meta: dict, old: str, new: str, today: date) -> dict:
    """source.json for the new period. A range that ends with the last period now ends with this one. Every other sentence names its year, so it stays true."""
    meta = copy.deepcopy(meta)
    plain = lambda p: str(parts(p)[1]) if parts(p) else p
    ends = [(old, new), (plain(old), plain(new))]
    said = meta.get("covers", "")
    for one, two in ends:
        said, hits = re.subn(rf"((?:19|20)\d\d(?:-\d\d)?(?: to |–|-to-| through )){re.escape(one)}(?![\d-])", rf"\g<1>{two}", said)
        if hits:
            break
    else:
        longer = f"{said} {plain(new)} was added later."
        said = longer if len(longer) <= 300 else said
    meta["covers"], meta["retrieved"] = " ".join(said.split()), today.isoformat()
    if meta.get("next"):
        year, month, day = map(int, meta["next"].split("-"))
        ahead = month + (3 if parts(new) and parts(new)[0] == "quarter" else 12)
        meta["next"] = date(year + (ahead - 1) // 12, (ahead - 1) % 12 + 1, min(day, 28)).isoformat()
    return meta


def mark(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()
