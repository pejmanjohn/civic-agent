"""Verify the reviewed OSPI to SOS crosswalk, including each county of a matched race."""

import collections
import csv
import gzip
import hashlib
import io
import json
import re
from pathlib import Path

# King County PDF transcriptions. Recheck the indicated pages if a file changes.
PDFS = {
    "201002.pdf": (
        "7b44d2e22f51a7d74240f3a89649bb15bc2992e9f487769db580b83b843e3ee3",
        [
            ("Shoreline 412 p.6 prop.1", 12675, 5343),
            ("Shoreline 412 p.6 prop.2", 10788, 6482),
            ("Shoreline 412 p.6 prop.3", 11405, 5913),
            ("Lake Washington 414 p.6 prop.1", 20966, 13055),
            ("Lake Washington 414 p.6 prop.2", 19003, 13147),
            ("Lake Washington 414 p.6 prop.3", 17781, 14161),
        ],
    ),
    "201311.pdf": (
        "4dfd8a34f29c4352f235949eaaafa3723a3bfcc62bff1dd7b0fe1ade48a759bb",
        [("Tahoma 409 p.63 prop.1", 10238, 4497)],
    ),
}


def load():
    with gzip.open(Path(__file__).with_name("returns.json.gz"), "rt") as f:
        return json.load(f)


def rows(url, data):
    if "cdn.kingcounty.gov" in url:
        if Path(url).name in PDFS:
            sha, entries = PDFS[Path(url).name]
            if hashlib.sha256(data).hexdigest() != sha:
                raise ValueError(url)
            for title, y, n in entries:
                yield "King", title, "Approved", y
                yield "King", title, "Rejected", n
            return
        # These archived "pdf" URLs serve the tabulator's plain text report.
        race = None
        for line in data.decode("cp1252").splitlines():
            if "School District" in line:
                race = line.strip()
            m = re.fullmatch(r"\s*(APPROVED|REJECTED)\s+(\d+)\s+[\d.]+%\s*", line)
            if m and race:
                yield "King", race, m[1], int(m[2])
                if m[1] == "REJECTED":
                    race = None
    elif "aqua.kingcounty.gov" in url:
        for r in csv.reader(io.StringIO(data.decode("cp1252"))):
            if r and "School District" in r[0]:
                yield "King", r[0], r[3], int(r[5])
    elif url.endswith("/data"):
        data = json.loads(data)
        if not data["election"]["isOfficialResults"]:
            raise ValueError("Election not certified")
        for race in data["ballotItems"]:
            if race["contestType"] == "BallotMeasure":
                for opt in race["summaryResults"]["ballotOptions"]:
                    yield (
                        url.split("/")[-3],
                        race["name"][0]["text"],
                        opt["name"][0]["text"],
                        opt["voteCount"],
                    )
    else:
        for row in csv.reader(io.StringIO(data.decode("cp1252", errors="replace"))):
            if not row:
                continue
            if len(row) == 6:
                row.insert(0, url.split("_")[-1].removesuffix(".csv"))
            if len(row) == 7 and row[4].isdigit():
                yield row[0], row[1], row[2], int(row[4])


def verify(returns, pages):
    expected = collections.defaultdict(dict)
    for key, item in returns.items():
        if (item["yes"], item["no"]) != tuple(
            sum(p[i] for p in item["parts"]) for i in (3, 4)
        ):
            raise ValueError(f"County sum changed: {key}")
        for url, county, race, yes, no in item["parts"]:
            if (county, race) in expected[url]:
                raise ValueError(f"Contest used twice: {race}")
            expected[url][county, race] = dict(yes=yes, no=no)
    for url, races in expected.items():
        actual = collections.defaultdict(dict)
        for county, race, option, votes in rows(url, pages[url]):
            if (county, race) not in races:
                continue
            opt = re.sub("[^a-z0-9]", "", option.lower())
            if re.search("yes|approv|forbond|^for$|favor", opt):
                side = "yes"
            elif re.search("^no|no$|reject|against", opt):
                side = "no"
            else:
                continue
            if side in actual[county, race]:
                raise ValueError((url, county, race, side))
            actual[county, race][side] = votes
        if actual != races:
            raise ValueError(
                (
                    url,
                    [
                        (k, v, actual.get(k))
                        for k, v in races.items()
                        if actual.get(k) != v
                    ][:3],
                )
            )
    print("Checked", len(expected.keys() & pages.keys()), "official returns files")
