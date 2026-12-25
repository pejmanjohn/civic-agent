"""The sentence a place opens with. The figures were worked out in strategy/editorial.md, part 3, before this code existed."""

import re
import json
import sqlite3
import unittest
from collections import Counter

from engine import answers, facts
from engine.opening import UNUSUAL, Openings, standouts

OPENS = {
    "or/eugene": "Eugene runs its own power company, and it took 37 cents of every dollar the city spent in the year ending June 2022. Fewer than 1 in 5 U.S. cities of similar size do.",
    "oh/columbus": "Columbus owed 25 months of its income in 2021, more than 9 in 10 U.S. cities of similar size. The middle one owed 16 months.",
    "tx/marfa": "Marfa has 11.8% fewer people than in 2020. That is a bigger loss than in 9 of 10 Texas cities of similar size. The middle one grew 2.7%.",
    "ny/new-york": "The water system that serves New York City has 1 health violation that the EPA still lists as open: treated water kept in an open reservoir.",
    "nv/las-vegas": "Las Vegas owed 5 months of its income in the year ending June 2022, less than 9 in 10 U.S. cities of similar size. The middle one owed 15 months.",
    "fl/medley": "1,075 people lived in Medley in 2025, 16 more than in 2020.",
    "tx/harris-county": "600 public bodies tax or serve people in Harris County: the county itself, 34 cities, 29 school districts and 536 special districts.",
    "va/fairfax-county": "Fairfax County runs its own schools, and it took 49 cents of every dollar the county spent in the year ending June 2022. Fewer than 1 in 5 U.S. counties of similar size do.",
    "or/schools/eugene-school-district-4j": "15,675 students were enrolled in Eugene School District 4J in fall 2025, 9% fewer than ten years before.",
    "ny/schools/kiryas-joel-village-union-free": "122 students were enrolled in Kiryas Joel Village Union Free School District in fall 2025, 18% more than ten years before.",
    "or/districts/lane-fire-authority": "Lane Fire Authority is one of 55 special districts in Lane County. It spent $9.2 million in the year ending June 2022.",
    "nd/adams-township": "Adams Township is one of 36 townships in Walsh County. It spent $18,000 in 2021.",
}


class CrimeTest(unittest.TestCase):
    """Read from the finished table, as the site does."""

    @classmethod
    def setUpClass(cls):
        db = sqlite3.connect(f"file:{answers.HOMES['us'].db}?mode=ro", uri=True)
        cls.addClassCleanup(db.close)
        cls.said = {place: next((f["say"] for f in json.loads(held) if f["id"] == "crime"), "") for place, held in db.execute(
            "SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id IN ('mo/vinita-park','nc/charlotte','md/baltimore-county','oh','us','oh/columbus')")}

    def test_a_rate_uses_the_people_the_police_serve(self):
        self.assertIn("That is 10.1 violent crimes for every 1,000 people in the area they serve.", self.said["mo/vinita-park"])
        self.assertNotIn("1,000", self.said["nc/charlotte"])
        self.assertIn("also serves parts of Mecklenburg County", self.said["nc/charlotte"])
        self.assertIn("for every 1,000 residents", self.said["oh/columbus"])

    def test_every_sentence_about_a_place_is_whole(self):
        with sqlite3.connect(f"file:{answers.HOMES['us'].db}?mode=ro", uri=True) as db:
            cut = [f["say"] for held, in db.execute("SELECT json FROM facts") for f in json.loads(held) if not f["say"].endswith(".")]
        self.assertEqual((len(cut), cut[:3]), (0, []))

    def test_a_county_police_department_is_not_the_whole_county(self):
        self.assertIn("Cities with their own police aren't in it.", self.said["md/baltimore-county"])

    def test_states_and_the_country_have_the_long_view(self):
        self.assertIn("At its highest since 1979, in 1991, it was 7.6.", self.said["us"])
        self.assertIn("The FBI estimates that police in Ohio heard about", self.said["oh"])


class OpeningTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = sqlite3.connect(f"file:{answers.HOMES['us'].db}?mode=ro", uri=True)
        cls.addClassCleanup(db.close)
        cls.made = Openings(db)
        cls.all = {p["id"]: f for p in cls.made.places.values() for f in [cls.made.fact(p)] if f}

    def test_the_places_the_rule_was_tried_on(self):
        for place, say in OPENS.items():
            self.assertEqual(self.all[place]["say"], say)

    def test_one_place_in_ten_has_something_unusual(self):
        fired = Counter(f["rule"] in UNUSUAL for f in self.all.values())
        # 9,367 when the rule was tried. Then drinking water was matched to 98% of larger cities, not 28%, and 285 more open with it.
        self.assertAlmostEqual(fired[True], 9631, delta=0.02 * 9631)
        self.assertAlmostEqual(len(self.all), 92890 - 1996, delta=0.02 * 92890)

    def test_no_opening_uses_a_total_that_was_mostly_filled_in(self):
        for place, f in self.all.items():
            pk = self.made.by_id[place]["pk"]
            needs = {"runs": ["Spending"], "police": ["Spending"], "debt": ["Debt", "Money in"]}.get(f["rule"], ["Spending"] if "It spent $" in f["say"] else [])
            self.assertTrue(all(self.made.sound(pk, what) for what in needs), place)

    def test_debt_that_audits_contradict_opens_nothing_and_stands_beside_nobody(self):
        debt = {self.made.places[pk]["id"] for pk in self.made.values["debt"]}
        self.assertFalse([place for place in debt if place.startswith("wi/")] + sorted(debt & {"ky/louisville", "ky/covington", "ky/danville"}))
        self.assertIn("mn/duluth", debt)
        self.assertFalse([place for place, f in self.all.items() if place.startswith("wi/") and f["rule"] == "debt"])

    def test_debt_in_kentucky_opens_nothing_in_the_2022_count(self):
        self.assertFalse([place for place, f in self.all.items() if place.startswith("ky/") and f["rule"] == "debt"])

    def test_a_clean_water_record_never_hides_a_missed_test(self):
        """Grangeville has no broken health rule and 27 violations for missed tests. New York City's case began before the five years, and is open."""
        said = {place: next(f for f in json.loads(held) if f["id"] == "water") for place, held in self.made.db.execute(
            "SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id IN ('id/grangeville','ny/new-york','co/eaton','ca/lompoc')")}
        self.assertIn("no health violations but 27 violations for missed or late tests", said["id/grangeville"]["say"])
        self.assertIn("Where a test was missed, the record can't say if the water met the limit.", said["id/grangeville"]["say"])
        self.assertEqual(said["id/grangeville"]["short"], "27")
        self.assertIn("treated water kept in an open reservoir, since February 1, 2017. It is still open.", said["ny/new-york"]["say"])
        self.assertIn("no qualified operator in charge, from March 1, 2022 to July 7, 2022.", said["co/eaton"]["say"])
        self.assertIn("no missed tests", said["ca/lompoc"]["say"])
        alone = self.made.db.execute("""SELECT count(*) FROM figures z JOIN measures h ON h.pk=z.measure AND h.id='us/results-drinking-water/health_violations'
            JOIN measures t ON t.id='us/results-drinking-water/missed_tests' JOIN figures m ON m.place=z.place AND m.measure=t.pk AND m.category=z.category AND m.value>0
            WHERE z.value=0 AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.place=z.place AND n.measure=z.measure AND n.category=z.category)""").fetchone()[0]
        self.assertEqual(alone, 0)

    def test_a_property_tax_bill_past_the_surveys_limit_is_never_a_number(self):
        found = {place: next((f for f in json.loads(held) if f["id"] == "tax-bill"), {}) for place, held in self.made.db.execute(
            "SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id IN ('ny/nassau-county','pr/lares','ca/lompoc')")}
        self.assertIn("At least half of the homeowners in Nassau County paid $10,000 or more a year", found["ny/nassau-county"]["say"])
        self.assertIn("paid less than $200 a year", found["pr/lares"]["say"])
        self.assertIn("paid $2,737 a year in property tax, owners told a survey from 2020 to 2024. That is the whole bill", found["ca/lompoc"]["say"])
        printed = self.made.db.execute("SELECT min(value), max(value) FROM figures f JOIN measures m ON m.pk=f.measure WHERE m.id='us/about-people-and-homes/property_tax'").fetchone()
        self.assertTrue(200 <= printed[0] and printed[1] <= 10000, printed)

    def test_words(self):
        for place, f in self.all.items():
            said = " ".join((f["say"], f.get("beside", ""), f["unknown"], f["question"], f["label"]))
            self.assertNotRegex(said, r"\b(highest|lowest|worst|best|governments?|rank|because|wasted?)\b|—|\bNone\b" if self.made.by_id[place]["name"].lower().find("govern") < 0 else "—", place)
            self.assertIn(f["short"], f["say"])
            self.assertIn(f["add"], ("budget", "audits", "results"))

    def test_money_is_from_the_year_the_books_closed(self):
        """The Census Bureau's 2022 holds years that closed from July 2021 to September 2022. More than half closed in 2021."""
        years = Counter()
        for place, f in self.all.items():
            if f["rule"] in ("runs", "police", "debt") or "It spent $" in f["say"]:
                closed = self.made.closed[self.made.by_id[place]["pk"]]
                self.assertIn(facts.lower(facts.when(closed)), f["say"])
                self.assertNotIn("in 2022", f["say"])
                years[closed[:4]] += 1
        self.assertGreater(years["2021"], years["2022"])

    def test_a_number_far_from_its_peers_is_held_back_and_shown_lower(self):
        self.assertTrue(self.made.standing(self.made.by_id["nv/las-vegas"], "police")["strange"])
        self.assertIn("We don't know why yet.", facts.Facts.beside(8211, (400, "Florida cities of similar size", 30)))
        self.assertNotIn("why", facts.Facts.beside(391, (415, "U.S. cities of similar size", 34)))

    def test_california_is_counted_from_2020(self):
        """Its districts lost their charter schools to another line of the file, not to anything a reader would call a loss."""
        self.assertEqual(self.all["ca/schools/los-angeles"]["say"], "390,235 students were enrolled in Los Angeles Unified School District in fall 2025, 15% fewer than in fall 2020.")
        for place, f in self.all.items():
            if f["rule"] in ("students", "enrolled"):
                self.assertEqual("2020" in f["say"].split("students", 1)[1], place.startswith("ca/"), f["say"])
                self.assertTrue(not f.get("beside") or place.startswith("ca/") == ("California" in f["beside"]), f.get("beside"))

    def test_the_places_that_stand_out_in_a_state(self):
        db = sqlite3.connect(f"file:{answers.HOMES['us'].db}?mode=ro", uri=True)
        self.addCleanup(db.close)
        ohio = standouts(db)["oh"]
        self.assertAlmostEqual(ohio["count"], 609, delta=40)
        listed = [p for g in ohio["groups"] for p in g["places"]]
        self.assertEqual(len({p["id"] for p in listed}), ohio["count"])
        self.assertTrue(all(p["id"].startswith("oh/") and p["say"] == self.all[p["id"]]["say"] for p in listed))
        schools = next(g for g in ohio["groups"] if g["id"] == "schools")["places"]
        self.assertIn("oh/schools/olentangy", [p["id"] for p in schools[:5]])

    def test_plain_openings_say_how_places_like_it_did(self):
        self.assertEqual(self.all["oh/dayton"]["beside"], "Among 331 U.S. cities of similar size, the middle one grew 1.8%.")
        self.assertNotIn("beside", self.all["ny/new-york"])


if __name__ == "__main__":
    unittest.main()
