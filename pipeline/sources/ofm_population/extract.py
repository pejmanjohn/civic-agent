"""Rebuild April 1 populations from the OFM archive and current release."""
from __future__ import annotations

import io
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import government_id, write_source

BASE = "https://ofm.wa.gov/wp-content/uploads/sites/default/files/public/dataresearch/pop/april1/"
CURRENT = BASE + "ofm_april1_population_final.xlsx"
ARCHIVE = BASE + "hseries/ofm_april1_postcensal_estimates_pop_1960-present.xlsx"
SID = "ofm_population"


def workbook(url):
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=45) as response:
        book = zipfile.ZipFile(io.BytesIO(response.read()))
    sheets = {s.get("name"): s.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
              for s in ET.fromstring(book.read("xl/workbook.xml")).iterfind(".//{*}sheet")}
    if set(sheets) != {"Population", "Notations" if url == CURRENT else "Readme"}:
        raise ValueError(f"Unexpected OFM sheets {sheets}")
    paths = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    strings = ["".join(s.itertext()).strip() for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    sheet = ET.fromstring(book.read("xl/" + paths[sheets["Population"]]))
    rows = []
    for row in sheet.iterfind(".//{*}row"):
        cells = {}
        for c in row.findall("{*}c"):
            v = c.findtext("{*}v", "")
            cells[c.get("r").rstrip("0123456789")] = strings[int(v)] if c.get("t") == "s" else v
        if cells.get("A") == "Line":
            columns = {}
            for col, title in cells.items():
                match = re.match(r"(20\d\d)\s+(.*)", " ".join(title.split()))
                if match and int(match[1]) >= 2010:
                    year = int(match[1])
                    alternate = year in (2010, 2020) and "Census" not in title
                    columns[col] = (year, alternate)
        elif cells.get("A", "").isdigit() and cells["B"] != ".":
            rows.append((cells["B"], cells["C"], cells["D"], cells))
    if Counter(r[0] for r in rows) != Counter({"1":39, "2":39, "3":39, "4":289, "100":1, "200":1, "300":1}):
        raise ValueError("OFM geography counts changed")
    if len(set(columns.values())) != len(columns):
        raise ValueError("Duplicate population columns")
    print(list(sheets), len(rows), "rows", list(columns.values()))
    return {key: [(kind, county, name, int(cells[col])) for kind, county, name, cells in rows]
            for col, key in columns.items()}


def main():
    with ThreadPoolExecutor(2) as pool:
        archive, current = pool.map(workbook, (ARCHIVE, CURRENT))
    latest = max(current)[0]
    if latest < 2026 or set(current) != {(y, False) for y in range(2020, latest + 1)}:
        raise ValueError("Check current OFM years")
    if set(archive) != {(y, False) for y in range(2010, latest + 1)} | {(2010, True), (2020, True)}:
        raise ValueError("Check archive years")
    if any(archive[k] != v for k, v in current.items()):
        raise ValueError("Current and archived populations disagree. Check revisions.")
    governments = {}
    figures = []
    for (year, alternate), rows in sorted((archive | current).items()):
        values = Counter()
        places = defaultdict(set)
        incorporated = Counter()
        published = {}
        for kind, county, name, count in rows:
            if kind in ("100", "200", "300", "3"):
                published[kind, county] = count
            if kind in ("1", "2", "4", "100"):
                level = {"1":"county", "2":"county", "4":"city", "100":"state"}[kind]
                if level == "city":
                    name = name.removesuffix(" (part)")
                    incorporated[county] += count
                elif level == "county":
                    name = county + " County"
                else:
                    name = "Washington"
                gid = government_id(level, name)
                measure = "population_unincorporated" if kind == "2" else "population"
                values[gid, measure] += count
                if level != "state":
                    places[gid].add(county)
                governments[gid] = dict(id=gid, name=name, kind=level, county=", ".join(sorted(places[gid])))
        for (kind, county), value in published.items():
            if kind == "3":
                gid = government_id("county", county)
                if incorporated[county] != value or values[gid, "population_unincorporated"] + value != values[gid, "population"]:
                    raise ValueError(f"{year} {county} population mismatch")
        sums = (sum(v for (gid, m), v in values.items() if gid.startswith("county:") and m == "population"),
                sum(v for (_, m), v in values.items() if m == "population_unincorporated"),
                sum(v for (gid, _), v in values.items() if gid.startswith("city:")))
        expected = tuple(published[k, "State"] for k in ("100", "200", "300"))
        if sums != expected or len(values) != 360:
            raise ValueError(f"{year} {sums} vs {expected}, {len(values)} figures")
        print(year, "alternate" if alternate else "main", sums, "vs OFM", expected)
        for (gid, measure), value in values.items():
            figures.append(dict(government_id=gid, measure_id=measure + ("_postcensal" if alternate else ""),
                                category="", period_type="calendar_year", period=str(year), value=value,
                                status="final", data_through=""))
    source = dict(id=SID, title="April 1 population", publisher="Washington Office of Financial Management",
                  url=CURRENT, archive_url=ARCHIVE, retrieved_at=date.today().isoformat(),
                  data_through=f"{latest}-04-01", update_cadence="Annual",
                  covers=f"Washington, all 39 counties and 281 cities and towns, 2010 through {latest}. "
                         "OFM revised 2021 after the census. Annexations and revisions can affect annual changes.",
                  leaves_out="No service boundaries for special districts. County totals include cities. "
                             "A city that crosses county lines appears once with its full population.")
    measures = []
    for key, label, definition in [
        ("population", "Population", "All residents on April 1, including city residents in each county total."),
        ("population_unincorporated", "Unincorporated population", "County residents outside cities and towns on April 1."),
    ]:
        for suffix, extra, text in [
            ("", "", "OFM census counts in 2010 and 2020, including OFM adjustments. Other years use estimates."),
            ("_postcensal", " (prior census estimate)", "Separate OFM estimates for 2010 and 2020 based on the preceding census. Use population measures without this suffix for the census counts."),
        ]:
            measures.append(dict(id=key + suffix, label=label + extra, definition=definition + " " + text,
                                 basis="count", unit="people", source_id=SID))
    write_source(source, measures, figures, list(governments.values()))
    print(len(governments), "governments,", len(figures), "figures")


if __name__ == "__main__":
    main()
