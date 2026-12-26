"""What a town spends, owes and collects. "Hereford owed $923 million" stood on its page, and the state's list says $2.8 million.
"Boone spent $5.8 million" came from a year that had only part of its money."""
import importlib.util
import json
import re
import sqlite3
import unittest
from pathlib import Path
from unittest import mock

from engine import facts, own, ruler, source
from engine.tests import built

spec = importlib.util.spec_from_file_location("local_money", source.PLACES / "us/spending-governments/extract.py")
extract = importlib.util.module_from_spec(spec)
spec.loader.exec_module(extract)
CENSUS = "us/spending-governments"


def year(services, spent, came, borrowed=0, guessed=False):
    return dict(services=services, spent=spent, came=came, borrowed=borrowed, guessed=guessed)


class WholeYearTest(unittest.TestCase):
    def test_which_years_look_whole(self):
        for name, kind, state, years, want in (
            ("Boone: 4 services beside 17", "city", "nc", {2017: year(17, 24552, 28438), 2024: year(4, 5832, 7888)}, {2024: extract.PART}),
            ("Wayne County: fewer lines for everybody, and as much money", "county", "mi", {2017: year(24, 1947951, 1897647), 2024: year(11, 2279344, 2554659)}, {}),
            ("Deaf Smith County: a fifth of what came in, and of what it spent before", "county", "tx", {2017: year(13, 9747, 10238), 2022: year(7, 2066, 9725)}, {2022: extract.PART}),
            ("Sammamish saved, and the state says the same", "city", "wa", {2017: year(17, 46892, 88722), 2022: year(17, 63891, 74739)}, {}),
            ("the same in New Jersey, where all twelve were wrong", "town", "nj", {2017: year(11, 2852, 3195), 2024: year(9, 2271, 4413)}, {2024: extract.PART}),
            ("St. Charles Township: five times what came in", "town", "il", {2017: year(5, 3116, 3474), 2022: year(5, 23799, 4841)}, {2022: extract.FAR_OFF}),
            ("a school built with a loan", "town", "me", {2017: year(9, 5000, 5200), 2022: year(9, 25000, 6000, 20000)}, {}),
            ("a district with half of its two services", "district", "ca", {2017: year(2, 900, 950), 2022: year(1, 600, 700)}, {}),
            ("a district that kept nearly all of it", "district", "ca", {2017: year(2, 900, 950), 2022: year(2, 300, 900)}, {2022: extract.FAR_OFF}),
            ("Hereford: the Bureau filled it in, and marks it so", "city", "tx", {2017: year(20, 57067, 62574), 2022: year(20, 24494, 46950, guessed=True)}, {}),
            ("below zero", "district", "ca", {2022: year(1, 40, -79300)}, {2022: extract.BELOW}),
            ("one year, and nothing to hold it against", "city", "oh", {2022: year(3, 50, 400)}, {}),
        ):
            self.assertEqual(extract.unfit(kind, state, years), want, name)

    def test_lines_below_zero_are_subtracted(self):
        """The Bureau's manual: a negative amount "is carried as a negative". """
        held = extract.summed({"E62": (100, False), "F44": (-30, False), "T01": (90, False), "29U": (5, False)})
        self.assertEqual((held["spent"], held["came"], held["borrowed"], held["services"]), (70, 90, 5, 2))


class OwnNumberTest(unittest.TestCase):
    def test_every_sentence_has_its_numbers(self):
        for rule in own.table():
            if "says" in rule:
                self.assertTrue(rule["number"] in ("debt", "property-tax") and "{name}" in rule["says"] and "{money}" in rule["says"], rule["source"])
                self.assertTrue(rule["source"].split("/")[0] != "us" or rule["states"], rule["source"])

    def test_the_newest_year_of_the_states_list(self):
        rule, when, value = own.newest("debt")["tx/hereford"]
        self.assertEqual((rule["source"], when, value), ("tx/taxes-debt", "2025-08-31", 2810000))
        self.assertNotIn("nc/boone", own.newest("debt"))
        self.assertEqual(own.newest("property-tax")["il/chicago"][0]["source"], "il/taxes")

    def test_a_list_only_checks_what_it_counts(self):
        """us/taxes-who-gets-it is for the page. Nobody has held it against the Bureau yet."""
        self.assertNotIn("co/adams-county", ruler.states("property-tax"))
        self.assertIn("co/adams-county", own.newest("property-tax"))


class LostTest(unittest.TestCase):
    """The faster build once made the sentences from a database that has no state's record in it. Every sentence with a state's own number was gone, and nothing was red."""

    def test_a_kind_of_sentence_that_is_gone_is_named(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("CREATE TABLE facts(place INTEGER,json TEXT)")
        fact = lambda id, source: {"id": id, "source": source}
        db.executemany("INSERT INTO facts VALUES (?,?)", [(n, json.dumps([fact("people", "us/about-population"), fact("debt", "tx/taxes-debt" if n < 3 else CENSUS)])) for n in range(9)])
        least = {"people": 9, "debt": 9, ("debt", "a state's own count"): 3, "water": 0}
        with mock.patch.object(facts, "LEAST", least):
            self.assertEqual(facts.lost(db), [])
        with mock.patch.object(facts, "LEAST", {**least, ("debt", "a state's own count"): 4, "water": 1}):
            self.assertEqual(facts.lost(db), ["debt by a state's own count: 3 places, and it should be 4 or more", "water: 0 places, and it should be 1 or more"])

    def test_every_kind_that_a_page_can_have_has_its_floor(self):
        kinds = set(re.findall(r'self\.fact\(\s*"([a-z-]+)"', Path(facts.__file__).read_text(encoding="utf-8")))
        self.assertGreater(len(kinds), 10)
        self.assertEqual(sorted(kinds - {k for k in facts.LEAST if isinstance(k, str)} - {"run-by"}), [], "Say in LEAST how many places have it.")      # Five places are run by another one.


@built.whole("us")
class OnThePageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = built.country(cls)
        cls.all = {id: (kind, {f["id"]: f for f in json.loads(held)}) for id, kind, held in cls.db.execute("SELECT p.id,p.kind,f.json FROM facts f JOIN places p ON p.pk=f.place")}

    def test_the_four_towns(self):
        say = lambda place, fact: self.all[place][1].get(fact, {}).get("say", "")
        self.assertEqual(say("tx/hereford", "debt"), "Hereford owed $2.8 million in bonds and similar long-term debt at the end of August 2025, or $188 for each resident, by the state's own count.")
        self.assertTrue(say("tx/little-elm", "debt").startswith("Little Elm owed $221 million in bonds"), say("tx/little-elm", "debt"))
        self.assertEqual(say("nc/boone", "spending"), "The Census Bureau's file for 2024 seems to have only part of what Boone spent. In the year ending June 2017, Boone spent $24.6 million.")
        self.assertEqual((say("nc/boone", "debt"), say("nc/boone", "property-tax")), ("", ""))
        self.assertTrue(say("nj/mahwah-township", "property-tax").startswith("Mahwah Township budgeted $30.6 million in property tax for 2026"))
        self.assertEqual(self.all["tx/hereford"][1]["debt"]["by"], "Texas Bond Review Board")
        self.assertEqual(self.all["mn/duluth"][1]["property-tax"]["by"], "Minnesota Department of Revenue")

    def test_no_year_stands_as_both(self):
        years = lambda *names: {year for name in names for year in self.db.execute("SELECT DISTINCT place,period FROM observations WHERE measure=(SELECT pk FROM measures WHERE id=?)", (f"{CENSUS}/{name}",))}
        part, whole = years("not_whole"), years("spending", "revenue", "capital")
        self.assertGreater(len(whole), 100000)
        said = {(id, period) for pk, when in part for id, period in self.db.execute("SELECT p.id,w.period FROM places p, periods w WHERE p.pk=? AND w.pk=?", (pk, when))}
        self.assertLessEqual({("nc/boone", "FY2024"), ("il/st-charles-township", "FY2022"), ("tx/deaf-smith-county", "FY2022"), ("nj/carneys-point-township", "FY2024")}, said)
        self.assertEqual(sorted(part & whole)[:3], [])

    def test_the_states_own_numbers_stand_on_the_pages(self):
        for id, office in (("tx/abilene", "Texas Bond Review Board"), ("tx/hereford", "Texas Bond Review Board"), ("tx/little-elm", "Texas Bond Review Board"), ("mn/duluth", "Minnesota")):
            debt = self.all[id][1]["debt"]
            self.assertIn(office, debt["by"], id)
            self.assertIn("by the state's own count", debt["say"], id)
        self.assertEqual(facts.lost(self.db), [])

    def test_what_a_place_owes_and_collects_is_never_the_bureaus(self):
        """Schools don't say what they collect, and the states' own numbers are checked by the Bureau."""
        wrong = [(id, f["say"]) for id, (kind, facts) in self.all.items() if kind != "state" for key in ("debt", "property-tax") for f in [facts.get(key)] if f and f["source"] == CENSUS]
        self.assertEqual(wrong[:3], [])
        self.assertGreater(sum("debt" in facts for kind, facts in self.all.values() if kind == "city"), 1000)
        self.assertGreater(sum("property-tax" in facts for _, facts in self.all.values()), 12000)

    def test_the_texas_cities_that_list_no_debt(self):
        """The page "How much does my city owe?" has these two numbers typed in, and they change with the file."""
        value = "(SELECT max(value) FROM figures f WHERE f.place=p.pk AND f.measure=(SELECT pk FROM measures WHERE id='us/{}') AND f.category IN ({}) AND f.period='{}')".format
        none = [id for id, in self.db.execute(f"""SELECT p.id FROM places p WHERE p.state='tx' AND p.kind='city' AND p.active=1 AND {value("spending-governments/revenue", "''", "FY2022")}>0
            AND {value("about-population/population", "''", "2022")}>=1000 AND {value("spending-governments/debt", "''", "FY2022")} IS NULL
            AND coalesce({value("spending-governments/estimated_share", "'Debt','Money in'", "FY2022")}, 0)<=50""")]
        owes = {place: days.get("2021-08-31", 0) for place, _, days in own.counted([r for r in own.table() if r["source"] == "tx/taxes-debt"])}
        page = (source.PLACES / "us/answers/what-my-city-owes/page.md").read_text(encoding="utf-8")
        self.assertIn(f"In Texas {len(none)} cities listed none, and the state's own list shows debt for at least {sum(owes.get(place, 0) > 0 for place in none)} of them.", page)

    def test_an_older_year_says_why(self):
        newer = dict(self.db.execute("""SELECT p.id,max(f.period) FROM figures f JOIN measures m ON m.pk=f.measure JOIN places p ON p.pk=f.place
            WHERE m.id='us/spending-governments/not_whole' AND f.category IN ('Spent, probably only a part','Spent, far from what came in') GROUP BY p.id"""))
        silent = [(id, facts["spending"]["say"]) for id, (_, facts) in self.all.items() if id in newer and "spending" in facts and facts["spending"]["through"] < "2017-07"
                  and newer[id] > "FY2017" and not facts["spending"].get("apart") and not facts["spending"]["say"].startswith("The Census Bureau's file for 20")]
        self.assertEqual(silent[:3], [])

    def test_the_largest_part_is_one_that_can_be_trusted(self):
        for id, (kind, facts) in self.all.items():
            said = facts.get("biggest", {}).get("say", "")
            if kind in ("city", "town", "county") and said:
                self.assertNotRegex(said, r"(?:went to|came) fire protection", id)
                self.assertFalse(kind == "county" and re.search(r"(?:went to|came) roads", said), id)


if __name__ == "__main__":
    unittest.main()
