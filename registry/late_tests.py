"""Which tests of the drinking water were missed or late, and when, for each town whose water system we know, into registry/late-tests.json.

Our numbers have how many there were, and a page that says "1 test was missed or late" and no more frightens people. The EPA's file has the rest: what was to be tested, from when to
when it was missing, and how the EPA lists it now. One missing sample can stand there twenty times, once for each substance, so this counts occasions: one kind of test, missing from
one day on. It reads the same file as places/us/results-drinking-water, whose address and checksum are in proof.json there, and every place has to have as many violations as our
figures say, or nothing is written. No program of that record is run.

    python3 -I registry/late_tests.py <SDWA_latest_downloads.zip>
"""
import csv
import gzip
import hashlib
import io
import json
import sys
import zipfile
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RECORD = ROOT / "places" / "us" / "results-drinking-water"
START, END, PERIOD = date(2021, 10, 1), date(2026, 9, 30), "2026-09"
# The EPA's codes for a test that was missed, late or not reported, as the record reads them.
TESTS = set("03 04 19 23 24 25 26 27 30 31 32 34 36 38 51 52 53 56 3A 3B 3C 3D 3E 3F 4B 4J 4K".split())
# What was to be tested, by the EPA's number for the rule, the kind of violation and the substance. mcp/src/late-tests.ts has the words for each letter.
RULE = {"110": "B", "111": "B", "310": "O", "320": "O", "332": "A", "333": "M", "340": "R"}
# Under the lead and copper rule: samples from people's taps, from the source, and the acidity and so on that make water eat into pipes. Only the first is "the test for lead and copper".
LEAD = {"51": "L", "52": "L", "53": "P", "56": "Q"}
SUBSTANCE = {("210", "0999"): "C", ("210", "1006"): "C", ("210", "1008"): "C", ("210", "2920"): "K", ("210", "1009"): "Y", ("210", "1011"): "Y",
             ("331", "1040"): "N", ("331", "1038"): "N", ("331", "1041"): "I"}
TREATED, SOURCE = {"31", "36", "38"}, {"19", "32", "34"}


def kind(rule, code, substance):
    """One letter. A combination that nobody has read stops the program."""
    if rule in ("121", "122", "123", "140") and code in TREATED | SOURCE:
        return "T" if code in TREATED else "S"
    if rule == "350" and code in LEAD:
        return LEAD[code]
    if rule in ("210", "331"):
        return SUBSTANCE[rule, substance]
    return "Y" if rule in ("220", "230") else RULE[rule]


def day(text):
    month, day_, year = map(int, text.split("/"))
    return date(year, month, day_)


def missing(archive, wanted):
    """{system: {violation: (kind, began, ended, status)}} for the tests of the five years."""
    found = defaultdict(dict)
    with archive.open("SDWA_VIOLATIONS_ENFORCEMENT.csv") as f:
        rows = csv.reader(io.TextIOWrapper(f, encoding="latin1", newline=""))
        head = next(rows)
        pid, vid, began, ended, code, health, rule, substance, status = (head.index(k) for k in (
            "PWSID", "VIOLATION_ID", "NON_COMPL_PER_BEGIN_DATE", "NON_COMPL_PER_END_DATE", "VIOLATION_CODE", "IS_HEALTH_BASED_IND", "RULE_CODE", "CONTAMINANT_CODE", "VIOLATION_STATUS"))
        for r in rows:
            if r[code] not in TESTS or r[health] == "Y" or r[pid] not in wanted or not r[began]:
                continue
            a, b = day(r[began]), None if r[ended] == "--->" else day(r[ended])
            if a > END or b and max(a, b) < START:
                continue
            found[r[pid]][r[vid]] = (kind(r[rule], r[code], r[substance]), a, b, r[status])
    return found


def held():
    """How many missed or late tests our figures have for each place, all of its systems together."""
    count = defaultdict(int)
    for path in (RECORD / "figures").glob("*.csv.gz"):
        with gzip.open(path, "rt", encoding="utf-8", newline="") as stream:
            for r in csv.DictReader(stream):
                if r["measure"] == "missed_tests" and r["period"] == PERIOD:
                    count[r["place"]] += int(float(r["value"]))
    return count


def month(d):
    return f"{d:%y%m}"


def main(path):
    proof = json.loads((RECORD / "proof.json").read_text(encoding="utf-8"))
    want = next(d["sha256"] for d in proof["documents"] if d["id"] == "sdwis")
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while block := f.read(1 << 22):
            digest.update(block)
    if digest.hexdigest() != want:
        raise SystemExit("This isn't the EPA file that our numbers are from.")
    systems = json.loads((path.parent / "water-matched.json").read_text(encoding="utf-8"))[0]  # {place: its systems}, as the record matched them
    counted = held()
    with zipfile.ZipFile(path) as archive:
        found = missing(archive, {pid for all_ in systems.values() for pid in all_})
    lines, wrong = defaultdict(list), []
    for place, pids in sorted(systems.items()):
        tests = [(pid, *v) for pid in pids for v in found.get(pid, {}).values()]
        if len(tests) != counted.get(place, 0):
            wrong.append((place, len(tests), counted.get(place, 0)))
        if not tests or "/" not in place:
            continue
        # An occasion: one system, one kind of test, missing from one day on. Twenty substances in one sample are one.
        times = defaultdict(list)
        for pid, k, began, ended, status in tests:
            times[pid, k, began].append((ended, status))
        is_open = sum(any(s in ("Addressed", "Unaddressed") for _, s in all_) for all_ in times.values())
        archived = sum(any(s == "Archived" for _, s in all_) for all_ in times.values())
        how = f"O{is_open}" if is_open else f"A{archived}" if archived else "R"
        # The last time: what began last, and until when. The EPA sometimes says that one ended before it began.
        last = max(began for _, _, began in times)
        ends = [e for (_, _, began), all_ in times.items() if began == last for e, _ in all_]
        until = "" if None in ends else month(max(last, *ends))
        # "mendota:L1,2507-2512R": lead and copper, once, missing from July to December 2025, resolved. With more than one, the months are those of the last.
        lines[place.split("/", 1)[0]].append(f"{place.split('/', 1)[1]}:{''.join(sorted({k for _, k, _ in times}))}{len(times)},{month(last)}-{until}{how}")
    if wrong:
        raise SystemExit(f"{len(wrong)} places have another number of tests than our figures: {wrong[:5]}")
    out = {"about": "Tests of the drinking water that were missed or late from October 2021 through September 2026, by the EPA's file. Made by registry/late_tests.py, which says how to read a line. mcp/src/late-tests.ts makes the words.",
           "period": PERIOD, "places": {state: ";" + ";".join(all_) + ";" for state, all_ in sorted(lines.items())}}
    (ROOT / "registry" / "late-tests.json").write_text(json.dumps(out, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(f"{sum(map(len, lines.values())):,} places with a missed or late test. In all {len(systems):,} the number of tests is that of our figures.")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
