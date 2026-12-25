import os
import csv
import gzip
import hashlib
import io
import json
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict
from contextlib import ExitStack
from itertools import groupby
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
BASE = "https://www2.census.gov/programs-surveys/"
KEPT = Path(os.environ.get("CIVIC_CACHE") or Path.home() / ".cache" / "civic")
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else KEPT / "downloads" / HERE.name
OUTPUT = KEPT / HERE.name
HEADER = "place,measure,category,period_type,period,value,status,through,doc".split(",")
PURPOSE = {
    "12": "Schools",
    "16": "Colleges",
    "18": "Colleges",
    "62": "Police",
    "24": "Fire",
    "04": "Jails and courts",
    "05": "Jails and courts",
    "25": "Jails and courts",
    "44": "Roads",
    "45": "Roads",
    "94": "Transit",
    "32": "Health and hospitals",
    "36": "Health and hospitals",
    "40": "Health and hospitals",
    "50": "Housing",
    "52": "Parks and libraries",
    "61": "Parks and libraries",
    "80": "Water and sewer",
    "91": "Water and sewer",
    "92": "Electricity and gas",
    "93": "Electricity and gas",
    "23": "Running the government",
    "29": "Running the government",
    "31": "Running the government",
    **dict.fromkeys("67 68 74 75 77 79".split(), "Public assistance"),
}


def fetch(proof, key, rel):
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = CACHE / rel.split("/")[-1]
    url = BASE + rel
    if not path.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(req, timeout=180) as response:
            raw = response.read()
        if path.suffix in (".zip", ".xlsx"):
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                if z.testzip():
                    raise ValueError(url)
        path.write_bytes(raw)
    proof["documents"].append(dict(id=key, url=url, sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
    return path


def places():
    result = {}
    for path in sorted(REGISTRY.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                pid = r.get("census_id")
                if not pid:
                    continue
                if pid in result:
                    raise ValueError(f"Duplicate Census ID {pid}")
                result[pid] = r["id"]
    if not result:
        raise ValueError(f"Missing registry at {REGISTRY}")
    return result


def starts():
    """The day each school district started, for those since 2014. The Bureau can keep an old district's number for the new one it
    merged into, and what the old one did isn't the new one's."""
    with (REGISTRY / "evidence" / "district-starts.tsv").open(encoding="utf-8", newline="") as f:
        return {r["place"]: r["started"] for r in csv.DictReader(f, delimiter="\t")}


def save(file, data):
    (HERE / file).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def add(parts, metric, category, value, estimated):
    cell = parts[metric, category]
    cell[0] += value
    cell[1] += abs(value)
    if estimated:
        cell[2] += abs(value)
        cell[3] = True


def export():
    ids, started = places(), starts()
    proof = dict(documents=[], totals=[], checks=[])
    folder = CACHE / "figures"
    folder.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        writers = {}
        for year, records in editions(proof):
            counts = Counter()
            seen = set()
            for pid, through, parts in records:
                if pid in seen:
                    raise ValueError((year, pid))
                seen.add(pid)
                place = ids.get(pid)
                if not place or not through:
                    reason = "unmatched" if not place else "no date"
                    counts[reason] += 1
                    counts[reason + " rows"] += len(parts) + sum(
                        not c and m in SHARES and a[1] and a[3] for (m, c), a in parts.items()
                    )
                    continue
                if through < started.get(place, ""):
                    counts["older than the district"] += 1
                    counts["older than the district rows"] += len(parts)
                    continue
                if not parts:
                    continue
                counts["places"] += 1
                state = place.split("/")[0]
                if state not in writers:
                    raw = stack.enter_context((folder / (state + ".csv.gz")).open("wb"))
                    gz = gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=9)
                    text = stack.enter_context(io.TextIOWrapper(gz, encoding="utf-8", newline=""))
                    writers[state] = csv.writer(text, lineterminator="\n")
                    writers[state].writerow(HEADER)
                writer = writers[state]
                for (metric, cat), (value, total, imputed, flag) in sorted(parts.items()):
                    # Only when Census filled in more than half of it. The share says how much it filled in of the others.
                    status = "estimated" if flag and (not total or imputed * 2 > total) else "final"
                    doc = document(metric, year)
                    writer.writerow([place, metric, cat, PERIOD, prefix(year), value, status, through, doc])
                    counts["rows"] += 1
                    if flag and not cat and total and metric in SHARES:
                        writer.writerow(
                            [
                                place,
                                "estimated_share",
                                SHARES[metric],
                                PERIOD,
                                prefix(year),
                                round(100 * imputed / total, 2),
                                "estimated",
                                through,
                                doc,
                            ]
                        )
                        counts["rows"] += 1
                        if imputed * 2 > total:
                            counts["mostly estimated totals"] += 1
            print(year, dict(counts))
    if len(writers) != 51:
        raise ValueError("Expected all states and DC")
    receipts(proof, ids)
    verify_and_package(proof, folder, writers)


PERIOD = "month"


def prefix(y):
    return f"{y}-03"


def document(metric, year):
    return "summary" if metric == "fte" and year >= 2019 else f"units{year}"


SHARES = {"employees": "Employees", "payroll": "March payroll"}


def measure(label, definition, unit="people", **more):
    return dict(
        record="spending" if unit == "usd" else "services",
        label=label,
        definition=definition,
        unit=unit,
        basis={"usd": "filed_actual", "percent": "context"}.get(unit, "count"),
        **more,
    )


SOURCE = dict(
    title="Government employees and March payroll",
    publisher="U.S. Census Bureau",
    url="https://www.census.gov/programs-surveys/apes/data.html",
    records=["services", "spending"],
    covers="Employees and pay for March 2015, 2017, 2022 and 2025. The pay period includes March 12. Two jobs can count twice. Census checks statewide figures. It gives no local error range and has not reviewed these local sums or trends. Reporting errors can affect comparisons.",
    leaves_out="Census asks most small governments only in years ending in 2 and 7. The 2022 file leaves out many governments with no employees. Missing does not mean zero. Estimated means Census filled in more than half. Contractors and unpaid volunteers stay out. So does pay where one person works, and the pay beside it that would give it away.",
    beside="See spending-governments for a year's spending and services-schools for school staffing. These March counts cover the whole government.",
    retrieved="2026-12-24",
    updates="Every year, usually the following year.",
    next="2027-06-30",
    license="public record",
    measures={
        "employees": measure(
            "Paid employees",
            "Full-time and part-time staff count equally. Police and fire include support staff. A city with its own schools can have more staff than one where a separate district runs schools.",
        ),
        "full_time": measure(
            "Full-time employees", "Employees the government counts as full time. They are part of the total."
        ),
        "part_time": measure(
            "Part-time employees", "Employees the government counts as part time. They are part of the total."
        ),
        "fte": measure(
            "Full-time equivalent jobs",
            "Hours expressed as full-time jobs. Census changed its method in 2019. For 2022 and 2025 it gives estimates for state governments only here. Do not compare across the change.",
            "fte",
        ),
        "payroll": measure(
            "March payroll",
            "Gross pay for 31 days, before deductions. Excludes employer benefits. Hours and pay vary by month. Do not multiply by 12 to get annual pay. Parts can differ from the total by rounding.",
            "usd",
            paid_to="employees",
        ),
        "estimated_share": measure(
            "Share Census estimated",
            "Percent of the March total Census filled in. Uses flags for staff or pay, by service in 2015 and on the total since then. Above 50% means most was estimated. Only shown for positive flagged totals.",
            "percent",
        ),
    },
)
NOTES = [
    dict(
        place="mi/soo-township",
        measure="employees",
        category="",
        period="2022-03",
        kind="other",
        note="All 24 employees worked part time. This count does not tell you how many hours they worked.",
    ),
    dict(
        place="wa/districts/bainbridge-island-fire-department",
        measure="employees",
        category="Fire",
        period="2022-03",
        kind="other",
        note="The 48 employees include 39 firefighters and 9 other staff.",
    ),
    dict(
        place="ny/new-york",
        measure="employees",
        category="",
        period="2022-03",
        kind="other",
        note="This count includes public school employees. A separate school district employs them in many other cities.",
    ),
]
ARCHIVES = {
    2015: "annual-apes/2015_downloadable_data.zip",
    2017: "2017_individual_unit_files.zip",
    2022: "2022%20COG-E%20Individual%20Unit%20Files.zip",
    2025: "2025_individual_unit_files.zip",
}
# Skip parent totals for police, fire and education when using their parts.
CODES = dict(
    zip(
        range(5, 1486, 40),
        "000 023 029 025 - 062 162 - 024 124 005 044 001 087 079 032 040 022 081 080 061 050 059 091 092 093 094 - - 012 112 - 018 016 021 052 090 089".split(),
        strict=True,
    )
)


def equivalents(path):
    state = defaultdict(dict)
    with zipfile.ZipFile(path) as z, z.open("GOVSEMPTIMESERIES.dat") as f:
        for r in csv.DictReader(io.TextIOWrapper(f, encoding="latin1"), delimiter="|"):
            if r["GOVTYPE"] != "002" or r["ST"] == "00" or r["YEAR"] not in ("2022", "2025"):
                continue
            code = CODES[int(r["AGG_DESC"][2:])]
            if code == "-" or r["FTE_F"]:
                continue
            state[int(r["YEAR"]), r["ST"]][code] = int(r["FTE"])
    return state


def category(code):
    if code not in CODES.values():
        raise ValueError(code)
    return "" if code == "000" else PURPOSE.get(code[1:], "Other services")


def estimated(flag):
    if flag not in "CKRTUVZ ABDGJIPQSX":
        raise ValueError(flag)
    return flag in "ABDGJIPQSX"


def records(z, y, cross, fte):
    yy = y % 100
    states = {}
    if y >= 2019:
        with z.open(f"{yy}empid.txt") as f:
            states = {
                r[207:213].decode(): r[109:111].decode() for r in f if r[2:14] == b"0" * 12 and r[:2] != b"00"
            }
        if len(states) != 50:
            raise ValueError(len(states))
    with z.open(f"{yy}empst.txt") as f:
        for uid, lines in groupby(f, lambda b: b[:14]):
            parts = defaultdict(lambda: [0, 0, 0, False])
            codes = set()
            pid = None
            detail = defaultdict(lambda: [0, 0, 0, False])
            for raw in lines:
                line = raw.decode("ascii")
                key = line[74:80] if y >= 2019 else cross[uid]
                code = line[17:20]
                if code in codes or (pid and pid != key):
                    raise ValueError(line)
                codes.add(code)
                pid = key
                if y == 2015 and line[31] == "I":
                    # Four rows have an undocumented flag and contain only zeroes.
                    if any(int(line[i:j]) for i, j in ((20, 30), (32, 44), (46, 56), (58, 70), (84, 94))):
                        raise ValueError(line)
                    continue
                cat = category(code)
                for name, start in (("full_time", 20), ("part_time", 46)):
                    count = int(line[start : start + 10])
                    flag = estimated(line[start + 11])
                    add(parts, "employees", cat, count, flag)
                    if not cat:
                        add(parts, name, "", count, flag)
                    add(
                        parts, "payroll", cat, int(line[start + 12 : start + 24]), estimated(line[start + 25])
                    )
                    if cat and y == 2015:
                        add(detail, name, "", count, flag)
                if y < 2019:
                    flag = any(estimated(line[i]) for i in (31, 57, 83))
                    add(parts, "fte", cat, int(line[84:94]), flag)
            if "000" not in codes:
                raise ValueError(uid)
            if y == 2015:
                # The 2015 totals only carry Z (sum). Keep the estimates inside those sums visible.
                for (metric, cat), cell in parts.items():
                    if cat:
                        d = detail[metric, ""]
                        d[:3] = [a + b for a, b in zip(d[:3], cell[:3])]
                        d[3] |= cell[3]
                for key, cell in detail.items():
                    if cell[0] != parts[key][0]:
                        raise ValueError((uid, key))
                    parts[key] = cell
            if pid in states:
                values = fte[y, states[pid]]
                if "000" not in values:
                    raise ValueError(pid)
                for code, value in values.items():
                    add(parts, "fte", category(code), value, True)
            yield pid, f"{y}-03-31", parts


def editions(proof):
    path = fetch(proof, "crosswalk", "gov-finances/data/PID_GID_Crosswalk.txt")
    with path.open("rb") as f:
        cross = {r[7:21]: r[:6].decode() for r in f}
    fte = equivalents(fetch(proof, "summary", "apes/data/api_dataset/GOVSEMPTIMESERIES.zip"))
    for year, filename in ARCHIVES.items():
        with zipfile.ZipFile(fetch(proof, f"units{year}", f"apes/datasets/{year}/{filename}")) as z:
            yield year, records(z, year, cross, fte)


def receipts(proof, ids):
    for year, place, amount in [
        (2017, "wa", 155755),
        (2022, "wa", 161386),
        (2025, "wa", 181400),
        (2017, "ca", 532804),
        (2022, "ca", 560569),
        (2025, "ca", 614172),
        (2022, "ak", 26405),
    ]:
        st, name = {"wa": ("53", "Washington"), "ca": ("06", "California"), "ak": ("02", "Alaska")}[place]
        row = f"02|{st}|0400000US{st}|{name}||EP0005|Total - All Government Employment Functions|002|State|{year}|"
        proof["totals"].append(
            dict(
                says=f"{name} state government employees",
                doc="summary",
                file="GOVSEMPTIMESERIES.dat",
                row=row,
                column="TOT_EMP",
                as_printed=str(amount),
                adds_up=dict(place=place, measure="employees", period=prefix(year), category="*"),
            )
        )
    for y, pid, uid, m, v in [
        (2015, "184255", "48201702100000", "full_time", 10039),
        (2015, "184255", "48201702100000", "fte", 11495),
        (2017, "184255", "48201702100000", "fte", 11889),
        (2017, "105885", "20301000700000", "fte", 5),
        (2022, "208351", "23301701200000", "part_time", 24),
        (2022, "158997", "48401801100000", "full_time", 46),
        (2022, "194463", "02200200100000", "full_time", 8662),
        (2022, "194647", "06201600100000", "full_time", 13229),
        (2022, "209716", "48101701700000", "full_time", 14392),
        (2022, "166534", "22301100400000", "full_time", 1733),
        (2022, "194805", "33203100100000", "full_time", 419310),
        (2022, "183396", "48501701700000", "full_time", 5437),
        (2025, "226349", "05000000000000", "full_time", 464815),
        (2025, "227543", "48000000000000", "full_time", 129992),
    ]:
        proof["checks"].append(
            dict(
                place=ids[pid],
                measure=m,
                period=prefix(y),
                doc=f"units{y}",
                file=f"{y % 100}empst.txt",
                row=uid + "   000",
                column={"full_time": "21-30", "part_time": "47-56", "fte": "85-94"}[m],
                as_printed=str(v),
            )
        )


def without_the_pay_of_one(path):
    """A state's table as it can be downloaded. The rule is the one that every reader of it uses."""
    sys.path.insert(0, str(HERE.parents[2]))
    from engine import source

    with gzip.open(path, "rt", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    while hidden := source.pay_of_one(rows, SOURCE["measures"]):
        rows = [r for r in rows if tuple(r[k] for k in source.KEY) not in hidden]
    raw = io.BytesIO()
    with gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=9) as gz, io.TextIOWrapper(gz, encoding="utf-8", newline="") as text:
        out = csv.DictWriter(text, HEADER, lineterminator="\n")
        out.writeheader()
        out.writerows(rows)
    return raw.getvalue()


def verify_and_package(proof, folder, writers):
    expect = {}
    for check in proof["checks"] + proof["totals"]:
        r = check.get("adds_up", check)
        key = (r["place"], r["measure"], r["period"], r.get("category", ""))
        expect[key] = int(check["as_printed"]) * check.get("times", 1)
    actual = Counter()
    for state in {k[0].split("/")[0] for k in expect}:
        with gzip.open(folder / (state + ".csv.gz"), "rt", newline="") as f:
            reader = csv.reader(f)
            if next(reader) != HEADER:
                raise ValueError(state)
            for place, metric, cat, _, period, value, _, _, _ in reader:
                key = place, metric, period, cat
                if key in expect:
                    actual[key] += int(value)
                total = place, metric, period, "*"
                if cat and total in expect:
                    actual[total] += int(value)
    errors = [(k, v, actual.get(k)) for k, v in expect.items() if actual.get(k) != v]
    if errors:
        raise ValueError(errors)
    path = OUTPUT / "figures.zip"
    with zipfile.ZipFile(path, "w") as z:
        for state in sorted(writers):
            filename = state + ".csv.gz"
            z.writestr(zipfile.ZipInfo("figures/" + filename), without_the_pay_of_one(folder / filename))
    SOURCE["files"] = dict(
        name=path.name, size=path.stat().st_size, url="", sha256=hashlib.sha256(path.read_bytes()).hexdigest()
    )
    save("proof.json", proof)
    save("notes.json", NOTES)
    save("source.json", SOURCE)
    print(len(expect), "checks passed", SOURCE["files"])


if __name__ == "__main__":
    export()
