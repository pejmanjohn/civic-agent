"""Which water system a place gets, on a made-up county with the two mistakes of December 2026 in it. Riverton had the system of the
rural district around it, because the district's area covers more of the city on EPA's map. And nobody counted the systems on tribal land."""
import csv
import gzip
import hashlib
import importlib.util
import io
import json
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

from engine import source

HERE = "id name kind county population function geoid active".split()
PLACES = [
    ("ok", "Oklahoma", "state", "", "4000000", "", "40"),
    ("ok/stephens-county", "Stephens County", "county", "", "43000", "County", "40137"),
    ("ok/riverton", "Riverton", "city", "ok/stephens-county", "20000", "City", "4000001"),
    ("ok/mapton", "Mapton", "city", "ok/stephens-county", "12000", "City", "4000002"),
    ("ok/smallton", "Smallton", "city", "ok/stephens-county", "500", "Town", "4000003"),
    ("ok/listed", "Listed", "city", "ok/stephens-county", "900", "City", "4000004"),
    ("ok/seat", "Seat", "city", "ok/stephens-county", "900", "City", "4000005"),
    ("ok/districts/valley", "Valley Regional Public Utilities Authority Co", "district", "", "", "", ""),      # Its words are written small in a system's name, too.
    ("ok/riverton-township", "Riverton Township", "town", "ok/stephens-county", "19000", "Township", "4013700001"),
]
TRIBE = ("tribes/red-hill-nation", "Red Hill Nation", "tribe", "", "", "", "")
# Number, name, owner, people, who watches, office, city served.
SYSTEMS = [
    ("OK0000001", "RIVERTON PUBLIC UTILITIES AUTHORITY", "L", 21000, "State", "RIVERTON", ""),
    ("OK0000002", "STEPHENS CO RWD #5", "L", 6426, "State", "DUNCAN", ""),
    ("OK0000003", "VALLEY REGIONAL WTR AUTH", "L", 90000, "State", "ELSEWHERE", ""),
    ("OK0000004", "NEIGHBORS RURAL WATER", "P", 1500, "State", "", "LISTED"),
    ("OK0000005", "TRI-LAKES WATER", "P", 1500, "State", "SEAT", ""),
    ("061000001", "RED HILL WATER", "N", 300, "Tribal", "RED HILL", ""),
]


def square(x, y, wide=1.0, high=1.0):
    return [[[x, y], [x + wide, y], [x + wide, y + high], [x, y + high], [x, y]]]


OUTLINES = {"4000001": square(0, 0), "4000002": square(2, 0), "4000003": square(4, 0), "4000004": square(6, 0), "4000005": square(8, 0),
            "4013700001": square(0, 2), "4013799999": square(0, 0, 20, 20)}
AREAS = [("OK0000001", square(0, 0, .14)), ("OK0000002", square(.5, 0, .42)), ("OK0000003", square(1.9, 0, 1.2)), ("OK0000002", square(4, 0)),
         ("OK0000004", square(6, 0)), ("OK0000005", square(8, 0)), ("061000001", square(12, 12))]
# System, how many broken health rules, how many missed tests.
BROKE = [("OK0000001", 5, 0), ("OK0000002", 1, 2), ("OK0000003", 2, 1), ("061000001", 1, 0)]


def table(rows):
    out = io.StringIO()
    writer = csv.DictWriter(out, list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


@unittest.skipUnless(hasattr(hashlib, "file_digest"), "extract.py needs Python 3.11")
class Water(unittest.TestCase):
    def setUp(self):
        home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        spec = importlib.util.spec_from_file_location("water_extract", source.PLACES / "us/results-drinking-water/extract.py")
        self.x = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.x)
        self.x.HERE, self.x.REGISTRY, self.x.KNOWN, self.cache = home / "record", home / "registry", {}, home / "cache"
        for folder in (self.x.HERE, self.x.REGISTRY, self.cache):
            folder.mkdir()
        for name, rows in (("ok", PLACES), ("tribes", [TRIBE])):
            (self.x.REGISTRY / f"{name}.csv").write_text(table([dict(zip(HERE, (*r, "Y"))) for r in rows]))
        self.fill(SYSTEMS)

    def fill(self, systems, areas=AREAS):
        tribal = lambda s: s[4] == "Tribal"
        places = [dict(PWSID=s[0], AREA_TYPE_CODE="CN", ANSI_ENTITY_CODE="137", CITY_SERVED="", TRIBAL_CODE="", STATE_SERVED="") for s in systems if not tribal(s)]
        places += [dict(places[0], PWSID=s[0], AREA_TYPE_CODE="CT", CITY_SERVED=s[6], STATE_SERVED="OK") for s in systems if s[6]]
        places += [dict(places[0], PWSID=s[0], AREA_TYPE_CODE="TR", TRIBAL_CODE="901", ANSI_ENTITY_CODE="") for s in systems if tribal(s)]
        broken = [dict(PWSID=pid, VIOLATION_ID=f"{pid}-{kind}{n}", NON_COMPL_PER_BEGIN_DATE="01/01/2024", NON_COMPL_PER_END_DATE="06/30/2024", VIOLATION_STATUS="Resolved",
                       VIOLATION_CODE="02" if kind == "h" else "03", VIOLATION_CATEGORY_CODE="MCL" if kind == "h" else "MR", IS_HEALTH_BASED_IND="Y" if kind == "h" else "N",
                       CONTAMINANT_CODE="2950", RULE_CODE="220") for pid, health, tests in BROKE for kind, many in (("h", health), ("t", tests)) for n in range(many)]
        with zipfile.ZipFile(self.cache / "water.zip", "w") as z:
            z.writestr("SDWA_PUB_WATER_SYSTEMS.csv", table([dict(
                PWSID=s[0], PWS_NAME=s[1], OWNER_TYPE_CODE=s[2], POPULATION_SERVED_COUNT=s[3], PRIMACY_TYPE=s[4], CITY_NAME=s[5], STATE_CODE="OK", PWS_ACTIVITY_CODE="A",
                PWS_TYPE_CODE="CWS", SUBMISSION_STATUS_CODE="Y", SUBMISSIONYEARQUARTER="2026Q3") for s in systems]))
            z.writestr("SDWA_GEOGRAPHIC_AREAS.csv", table(places))
            z.writestr("SDWA_VIOLATIONS_ENFORCEMENT.csv", table(broken))
            z.writestr("SDWA_REF_CODE_VALUES.csv", table([dict(VALUE_TYPE="TRIBAL_CODE", VALUE_CODE="901", VALUE_DESCRIPTION="Red Hill Nation, Oklahoma")]))
        with zipfile.ZipFile(self.cache / "search.zip", "w") as z:
            z.writestr("SDWA_SYSTEM_SEARCH.csv", table([dict(PWSID=s[0], POPULATION_SERVED_COUNT=s[3], STATE_CODE="OK") for s in systems]))
        (self.cache / "water-areas.json").write_text(json.dumps(dict(edited="2026-05-29", areas=areas)))
        (self.cache / "city-outlines.json").write_text(json.dumps(OUTLINES))

    def build(self):
        with redirect_stdout(io.StringIO()):
            self.x.build(self.cache)
        rows = [r for path in (self.x.HERE / "figures").glob("*.gz") for r in csv.DictReader(io.StringIO(gzip.decompress(path.read_bytes()).decode()))]
        self.items = {r["place"] for r in csv.DictReader(io.StringIO((self.x.HERE / "entries.csv").read_text()))}
        self.notes = {(n["place"], n["measure"]): n["note"] for n in json.loads((self.x.HERE / "notes.json").read_text())}
        return {(r["place"], r["measure"], r["category"]): int(r["value"]) for r in rows}

    def of(self, figures, place):
        return {(m, c): v for (p, m, c), v in figures.items() if p == place}

    def test_a_city_gets_its_own_system_before_its_neighbors(self):
        mine = self.of(self.build(), "ok/riverton")
        self.assertEqual((mine["people_served", ""], mine["health_violations", ""], mine["missed_tests", ""]), (21000, 5, 0))
        self.assertNotIn(6426, mine.values())

    def test_the_old_mistake_is_refused(self):
        """The map has 42% of Riverton in the district's area and 14% in the city's own."""
        match = self.x.match

        def by_the_map(*all):
            sure, *rest = match(*all)
            return dict(sure, **{"ok/riverton": ["OK0000002"]}), *rest
        with mock.patch.object(self.x, "match", by_the_map), self.assertRaisesRegex(ValueError, r"1 cities show another system than their own.*ok/riverton.*OK0000001"):
            self.build()

    def test_what_only_the_map_says_is_never_the_citys(self):
        """In a large city that is mostly in the area, the record says what the system did, in measures of its own. In a small one it doesn't."""
        figures = self.build()
        large, small = self.of(figures, "ok/mapton"), self.of(figures, "ok/smallton")
        named = "Valley Regional Water Authority (OK0000003)"
        self.assertEqual(large, {("may_serve", named): 90000, ("may_serve_violations", named): 2, ("may_serve_missed", named): 1, ("may_serve_open", named): 0})
        self.assertEqual(small, {("may_serve", "Stephens Co RWD #5 (OK0000002)"): 6426})
        self.assertFalse(self.items & {"ok/mapton", "ok/smallton"})

    def test_the_map_and_one_more_sign_are_enough(self):
        figures = self.build()
        self.assertEqual(figures["ok/listed", "people_served", ""], 1500)
        self.assertIn("EPA lists this place among those the system serves", self.notes["ok/listed", "people_served"])
        self.assertEqual(figures["ok/seat", "people_served", ""], 1500)
        self.assertIn("its office is here", self.notes["ok/seat", "people_served"])
        self.assertNotIn(("ok/riverton", "people_served"), self.notes, "a system with the city's name needs no note")

    def test_an_office_in_a_city_with_a_system_of_its_own_says_nothing(self):
        self.fill([(*s[:5], "RIVERTON", s[6]) if s[0] == "OK0000002" else s for s in SYSTEMS])
        self.assertEqual(self.of(self.build(), "ok/riverton")["people_served", ""], 21000)

    def test_a_township_doesnt_get_the_citys_system(self):
        self.fill(SYSTEMS, [*AREAS, ("OK0000001", square(0, 2))])
        mine = self.of(self.build(), "ok/riverton-township")
        self.assertEqual(mine, {("may_serve", "Riverton Public Utilities Authority (OK0000001)"): 21000})
        self.fill([("OK0000001", "TOWNSHIP OF RIVERTON", *s[2:]) if s[0] == "OK0000001" else s for s in SYSTEMS])
        figures = self.build()
        self.assertEqual(figures["ok/riverton-township", "people_served", ""], 21000)
        self.assertNotIn(("ok/riverton", "people_served", ""), figures)

    def test_a_letter_in_the_column_says_town_or_village(self):
        """New York's column has HEMPSTEAD (T) for the town and HEMPSTEAD (V) for the village inside it."""
        rows = [("ok/hollow", "Hollow", "city", "ok/stephens-county", "900", "Village", "4000006"), ("ok/hollow-town", "Town of Hollow", "town", "ok/stephens-county", "1400", "Town", "4013700002")]
        with (self.x.REGISTRY / "ok.csv").open("a") as f:
            csv.DictWriter(f, [*HERE]).writerows([dict(zip(HERE, (*r, "Y"))) for r in rows])
        self.fill([*SYSTEMS, ("OK0000006", "SPRING ROAD WATER", "L", 1000, "State", "", "HOLLOW (T)")])
        figures = self.build()
        self.assertEqual(figures["ok/hollow-town", "people_served", ""], 1000)
        self.assertNotIn(("ok/hollow", "people_served", ""), figures)

    def test_systems_on_tribal_land_count_everywhere(self):
        """The number of such a system doesn't begin with a state. Its county comes from the map here, because EPA lists none."""
        figures = self.build()
        for place, many in (("us", 6), ("ok", 6), ("ok/stephens-county", 6), ("tribes/red-hill-nation", 1)):
            self.assertEqual(figures[place, "systems", ""], many, place)
        self.assertEqual(figures["tribes/red-hill-nation", "systems_violating", ""], 1)

    def test_a_group_that_nobody_counts_stops_the_build(self):
        with mock.patch.object(self.x, "settle", lambda *_: None), self.assertRaisesRegex(ValueError, r"leaves out .*'watched', 'Tribal'\), 1, 1"):
            self.build()

    def test_names(self):
        x = self.x
        self.assertEqual(x.words("ST. MARY'S, CITY OF (GA0390002)"), ["st", "marys", "city", "of"])
        common = {w: 1 for w in "Passaic Valley Lake Iowa City Water Co".split()}
        common = type("Counter", (dict,), {"__missing__": lambda *_: 0})(common)
        self.assertEqual(x.written("PASSAIC VALLEY WTR COMM (NJ1605002)", common), "Passaic Valley Water Commission")
        self.assertEqual(x.written("EPCOR - LAKE VALLEY  RWD #7", common), "EPCOR - Lake Valley RWD #7")
        self.assertEqual(x.written("IOWA, CITY OF", common), "City of Iowa")
        self.assertEqual(x.written("LAKE CO. DEPT. OF WATER U.D. (IOWA ELE", common), "Lake Co Department of Water UD")


if __name__ == "__main__":
    unittest.main()
