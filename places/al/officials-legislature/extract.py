"""Rebuild entries.csv: who sits in Alabama's Senate and House, from the Secretary of State's results of the 2026 election.

    python3 -I extract.py

The legislature's own member list turns programs away. The results are 67 old Excel files, one for each county, so a third of this script reads those.
"""
import csv
import io
import re
import struct
import time
import urllib.request
import zipfile
from bisect import bisect_right
from collections import Counter, defaultdict

RESULTS = "https://www.sos.alabama.gov/sites/default/files/election-data/2026-11/2026GeneralElectionPrecinctResults.zip"
# From the day after the election to the day after the next one, four years later. Constitution, section 46:
# https://alaleg.gov/files/pdf/lsa/proposed-constitution/2022-constitution-statewide.pdf
SINCE, UNTIL = "2026-11-04", "2030-11-06"
PARTY = {"REP": "Republican", "DEM": "Democrat", "IND": "Independent"}
SEATS = {"SENATOR": 35, "REPRESENTATIVE": 105}
HOMES = {"SENATOR": "https://alaleg.gov/senate/leaders-and-members/members", "REPRESENTATIVE": "https://alaleg.gov/house/leaders-and-members/members"}
# The certified results are pictures. The first district on every second page, from this page on.
CERTIFIED = {"SENATOR": (39, [1, 3, 6, 8, 10, 13, 15, 18, 21, 23, 25, 28, 31, 34]),
             "REPRESENTATIVE": (67, [1, 4, 6, 8, 10, 13, 16, 19, 21, 23, 25, 27, 29, 32, 35, 37, 39, 41, 43, 45, 47, 50, 53, 56, 59, 62, 65, 68, 70, 72, 75, 77, 80, 82, 84, 86,
                                     89, 92, 95, 98, 101, 103])}


def download(url):
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=40) as answer:
                return answer.read()
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def workbook(raw):
    """The one stream that matters in an old Office file: its sheets."""
    size = 1 << struct.unpack_from("<H", raw, 30)[0]
    sector = lambda n: raw[(n + 1) * size:(n + 2) * size]
    count, folder = struct.unpack_from("<I", raw, 44)[0], struct.unpack_from("<I", raw, 48)[0]
    table = [n for s in struct.unpack_from("<109I", raw, 76)[:count] for n in struct.unpack(f"<{size // 4}I", sector(s))]

    def chain(n):
        parts = []
        while n < 0xFFFFFFFA:
            parts.append(sector(n))
            n = table[n]
        return b"".join(parts)

    listing = chain(folder)
    for at in range(0, len(listing), 128):
        item = listing[at:at + 128]
        if item[:max(0, struct.unpack_from("<H", item, 64)[0] - 2)].decode("utf-16le") == "Workbook":
            start, length = struct.unpack_from("<II", item, 116)
            return chain(start)[:length]


def shared(parts):
    """The file's list of texts. One text can run over into the next part, which then starts with its own width."""
    part, at, texts = 0, 8, []
    for _ in range(struct.unpack_from("<I", parts[0], 4)[0]):
        if at >= len(parts[part]):
            part, at = part + 1, 0
        length, flags = struct.unpack_from("<HB", parts[part], at)
        at += 3
        extra = 0
        if flags & 8:
            extra += 4 * struct.unpack_from("<H", parts[part], at)[0]
            at += 2
        if flags & 4:
            extra += struct.unpack_from("<I", parts[part], at)[0]
            at += 4
        text = ""
        while len(text) < length:
            if at >= len(parts[part]):
                part, at, flags = part + 1, 1, parts[part + 1][0]
            width = 1 + (flags & 1)
            take = min((length - len(text)) * width, len(parts[part]) - at)
            text += parts[part][at:at + take].decode("utf-16le" if width == 2 else "latin-1")
            at += take
        at += extra
        texts.append(" ".join(text.split()))
    return texts


def number(packed):
    value = (packed if packed < 2 ** 31 else packed - 2 ** 32) >> 2 if packed & 2 else struct.unpack("<d", struct.pack("<II", 0, packed & 0xFFFFFFFC))[0]
    return value / 100 if packed & 1 else value


def lines(raw):
    """Each line of the sheet as {column: text or number}."""
    book, at, records = workbook(raw), 0, []
    while at + 4 <= len(book):
        kind, length = struct.unpack_from("<HH", book, at)
        records.append((kind, book[at + 4:at + 4 + length]))
        at += 4 + length
    first = next(n for n, (kind, _) in enumerate(records) if kind == 0xFC)
    last = next(n for n in range(first + 1, len(records)) if records[n][0] != 0x3C)
    texts, found = shared([data for _, data in records[first:last]]), defaultdict(dict)
    for kind, data in records:
        if kind == 0xFD:
            row, column, _, n = struct.unpack("<HHHI", data)
            found[row][column] = texts[n]
        elif kind == 0x27E:
            row, column, _, packed = struct.unpack("<HHHI", data)
            found[row][column] = number(packed)
        elif kind == 0x203:
            row, column, _, value = struct.unpack("<HHHd", data)
            found[row][column] = value
        elif kind == 0xBD:
            row, column = struct.unpack_from("<HH", data)
            for n in range((len(data) - 6) // 6):
                found[row][column + n] = number(struct.unpack_from("<I", data, 6 + 6 * n)[0])
    return found.values()


def main():
    votes, names = defaultdict(Counter), defaultdict(Counter)
    with zipfile.ZipFile(io.BytesIO(download(RESULTS))) as archive:
        counties = [name for name in archive.namelist() if name.endswith(".xls")]
        for county in counties:
            for line in lines(archive.read(county)):
                contest = re.fullmatch(r"STATE (SENATOR|REPRESENTATIVE), DISTRICT (\d+)", str(line.get(0, "")).upper())
                if contest and line.get(1) in PARTY:
                    seat, party = (contest[1], int(contest[2])), line[1]
                    count = sum(value for column, value in line.items() if column > 2 and not isinstance(value, str))
                    votes[seat][party] += count
                    names[seat, party][line[2]] += count          # Two counties can spell one name two ways.
    if len(counties) != 67 or set(votes) != {(office, n) for office, seats in SEATS.items() for n in range(1, seats + 1)}:
        raise SystemExit(f"{len(counties)} counties and {len(votes)} seats, not 67 and 140")
    rows = []
    for (office, district), count in votes.items():
        (party, _), = count.most_common(1)
        start, firsts = CERTIFIED[office]
        half, title = ("upper", "State Senator") if office == "SENATOR" else ("lower", "State Representative")
        rows.append([f"{half}-01{district:03}", "al", "officials", SINCE, UNTIL, f"{title}, District {district}. {PARTY[party]}.", names[(office, district), party].most_common(1)[0][0],
                     "done", HOMES[office], "certified", f"page {start + 2 * (bisect_right(firsts, district) - 1)}, {title}, District {district}"])
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *sorted(rows)])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
