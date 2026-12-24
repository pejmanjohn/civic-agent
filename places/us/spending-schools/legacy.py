"""The 2014 and 2019 Census tables use Excel 97 numeric cells and shared strings."""
from collections import defaultdict
from struct import unpack_from


def records(book, pos):
    while True:
        kind, size = unpack_from("<HH", book, pos)
        if kind == 10:
            return
        yield kind, book[pos + 4:pos + 4 + size]
        pos += 4 + size


def strings(blocks, count):
    data = next(blocks)
    pos = 8
    for _ in range(count):
        if pos == len(data):
            data, pos = next(blocks), 0
        length, wide = unpack_from("<HB", data, pos)
        assert wide in (0, 1)
        pos += 3
        text = ""
        while length:
            if pos == len(data):
                data, pos = next(blocks), 1
                wide = data[0]
            n = min(length, (len(data) - pos) // (wide + 1))
            assert n > 0
            end = pos + n * (wide + 1)
            text += data[pos:end].decode("utf-16-le" if wide else "latin1")
            length -= n
            pos = end
        yield text


def numeric(data, pos):
    number = unpack_from("<i", data, pos)[0]
    if number & 2:
        value = number >> 2
    else:
        value = unpack_from("<d", b"\0" * 4 + (number & 0xfffffffc).to_bytes(4, "little"))[0]
    return value / 100 if number & 1 else value


def tables(path, names, limit=None):
    raw = path.read_bytes()
    # In these releases the workbook occupies consecutive sectors starting at sector zero.
    assert raw[:4] == bytes.fromhex("d0cf11e0") and raw[512:514] == b"\x09\x08"
    book = raw[512:]
    index = list(records(book, 0))
    tabs = {d[8:].decode("latin1"): unpack_from("<I", d)[0] for k, d in index if k == 133}
    parts = [d for k, d in index if k in (252, 60)]
    labels = list(strings(iter(parts), limit or unpack_from("<I", parts[0], 4)[0]))
    for name in names:
        rows = defaultdict(dict)
        for kind, data in records(book, tabs[name]):
            if kind not in (253, 515, 638, 189):
                continue
            i, j = unpack_from("<HH", data)
            row = rows[i + 1]
            if kind == 253:
                key = unpack_from("<I", data, 6)[0]
                if key < len(labels):
                    row[j] = labels[key]
            elif kind == 515:
                row[j] = unpack_from("<d", data, 6)[0]
            else:
                end = len(data) - 2 if kind == 189 else len(data)
                for pos in range(6, end, 6):
                    row[j] = numeric(data, pos)
                    j += 1
        yield rows
