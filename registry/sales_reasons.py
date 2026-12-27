"""What a sales tax that changes on January 1, 2027 is for, in Washington and Missouri, into registry/sales-reasons.json.

The two states print their new rates in a list that doesn't say why, and what each change is for in their notices. Washington has a notice for each city and county that adds a
tax, with every place that pays it. Missouri has one paper with a sentence for each change and, under it, every place with all of its districts. This reads both, and writes each
notice once: who added the tax or lets it end, how much, what for, the state's own words, the address, and the places. For every place whose rate changes in the lists of the two
states (places/<state>/taxes-sales-rates), the parts have to add up to that change, or nothing is written.

    python3 -I registry/sales_reasons.py <folder for the downloads, outside the repository>
"""
import csv
import html
import json
import re
import subprocess
import sys
import time
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
DAY, WAS, NOW = "2027-01-01", "2026-Q4", "2027-Q1"
WASHINGTON = "https://dor.wa.gov/taxes-rates/sales-use-tax-rates/local-sales-use-tax"
MISSOURI = "https://dor.mo.gov/taxation/business/tax-types/sales-use/tax-cards/multiletter-jan-2027.pdf"
PARTS = {"one-hundredth of one percent": "0.01", "one-tenth of one percent": "0.1", "one-eighth percent": "0.125", "one-quarter percent": "0.25", "three-eighths percent": "0.375",
         "one-half percent": "0.5", "one percent": "1", "one and three-quarters percent": "1.75", "two percent": "2"}
HOW_MUCH = "|".join(sorted(PARTS, key=len, reverse=True))
# The state's words for a purpose, and ours. A purpose that isn't here stops the program, so that somebody reads it.
WHAT_FOR = [("services assisting children and their families", "services for children and their families"), ("transportation services", "transportation"),
            ("local law enforcement programs", "local law enforcement"), ("criminal justice purposes, fire protection purposes, or both", "criminal justice, fire protection or both"),
            ("ambulance district sales", "ambulance service"), ("fire protection district sales", "fire protection"), ("capital improvements sales tax", "building projects"),
            ("public mass transportation sales tax", "public transportation"), ("general county sales tax", ""), ("general sales tax", ""), ("general city sales tax", ""), ("city sales tax", "")]
WASHINGTONS = {"Children and Family Services": 0, "Transportation Benefit District": 1, "Transportation Benefits District": 1, "Local Law Enforcement Programs": 2, "Public Safety": 3}


def fetch(url, folder):
    path = folder / re.sub(r"[^\w.-]+", "_", unquote(url.split("//", 1)[1]))
    if not path.exists():
        subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "60", "-A", "civic-data-client/1.0", "-o", path, url], check=True)
        time.sleep(0.4)
    return path


def text(path):
    out = subprocess.run(["pdftotext", "-layout", path, "-"], check=True, capture_output=True, text=True).stdout
    return out.replace("ﬁ", "fi").replace("ﬀ", "ff").replace("ﬂ", "fl")


def one_line(t):
    return re.sub(r"\s+", " ", t).strip()


def codes(state):
    """Which code of the state's list is which place, as its record read it."""
    proof = json.loads((ROOT / "places" / state / "taxes-sales-rates" / "proof.json").read_text(encoding="utf-8"))
    return {code: place for spec in proof["replay"] for code, place in spec["places"].items()}


def washington(folder):
    page = fetch(WASHINGTON, folder).read_text(encoding="utf-8")
    start = page.index("Effective January 1, 2027")
    part, place_of = page[start:page.index("Lodging rate change notices", start)], codes("wa")
    for link in re.findall(r'href="([^"]+/Q127_[^"]+\.pdf)"', part):
        if "flyer" in link:
            continue
        url = html.unescape(link if link.startswith("http") else "https://dor.wa.gov" + link)
        full = one_line(text(fetch(url, folder)))
        if "the local sales tax rate for these facilities has not changed" in full:
            continue
        who = re.match(r"Local sales tax change: ((?:City|Town) of [A-Z][\w ]*?|[A-Z][\w ]*? County) (?=" + "|".join(WASHINGTONS) + ")", full).group(1)
        words = re.search(r"(Effective January 1, 2027, .*?\.) Businesses must collect", full).group(1).replace("one- tenth", "one-tenth")
        raises = re.findall(rf"({HOW_MUCH}) \(\.\d+\)(?: for ([A-Z][\w ]*?)(?= and will| for a total|, |\.))?", words)
        assert raises and (len(raises) == 1 or all(name for _, name in raises)), (url, words)
        used = re.search(r"The tax will be used for (.*?)\.$", words).group(1)
        named = [WHAT_FOR[WASHINGTONS[n]] for n in WASHINGTONS if n in full.split("Effective", 1)[0]]
        assert named and all(said in used for said, _ in named), (url, used)
        places = sorted({place_of[c.lstrip("0")] for c in re.findall(r"(?<![\d.])(\d{4})(?=\s+\.\d{4})", full) if c.lstrip("0") in place_of})
        parts = [{"points": PARTS[much], "for": (WHAT_FOR[WASHINGTONS[name]] if name else named[0])[1]} for much, name in raises]
        yield dict(state="wa", who=re.sub(r"^(?:City|Town) of ", "", who), kind="county" if who.endswith("County") else "city", parts=parts, words=words, url=url, places=places)


def missouri(folder):
    full, place_of = text(fetch(MISSOURI, folder)), codes("mo")
    paid, whole, last, sentences, open_ = defaultdict(set), {}, None, [], ""
    for raw in full.split("\n"):
        line = raw.strip()
        row = re.match(r"(.+?)\s{2,}(\d{5}-\d{3}-\d{3})\s+\d", line)
        if row:
            last = row.group(2)
            paid[last].add(row.group(1).strip())
        elif not line or "Page " in line or re.search(r"\s{8,}", line):
            open_ = open_ and (sentences.append(open_) or "")
            last = last if not re.match(r"Jurisdiction Name", line) else None
        elif line.upper() == line and last and not open_:
            paid[last].update(name.strip() for name in line.split("~"))
            whole[last] = f"{whole.get(last, '')} {line}"
        elif open_ or re.search(r"\b(?:is|has|have) \w", line):
            open_ = f"{open_} {line}".strip()
    said = {}
    for s in sentences:
        for each in re.split(r"(?<=\.) (?=[A-Z])", one_line(s)):
            found = re.match(rf"(.+?) (is imposing|is expiring|has repealed) (?:a|an|the existing|an additional|a new)?\s*(?:additional )?({HOW_MUCH}) \([\d/.]+%\) (.+?)\.$", each)
            if found and "sales" in found.group(4) and "local use tax" not in found.group(4) and "domestic utilities" not in found.group(4) and "district use tax" not in found.group(4) and "imposing the existing" not in each:
                said[each] = found
    for each, found in said.items():
        who, verb, much, what = found.groups()
        # A district's name can run over two lines, and one stands there as "PINEVILLE FIR". A county's or a city's has to stand there alone: Lewis County isn't its ambulance district.
        name, long = who.upper(), who.endswith("District")
        at = sorted({place_of[c] for c, names in paid.items() if c in place_of and (name in names or long and (name in one_line(whole.get(c, "")) or any(n.endswith(" FIR") and name.startswith(n) for n in names)))})
        if not at:
            continue  # A district of a few shops, which no list of cities and counties has.
        ours = next((mine for theirs, mine in WHAT_FOR if theirs in what), None)
        assert ours is not None or "community improvement" in what or "port improvement" in what, each
        if ours is None:
            continue
        yield dict(state="mo", who=who, kind="county" if who.endswith("County") else "district" if who.endswith("District") else "city", parts=[{"points": ("" if verb == "is imposing" else "-") + PARTS[much], "for": ours}],
                   words=each, url=MISSOURI, places=at)


def adds_up(place, notices):
    """What the parts of its notices come to. A city's own cent for children comes off the county's: both have a notice, and people pay it once."""
    mine = [(n["kind"], p) for n in notices if place in n["places"] for p in n["parts"]]
    twice = [p for kind, p in mine if p["for"] == WHAT_FOR[0][1]]
    return sum(Decimal(p["points"]) for _, p in mine) - (Decimal(twice[0]["points"]) if len(twice) == 2 else 0)


def rates(state):
    """{place: by how many points each of its rates changes}. A city in two counties has two rates."""
    found = defaultdict(lambda: defaultdict(dict))
    with (ROOT / "places" / state / "taxes-sales-rates" / "figures.csv").open(encoding="utf-8", newline="") as stream:
        for r in csv.DictReader(stream):
            found[r["place"]][r["category"]][r["period"]] = Decimal(r["value"])
    return {place: {part: v[NOW] - v[WAS] for part, v in parts.items() if NOW in v and WAS in v} for place, parts in found.items()}


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    notices, right, left = [*washington(folder), *missouri(folder)], [], []
    for place, by in sorted({**rates("wa"), **rates("mo")}.items()):
        told = adds_up(place, notices)
        if any(by.values()) or told:
            (right if by and all(b == told for b in by.values()) else left).append(place)
    for place in left:
        by = {**rates("wa"), **rates("mo")}[place]
        print("  left out:", place, {k: str(v) for k, v in by.items()}, "and its notices come to", adds_up(place, notices))
    kept = set(right)
    notices = [{**n, "places": at} for n in notices for at in [[p for p in n["places"] if p in kept]] if at]
    out = {"about": "What each sales tax is for that changes on the day below, by the notices of the two states. Made by registry/sales_reasons.py. In every place here the parts add up to the change in the state's own list of rates. Where a city and its county both have a notice for children and families, people pay that cent once.",
           "day": DAY, "notices": notices}
    (ROOT / "registry" / "sales-reasons.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(len(notices), "notices for", len(right), "places. Left out:", len(left))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
