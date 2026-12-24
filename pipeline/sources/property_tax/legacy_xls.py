"""Read cell values from Excel 97-2003 .xls files with the standard library.

The Department of Revenue publishes tax years 2002 to 2009 only in this format.
Formats, formulas and dates are ignored; a formula cell gives its saved result.
"""

from __future__ import annotations

import struct

FREE, END = 0xFFFFFFFF, 0xFFFFFFFE


def _stream(body: bytes, wanted: set[str]) -> bytes:
    """One named stream from an OLE2 container."""
    if body[:8] != b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise ValueError("not an .xls file")
    size = 1 << struct.unpack_from("<H", body, 30)[0]
    directory, _, mini_cutoff, mini_fat_at = struct.unpack_from("<IIII", body, 48)
    more, more_count = struct.unpack_from("<II", body, 68)

    def sector(number: int) -> bytes:
        return body[(number + 1) * size : (number + 2) * size]

    fat_sectors = list(struct.unpack_from("<109I", body, 76))
    for _ in range(more_count):
        block = struct.unpack(f"<{size // 4}I", sector(more))
        fat_sectors += block[:-1]
        more = block[-1]
    fat: list[int] = []
    for number in fat_sectors:
        if number < END:
            fat += struct.unpack(f"<{size // 4}I", sector(number))

    def chain(number: int, table: list[int], read) -> bytes:
        parts = []
        while number < END:
            parts.append(read(number))
            number = table[number]
        return b"".join(parts)

    entries = chain(directory, fat, sector)
    root_start = None
    for at in range(0, len(entries), 128):
        length = struct.unpack_from("<H", entries, at + 64)[0]
        name = entries[at : at + max(length - 2, 0)].decode("utf-16-le")
        start, total = struct.unpack_from("<II", entries, at + 116)
        if entries[at + 66] == 5:
            root_start = start
        if name in wanted:
            if total >= mini_cutoff:
                return chain(start, fat, sector)[:total]
            mini = chain(root_start, fat, sector)
            raw = chain(mini_fat_at, fat, sector)
            mini_fat = list(struct.unpack(f"<{len(raw) // 4}I", raw))
            return chain(start, mini_fat, lambda n: mini[n * 64 : (n + 1) * 64])[:total]
    raise ValueError("the file has no workbook stream")


def _records(stream: bytes, at: int = 0):
    while at + 4 <= len(stream):
        kind, length = struct.unpack_from("<HH", stream, at)
        yield kind, stream[at + 4 : at + 4 + length]
        at += 4 + length


def _shared_strings(chunks: list[bytes]) -> list[str]:
    """The string table can break mid-string; each new chunk restates the text width."""
    index, at = 0, 8
    count = struct.unpack_from("<I", chunks[0], 4)[0]
    strings = []

    def take(size: int) -> bytes:
        nonlocal index, at
        out = b""
        while len(out) < size:
            if at >= len(chunks[index]):
                index, at = index + 1, 0
            piece = chunks[index][at : at + size - len(out)]
            at += len(piece)
            out += piece
        return out

    for _ in range(count):
        length, flags = struct.unpack("<HB", take(3))
        runs = struct.unpack("<H", take(2))[0] if flags & 8 else 0
        extra = struct.unpack("<I", take(4))[0] if flags & 4 else 0
        wide, text = flags & 1, ""
        while len(text) < length:
            if at >= len(chunks[index]):
                index, at = index + 1, 1
                wide = chunks[index][0] & 1
            room = (len(chunks[index]) - at) // (2 if wide else 1)
            piece = min(room, length - len(text))
            raw = take(piece * (2 if wide else 1))
            text += raw.decode("utf-16-le" if wide else "latin-1")
        strings.append(text)
        take(4 * runs + extra)
    return strings


def _rk(raw: int) -> float:
    if raw & 2:
        value = float((raw - (1 << 32) if raw & 0x80000000 else raw) >> 2)
    else:
        value = struct.unpack("<d", b"\0\0\0\0" + struct.pack("<I", raw & 0xFFFFFFFC))[0]
    return value / 100 if raw & 1 else value


def read_xls(body: bytes) -> dict[str, list[list]]:
    """{sheet name: rows}. Text stays str, numbers become float, blanks are None."""
    stream = _stream(body, {"Workbook"})
    sheets: list[tuple[str, int]] = []
    chunks: list[bytes] = []
    in_strings = False
    for kind, data in _records(stream):
        if kind == 0x85:
            wide = data[7] & 1
            name = data[8 : 8 + data[6] * (2 if wide else 1)].decode("utf-16-le" if wide else "latin-1")
            sheets.append((name, struct.unpack_from("<I", data)[0]))
        if kind == 0xFC or (kind == 0x3C and in_strings):
            chunks.append(data)
            in_strings = True
        else:
            in_strings = False
        if kind == 0x0A:
            break
    strings = _shared_strings(chunks) if chunks else []

    out = {}
    for name, start in sheets:
        cells: dict[int, dict[int, object]] = {}
        depth = 0
        for kind, data in _records(stream, start):
            if kind == 0x809:
                depth += 1
            elif kind == 0x0A:
                depth -= 1
                if depth == 0:
                    break
            if depth != 1:
                continue  # an embedded chart has its own records
            if kind == 0xFD:
                row, col, _, number = struct.unpack("<HHHI", data)
                cells.setdefault(row, {})[col] = strings[number]
            elif kind == 0x203:
                row, col, _, value = struct.unpack("<HHHd", data)
                cells.setdefault(row, {})[col] = value
            elif kind == 0x27E:
                row, col, _, raw = struct.unpack("<HHHI", data)
                cells.setdefault(row, {})[col] = _rk(raw)
            elif kind == 0xBD:
                row, col = struct.unpack_from("<HH", data)
                for i in range((len(data) - 6) // 6):
                    cells.setdefault(row, {})[col + i] = _rk(struct.unpack_from("<I", data, 6 + 6 * i)[0])
            elif kind == 0x06 and data[12:14] != b"\xff\xff":
                row, col = struct.unpack_from("<HH", data)
                cells.setdefault(row, {})[col] = struct.unpack_from("<d", data, 6)[0]
        out[name] = [
            [cells.get(r, {}).get(c) for c in range(max(cells.get(r, {}), default=-1) + 1)]
            for r in range(max(cells, default=-1) + 1)
        ]
    return out
