"""NAEP average scores in every state, and NAEP's own tests of Washington against Mississippi and Louisiana."""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import write_source

API = "https://www.nationsreportcard.gov/Dataservice/GetAdhocData.aspx?type="
STATES = ("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND "
          "OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC").split()
YEARS = [2013, 2015, 2017, 2019, 2022, 2024]
CLOSE = {"MS": "Mississippi", "LA": "Louisiana"}
SIG = {"HIGHER": 1, "LOWER": -1, "EQUAL": 0}
TESTS = {(s, g): f"Grade {g} {'math' if s == 'mathematics' else 'reading'}" for s in ("mathematics", "reading") for g in (4, 8)}


def query(kind, test, places):
    subject, grade = test
    scale = "MRPCM" if subject == "mathematics" else "RRPCM"
    return (f"{API}{kind}&subject={subject}&grade={grade}&subscale={scale}&variable=TOTAL&jurisdiction={','.join(places)}"
            f"&stattype=MN:MN&Year={','.join(f'{y}R3' for y in YEARS)}")


def fetch(link):
    with urlopen(Request(link, headers={"User-Agent": "civic-data-client/1.0"}), timeout=55) as response:
        data = json.load(response)
    if data["status"] != 200:
        raise ValueError(link)
    return data["result"]


def main():
    links = {}
    for test in TESTS:
        links["scores", test] = query("data", test, STATES + ["NP"])
        links["gaps", test] = query("sigacrossjuris", test, ["WA", *CLOSE])
        links["changes", test] = query("sigacrossyear", test, list(CLOSE))
    eighth = ("mathematics", 8)
    for kind in ("data", "sigacrossvalue"):
        links[kind, eighth] = query(kind, eighth, ["NP"]).replace("variable=TOTAL", "variable=GENDER")
    with ThreadPoolExecutor(4) as pool:
        results = dict(zip(links, pool.map(fetch, links.values())))
    figures = []

    def add(measure, category, year, value):
        figures.append(dict(government_id="wa", measure_id=measure, category=category, period_type="calendar_year",
                            period=str(year), value=value, status="final", data_through=""))

    for test, label in TESTS.items():
        measure = "states_" + label.lower().replace(" ", "_")
        seen = {}
        for r in results["scores", test]:
            if not r["isStatDisplayable"]:
                raise ValueError(r)
            name = "United States" if r["jurisdiction"] == "NP" else r["jurisLabel"]
            seen[r["jurisdiction"], r["year"]] = r["value"]
            add(measure, name, r["year"], r["value"])
        if len(seen) != (len(STATES) + 1) * len(YEARS):
            raise ValueError((label, len(seen)))
        for r in results["gaps", test]:
            if r["focalJurisdiction"] in CLOSE and r["targetJurisdiction"] == "WA":
                if r["focalValue"] != seen[r["focalJurisdiction"], r["year"]] or not r["isSigDisplayable"]:
                    raise ValueError(r)
                add("states_against_wa_sig", f"{CLOSE[r['focalJurisdiction']]}, {label}", r["year"], SIG[r["sig"]])
        for r in results["changes", test]:
            if r["focalYear"] > r["targetYear"]:
                add("states_change_sig", f"{CLOSE[r['jurisdiction']]}, {label} compared with {r['targetYear']}", r["focalYear"], SIG[r["sig"]])
        print(label, *(f"{p} {seen[p, 2013]:.0f} to {seen[p, 2024]:.0f}" for p in ("WA", "NP", "MS", "LA")))
        # NCES prints Washington's 2024 averages in its state snapshots.
        if round(seen["WA", 2024]) != {"Grade 4 math": 238, "Grade 8 math": 274, "Grade 4 reading": 216, "Grade 8 reading": 259}[label]:
            raise ValueError((label, "does not match the printed snapshot"))

    for r in results["data", eighth]:
        add("us_grade_8_math_by_sex", {"Male": "Boys", "Female": "Girls"}[r["varValueLabel"]], r["year"], r["value"])
    for r in results["sigacrossvalue", eighth]:
        if (r["focalValLabel"], r["targetValLabel"]) == ("Male", "Female"):
            add("us_grade_8_math_boys_sig", "", r["year"], SIG[r["sig"]])
    if sum(f["measure_id"] == "us_grade_8_math_boys_sig" for f in figures) != len(YEARS):
        raise ValueError([sorted(r) for r in results["sigacrossvalue", eighth][:1]])

    def measure(id, label, definition):
        return dict(id=id, source_id="national_test_states", basis="context", unit="index", label=label, definition=definition)

    measures = [measure("states_" + label.lower().replace(" ", "_"), f"{label}, average score in each state",
                        "Public schools. Mean on a 0 to 500 scale. Compare within one grade and subject. The states are the 50 states and the "
                        "District of Columbia. A sample of students takes each test, so states with close scores cannot be ranked with confidence.")
                for label in TESTS.values()]
    measures += [
        measure("states_against_wa_sig", "Mississippi and Louisiana compared with Washington",
                "NAEP's own test. 1 means the state's average was significantly higher than Washington's, -1 significantly lower and 0 no significant difference."),
        measure("us_grade_8_math_by_sex", "Grade 8 math across the country, girls and boys", "Public schools. Mean on a 0 to 500 scale."),
        measure("us_grade_8_math_boys_sig", "Grade 8 math across the country, boys compared with girls",
                "NAEP's own test. 1 means boys scored significantly higher than girls, -1 significantly lower and 0 no significant difference."),
        measure("states_change_sig", "Mississippi and Louisiana compared with an earlier year",
                "NAEP's own test. 1 means significantly higher than in the earlier year named, -1 significantly lower and 0 no significant difference."),
    ]
    write_source(dict(
        id="national_test_states", title="National Assessment of Educational Progress, scores by state",
        publisher="National Center for Education Statistics", url="https://www.nationsreportcard.gov/api_documentation.aspx",
        files={f"{kind} {TESTS[test]}": link for (kind, test), link in links.items()},
        retrieved_at=date.today().isoformat(), data_through="2024", update_cadence="Usually every two years",
        covers="Average public school scores in grades 4 and 8, in math and reading, for every state and the District of Columbia since 2013.",
        leaves_out="Private schools and years with no test. A sample of students takes each test."), measures, figures)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
