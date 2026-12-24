"""NAEP main assessments and NAEP's own pairwise tests for public schools."""
import json
from itertools import product
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import write_source

STATE = dict(id="wa", name="Washington", kind="state", county="")

API = "https://www.nationsreportcard.gov/Dataservice/GetAdhocData.aspx?type="
SNAPSHOTS = "https://nces.ed.gov/nationsreportcard/subject/publications/stt2024/pdf/"
RECENT = [f"{year}R3" for year in (*range(2003, 2020, 2), 2022, 2024)]
MATH = ["1990R2", "1992R2", "1996R2", "1996R3", "2000R2", "2000R3"]
READ = ["1992R2", "1994R2", "1998R2", "1998R3", "2002R3"]
EARLY = {("mathematics", 4): MATH, ("mathematics", 8): MATH,
         ("reading", 4): READ + ["2000R2", "2000R3"], ("reading", 8): READ}
WA_EARLY = {("mathematics", 4): ["1996R2"], ("mathematics", 8): ["1996R2"],
            ("reading", 4): ["1994R2", "1998R2", "1998R3", "2002R3"],
            ("reading", 8): ["1998R2", "1998R3", "2002R3"]}
STATS = {"score": "MN:MN", "proficient": "ALC:AP"}
SIG = {"HIGHER": 1, "LOWER": -1, "EQUAL": 0}
SAMPLES = {"R2": " without accommodations", "R3": ""}


def query(test, stat, comparison):
    subject, grade = test
    scale = "MRPCM" if subject == "mathematics" else "RRPCM"
    places = "WA,NP" if comparison == "juris" else "WA"
    years = ",".join(EARLY[test] + RECENT)
    return (f"{API}sigacross{comparison}&subject={subject}&grade={grade}&subscale={scale}"
            f"&variable=TOTAL&jurisdiction={places}&stattype={STATS[stat]}&Year={years}")


def fetch(link):
    with urlopen(Request(link, headers={"User-Agent": "civic-data-client/1.0"}), timeout=35) as response:
        data = json.load(response)
    if data["status"] != 200:
        raise ValueError(link)
    return data["result"]


def measures():
    for stat, name, unit, detail in [
        ("score", "average score", "index", "Mean on a 0 to 500 scale. Compare within one grade and subject."),
        ("proficient", "percent at or above NAEP Proficient", "percent",
         "Includes Advanced. NAEP Proficient means solid performance on challenging material. "
         "It differs from state grade-level standards."),
    ]:
        for suffix, place in [("", "Washington"), ("_us", "United States")]:
            yield dict(id=f"naep_{stat}{suffix}", label=f"{place} public schools, {name}", unit=unit,
                       basis="context", source_id="national_test", definition=f"{place} public schools. {detail} "
                       "Early results marked without accommodations use a different sample. Do not average samples.")
        for kind, other in [("nation", "US public schools"), ("change", "an earlier Washington assessment")]:
            yield dict(id=f"naep_{stat}_{kind}_sig", label=f"Washington {name} compared with {other}",
                       unit="index", basis="context", source_id="national_test",
                       definition=f"NAEP test of Washington public schools against {other}. "
                       "1 means significantly higher, -1 significantly lower and 0 no statistically significant "
                       "difference. The period is the tested year. The category names any earlier comparison year.")


def extract(test, stat, gaps, changes):
    subject, grade = test
    label = f"Grade {grade} {'math' if subject == 'mathematics' else 'reading'}"
    wa, us = {}, {}
    figures = []

    def add(key, sample, value, reference=""):
        category = label + SAMPLES[sample[4:]]
        if reference:
            category += f" compared with {reference[:4]}" + SAMPLES[reference[4:]]
        figures.append(dict(government_id="wa", measure_id=f"naep_{stat}{key}", category=category,
                            period_type="calendar_year", period=sample[:4], value=value, status="final", data_through=""))

    samples = set(EARLY[test] + RECENT)
    if len(gaps) != 2 * len(samples) or len(changes) != len(samples) * (len(samples) - 1):
        raise ValueError((test, stat, len(gaps), len(changes)))
    for r in gaps + changes:
        if (r["grade"], r["subject"], r["statType"], r["variable"]) != (
                grade, "MAT" if subject == "mathematics" else "RED", STATS[stat], "TOTAL"):
            raise ValueError(r)
    for r in gaps:
        if r["focalJurisdiction"] != "WA":
            continue
        sample = str(r["year"]) + r["sample"]
        if r["targetJurisdiction"] != "NP" or not r["isTargetStatDisplayable"]:
            raise ValueError(r)
        us[sample] = r["targetValue"]
        add("_us", sample, us[sample])
        if r["isFocalStatDisplayable"]:
            wa[sample] = r["focalValue"]
            add("", sample, wa[sample])
            if not r["isSigDisplayable"]:
                raise ValueError(r)
            add("_nation_sig", sample, SIG[r["sig"]])
    if set(us) != samples or set(wa) != set(WA_EARLY[test] + RECENT):
        raise ValueError((test, stat, us.keys(), wa.keys()))

    pairs = set()
    for r in changes:
        if r["focalYear"] <= r["targetYear"] or not r["isSigDisplayable"]:
            continue
        now = str(r["focalYear"]) + r["focalSample"]
        then = str(r["targetYear"]) + r["targetSample"]
        if r["jurisdiction"] != "WA" or (r["focalValue"], r["targetValue"]) != (wa[now], wa[then]):
            raise ValueError(r)
        pairs.add((now, then))
        add("_change_sig", now, SIG[r["sig"]], then)
    if pairs != {(a, b) for a in wa for b in wa if a[:4] > b[:4]}:
        raise ValueError(f"Missing NAEP comparisons for {test} {stat}")
    return figures


def main():
    links = {key: query(*key) for key in product(EARLY, STATS, ("juris", "year"))}
    with ThreadPoolExecutor(5) as pool:
        results = dict(zip(links, pool.map(fetch, links.values())))
    figures = []
    for test, stat in product(EARLY, STATS):
        figures.extend(extract(test, stat, results[test, stat, "juris"], results[test, stat, "year"]))
    files = {f"{s}{g}_{stat}_{kind}": u for ((s, g), stat, kind), u in links.items()}
    for (subject, grade), expected in zip(EARLY, [(238, 237, 40), (274, 272, 30), (216, 214, 32), (259, 257, 31)]):
        report = "2024219" if subject == "mathematics" else "2024220"
        files[f"{subject}{grade}_snapshot"] = f"{SNAPSHOTS}{report}WA{grade}.pdf"
        category = f"Grade {grade} {'math' if subject == 'mathematics' else 'reading'}"
        current = {r["measure_id"]: r["value"] for r in figures if r["period"] == "2024"
                   and r["category"] == category}
        actual = tuple(round(current[k]) for k in ("naep_score", "naep_score_us", "naep_proficient"))
        if actual != expected or current["naep_score_nation_sig"] != 0:
            raise ValueError((category, actual, expected))
        print(category, actual)
    source = dict(id="national_test", title="National Assessment of Educational Progress",
                  publisher="National Center for Education Statistics", url="https://www.nationsreportcard.gov/api_documentation.aspx",
                  retrieved_at=date.today().isoformat(), data_through="2024", files=files,
                  covers="Main NAEP public school math and reading in grades 4 and 8. National public (NP) and "
                  "Washington (WA), all students. NAEP tests each gap and every pair of Washington years. "
                  "R2 samples did not allow accommodations. R3 samples did. Keep the two versions separate.",
                  leaves_out="No private schools, individual pupils or untested years. A sample of students takes "
                  "each assessment. An insignificant gap does not establish equal performance.",
                  update_cadence="Usually every two years")
    write_source(source, list(measures()), figures, [STATE])
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
