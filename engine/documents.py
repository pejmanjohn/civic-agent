"""Read official files that came from strangers' addresses. Nothing in them is ever run."""
from __future__ import annotations

import csv
import html
import io
import json
import os
import re
import shutil
import subprocess
import zipfile
import zlib
from collections import Counter
from functools import lru_cache
from itertools import islice
from pathlib import Path
from typing import Iterator
from xml.etree import ElementTree

BIGGEST_INSIDE = 1_500_000_000
BIGGEST_TEXT = 60_000_000
MOST_ROWS = 5_000_000
MOST_COLUMNS = 1000
BIGGEST_KEPT = 200_000_000              # Letters. A larger sheet is read again each time, or it would fill the memory.
MOST_KEPT = 2 * BIGGEST_KEPT            # All sheets together. A record with a workbook for each year goes through all of them several times.


class CannotRead(Exception):
    """This kind of file can't be read here."""


class NotThere(Exception):
    """The file was read, and the place named in the proof isn't in it."""


def kind(path: Path) -> str:
    """What sort of file it is. A workbook with nine thousand proofs is asked for nine thousand times, so the answer is kept as long as the file stays as it is."""
    seen = os.stat(path)
    return _kind(str(path), seen.st_mtime_ns, seen.st_size, seen.st_ino)


@lru_cache(maxsize=512)
def _kind(path, *_) -> str:
    with open(path, "rb") as stream:
        start = stream.read(4096)
    if start.startswith(b"%PDF") or b"%PDF-" in start[:1024]:
        return "pdf"
    if start.startswith(b"PK"):
        with _zip(path) as archive:
            names = set(archive.namelist())
        return "xlsx" if "xl/workbook.xml" in names else "docx" if "word/document.xml" in names else "zip"
    if start.startswith(b"\xd0\xcf\x11\xe0"):
        return "old office"
    text = start.lstrip(b"\xef\xbb\xbf \r\n\t")
    if text[:1] in (b"{", b"["):
        return "json"
    if re.match(rb"(?is)<(!doctype html|html|head|\?xml[^>]*\?>\s*<!doctype html)", text) or b"<html" in start.lower():
        return "html"
    if re.match(rb"<\?xml|<[A-Za-z][\w:-]*[\s/>]", text):
        return "xml"
    return "binary" if b"\x00" in start else "text"


def _zip(path):
    try:
        archive = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError):
        raise CannotRead("The file is damaged") from None
    if sum(i.file_size for i in archive.infolist()) > BIGGEST_INSIDE or len(archive.infolist()) > 20_000:
        raise CannotRead("The file unpacks into something far too large")
    return archive


def unpack(path: Path, name: str, into: Path) -> Path:
    """One file from inside a zip, by the end of its name."""
    with _zip(path) as archive:
        items = [i for i in archive.infolist() if not i.is_dir()]
        found = [i for i in items if i.filename == name] or [i for i in items if name and i.filename.endswith(name)]
        if not name and len(items) == 1:
            found = items
        if len(found) != 1:
            listed = ", ".join(i.filename for i in items[:6])
            raise NotThere(f"There {'is no file' if not found else 'are several files'} called \"{name}\" in the zip. "
                           f"Name one of these in \"file\": {listed}")
        out = into / (path.name + "-" + re.sub(r"[^A-Za-z0-9.]+", "-", found[0].filename)[-80:])
        if not out.is_file():
            try:
                with archive.open(found[0]) as raw, out.open("wb") as copy:
                    shutil.copyfileobj(raw, copy)
            except (zipfile.BadZipFile, OSError, EOFError, zlib.error, RuntimeError, NotImplementedError):
                out.unlink(missing_ok=True)
                raise CannotRead("The file is damaged") from None
        return out


# Text, page by page

# Some PDFs print ff, fi and fl as one letter. Ohio's table has "Je\ufb00erson", so a search for Jefferson found nothing, and the county was missing here.
JOINED = str.maketrans({"\ufb00": "ff", "\ufb01": "fi", "\ufb02": "fl", "\ufb03": "ffi", "\ufb04": "ffl", "\ufb05": "st", "\ufb06": "st"})


def ordinary(text: str) -> str:
    """Joined letters as ordinary ones. Only those: fractions such as 8¼ and footnote marks mean something of their own."""
    return text.translate(JOINED)


def can_read_pdf() -> bool:
    return shutil.which("pdftotext") is not None


@lru_cache(maxsize=512)
def page(path: Path, number: int) -> str:
    """One page of a PDF as text, with its columns kept apart. Pages count from the start of the file."""
    if not can_read_pdf():
        raise CannotRead("pdftotext isn't installed")
    try:
        done = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", "-f", str(number), "-l", str(number), str(path), "-"],
                              capture_output=True, timeout=60)
    except subprocess.TimeoutExpired:
        raise CannotRead("The PDF took too long to read") from None
    if done.returncode not in (0, 3):
        raise NotThere(f"The PDF has no page {number}") if b"Wrong page range" in done.stderr or b"page range" in done.stderr \
            else CannotRead("The PDF can't be read")
    return ordinary(done.stdout[:2_000_000].decode("utf-8", "replace")).replace("\f", "\n")


def unseen(path: Path, number: int, printed: str) -> bool | None:
    """Is this number in the page's text and not on the page a person sees? It can be invisible, white, or under a picture. None when the page can't be drawn."""
    try:
        shown, words = _shown_words(path, number)
        if printed not in shown:
            return True
        ink = [_ink(_drawn(path, number), box) for box in [box for box, word in words if printed in word][:5]]
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None
    return min(ink) < 40 if ink else None


def _poppler(*command) -> bytes:
    done = subprocess.run(command, capture_output=True, timeout=60)
    if done.returncode:
        raise ValueError(command[0])
    return done.stdout


@lru_cache(maxsize=256)
def _shown_words(path, number):
    """The words of a page without the ones drawn invisibly, and where each word stands, as parts of the page's width and height."""
    page = ["-f", str(number), "-l", str(number)]
    shown = _poppler("pdftohtml", "-xml", "-i", "-stdout", *page, str(path)).decode("utf-8", "replace")
    words = _poppler("pdftotext", "-bbox", *page, str(path), "-").decode("utf-8", "replace")
    wide, high = (float(n) for n in re.search(r'<page width="([\d.]+)" height="([\d.]+)"', words).groups()) if "<page " in words else (1, 1)
    boxes = re.finditer(r'<word xMin="(-?[\d.]+)" yMin="(-?[\d.]+)" xMax="(-?[\d.]+)" yMax="(-?[\d.]+)">([^<]*)</word>', words)
    return ordinary(html.unescape(re.sub(r"<[^>]+>", "", shown))), [((float(b[1]) / wide, float(b[2]) / high, float(b[3]) / wide, float(b[4]) / high), ordinary(html.unescape(b[5]))) for b in boxes]


@lru_cache(maxsize=16)
def _drawn(path, number):
    """A page as a person sees it: its width, its height and how light each dot is."""
    picture = _poppler("pdftoppm", "-gray", "-scale-to", "1400", "-f", str(number), "-l", str(number), str(path))
    head = re.match(rb"P5\s+(\d+)\s+(\d+)\s+\d+\s", picture)
    if not head:
        raise ValueError("no picture")
    return int(head[1]), int(head[2]), picture[head.end():]


def _ink(drawn, box) -> int:
    """How far the darkest and the lightest dot are apart where a word should be."""
    wide, high, dots = drawn
    left, right = (max(0, min(wide - 1, int(x * wide))) for x in (box[0], box[2]))
    top, bottom = (max(0, min(high - 1, int(y * high))) for y in (box[1], box[3]))
    spot = b"".join(dots[y * wide + left:y * wide + right + 1] for y in range(top, bottom + 1))
    return max(spot, default=0) - min(spot, default=0)


@lru_cache(maxsize=16)
def text(path: Path) -> str:
    """All the words of a page, document or text file."""
    return ordinary(_text(path))


def _visible(raw):
    raw = re.sub(r"(?is)<(script|style|noscript|template)\b.*?</\1>|<!--.*?-->", " ", raw)
    # Words nobody sees, such as the key a table is sorted by: "AbeytiaAnna".
    raw = re.sub(r"(?is)<(\w+)\b[^>]*\bdisplay:\s*none\b[^>]*>[^<]*</\1>", " ", raw)
    return raw


@lru_cache(maxsize=4)
def web_tables(path):
    """Keep cells in their original positions, including blanks. Never guess at a merged row."""
    raw = _visible(path.read_bytes()[:BIGGEST_TEXT].decode("utf-8", "replace"))
    tables = []
    for table in re.split(r"(?i)<table\b[^>]*>", raw)[1:]:
        headings, rows = [], []
        for tr in re.split(r"(?i)<tr\b[^>]*>", re.split(r"(?i)</table>", table, 1)[0])[1:]:
            cells = []
            for cell in re.split(r"(?i)<t[dh]\b", re.split(r"(?i)</tr>", tr, 1)[0])[1:]:
                attrs, _, text = cell.partition(">")
                if re.search(r"(?i)\b(?:col|row)span\s*=", attrs):
                    cells = []
                    break
                text = re.split(r"(?i)</t[dh]>", text, 1)[0]
                words = html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"(?i)<br\b[^>]*>", " ", text)))
                cells.append(" ".join(ordinary(words).split()))
            if not cells:
                continue
            if not rows and not headings and (re.search(r"(?i)<th\b", tr) or all(re.search(r"[a-z]", v, re.I) for v in cells if v)):
                headings = cells
            else:
                rows.append(cells)
        if rows:
            tables.append((headings, rows))
    return tables


def _text(path):
    what = kind(path)
    if what == "pdf":
        done = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"], capture_output=True, timeout=120) if can_read_pdf() else None
        if done is None or done.returncode:
            raise CannotRead("The PDF can't be read")
        return done.stdout[:BIGGEST_TEXT].decode("utf-8", "replace")
    if what == "docx":
        with _zip(path) as archive:
            said = archive.read("word/document.xml")[:BIGGEST_TEXT].decode("utf-8", "replace")
        said = re.sub(r"</w:p>|</w:tr>", "\n", said)
        return html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"</w:tc>", "   ", said)))
    raw = path.read_bytes()[:BIGGEST_TEXT].decode("utf-8", "replace")
    if what == "html":
        raw = _visible(raw)
        raw = re.sub(r"[ \t\r\n]+(?=<)", " ", raw)
        raw = re.sub(r"(?i)</t[dh]>", "   ", raw)
        raw = re.sub(r"(?i)<(br|/p|/div|/tr|/li|/h\d|/table)\b[^>]*>", "\n", raw)
        return html.unescape(re.sub(r"<[^>]+>", "", raw))
    if what == "xml":
        return html.unescape(re.sub(r"(?s)<!--.*?-->|<[^>]+>", " ", re.sub(r"(?s)<!\[CDATA\[(.*?)\]\]>", r"\1", raw)))
    if what in ("text", "json"):
        return raw
    raise CannotRead(f"This is {'an old Office file' if what == 'old office' else 'a kind of file'} the checker can't read")


# Tables

def cell(path: Path, sheet: str, name: str) -> tuple[str, list[str], list[str]]:
    """A spreadsheet cell, the other cells in its row, and the cells above it."""
    match = re.fullmatch(r"\$?([A-Z]{1,3})\$?(\d{1,7})", name.strip().upper())
    if not match:
        raise NotThere(f"\"{name}\" isn't a cell, such as B12")
    column, row = match[1], int(match[2])
    above = []
    for number, cells in _rows(path, sheet):
        if number == row:
            if column not in cells:
                raise NotThere(f"The cell {name} on {sheet} is empty")
            return cells[column], [v for v in cells.values() if v], above
        if number > row:
            break
        if cells.get(column):
            above.append(cells[column])
    raise NotThere(f"The sheet {sheet} has no row {row}")


@lru_cache(maxsize=4)
def _strings(path):
    with _zip(path) as archive:
        if "xl/sharedStrings.xml" not in archive.namelist():
            return []
        found = []
        with archive.open("xl/sharedStrings.xml") as stream:
            for item in _xml(stream, "si"):
                found.append("".join(t.text or "" for t in item.iter() if t.tag.endswith("}t")))
        return found


def _xml(stream, tag):
    parser = ElementTree.iterparse(stream, events=("end",))
    try:
        for _, item in parser:
            if item.tag.rsplit("}", 1)[-1] == tag:
                yield item
                item.clear()
    except ElementTree.ParseError:
        raise CannotRead("The spreadsheet is damaged") from None


@lru_cache(maxsize=8)
def sheets(path: Path) -> dict[str, str]:
    """Sheet names and the file that holds each."""
    with _zip(path) as archive:
        try:
            book = ElementTree.fromstring(archive.read("xl/workbook.xml"))
            links = ElementTree.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        except (KeyError, ElementTree.ParseError):
            raise CannotRead("The spreadsheet is damaged") from None
    target = {r.get("Id"): r.get("Target", "") for r in links}
    found = {}
    for s in book.iter():
        if s.tag.endswith("}sheet"):
            name = target.get(next((v for k, v in s.attrib.items() if k.endswith("}id")), ""), "")
            found[s.get("name", "")] = name.lstrip("/") if name.startswith("/") else "xl/" + name
    return found


def _sheet(path, name):
    listed = sheets(path)
    if name and name not in listed:
        name = next((n for n in listed if n.strip().lower() == name.strip().lower()), name)
    if name not in listed:
        if name:
            raise NotThere(f"There is no sheet called \"{name}\". It has: {', '.join(list(listed)[:8])}")
        name = next(iter(listed))
    strings = _strings(path)
    with _zip(path) as archive, archive.open(listed[name]) as stream:
        for count, row in enumerate(_xml(stream, "row"), 1):
            cells = {}
            for c in row:
                value = next((v for v in c.iter() if v.tag.rsplit("}", 1)[-1] in ("v", "t") and v.text is not None), None)
                if value is not None:
                    where = re.match("[A-Z]{1,3}(?![A-Z])", c.get("r") or "")
                    cells[where[0] if where else _letters(len(cells))] = strings[int(value.text)] if c.get("t") == "s" else value.text
            yield int(row.get("r") or count), cells


_held = {}                              # (path, sheet) -> (letters, rows), the one used last at the end.


def _kept(path, name):
    """A whole sheet in little memory: for each row its number, its columns, and its values as one text. None when it is too large."""
    key = path, name
    if key in _held:
        _held[key] = _held.pop(key)
        return _held[key][1]
    found, shapes, size = [], {}, 0
    for number, cells in _sheet(path, name):
        shape = tuple(cells)
        size += 100 + sum(map(len, cells.values()))              # Counted before it is put together, because one word can be in a million cells.
        size += 0 if shape in shapes else 100 * len(shape)       # The names of the columns are kept once for all rows alike. A hostile file has other columns in each.
        if size > BIGGEST_KEPT:
            size, found = 0, None
            break
        found.append((number, shapes.setdefault(shape, shape), "\0".join(cells.values())))
    while _held and size + sum(n for n, _ in _held.values()) > MOST_KEPT:
        del _held[next(iter(_held))]
    _held[key] = size, found
    return found


def _rows(path, name):
    """The same rows as _sheet, and quick from the second time on. A proof asks for one cell after another, and opening a large sheet takes seconds."""
    kept = _kept(path, name)
    if kept is None:
        yield from _sheet(path, name)
    for number, columns, values in kept or ():
        yield number, dict(zip(columns, values.split("\0")))


def _letters(index):
    said = ""
    index += 1
    while index:
        index, left = divmod(index - 1, 26)
        said = chr(65 + left) + said
    return said


def _twins(names: dict[str, str]) -> dict[str, str]:
    """{letter: the name with its letter} for the columns that share a name with another, such as "Local Tax (AR)" and "Local Tax (BH)".
    The bare name is the last of them, and nobody would see that there were more."""
    times = Counter(n for n in names.values() if n)
    return {letter: f"{name} ({letter})" for letter, name in names.items() if times[name] > 1}


def table(path: Path, spec: dict) -> Iterator[dict[str, str]]:
    """The rows of a CSV, TSV, spreadsheet, JSON answer or fixed-width file, by column name."""
    for row in _table(path, spec):
        yield row if row[""].isascii() else {ordinary(k): ordinary(v) if isinstance(v, str) else v for k, v in row.items()}


def _table(path, spec):
    what = kind(path)
    header = int(spec.get("header_row") or 1)
    if what == "xlsx":
        names = {}
        for number, cells in islice(_rows(path, spec.get("sheet") or ""), MOST_ROWS):
            if number == header:
                names = {k: " ".join(v.split()) for k, v in cells.items()}
                twins = _twins(names)
            elif names and number > header:
                yield {**dict.fromkeys(names.values(), ""), **{names.get(k, k): v for k, v in cells.items()}, **{said: cells.get(k, "") for k, said in twins.items()}, "": " | ".join(cells.values())}
        return
    if what == "json":
        found = _records(path)
        blank = _blank(dict.fromkeys(k for row in found for k in row), len(found))          # An answer leaves out what a row hasn't got.
        for row in found:
            yield {**blank, **row} if len(row) < len(blank) else row
        return
    if what != "text":
        raise CannotRead("The checker can't read this file as a table")
    with open(path, encoding="utf-8-sig", errors="replace", newline="") as stream:
        fixed = spec.get("fixed")
        if fixed:
            for line in islice(stream, MOST_ROWS):
                yield {**{k: line[int(a) - 1:int(b)].strip() for k, (a, b) in fixed.items()}, "": line.rstrip()}
            return
        for _ in range(header - 1):
            if not stream.readline():              # Somebody can write any number there.
                break
        start = stream.tell()
        first = stream.readline()
        stream.seek(start)
        mark = max("\t,;|", key=first.count)
        reader = csv.reader(stream, delimiter=mark)
        try:
            names = [" ".join(n.split()) for n in next(reader)]
            twins = _twins({_letters(n): name for n, name in enumerate(names)})
            blank = _blank(names)          # A row can end before the last heading does.
            for cells in islice(reader, MOST_ROWS):
                yield {**(blank if len(cells) < len(names) else {}), **dict(zip(names, cells)), **{said: cell for n, cell in enumerate(cells) if (said := twins.get(_letters(n)))}, "": " | ".join(cells)}
        except (csv.Error, StopIteration):
            raise CannotRead("The checker can't read this file as a table") from None


def _blank(names, rows=1) -> dict:
    """An empty cell for every heading. A file with a new heading in each row, or with a million of them, gets none, or filling it up would take all the memory there is."""
    return dict.fromkeys(names, "") if len(names) <= MOST_COLUMNS and len(names) * rows <= 20 * MOST_ROWS else {}


@lru_cache(maxsize=2)
def _records(path):
    if path.stat().st_size > 200_000_000:
        raise CannotRead("The answer is too large to read")
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig", errors="replace"))
    except (ValueError, RecursionError):
        raise CannotRead("The answer isn't valid JSON") from None
    rows = _largest_list(data)
    found = []
    head = rows[0] if rows and isinstance(rows[0], list) else None
    for row in rows[1:] if head else rows:
        if head:
            row = dict(zip(map(str, head), row))
        elif isinstance(row, dict) and isinstance(row.get("attributes") or row.get("properties"), dict):
            row = row.get("attributes") or row["properties"]
        if isinstance(row, dict):
            flat = {str(k): "" if v is None else v if isinstance(v, str) else json.dumps(v) for k, v in row.items()}
            found.append({**flat, "": " | ".join(flat.values())})
    return found


def _largest_list(data, depth=0):
    if isinstance(data, list):
        return data
    if isinstance(data, dict) and depth < 6:
        return max((_largest_list(v, depth + 1) for v in data.values()), key=len, default=[]) or [data]
    return []


def cells(path: Path) -> str:
    """Every word in a workbook: the ones all sheets share, and the ones written in a cell or made by a formula."""
    found = list(_strings(path))
    with _zip(path) as archive:
        for name in sheets(path).values():
            raw = archive.read(name) if name in archive.namelist() else b""
            if b"inlineStr" in raw or b't="str"' in raw:
                found += [html.unescape(t.decode("utf-8", "replace")) for t in re.findall(rb"<(?:\w+:)?[tv]\b[^>]*>([^<]*[A-Za-z][^<]*)<", raw)]
    return ordinary("\n".join(found))


def row_value(path: Path, spec: dict) -> tuple[str, str]:
    """The value where a row and a column meet, and the row as it is printed."""
    words, column = str(spec["row"]).strip(), str(spec["column"]).strip()
    fixed = re.fullmatch(r"(\d+)-(\d+)", column)
    if fixed:
        spec = {**spec, "fixed": {column: (fixed[1], fixed[2])}}
    found, names = [], set()
    plain = lambda text: re.sub(r"[\W_]+", " ", text.lower()).strip()      # A copied line has commas where we have bars.
    for row in table(path, spec):
        names.update(row)
        if words.lower() in row[""].lower() or f" {plain(words)} " in f" {plain(row[''])} ":
            found.append(row)
            if len(found) > 50:
                break
    if not found:
        raise NotThere(f"No row has \"{words}\" in it")
    exact = [r for r in found if any(str(v).strip().lower() == words.lower() for v in r.values())]
    found = exact or found
    if column not in names:
        raise NotThere(f"There is no column \"{column}\". It has: {', '.join(sorted(n for n in names if n)[:12])}")
    if len({r.get(column, "") for r in found}) > 1:
        raise NotThere(f"{len(found)} rows have \"{words}\" in them, with different numbers. Give more of the row's text")
    return found[0].get(column, ""), found[0][""]
