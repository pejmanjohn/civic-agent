"""Read the text lines of a PDF with the standard library.

Covers what the Risk Management reports use: Flate streams, object streams, simple
and two-byte fonts with ToUnicode maps, and text inside form drawings. It returns each
page as lines, top to bottom, with cells separated by two spaces.
"""

from __future__ import annotations

import re
import zlib

TOKEN = re.compile(
    rb"\((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*\)|<<|>>|<[0-9A-Fa-f\s]*>|\[|\]|/[^\s/<>\[\]()]*|[^\s/<>\[\]()]+", re.S)
REF = re.compile(rb"(\d+)\s+\d+\s+R")
ESCAPES = {b"n": b"\n", b"r": b"\r", b"t": b"\t", b"b": b"\b", b"f": b"\f"}


def inflate(raw: bytes) -> bytes:
    return zlib.decompressobj().decompress(raw)


def load(data: bytes) -> dict[int, tuple[bytes, bytes]]:
    """Object number -> (dictionary text, decoded stream). Later copies win, as in the file format."""
    objects: dict[int, tuple[bytes, bytes]] = {}
    packed = []
    for match in re.finditer(rb"(?<!\d)(\d+)\s+\d+\s+obj\b", data):
        end = data.find(b"endobj", match.end())
        start = data.find(b"stream", match.end(), end if end > 0 else None)
        if start < 0:
            objects[int(match[1])] = (data[match.end():end], b"")
            continue
        head = data[match.end():start]
        body = start + 6 + (2 if data[start + 6:start + 8] == b"\r\n" else 1)
        stream = b""
        if b"FlateDecode" in head and not re.search(rb"/Subtype\s*/Image", head):
            try:
                stream = inflate(data[body:])
            except zlib.error:
                pass
        elif b"/Filter" not in head:
            stream = data[body:data.find(b"endstream", body)]
        objects[int(match[1])] = (head, stream)
        if re.search(rb"/Type\s*/ObjStm", head):
            packed.append((head, stream))
    for head, stream in packed:
        first = int(re.search(rb"/First\s+(\d+)", head)[1])
        index = [int(n) for n in stream[:first].split()]
        spots = list(zip(index[::2], index[1::2])) + [(0, len(stream) - first)]
        for (number, offset), (_, stop) in zip(spots, spots[1:]):
            objects.setdefault(number, (stream[first + offset:first + stop], b""))
    return objects


def entry(objects, text: bytes, key: bytes) -> bytes:
    """The value of a dictionary key, following one reference."""
    found = re.search(rb"/" + key + rb"(?![A-Za-z0-9])\s*", text)
    if not found:
        return b""
    rest = text[found.end():]
    ref = REF.match(rest)
    if ref:
        return objects.get(int(ref[1]), (b"", b""))[0]
    if rest.startswith((b"<<", b"[")):
        depth = 0
        for token in re.finditer(rb"<<|>>|\[|\]", rest):
            depth += 1 if token[0] in (b"<<", b"[") else -1
            if depth == 0:
                return rest[:token.end()]
    return re.match(rb"/?[^\s/<>\[\]]*", rest)[0]


def pages(objects) -> list[bytes]:
    """Page dictionaries in reading order."""
    root = next(t for t, _ in objects.values() if re.search(rb"/Type\s*/Catalog", t))

    def walk(text: bytes, inherited: bytes):
        resources = entry(objects, text, b"Resources") or inherited
        if re.search(rb"/Type\s*/Pages\b", text):
            for ref in REF.finditer(entry(objects, text, b"Kids")):
                yield from walk(objects[int(ref[1])][0], resources)
        else:
            yield text, resources

    return list(walk(entry(objects, root, b"Pages"), b""))


def unicode_map(objects, font: bytes) -> tuple[int, dict[int, str]]:
    ref = re.search(rb"/ToUnicode\s+(\d+)", font)
    width = 2 if b"/Type0" in font else 1
    chars: dict[int, str] = {}
    cmap = objects.get(int(ref[1]), (b"", b""))[1] if ref else b""

    def text(code: bytes) -> str:
        return bytes.fromhex(code.decode()).decode("utf-16-be", "replace")

    for block in re.findall(rb"beginbfchar(.*?)endbfchar", cmap, re.S):
        for source, target in re.findall(rb"<(\w+)>\s*<(\w+)>", block):
            chars[int(source, 16)] = text(target)
    for block in re.findall(rb"beginbfrange(.*?)endbfrange", cmap, re.S):
        for low, high, target in re.findall(rb"<(\w+)>\s*<(\w+)>\s*(<\w+>|\[.*?\])", block, re.S):
            codes = range(int(low, 16), int(high, 16) + 1)
            if target.startswith(b"["):
                chars.update(zip(codes, map(text, re.findall(rb"<(\w+)>", target))))
            else:
                begin = int(target[1:-1], 16)
                chars.update((code, chr(begin + i)) for i, code in enumerate(codes))
    return width, chars


def string(token: bytes, font) -> str:
    if token.startswith(b"<"):
        digits = re.sub(rb"\s", b"", token[1:-1])
        raw = bytes.fromhex((digits + b"0" * (len(digits) % 2)).decode())
    else:
        raw = re.sub(rb"\\([0-7]{1,3}|\r\n|.)", lambda m: bytes([int(m[1], 8) & 255])
                     if m[1][:1].isdigit() else ESCAPES.get(m[1], m[1]), token[1:-1], flags=re.S)
    width, chars = font
    codes = [int.from_bytes(raw[i:i + width], "big") for i in range(0, len(raw), width)]
    return "".join(chars.get(code) or (bytes([code]).decode("cp1252", "replace") if code < 256 else "") for code in codes)


def multiply(a, b):
    return (a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2],
            a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5])


def pieces(objects, stream: bytes, resources: bytes, base, out: list, depth: int = 0) -> None:
    fonts, forms = {}, {}
    for ref in re.finditer(rb"/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R", entry(objects, resources, b"Font")):
        fonts[ref[1]] = unicode_map(objects, objects.get(int(ref[2]), (b"", b""))[0])
    for ref in re.finditer(rb"/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R", entry(objects, resources, b"XObject")):
        forms[ref[1]] = objects.get(int(ref[2]), (b"", b""))
    ctm, saved, stack = base, [], []
    matrix = line = (1, 0, 0, 1, 0, 0)
    font, leading = (1, {}), 0.0

    def numbers(count):
        return tuple(float(value) for value in stack[-count:])

    for match in TOKEN.finditer(stream):
        token = match[0]
        try:
            if token == b"q":
                saved.append(ctm)
            elif token == b"Q":
                ctm = saved.pop() if saved else base
            elif token == b"cm":
                ctm = multiply(numbers(6), ctm)
            elif token == b"BT":
                matrix = line = (1, 0, 0, 1, 0, 0)
            elif token == b"Tf":
                font = fonts.get(stack[-2][1:], (1, {}))
            elif token == b"TL":
                leading = numbers(1)[0]
            elif token in (b"Td", b"TD"):
                x, y = numbers(2)
                leading = -y if token == b"TD" else leading
                matrix = line = multiply((1, 0, 0, 1, x, y), line)
            elif token == b"Tm":
                matrix = line = numbers(6)
            elif token in (b"T*", b"'"):
                matrix = line = multiply((1, 0, 0, 1, 0, -leading), line)
            if token in (b"Tj", b"TJ", b"'"):
                start = max((i for i, t in enumerate(stack) if t == b"["), default=len(stack) - 1) if token == b"TJ" else len(stack) - 1
                text = "".join(string(t, font) for t in stack[start:] if t[:1] in (b"(", b"<"))
                place = multiply(matrix, ctm)
                if text.strip():
                    out.append((place[5], place[4], abs(place[0]) or abs(place[1]), len(out), text))
            elif token == b"Do" and depth < 4:
                head, body = forms.get(stack[-1][1:], (b"", b""))
                if body and re.search(rb"/Subtype\s*/Form", head):
                    own = entry(objects, head, b"Matrix").strip(b"[]").split()
                    inner = multiply(tuple(map(float, own)), ctm) if len(own) == 6 else ctm
                    pieces(objects, body, entry(objects, head, b"Resources") or resources, inner, out, depth + 1)
        except (IndexError, ValueError):
            pass
        if token[:1].isalpha() or token in (b"'", b"T*"):
            stack.clear()
        else:
            stack.append(token)


def read(data: bytes) -> list[list[str]]:
    """Each page as lines of text. Pieces on one baseline join in left-to-right order."""
    objects = load(data)
    result = []
    for page, resources in pages(objects):
        contents = re.search(rb"/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)", page)
        refs = [int(n) for n in REF.findall(contents[1])] if contents else []
        if len(refs) == 1 and not objects[refs[0]][1]:
            refs = [int(n) for n in REF.findall(objects[refs[0]][0])]
        out: list = []
        pieces(objects, b"\n".join(objects[n][1] for n in refs), resources, (1, 0, 0, 1, 0, 0), out)
        lines: list[list] = []
        for item in sorted(out, key=lambda p: -p[0]):
            if lines and abs(lines[-1][0][0] - item[0]) < 2.5:
                lines[-1].append(item)
            else:
                lines.append([item])
        result.append(["  ".join(p[4].strip() for p in sorted(row, key=lambda p: (p[1], p[3]))) for row in lines])
    return result
