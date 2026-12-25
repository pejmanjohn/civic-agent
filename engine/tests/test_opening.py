"""The sentence a place opens with. The figures were worked out in strategy/editorial.md, part 3, before this code existed."""

import re
import sqlite3
import unittest
from collections import Counter

from engine import answers, facts
from engine.opening import UNUSUAL, Openings

OPENS = {
    "or/eugene": "Eugene runs its own power company, and it took 37 cents of every dollar the city spent in 2022. Fewer than 1 in 5 U.S. cities of similar size do.",
    "oh/columbus": "Columbus owed 25 months of its income in 2022, more than 9 in 10 U.S. cities of similar size. The middle one owed 15 months.",
    "tx/marfa": "Marfa has 11.8% fewer people than in 2020. That is a bigger loss than in 9 of 10 Texas cities of similar size. The middle one grew 2.7%.",
    "ny/new-york": "8,584,629 people lived in New York City in 2025, 166,559 fewer than in 2020.",
    "nv/las-vegas": "Las Vegas owed 5 months of its income in 2022, less than 9 in 10 U.S. cities of similar size. The middle one owed 14 months.",
    "fl/medley": "1,075 people lived in Medley in 2025, 16 more than in 2020.",
    "tx/harris-county": "600 public bodies tax or serve people in Harris County: the county itself, 34 cities, 29 school districts and 536 special districts.",
    "va/fairfax-county": "Fairfax County runs its own schools, and it took 49 cents of every dollar the county spent in 2022. Fewer than 1 in 5 U.S. counties of similar size do.",
    "or/schools/eugene-school-district-4j": "15,675 students were enrolled in Eugene School District 4J in fall 2025, 9% fewer than ten years before.",
    "ny/schools/kiryas-joel-village-union-free": "122 students were enrolled in Kiryas Joel Village Union Free School District in fall 2025, 18% more than ten years before.",
    "or/districts/lane-fire-authority": "Lane Fire Authority is one of 55 special districts in Lane County. It spent $9.2 million in 2022.",
    "nd/adams-township": "Adams Township is one of 36 townships in Walsh County. It spent $18,000 in 2022.",
}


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
        self.assertAlmostEqual(fired[True], 9367, delta=0.02 * 9367)
        self.assertAlmostEqual(len(self.all), 92890 - 1996, delta=0.02 * 92890)

    def test_no_opening_uses_a_total_that_was_mostly_filled_in(self):
        for place, f in self.all.items():
            pk = self.made.by_id[place]["pk"]
            needs = {"runs": ["Spending"], "police": ["Spending"], "debt": ["Debt", "Money in"]}.get(f["rule"], ["Spending"] if "It spent $" in f["say"] else [])
            self.assertTrue(all(self.made.sound(pk, what) for what in needs), place)

    def test_words(self):
        for place, f in self.all.items():
            said = " ".join((f["say"], f.get("beside", ""), f["unknown"], f["question"], f["label"]))
            self.assertNotRegex(said, r"\b(highest|lowest|worst|best|governments?|rank|because|wasted?)\b|—|\bNone\b" if self.made.by_id[place]["name"].lower().find("govern") < 0 else "—", place)
            self.assertIn(f["short"], f["say"])
            self.assertIn(f["add"], ("budget", "audits", "results"))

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

    def test_plain_openings_say_how_places_like_it_did(self):
        self.assertEqual(self.all["oh/dayton"]["beside"], "Among 331 U.S. cities of similar size, the middle one grew 1.8%.")
        self.assertNotIn("beside", self.all["ny/new-york"])


if __name__ == "__main__":
    unittest.main()
