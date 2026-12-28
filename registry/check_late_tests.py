"""Holds every sentence about a missed or late test of drinking water against the EPA's own rows: which system, which test, how often, from when to when, and how it is listed.

It reads the words that people get (mcp/src/late-tests.ts), and works the same out again from the EPA's file by the EPA's own names for its rules, violations and substances, and not by
the letters of late_tests.py. Which systems serve a place comes from the figures and from proof.json of places/us/results-drinking-water, and where several places share one, from the list
that the record keeps beside its download.

    python3 -I registry/check_late_tests.py <SDWA_latest_downloads.zip>
"""
import csv
import gzip
import io
import json
import re
import subprocess
import sys
import zipfile
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RECORD = ROOT / "places" / "us" / "results-drinking-water"
SAY = """const { lateTests } = await import(process.argv[1]); const { readFileSync } = await import('node:fs'); const f = JSON.parse(readFileSync(process.argv[2], 'utf8'));
console.log(JSON.stringify(Object.entries(f.places).flatMap(([s, all]) => all.split(';').filter(Boolean).map((l) => `${s}/${l.split(':')[0]}`)).map((id) => [id, lateTests(id, f.period)])));"""
# The EPA's names for a test, and not for a plan, a notice or a report that was late. Under the rule on filter backwash it is a report, too.
A_TEST = re.compile(r"\bMonitor(?:ing)?\b(?!.*\(FBRR\))|\bSampling\b|\bM/R$|^Report Sample Result")
NUMBER = {w: i for i, w in enumerate("no one two three four five six seven eight nine ten".split())} | {"once": 1, "twice": 2}


def what(rule, violation, substance):
    """What was to be tested, in our words, from the EPA's three names."""
    if "Lead and Copper" in rule:
        return "for lead and copper at the source" if "Source Water" in violation else "of the water’s effect on pipes" if "Water Quality Parameter" in violation else "for lead and copper" if re.search(r"\bTap\b", violation) else None
    if re.search(r"Monitoring of Treatment|Turbidity \(Enhanced", violation):
        return "of the treatment"
    if re.search(r"Source Water|Assessment Monitoring", violation):
        return "for germs in the source water"
    if "Disinfect" in rule:
        return "for organic carbon" if "CARBON" in substance else "for chlorine or another disinfectant" if re.fullmatch(r"Chlorine|Chloramine|Chlorine dioxide", substance) else "for byproducts of disinfecting"
    if "Nitrate Rule" in rule:
        return "for nitrite" if substance == "Nitrite" else "for nitrate"
    return next((ours for theirs, ours in (("Coliform", "for bacteria"), ("Volatile Organic", "for industrial and farm chemicals"), ("Synthetic Organic", "for industrial and farm chemicals"), ("Arsenic", "for arsenic"),
                                           ("Inorganic", "for metals and other substances"), ("Radionuclides", "for radioactivity")) if theirs in rule), None)


def main(path):
    said = json.loads(subprocess.run(["node", "--input-type=module", "-e", SAY, str(ROOT / "mcp/src/late-tests.ts"), str(ROOT / "registry/late-tests.json")], check=True, capture_output=True, text=True).stdout)
    serves, count = defaultdict(set), Counter()
    for pid, place in json.loads((RECORD / "proof.json").read_text(encoding="utf-8"))["replay"]["places"].items():
        serves[place].add(pid)
    several = defaultdict(set)
    for f in (RECORD / "figures").glob("*.csv.gz"):
        with gzip.open(f, "rt", encoding="utf-8", newline="") as stream:
            for r in csv.DictReader(stream):
                if r["measure"] == "missed_tests":
                    count[r["place"]] += int(float(r["value"]))
                    if r["category"].startswith("Water system "):
                        several[r["place"]].add(r["category"][13:])
    alone = {p for p, _ in said if p not in several and not serves[p]}
    serves.update(several)
    # A system that serves several places has no single one in proof.json. For those it is the list that the record itself made, beside its copy of the file.
    if alone:
        matched = json.loads((path.parent / "water-matched.json").read_text(encoding="utf-8"))[0]
        for p in alone:
            serves[p] = set(matched[p])
    wanted = {pid for p, _ in said for pid in serves[p]}
    rows, start, end = defaultdict(dict), datetime(2021, 10, 1), datetime(2026, 9, 30)
    with zipfile.ZipFile(path) as z:
        with z.open("SDWA_REF_CODE_VALUES.csv") as f:
            name = {(a, b): c.strip() for a, b, c in csv.reader(io.TextIOWrapper(f, encoding="latin1", newline=""))}
        with z.open("SDWA_VIOLATIONS_ENFORCEMENT.csv") as f:
            head = next(csv.reader([f.readline().decode("latin1")]))
            # Four gigabytes: only the lines of a system that we speak of are taken apart. Its number is the second field, and every field is in quotes.
            ours = (line.decode("latin1") for line in f if line.split(b'"', 4)[3].decode() in wanted)
            for r in csv.DictReader(ours, fieldnames=head):
                if r["IS_HEALTH_BASED_IND"] == "Y" or not r["VIOLATION_ID"] or not r["NON_COMPL_PER_BEGIN_DATE"]:
                    continue
                began, ended = datetime.strptime(r["NON_COMPL_PER_BEGIN_DATE"], "%m/%d/%Y"), None if r["NON_COMPL_PER_END_DATE"] == "--->" else datetime.strptime(r["NON_COMPL_PER_END_DATE"], "%m/%d/%Y")
                if began > end or ended and max(began, ended) < start:
                    continue
                rows[r["PWSID"]][r["VIOLATION_ID"]] = (r["RULE_CODE"], r["VIOLATION_CODE"], r["CONTAMINANT_CODE"], began, ended, r["VIOLATION_STATUS"])
    wrong, held, status = [], Counter(), Counter()
    for place, s in said:
        tests = []
        for pid in serves[place]:
            for rule, code, sub, began, ended, state in rows[pid].values():
                violation = name["VIOLATION_CODE", code]
                if not A_TEST.search(violation):
                    continue
                tests.append((pid, what(name["RULE_CODE", rule], violation, name.get(("CONTAMINANT_CODE", sub), "")), began, ended, state))
        first, more = s["first"], s["more"]
        times = defaultdict(list)
        for pid, kind, began, ended, state in tests:
            times[pid, kind, began].append((ended, state))
        kinds, n = {k for _, k, _ in times}, len(times)

        def off(why, *more_):
            wrong.append((place, why, first, more, *more_))

        if len(tests) != count[place]:
            off("another number of tests", len(tests), count[place])
        if not times:
            off("no rows of the EPA for its systems", sorted(serves[place]))
            continue
        m = re.fullmatch(r"(?:The test (?P<one>.+?) wasn’t|Tests of (?P<many>\w+) kinds, (?P<named>.+?) among them, weren’t|Tests (?P<all>.+) weren’t) done or reported as required,? (?P<n>once|twice|[\d,]+ times)(?: in all)?\. The EPA lists (?P<when>(?:it|the last one) .+)\.", first)
        if not m or None in kinds:
            off("words that nobody can read back", kinds)
            continue
        held["read back"] += 1
        told = {m["one"]} if m["one"] else None if m["many"] else {k for k in kinds if re.search(rf"(?:^|, | and ){re.escape(k)}(?=$|, | and )", m["all"])}
        if m["many"] and ((NUMBER.get(m["many"]) or int(m["many"])) != len(kinds) or len(kinds) < 4 or m["named"] not in kinds or ("for lead and copper" in kinds) != (m["named"] == "for lead and copper")):
            off("another number of kinds", kinds)
        if told is not None and (told != kinds or (m["all"] and len(re.sub(r"(?:, | and )(?=for |of )", "|", m["all"]).split("|")) != len(kinds))):
            off("another test", kinds)
        if (NUMBER.get(m["n"]) or int(m["n"].split()[0].replace(",", ""))) != n:
            off("another number of times", n)
        starts = [b for _, _, b in times]
        a = max(starts)
        ends = [e for (_, _, b), v in times.items() if b == a for e, _ in v]
        z_ = None if None in ends else max(a, *ends)
        when = ("the last one " if n > 1 else "it ") + (f"from {a:%B %Y} on" if z_ is None and n > 1 else f"since {a:%B %Y}" if z_ is None else f"in {a:%B %Y}" if (a.year, a.month) == (z_.year, z_.month) else f"from {a:%B}{'' if a.year == z_.year else f' {a.year}'} to {z_:%B %Y}")
        if m["when"] != when:
            off("another time", when)
        is_open, old = (sum(any(s_ in names for _, s_ in v) for v in times.values()) for names in ({"Addressed", "Unaddressed"}, {"Archived"}))
        k = is_open or old or n
        those = "that test" if n == 1 else f"{next((w for w, i in NUMBER.items() if i == k and w not in ('once', 'twice')), format(k, ','))} of those tests" if k < n else "both tests" if n == 2 else "all of those tests"
        want = (f"The EPA still lists {those} as open." if is_open else f"The EPA lists {those} as “archived”, and not as “resolved”." if old else
                f"The EPA lists {those} as “resolved”, which says that the {'case is' if n == 1 else 'cases are'} closed.") + f" What the test{'' if n == 1 else 's'} found isn’t in its list."
        # The entries for samples from taps often begin when the time for sampling is over.
        if kinds == {"for lead and copper"}:
            want = "The samples for lead and copper can be from the months before the EPA’s dates. " + want
        if more != want:
            off("another status", want)
        status["still open" if is_open else "archived" if old else "resolved", "once" if n == 1 else "more than once"] += 1
    print(f"{held['read back']:,} of {len(said):,} sentences read back and held against {sum(len(v) for v in rows.values()):,} rows of the EPA. {len(wrong)} wrong. For {len(alone)} the system comes from the record's own list.")
    for (how, often), k in sorted(status.items()):
        print(f"  {how}, {often}: {k:,}")
    for w in wrong[:12]:
        print("  ", *w)
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1])))
