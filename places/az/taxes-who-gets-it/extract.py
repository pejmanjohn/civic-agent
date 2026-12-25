"""Rebuild the figures: who gets the property tax in two Arizona counties and nine cities and towns.

    python3 -I extract.py [folder with the downloads] [folder to write to]

Maricopa County prints one book with every body's rate and levy, and one sheet with the whole rate a home pays in each area. Pima County
prints a table of who gets what. Maricopa's two are PDFs, so this needs pdftotext.
"""
import csv
import html
import json
import re
import subprocess
import sys
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / ".downloads"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
URLS = {d["id"]: d["url"] for d in json.loads((HERE / "proof.json").read_text(encoding="utf-8"))["documents"]}
SCHOOLS, COLLEGE, COUNTY, HALL, SPECIAL = "Schools", "Community college", "County", "City or town", "Special districts"
HIGH = {"Buckeye": "06201", "Glendale": "06205", "Phoenix": "06210", "Tempe": "06213", "Tolleson": "06214", "Agua Fria": "06216"}
MOST_APART = 5
UNSURE = {
    "Apache Junction": "nearly all of it is in Pinal County", "Queen Creek": "a fifth of it is in Pinal County",
    "Wickenburg": "a quarter of it is in Yavapai County", "Fountain Hills": "its sanitary district isn't on the county's sheet",
    "Carefree": "a fire district may cover it", "Cave Creek": "a fire district may cover it", "Youngtown": "a fire district may cover it",
}


def fetch(doc):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / doc
    if not path.exists():
        request = urllib.request.Request(URLS[doc], headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_bytes(response.read())
    return path


def lines(doc):
    return subprocess.run(["pdftotext", "-layout", str(fetch(doc)), "-"], check=True, capture_output=True).stdout.decode("utf-8", "replace").split("\n")


def book():
    """Every body in Maricopa's book: {number: [name, rate this year, levy this year]}. Last year's columns stand to the right."""
    bodies, now = {}, None
    for line in lines("maricopa-levy"):
        head = re.match(r"^\s*(\d{5})\s+(\S.*?)(?:\s{2,}|$)", line)
        if head:
            # Two state lines inside a school district's block have numbers of their own.
            inside = now and re.match("0[57]", now) and re.search("Local Aid|Minimum School Tax", head[2])
            now = now if inside else head[1]
            bodies.setdefault(now, [head[2].strip(), 0.0, 0])
        rate = re.search(r"(?<![\d,.])\d{1,4}(?:,\d{3})*\.\d{2,4}(?!\d)", line)
        if now and rate and "PER $100" not in line:
            before = re.findall(r"(?<![\w#.\-])(\d{1,3}(?:,\d{3})+|\d+|-)(?=\s)", line[45:rate.start()] + " ")
            bodies[now][1] += float(rate[0].replace(",", ""))
            bodies[now][2] += int(before[-1].replace(",", "")) if before and before[-1] != "-" else 0
    return bodies


def who(number):
    return (COUNTY if number in ("02309", "14900", "15555") else COLLEGE if number == "08230" else HALL if number.startswith("045")
            else SCHOOLS if re.match("0[567]|3000", number) else SPECIAL)


def towns(bodies):
    """What a home pays to each body, for each $100 of taxable value, in every school district of a town."""
    rate = lambda *numbers: sum(bodies[n][1] for n in numbers)
    schools = {int(m[1]): n for n, (name, *_) in bodies.items() if n[:2] in ("05", "07") and (m := re.search(r"#\s*(\d+)", name))}
    halls = {re.split(r",| \(", name)[0].strip(): n for n, (name, *_) in bodies.items() if n.startswith("045")}
    found = defaultdict(dict)
    for line in lines("maricopa-rate"):
        if not re.match(r"^\s*\d{6}\s", line):
            continue
        _, school, high, town, primary, home, secondary = re.split(r"\s{2,}", line.strip())[:7]
        number = re.search(r"#\s*(\d+)", school)
        if town not in halls or not number:
            continue
        primary, home, secondary = float(primary), float(home), float(secondary)
        parts = {COUNTY: rate("02309", "14900", "15555"), COLLEGE: rate("08230"), HALL: rate(halls[town]), SPECIAL: rate("11900", "10555", "14755"),
                 SCHOOLS: rate(schools[int(number[1])]) + sum(rate(n) for name, n in HIGH.items() if high.startswith(name))}
        # What is left has to be nothing, or the rate of one of the two career schools, or the sheet and the book disagree.
        left = primary + secondary - sum(parts.values())
        career = min((0, rate("30001"), rate("30002")), key=lambda r: abs(left - r))
        if abs(left - career) > 0.0015:
            print(f"left out: {town} in {school}, the sheet and the book are {left:.4f} apart")
            found[town][school] = None
            continue
        # The state pays part of the school tax on a home. The sheet prints the primary rate with and without that part.
        parts[SCHOOLS] += career - (primary - home)
        found[town][school] = parts
    for town, areas in sorted(found.items()):
        if town in UNSURE:
            print(f"left out: {town}, {UNSURE[town]}")
            continue
        if None in areas.values():
            print(f"left out: {town}, one of its areas doesn't add up")
            continue
        shares = {a: {k: 100 * v / sum(p.values()) for k, v in p.items()} for a, p in areas.items()}
        apart = {a: max(abs(mine[k] - other[k]) for other in shares.values() for k in mine) for a, mine in shares.items()}
        middle = min(apart, key=apart.get)
        if apart[middle] > MOST_APART:
            print(f"left out: {town}, its school districts are {apart[middle]:.0f} points apart")
            continue
        print(f"{town}: {middle}, and no other is more than {apart[middle]:.1f} points away")
        yield town, areas[middle]


def pima():
    text = html.unescape(re.sub(r"<[^>]+>", " ", fetch("pima-shares").read_text(encoding="utf-8", errors="replace")))
    table = re.search(r"Fiscal Year 2024/2025\s+Property Tax Levy/Category\s+Dollars Levied(.*?)Total\s+\$([\d,]+)", text, re.S)
    parts = Counter()
    for name, amount in re.findall(r"([A-Z][A-Za-z ()]+?)\s+\$([\d,]+)", table[1]):
        kind = (COLLEGE if name == "Pima College" else SCHOOLS if name == "School Districts" else HALL if name == "Cities and Towns"
                else COUNTY if name.startswith("County") and "Improvement" not in name else SPECIAL)
        parts[kind] += int(amount.replace(",", ""))
    if sum(parts.values()) != int(table[2].replace(",", "")):
        raise ValueError(f"Pima: the parts make {sum(parts.values()):,}, and the county prints {table[2]}")
    return parts


def export():
    bodies, rows = book(), []
    # A city whose rate is printed as 0.0000 charges nothing, and that is worth a row.
    add = lambda place, measure, part, value, doc: (value or part == HALL) and rows.append([place, measure, part, "tax_year", "2024", value or 0, "final", "", doc])
    maricopa = Counter()
    for number, (_, _, levy) in bodies.items():
        maricopa[who(number)] += levy
    for place, parts, doc in (("az/maricopa-county", maricopa, "maricopa-levy"), ("az/pima-county", pima(), "pima-shares")):
        for part, value in parts.items():
            add(place, "levied", part, value, doc)
    for town, parts in towns(bodies):
        for part, value in parts.items():
            add("az/" + town.lower().replace(" ", "-"), "rate", part, round(value, 4), "maricopa-levy")
    with (OUT / "figures.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(sorted(rows))
    return rows


if __name__ == "__main__":
    print(len({r[0] for r in export()}), "places")
