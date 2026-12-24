"""Rebuild the Legislature's highway and ferry lists from checked PDF transcripts."""

import collections
import concurrent.futures
import datetime
import gzip
import hashlib
import json
import re
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import contract  # noqa: E402

INDEX = "https://fiscal.wa.gov/statebudgets/TransportationEnactedProjectLists.aspx"
PROGRAMS = {
    "I": "Highway improvements",
    "P": "Highway preservation",
    "W": "Ferries",
    "D": "Highway facilities",
    "Q": "Traffic operations",
    "T": "Tacoma Narrows",
}
NUMBER = r"(?:-?[\d,]+|-)"
TAIL = re.compile(r"((?:\s+" + NUMBER + r"){4,})\s*$")


def parse(year, text):
    program = law = ""
    totals = {}
    rows = []
    for page, body in enumerate(text.split("\f"), 1):
        # Poppler splits three IDs from their titles and joins two more.
        body = re.sub(
            r"(?m)^( *\d{3} +L(?:4000013|2000246|4000010)) *\n +", r"\1 ", body
        )
        body = body.replace("410524ESR ", "410524E SR ").replace(
            "00MMRWCMIDDLE", "00MMRWC MIDDLE"
        )
        body = re.sub(r"\(([0-9,]+)\)", r"-\1", body) if year == 2003 else body
        lines = body.replace("‐", "-").replace("−", "-").splitlines()
        for i, line in enumerate(lines):
            line = line.strip()
            tail = TAIL.search(line)
            if year == 2003:
                if "Transportation Project List -" in line:
                    law = line.split(" - ")[-1]
                section = re.match(
                    r"^(Improvement|Preservation|Ferry|Tacoma Narrows|Local Roads|Rail|Facilities|Special Advanced Technology) Projects?\b",
                    line,
                )
                if section:
                    program = {
                        "Improvement": "I",
                        "Preservation": "P",
                        "Ferry": "W",
                        "Tacoma Narrows": "T",
                    }.get(section[1], "")
            else:
                section = (
                    re.search(r"\(([A-Z])\):?(?=\s*[-\d,]*\s|$)", line)
                    if "Public Transportation (V)" in line
                    or "Program" in line
                    or "Facilities (" in line
                    or "Operations Capital (" in line
                    else None
                )
                if section:
                    program = section[1]
            # Page 38 carries one last vessel row under the next section's header.
            if year == 2010 and "944478B" in line:
                program = "W"
            if program not in PROGRAMS or not tail:
                continue
            value = tail[1].split()[-1]
            if value == "-":
                continue
            dollars = int(value.replace(",", "")) * 1000
            if section:
                totals[program, law] = dollars
                continue
            start = line[: tail.start()].strip()
            if year == 2003:
                match = re.fullmatch(r"(?:(\d{3})\s+)?(.+?)\s*\(([^()]+)\)", start)
                if not match:
                    continue
                route, name, pin = match.groups()
            else:
                if start.startswith(("L1000030 ", "L1000031 ", "L1100048 ")):
                    start = ".. " + start
                match = re.match(
                    r"^(\d{2,3}|\.\.)\s+(STUDY [34]|PED (?:1|BK)|SR 17|PK RIDE|[A-Z]{3} +(?:PH|TERM|KEY|T)\b|\S+)\s+(.+)",
                    start,
                )
                if not match:
                    continue
                route, pin, name = match.groups()
                name = re.split(r"[£\x01\x02]|\s+R\s+", name)[0].rstrip()
                if year in (2010, 2011) or year >= 2014:
                    name = re.sub(r"\s+\d{2}(?:, *\d{1,2})*,?$", "", name)
                if year == 2005:
                    name = re.sub(r"(?<=[A-Z])\d{2}(?:,\d{2})+$", "", name)
                name = re.split(r"\s{2,}", name)[0]
                for more in lines[i + 1 : i + 5]:
                    if (
                        not more.strip()
                        or TAIL.search(more)
                        or re.match(r"^ *\d{3} +L\d+", more)
                        or len(more) - len(more.lstrip()) < 8
                    ):
                        break
                    if re.fullmatch(r"[\d, ]+", more.strip()):
                        continue
                    name += " " + re.split(r"\s{2,}", more.strip())[0]
            rows.append(
                dict(
                    year=year,
                    page=page,
                    program=program,
                    law=law,
                    route=route,
                    pin=" ".join(pin.upper().split()),
                    title=name,
                    dollars=dollars,
                )
            )
    return rows, totals


def move_ahead(text):
    """The 2022 supplement numbers its lines. It does not give project numbers."""
    rows, totals = [], {}
    program = ""
    for line in text.splitlines():
        section = re.search(r"\(Program ([A-Z])\)", line)
        if section:
            program = section[1]
        if program not in PROGRAMS:
            continue
        if line.strip().startswith("Program " + program + " Total"):
            totals[program, ""] = int(line.split()[-1].replace(",", "")) * 1000
        m = re.match(
            r"^\s*(\d+)\.\s+(.+?)\s{2,}(?:[\d, ]+|Multiple|Statewide)\s+[\d,]+\s+([\d,]+)\s*$",
            line,
        )
        if m:
            rows.append(
                dict(
                    year=2022,
                    page=1,
                    program=program,
                    law="",
                    route=None,
                    pin=None,
                    line=int(m[1]),
                    title=m[2],
                    dollars=int(m[3].replace(",", "")) * 1000,
                )
            )
    return rows, totals


def download(url):
    request = urllib.request.Request(
        url, headers={"User-Agent": "civic-data-client/1.0"}
    )
    with urllib.request.urlopen(request, timeout=40) as response:
        return response.read()


MEASURES = {
    "road_project_list": (
        "Listed project total",
        "enacted_budget",
        "Total printed in the enacted list for this project number, including future years. Scope and funding sources can change.",
    ),
    "road_program_list": (
        "Listed program or reserve",
        "enacted_budget",
        "Ongoing work, recurring preservation, packages and reserves. The number of years funded can change.",
    ),
    "road_other_list": (
        "Other transportation lines",
        "enacted_budget",
        "Unclassified or administrative amounts. Excluded from project comparisons.",
    ),
    "road_2003_new": (
        "2003 new law, state funds only",
        "enacted_budget",
        "New law through 2011-13. A number can also appear under current law.",
    ),
    "road_2003_current": (
        "2003 current law",
        "enacted_budget",
        "Current law through 2011-13. Do not join to a new law line as one cost.",
    ),
    "road_2015_package": (
        "Connecting Washington package",
        "enacted_budget",
        "2015 NL-1 funding through 2029-31. Separate from the earlier May list. The same number can appear in both.",
    ),
    "road_2022_package": (
        "Move Ahead WA package",
        "enacted_budget",
        "2022 NL-1 non-CCA funding over 16 years. May add money to existing projects. Line numbers apply only to this document.",
    ),
    "wsdot_cost": (
        "WSDOT cost estimate",
        "forecast",
        "Estimate displayed on the program website in the observation year.",
    ),
    "wsdot_funding": (
        "WSDOT funding",
        "context",
        "Funding shown on a program page in the observation year. May cover several project numbers.",
    ),
    "wsdot_completion": (
        "Cost at opening",
        "filed_actual",
        "Rounded cost WSDOT reported at operational completion. Closeout work can continue.",
    ),
    "ibr_cost": (
        "Interstate Bridge estimate",
        "forecast",
        "Joint Washington and Oregon year-of-expenditure estimate, shown under Washington for context. The core is part of the full program.",
    ),
    "sound_transit_budget": (
        "Sound Transit project budget",
        "enacted_budget",
        "Budget reported in a dated Sound Transit release. Years without observations are omitted.",
    ),
    "sound_transit_cost": (
        "Sound Transit project estimate",
        "forecast",
        "Estimated cost including supporting vehicles and maintenance facilities.",
    ),
    "sound_transit_low": (
        "Sound Transit estimate, low end",
        "forecast",
        "Lower end of the published estimate range at the named stage.",
    ),
    "sound_transit_high": (
        "Sound Transit estimate, high end",
        "forecast",
        "Upper end of the published estimate range at the named stage.",
    ),
}


def classify(row, programs):
    title = row["title"]
    if (
        row["pin"] in programs
        or row["pin"].endswith(" PH")
        or re.search(
            r"program support|reserve|set.aside|systemwide|statewide|placeholder|direct project support|"
            r"preservation|preventive maintenance|pavement management|emergency (relief|repairs)|"
            r"region ?wide|^fish passage|^asphalt|^chip seal|^concrete roadways|"
            r"\bP[123]\b|minor works|project support|paving program|subprogram",
            title,
            re.I,
        )
    ):
        return "program"
    if (
        row["dollars"] <= 0
        or row["route"] in ("997", "998", "999")
        or re.search(
            "administrat|planning and|miscellaneous|overhead|debt service|contingency|reduction|indirect|sales tax|^other ",
            title,
            re.I,
        )
    ):
        return "other"
    if row["route"] not in (None, "..", "00", "000") or re.search(
        r"\b(terminal|tml|ferry|vessel|MV|M/V|bridge|interchange|ramp|park and ride|highway|road)\b|\b(SR|I|US)[ -]?\d",
        title,
        re.I,
    ):
        return "project"
    return "other"


def figure(gov, measure, category, year, value):
    return dict(
        government_id=gov,
        measure_id=measure,
        category=category,
        period_type="calendar_year",
        period=str(year),
        value=value,
        status="final",
        data_through="",
    )


def main():
    import agencies

    manifest = json.loads((HERE / "lists.json").read_text())
    transcripts = json.loads(
        gzip.decompress((HERE / "transcripts.json.gz").read_bytes())
    )
    years = ["2003"] + [str(y) for y in range(2005, 2027)]
    for year in ("2015", "2022"):
        years.insert(years.index(year) + 1, year + "NL1")
    if list(manifest) != years or list(transcripts) != years:
        raise ValueError("Incomplete list inventory")
    urls = (
        [INDEX]
        + [m["url"] for m in manifest.values()]
        + sorted({c[4] for c in agencies.CITATIONS})
    )
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        pages = dict(zip(urls, pool.map(download, urls)))
    estimates = list(agencies.checked(pages))
    reviews = json.loads((HERE / "review.json").read_text())
    programs = {
        pin
        for review in reviews
        if review["kind"] == "Program"
        for pin in review["pins"]
    }
    projects = {}
    for year, m in manifest.items():
        url, transcript = m["url"], transcripts[year]
        if (
            hashlib.sha256(pages[url]).hexdigest() != m["sha256"]
            or transcript.count("\f") != m["pages"]
        ):
            raise ValueError(
                f"New PDF or incomplete transcript for {year}. Review before replacing."
            )
        rows, published = (
            move_ahead(transcript)
            if year == "2022NL1"
            else parse(int(year[:4]), transcript)
        )
        if (
            len(rows) != m["rows"]
            or {" ".join(k).strip(): v for k, v in published.items()} != m["totals"]
        ):
            raise ValueError(f"Changed row count or control totals for {year}")
        sums = collections.Counter()
        for row in rows:
            key = (row["program"] + " " + row["law"]).strip()
            sums[key] += row["dollars"]
            row["list"] = year
            pin = row["pin"] or f"{year} line {row['line']}"
            if year == "2015NL1" and pin == "I5OTC1A1":
                row["title"] = "I-5 Marine View Drive to SR 528"
            project = projects.setdefault(pin, dict(history=[]))
            project["category"] = f"{row['title']} ({pin})"
            project["history"].append(row)
        if set(sums) != set(m["totals"]):
            raise ValueError(f"Program coverage changed for {year}")
        for k, amount in sums.items():
            if amount - m["totals"][k] != m["differences"].get(k, 0):
                raise ValueError(f"{year} {k}: {amount} versus {m['totals'][k]}")
    figures, notes = [], []
    for pin, project in projects.items():
        # Keep a placeholder in the program bucket even if a later name drops that word.
        if project["history"][0]["pin"] is None:
            kind = "package"
        else:
            kinds = {classify(r, programs) for r in project["history"]}
            kind = next(k for k in ("program", "project", "other") if k in kinds)
        for row in project["history"]:
            row["kind"] = kind
            row["measure"] = (
                "road_2003_" + row["law"].split()[0].lower()
                if row["law"]
                else "road_" + kind + "_list"
            )
            if row["list"].endswith("NL1"):
                row["measure"] = f"road_{row['year']}_package"
            f = figure(
                "wa", row["measure"], project["category"], row["year"], row["dollars"]
            )
            figures.append(f)
            for review in reviews:
                if pin in review["pins"] and review.get("year") == row["year"]:
                    notes.append(
                        dict(
                            government_id="wa",
                            measure_id=row["measure"],
                            category=f["category"],
                            period=f["period"],
                            kind="series_break",
                            note=review["decision"],
                        )
                    )
    for row in estimates:
        if row.get("pin"):
            projects[row["pin"]]["completion"] = row
        gov = "special:0987" if row["measure"].startswith("sound_transit") else "wa"
        figures.append(
            figure(gov, row["measure"], row["title"], row["year"], row["dollars"])
        )
    source = dict(
        id="road_projects",
        title="Highway and ferry project lists and selected agency estimates",
        publisher="Washington Legislature, WSDOT, Interstate Bridge Replacement Program and Sound Transit",
        url=INDEX,
        retrieved_at=datetime.date.today().isoformat(),
        data_through="2026",
        covers="All Projects documents for 2003 and 2005 to 2026 and the 2015 and 2022 NL-1 packages. Highway improvements, preservation, facilities, traffic operations and ferry capital. Session year, in nominal dollars. The printed total is not an appropriation for that year or a final bill.",
        leaves_out="No 2004 all-project list on the index. Excludes local programs, transit and rail sections. No county or completion column. Funding horizons change. Project type is a screening rule. Only selected agency updates and changes in scope were reviewed.",
        update_cadence="After each session. Review the PDF and agency citations before refreshing.",
        lists=manifest,
        agencies=estimates,
        programs=PROGRAMS,
    )
    measures = [
        dict(
            id=k,
            label=label,
            basis=basis,
            unit="usd",
            definition=definition,
            source_id=source["id"],
        )
        for k, (label, basis, definition) in MEASURES.items()
    ]
    governments = [
        dict(id="wa", kind="state", name="Washington", county=""),
        dict(id="special:0987", kind="special", name="Sound Transit", county=""),
    ]
    contract.write_source(source, measures, figures, governments, notes)
    with (HERE / "projects.json").open("w") as stream:
        json.dump(projects, stream, ensure_ascii=False, separators=(",", ":"))
        stream.write("\n")
    saved = contract.read_source(HERE)
    errors = contract.problems([saved])
    if errors:
        raise ValueError(errors[:5])
    # Independent controls from 2026-2, in thousands. Check the serialized dollars.
    for program, printed in [("I", 34161040), ("W", 6768810), ("P", 16739046)]:
        categories = {
            p["category"]
            for p in projects.values()
            for r in p["history"]
            if r["year"] == 2026 and r["program"] == program
        }
        actual = sum(
            int(f["value"])
            for f in saved["figures"]
            if f["period"] == "2026"
            and f["category"] in categories
            and f["measure_id"].startswith("road_")
        )
        if actual != printed * 1000:
            raise ValueError((program, actual, printed * 1000))
        print(program, actual, printed * 1000)
    print(
        sum(p["history"][0]["pin"] is not None for p in projects.values()),
        "numbers,",
        len(figures),
        "figures",
    )


if __name__ == "__main__":
    main()
