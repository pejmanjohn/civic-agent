"""Download agency files and read .xlsx and Access tables with the standard library.

Used by school_finance/extract.py and property_tax/extract.py.
"""

from __future__ import annotations

import concurrent.futures
import io
import re
import struct
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Iterator

USER_AGENT = "civic-data-client/1.0"
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL_ID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


class SourceChanged(RuntimeError):
    """The agency file no longer looks the way this extractor expects."""


def fetch_all(urls: list[str], cache: Path, reuse: bool = False) -> dict[str, bytes]:
    """Download every URL at the same time. `reuse` reads files a previous run saved."""
    cache.mkdir(parents=True, exist_ok=True)

    def get(url: str) -> bytes:
        saved = cache / re.sub(r"[^\w.-]+", "_", url.split("/files/")[-1])
        if reuse and saved.exists():
            return saved.read_bytes()
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=180) as response:
            body = response.read()
        saved.write_bytes(body)
        return body

    with concurrent.futures.ThreadPoolExecutor(12) as pool:
        return dict(zip(urls, pool.map(get, urls)))


# ---------------------------------------------------------------- .xlsx


def _xml(payload: bytes) -> ET.Element:
    if b"<!DOCTYPE" in payload[:4096].upper():
        raise SourceChanged("XML part has a DOCTYPE; refusing to parse it")
    return ET.fromstring(payload)


def _column(ref: str) -> int:
    number = 0
    for char in ref:
        if not char.isalpha():
            break
        number = number * 26 + ord(char.upper()) - 64
    return number


class Workbook:
    """Sheets of an .xlsx file as lists of rows. Text stays str, numbers become float."""

    def __init__(self, body: bytes):
        self.zip = zipfile.ZipFile(io.BytesIO(body))
        self.shared: list[str] = []
        if "xl/sharedStrings.xml" in self.zip.namelist():
            root = _xml(self.zip.read("xl/sharedStrings.xml"))
            self.shared = ["".join(t.text or "" for t in si.iter(f"{MAIN}t")) for si in root.findall(f"{MAIN}si")]
        targets = {r.get("Id"): r.get("Target") for r in _xml(self.zip.read("xl/_rels/workbook.xml.rels"))}
        self.paths: dict[str, str] = {}
        for sheet in _xml(self.zip.read("xl/workbook.xml")).iter(f"{MAIN}sheet"):
            target = targets[sheet.get(REL_ID)]
            self.paths[sheet.get("name")] = target.lstrip("/") if target.startswith("/") else f"xl/{target}"

    @property
    def sheets(self) -> list[str]:
        return list(self.paths)

    def rows(self, sheet: str) -> list[list]:
        if sheet not in self.paths:
            raise SourceChanged(f"sheet {sheet!r} not found; the file has {self.sheets}")
        out = []
        for row in _xml(self.zip.read(self.paths[sheet])).iter(f"{MAIN}row"):
            cells = {}
            for cell in row.findall(f"{MAIN}c"):
                kind, value = cell.get("t"), cell.find(f"{MAIN}v")
                if kind == "inlineStr":
                    cells[_column(cell.get("r"))] = "".join(t.text or "" for t in cell.iter(f"{MAIN}t"))
                elif value is None or value.text is None:
                    continue
                elif kind == "s":
                    cells[_column(cell.get("r"))] = self.shared[int(value.text)]
                elif kind in ("str", "e", "b"):
                    cells[_column(cell.get("r"))] = value.text
                else:
                    cells[_column(cell.get("r"))] = float(value.text)
            out.append([cells.get(i) for i in range(1, max(cells, default=0) + 1)])
        return out


# ---------------------------------------------------------------- Access (.mdb, .accdb)

PAGE = 4096
TEXT, MEMO = 10, 12
FIXED = {2: "<B", 3: "<h", 4: "<i", 6: "<f", 7: "<d"}


class AccessFile:
    """Reads whole tables from an Access 2000-2019 file (4 KB pages, no encryption)."""

    def __init__(self, body: bytes):
        self.body = body
        if body[4:19] not in (b"Standard Jet DB", b"Standard ACE DB") or body[0x14] == 0:
            raise SourceChanged("not an Access 2000 or later file")
        self.data_pages: dict[int, list[int]] = {}
        for start in range(PAGE, len(body), PAGE):
            if body[start] == 1 and body[start + 1] == 1:
                owner = struct.unpack_from("<I", body, start + 4)[0]
                self.data_pages.setdefault(owner, []).append(start)
        self.tables = {r["Name"]: r["Id"] & 0xFFFFFF for r in self._rows(2) if r["Type"] == 1}

    def rows(self, table: str) -> Iterator[dict]:
        if table not in self.tables:
            raise SourceChanged(f"table {table!r} not found; the file has {sorted(self.tables)}")
        return self._rows(self.tables[table])

    def _definition(self, page: int) -> bytes:
        chunk = self.body[page * PAGE : (page + 1) * PAGE]
        if chunk[0] != 2:
            raise SourceChanged(f"page {page} is not a table definition")
        whole, following = chunk, struct.unpack_from("<I", chunk, 4)[0]
        while following:
            chunk = self.body[following * PAGE : (following + 1) * PAGE]
            whole += chunk[8:]
            following = struct.unpack_from("<I", chunk, 4)[0]
        return whole

    def _columns(self, page: int) -> list[tuple]:
        head = self._definition(page)
        count, _, real_indexes = struct.unpack_from("<HII", head, 45)
        at = 63 + 12 * real_indexes
        raw = [head[at + 25 * i : at + 25 * (i + 1)] for i in range(count)]
        at += 25 * count
        columns = []
        for entry in raw:
            size = struct.unpack_from("<H", head, at)[0]
            name = head[at + 2 : at + 2 + size].decode("utf-16-le")
            at += 2 + size
            number, variable = struct.unpack_from("<HH", entry, 5)
            fixed_at = struct.unpack_from("<H", entry, 21)[0]
            columns.append((name, entry[0], number, bool(entry[15] & 1), variable, fixed_at))
        return columns

    def _rows(self, page: int) -> Iterator[dict]:
        columns = self._columns(page)
        body = self.body
        for start in self.data_pages.get(page, []):
            count = struct.unpack_from("<H", body, start + 12)[0]
            offsets = struct.unpack_from(f"<{count}H", body, start + 14)
            end = PAGE
            for offset in offsets:
                begin = offset & 0x1FFF
                if not offset & 0xC000:  # 0x8000 deleted, 0x4000 pointer to another page
                    yield self._decode(columns, body[start + begin : start + end])
                elif offset & 0xC000 == 0x4000:
                    pointer = struct.unpack_from("<I", body, start + begin)[0]
                    yield self._decode(columns, self._pointed_row(pointer))
                end = begin

    def _pointed_row(self, pointer: int) -> bytes:
        start, index = (pointer >> 8) * PAGE, pointer & 0xFF
        offsets = struct.unpack_from(f"<{index + 1}H", self.body, start + 14)
        end = PAGE if index == 0 else offsets[index - 1] & 0x1FFF
        return self.body[start + (offsets[index] & 0x1FFF) : start + end]

    @staticmethod
    def _decode(columns: list[tuple], row: bytes) -> dict:
        stored = struct.unpack_from("<H", row)[0]
        mask_at = len(row) - (stored + 7) // 8
        variable_count = struct.unpack_from("<H", row, mask_at - 2)[0]
        out = {}
        for name, kind, number, fixed, variable, fixed_at in columns:
            if number >= stored or not row[mask_at + number // 8] >> (number % 8) & 1:
                out[name] = None
            elif fixed and kind in FIXED:
                out[name] = struct.unpack_from(FIXED[kind], row, 2 + fixed_at)[0]
            elif fixed and kind == 5:  # currency, stored in ten-thousandths
                out[name] = struct.unpack_from("<q", row, 2 + fixed_at)[0] / 10000
            elif kind == TEXT and not fixed and variable < variable_count:
                begin = struct.unpack_from("<H", row, mask_at - 4 - 2 * variable)[0]
                end = struct.unpack_from("<H", row, mask_at - 6 - 2 * variable)[0]
                out[name] = _access_text(row[begin:end])
            else:
                out[name] = None
        return out


def _access_text(raw: bytes) -> str:
    if raw[:2] != b"\xff\xfe":
        return raw.decode("utf-16-le")
    out, compressed = [], True
    for part in raw[2:].split(b"\x00") if raw.count(b"\x00") else [raw[2:]]:
        out.append(part.decode("latin-1" if compressed else "utf-16-le"))
        compressed = not compressed
    return "".join(out)
