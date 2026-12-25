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
    "52": "Libraries",
    "61": "Parks and recreation",
    "80": "Water and sewer",
    "91": "Water and sewer",
    "92": "Electricity and gas",
    "93": "Electricity and gas",
    "23": "Running the government",
    "29": "Running the government",
    "31": "Running the government",
    **dict.fromkeys("67 68 74 75 77 79".split(), "Public assistance"),
}


# The Bureau's file of 2024 says that the last six Texas districts of the alphabet paid back nearly all their bonds that year. For
# Ysleta that is $849 million, more than it spent in all. The state's list, tx/taxes-debt, still has the bonds one by one.
NOT_PAID_BACK = {
    "tx/schools/" + name
    for name in "wylie-independent-school-district-taylor-county yoakum ysleta zapata-county zavalla zephyr".split()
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
    """{number in the Bureau's list: our id}, and the kind of each place whose years are judged."""
    result, judged = {}, {}
    for path in sorted(REGISTRY.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                pid = r.get("census_id")
                if not pid:
                    continue
                if pid in result:
                    raise ValueError(f"Duplicate Census ID {pid}")
                result[pid] = r["id"]
                if r["kind"] in ("city", "town", "county", "district"):
                    judged[r["id"]] = r["kind"]
    if not result:
        raise ValueError(f"Missing registry at {REGISTRY}")
    return result, judged


def starts():
    """The day each school district started, for those since 2014. The Bureau can keep an old district's number for the new one it
    merged into, and what the old one did isn't the new one's."""
    with (REGISTRY / "evidence" / "district-starts.tsv").open(encoding="utf-8", newline="") as f:
        return {r["place"]: r["started"] for r in csv.DictReader(f, delimiter="\t")}


def summed(items):
    """What one year of a place holds: services, dollars spent, taken in and borrowed, and whether the Bureau filled in most of the spending."""
    spent = {k: v for k, v in items.items() if k[0] in "EFGIJLMQS" and k not in ("E27", "F27", "M27")}
    size = sum(abs(v) for v, _ in spent.values())
    return dict(
        services=len({k[1:] if k[0] in "EFG" else k[0] for k, (v, _) in spent.items() if v}),
        spent=sum(v for v, _ in spent.values()),
        guessed=2 * sum(abs(v) for v, filled in spent.values() if filled) > size,
        came=sum(v for k, (v, _) in items.items() if k[0] in "TABCDU"),
        borrowed=sum(items[k][0] for k in ("24T", "29U") if k in items),
    )


def unfit(kind, state, years):
    """{year: why} for the years of one place that can't be all it spent. registry/rulers.md has the numbers behind each limit: how often
    a year is wrong beside the state's own count, and how often the same rule fires where the state itself hands in every number."""
    # In New Jersey all 12 years that this throws out were wrong beside the state's budgets. Elsewhere so wide a rule throws out good years.
    of_income, of_another = (0.6, 0.9) if state == "nj" or kind == "district" else (0.4, 0.5)
    found = {}
    for year, a in years.items():
        rest = [b for y, b in years.items() if y != year and b["spent"] > 0]
        if a["spent"] < 0 or a["came"] < 0:
            found[year] = BELOW
        if a["spent"] <= 0 or a["came"] < 0 or a["guessed"]:
            continue
        fewer = any(2 * a["services"] <= b["services"] and a["spent"] < 0.8 * b["spent"] for b in rest)
        less = a["spent"] < of_income * a["came"] and any(a["spent"] < of_another * b["spent"] for b in rest)
        if kind != "district" and (fewer or less):      # Half of its services missing says nothing about a district: many have two.
            found[year] = PART
        elif less or a["spent"] >= 3 * (a["came"] + a["borrowed"]):
            found[year] = FAR_OFF
    return found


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
    (ids, judged), started = places(), starts()
    proof = dict(documents=[], totals=[], checks=[])
    held = defaultdict(dict)
    for year, records in editions(dict(documents=[])):
        for pid, through, items in records:
            if ids.get(pid) in judged and through and through >= started.get(ids[pid], ""):
                held[ids[pid]][year] = summed(items)
    not_whole = {place: found for place, years in held.items() if (found := unfit(judged[place], place[:2], years))}
    folder = CACHE / "figures"
    folder.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        writers = {}
        owed = set()
        for year, records in editions(proof):
            counts = Counter()
            seen = set()
            for pid, through, items in records:
                parts = added(items, year)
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
                why = not_whole.get(place, {}).get(year)
                if why:
                    counts[why] += 1
                    for name, metric in ((why, "spending"), ("Taken in", "revenue")):
                        value, total, imputed, flag = parts.get((metric, ""), (0, 0, 0, False))
                        writer.writerow([place, "not_whole", name, PERIOD, prefix(year), value, "estimated" if imputed * 2 > total else "final", through, document(metric, year)])
                        counts["rows"] += 1
                    parts = {k: v for k, v in parts.items() if k[0] in ("debt", "borrowed")}
                for (metric, cat), (value, total, imputed, flag) in sorted(parts.items()):
                    # Only when Census filled in more than half of it. The share says how much it filled in of the others.
                    status = "estimated" if flag and (not total or imputed * 2 > total) else "final"
                    doc = document(metric, year)
                    if metric == "debt" and cat != "Short term" and year == 2024 and place in NOT_PAID_BACK:
                        counts["debt that the state contradicts"] += 1
                        continue
                    writer.writerow([place, metric, cat, PERIOD, prefix(year), value, status, through, doc])
                    counts["rows"] += 1
                    if metric == "debt" and not cat:
                        owed.add((place, prefix(year)))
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
    proof["replay"] = list(replay(proof))
    verify_and_package(proof, folder, writers, NOTES + list(doubtful(owed)))


PERIOD = "fiscal_year"
PART, FAR_OFF, BELOW = "Spent, probably only a part", "Spent, far from what came in", "Spent, with a total below zero"


def prefix(y):
    return f"FY{y}"


def document(metric, year):
    return f"units{year}"


SHARES = {"spending": "Spending", "revenue": "Money in", "debt": "Debt"}


def measure(record, label, definition, unit="usd"):
    return dict(
        record=record,
        label=label,
        definition=definition,
        unit=unit,
        basis="filed_actual" if unit == "usd" else "context",
    )


SOURCE = dict(
    title="What the government collected, spent and owed",
    publisher="U.S. Census Bureau",
    url="https://www.census.gov/data/datasets/2024/econ/local/public-use-datasets.html",
    records=["spending", "taxes"],
    covers="Finances for 2017, 2022 and the 2024 survey, before adjusting for inflation. FY2022 covers Seattle through December 2021 and its schools through August 2022. Census checks statewide figures. It has not reviewed these local sums or trends. Reporting errors can affect comparisons.",
    leaves_out="Census asks most small governments only in years ending in 2 and 7. Missing figures or closing dates stay out. A year that holds only part of a place's money is under a name of its own. Estimated means Census filled in more than half. In 2022 Census removed insurance funds from income and spending and excluded some debt issued for others.",
    beside="This covers the whole government. See spending-schools for school accounts and services-government-jobs for March payroll.",
    retrieved="2026-12-24",
    updates="Yearly, about two years after the year shown.",
    next="2027-07-31",
    license="public record",
    measures={
        "spending": measure(
            "spending",
            "Spending",
            "Includes buildings and interest. A separate district may run schools, water or libraries. From 2022 it counts payments into a government's own pension fund, so don't compare 2017 with later years. Beside the states' own lists, fire protection is off by a quarter or more for 1 city in 10.",
        ),
        "revenue": measure(
            "taxes",
            "Money in",
            "Excludes borrowing. Beside the states' own lists, the property tax of 1 city in 3 is off by a quarter or more. Sales tax covers specific goods and gross receipts too. Fees include utility bills. Everything else includes other taxes, investments and money from local governments.",
        ),
        "debt": measure(
            "taxes",
            "Debt at year end",
            "Long-term and short-term borrowing still owed, also for utilities, without future pension payments. A drop in 2022 can reflect a change in which debts Census counts. Beside the states' own lists in Texas and Minnesota, 1 city in 6 is off by two times or more. Too high for Wisconsin.",
        ),
        "capital": measure(
            "spending",
            "Buildings, equipment and land",
            "Part of spending. Buying one fire engine or replacing a school can make one year look unusually high. Do not add this to the total again.",
        ),
        "borrowed": measure(
            "taxes",
            "Long-term debt issued",
            "New long-term borrowing during the year. It can replace older debt. It does not count as income.",
        ),
        "estimated_share": measure(
            "spending",
            "Share Census estimated",
            "Percent of the named total that Census filled in. Above 50% means most was estimated. Count negative items at their size before subtracting. Shown for totals with flagged items and a measurable base.",
            "percent",
        ),
        "not_whole": measure(
            "spending",
            "Spending in a year that doesn't look whole",
            "What the file has for a year that doesn't look like all a place spent, so it isn't in Spending or Money in. Either many services of another year are missing, or it spent far less or far more than came in.",
        ),
    },
)

# Technical documentation for 2022: "There will be a one-time series break for most expenditure categories. All direct expenditures
# save for assistance and subsidies and interest on general debt will now include any government contributions to its own social
# insurance trust system." A note on `us` is about every place in the file.
OWN_PENSION_FUND = ["", "Colleges", "Electricity and gas", "Fire", "Health and hospitals", "Housing", "Jails and courts", "Libraries",
                    "Other services", "Parks and recreation", "Police", "Roads", "Running the government", "Schools", "Transit", "Water and sewer"]
NOTES = [
    dict(
        place="us",
        measure="spending",
        category=category,
        period="FY2022",
        kind="moved",
        note="From 2022 the Census Bureau counts payments into a government's own pension fund as spending. Part of a change from 2017 is only that.",
    )
    for category in OWN_PENSION_FUND
] + [
    dict(
        place="mi/soo-township",
        measure="spending",
        category="Fire",
        period="FY2022",
        kind="other",
        note="Of the $600,000 for fire protection, $549,000 went to buildings, equipment or land. The other $51,000 paid for operations.",
    ),
    dict(
        place="ny/new-york",
        measure="spending",
        category="",
        period="FY2022",
        kind="other",
        note="The city's spending includes its public schools. In Seattle a separate district runs the schools.",
    ),
    dict(
        place="wa/districts/bainbridge-island-fire-department",
        measure="spending",
        category="",
        period="FY2022",
        kind="other",
        note="The district spent $10,621,000 on fire protection and $458,000 on interest. Both are in this total.",
    ),
]


# Debt set beside each city's own audit, in millions of dollars. Wisconsin, December 2021: Appleton 185.8 and here 282.0, Wausau
# 191.9 and 305.9, Madison 807.4 and 1,148.1, Oshkosh 336.4 and 565.5, Green Bay 219.4 and 302.1, Marshfield 89.273 and 132.478,
# which is the audit with its utility and other business debt of 43.205 a second time. Racine 178.889 and Kaukauna 135.505 match.
# From 2017 to 2022 the middle city, town or county there grew 1.2 to 1.5 times, and 0.9 in the country. Its schools and special
# districts did not. Kentucky, June 2024: Danville 70.5 and 107.7, Covington 79.5 and 190.5, Louisville 666.4 and 4,439.3.
# Kentucky, June 2022: Danville 68.6 and 42.1, Covington 67.7 and 119.9, Louisville 634.0 and 539.0.
# Elsewhere: Las Vegas 532.07 in both, Spokane 461.6 and 461.2, Des Moines 664.4 and 693.7, Raleigh 1,371.5 and 1,393.8 before
# notes that wait for bonds, Duluth 153.5 and 130.9.
WISCONSIN = "Probably too high. Beside the audits of 8 Wisconsin cities, this count was 1.4 to 1.7 times as much in 6, and matched in 2. It seems to add water and sewer debt twice."
KENTUCKY = "Probably too high. In Danville, Covington and Louisville the 2024 count is 1.5 to 6.7 times what the city's own audit says."
KENTUCKY_2022 = "In the 3 Kentucky cities we set beside their own audits, the 2022 count was 0.6 to 1.8 times what the audit says."
OWN_AUDITS = {
    ("ky/louisville", "FY2022"): "The count says $539 million, and the city's audit says $634 million in bonds and notes. The next count jumps to $4.4 billion, so don't set the two side by side.",
    ("ky/louisville", "FY2024"): "The count says $4.4 billion. The city's audit says $666 million in bonds and notes. The count may include separate bodies, such as the sewer district, which owed $2.7 billion.",
    ("ky/covington", "FY2022"): "The count says $120 million, and the city's audit $67.7 million. The count lists all its bonds and notes as short-term debt, and most of them again as long-term debt.",
    ("ky/danville", "FY2022"): "The count says $42.1 million, and the city's audit says $68.6 million in bonds and notes. The next count jumps to $107.7 million, so don't set the two side by side.",
    ("ky/covington", "FY2024"): "The count says $190 million, and the city's audit $79.5 million. The count lists its bonds and notes as short-term debt and again as long-term debt.",
}

# Debt that is right as counted, and that somebody else repays. The audit: note on special assessment debt with no city commitment.
OTHERS_REPAY = {("ca/irvine", period): "The city's audit for June 2022 says it isn't liable for this debt. It borrowed for property owners in certain neighborhoods, and they repay it."
                for period in ("FY2022", "FY2024")}


def doubtful(owed):
    """A note on every debt total that audits show can't be trusted. `owed` holds (place, period) for each debt total."""
    for place, period in sorted(owed):
        note = OWN_AUDITS.get((place, period))
        if not note and place.count("/") == 1 and period != "FY2017":  # a city, town or county
            if place.startswith("wi/"):
                note = WISCONSIN
            elif place.startswith("ky/") and period == "FY2024" and not place.endswith("-county"):
                note = KENTUCKY
            elif place.startswith("ky/") and period == "FY2022":
                note = KENTUCKY_2022
        if note:
            yield dict(place=place, measure="debt", category="", period=period, kind="as_filed", note=note)
        if (place, period) in OTHERS_REPAY:
            yield dict(place=place, measure="debt", category="", period=period, kind="other", note=OTHERS_REPAY[place, period])


def classify(k, y):
    a, n = k[0], k[1:]
    if k in ("E27", "F27", "M27", "Z00", "Z01", "19U", "19T", "61V", "34T", "39U") or a == "W":
        return
    if k in ("44T", "49U", "64V"):
        return "debt", "Short term" if k == "64V" else "Long term"
    if k in ("24T", "29U"):
        return "borrowed", ""
    if a in "XY":
        if y >= 2022 or k in ("Y07", "Y08", "Y21", "Y61"):
            return
        if k in ("X40", "X80", "Y05", "Y06", "Y14", "Y53"):
            return "spending", "Other services"
        return "revenue", "Everything else"
    if a == "T":
        if k == "T01":
            return "revenue", "Property tax"
        if 9 <= int(n) <= 19:
            return "revenue", "Sales tax"
        if k in ("T40", "T41"):
            return "revenue", "Income tax"
    if a == "A" and k != "A90":
        return "revenue", "Fees and charges"
    if a == "B":
        return "revenue", "From the federal government"
    if a == "C":
        return "revenue", "From the state"
    if a in "ADTU":
        return "revenue", "Everything else"
    if a == "I":
        return "spending", "Interest on debt"
    if a in "LMQS":
        return "spending", "Payments to other governments"
    if a in "EFGJ":
        return "spending", PURPOSE.get(n, "Other services")
    raise ValueError(k)


def records(z, y):
    dates = {}
    with z.open(next(n for n in z.namelist() if "Fin_PID" in n)) as f:
        for r in f:
            uid = r[:12]
            md = r[140:144].decode().strip()
            if not md:
                dates[uid] = None
                continue
            # School finance follows the school year, including August and September closings.
            school = (
                uid[2:3] == b"5"
                and r[138:140] != b"04"
                and (
                    (uid[:2] in (b"48", b"53", b"31") and md == "0831")
                    or (uid[:2] in (b"01", b"11") and md == "0930")
                )
            )
            end = y - 1 if md > "0630" and not school else y
            dates[uid] = f"{end}-{md[:2]}-{md[2:]}"
    # The state government is a single unit. These level 2 codes are missing from its unit file.
    extra = defaultdict(dict)
    with z.open(next(n for n in z.namelist() if "statetypepu" in n)) as f:
        for r in f:
            if r[2:3] == b"2" and (r[4:5] == b"X" or r[4:7] == b"T18"):
                extra[r[:2]][r[4:7].decode()] = (int(r[8:20]), False)
    with z.open(next(n for n in z.namelist() if "modp" in n)) as f:
        for uid, lines in groupby(f, lambda r: r[:12]):
            items = {}
            for line in lines:
                k = line[12:15].decode()
                if (
                    k in items
                    or int(line[27:31]) != y
                    or line[31:].strip() not in (b"R", b"I", b"M", b"S", b"A", b"N")
                ):
                    raise ValueError(line)
                items[k] = (int(line[15:27]), line[31:32] == b"I")
            if uid[2:3] == b"0":
                for k, v in extra[uid[:2]].items():
                    items.setdefault(k, v)
            yield uid[6:].decode(), dates[uid], items


def added(items, y):
    """One year of a place, added up by measure and category."""
    parts = defaultdict(lambda: [0, 0, 0, False])
    for k, (v, flag) in items.items():
        pair = classify(k, y)
        if not pair:
            continue
        m, cat = pair
        add(parts, m, "", v * 1000, flag)
        if cat:
            add(parts, m, cat, v * 1000, flag)
        if k[0] in "FG":
            add(parts, "capital", "", v * 1000, flag)
    return parts


def editions(proof):
    for year in (2017, 2022, 2024):
        suffix = "s" if year == 2024 else ""
        rel = f"gov-finances/tables/{year}/{year}_Individual_Unit_File{suffix}.zip"
        with zipfile.ZipFile(fetch(proof, f"units{year}", rel)) as z:
            yield year, records(z, year)


def receipts(proof, ids):
    fetch(proof, "summary2017", "gov-finances/tables/2017/17slsstab1.xlsx")
    fetch(proof, "summary", "gov-finances/data/api_dataset/GOVSLOCALFINTIMESERIES.zip")
    for year, place, m, amount, cell in [
        (2017, "wa", "spending", 56042354, "IK77"),
        (2017, "wa", "revenue", 63125622, "IK15"),
        (2022, "wa", "spending", 67509837, "LF0090"),
        (2022, "ca", "revenue", 467481413, "LF0001"),
        (2024, "ca", "spending", 520734957, "LF0090"),
        (2024, "ak", "debt", 5721235, "LF0231"),
        (2024, "wa", "revenue", 73890503, "LF0001"),
    ]:
        if year == 2017:
            loc = dict(doc="summary2017", sheet="2017_US_WY", cell=cell)
        else:
            st, name = {"wa": ("53", "Washington"), "ca": ("06", "California"), "ak": ("02", "Alaska")}[place]
            label = dict(
                LF0090="Expenditure - Total",
                LF0001="Revenue - Total Revenue",
                LF0231="Debt - Total Debt Outstanding",
            )[cell]
            loc = dict(
                doc="summary",
                file="GOVSLOCALFINTIMESERIES.dat",
                row=f"{year}|02|{st}|0400000US{st}|{name}||{cell}|{label}|002|State|",
                column="AMOUNT",
            )
        proof["totals"].append(
            dict(
                says=f"{place.upper()} state government {m}, thousands of dollars",
                **loc,
                as_printed=str(amount),
                times=1000,
                adds_up=dict(place=place, measure=m, period=prefix(year), category="*"),
            )
        )
    for y, pid, k, v in [
        (2017, "194463", "T01", 528814),
        (2017, "105885", "T01", 1449),
        (2017, "184255", "T01", 543943),
        (2017, "105885", "E61", 39),
        (2022, "208351", "T01", 202),
        (2022, "194647", "T01", 539872),
        (2022, "166534", "T01", 285220),
        (2022, "194805", "49U", 127158571),
        (2022, "158997", "49U", 11500),
        (2022, "176394", "T01", 937352),
        (2022, "183396", "C89", 808006),
        (2022, "190499", "E62", 86),
        (2022, "164569", "E52", 4826),
        (2024, "162236", "E52", 120931),
        (2024, "209716", "64V", 168600),
        (2024, "226349", "49U", 163730277),
        (2024, "184255", "T01", 906343),
        (2024, "227543", "64V", 12005),
    ]:
        m, cat = classify(k, y)
        file = next(d["url"].split("/")[-1] for d in proof["documents"] if d["id"] == f"units{y}")
        with zipfile.ZipFile(CACHE / file) as z:
            member = next(n for n in z.namelist() if "modp" in n)
        proof["checks"].append(
            dict(
                place=ids[pid],
                measure=m,
                category=cat,
                period=prefix(y),
                doc=f"units{y}",
                file=member,
                row=pid + k,
                column="16-27",
                as_printed=str(v),
                times=1000,
            )
        )


def replay(proof):
    """Every service that is only sums of the codes in one file. "Other services" also holds codes that move between years."""
    documents = {d["id"]: d["url"].split("/")[-1] for d in proof["documents"]}
    for year in (2017, 2022, 2024):
        with zipfile.ZipFile(CACHE / documents[f"units{year}"]) as z:
            member = next(n for n in z.namelist() if "modp" in n)
        yield dict(doc=f"units{year}", file=member, fixed=dict(id=[7, 12], item=[13, 15], dollars=[16, 27]), id_column="id", matches="census_id",
                   category_column="item", categories={a + code: name for code, name in PURPOSE.items() for a in "EFGJ"},
                   columns=dict(spending="dollars"), adds=True, period=prefix(year), times=1000)


def verify_and_package(proof, folder, writers, notes):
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
            z.writestr(zipfile.ZipInfo("figures/" + filename), (folder / filename).read_bytes())
    SOURCE["files"] = dict(
        name=path.name, size=path.stat().st_size, url="", sha256=hashlib.sha256(path.read_bytes()).hexdigest()
    )
    save("proof.json", proof)
    save("notes.json", notes)
    save("source.json", SOURCE)
    print(len(expect), "checks passed", SOURCE["files"])


if __name__ == "__main__":
    export()
