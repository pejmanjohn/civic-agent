"""The Census Bureau's school tables: a state's money has to add up, and a 0 that nobody reported isn't a zero."""
import unittest

from engine import national, source

FOLDER = source.PLACES / "us/spending-schools"


def functions(year):
    """The script's own rules, without the downloads that come first in it."""
    text = (FOLDER / "extract.py").read_text(encoding="utf-8")
    held = {"year": year, "NOT_REPORTED": {"ct", "hi"}}
    exec(text[text.index("def adds_up("):text.index("def state_totals(")], held)
    return held


class SchoolMoneyTest(unittest.TestCase):
    def test_nebraska_s_first_table_does_not_add_up(self):
        adds_up = functions(24)["adds_up"]
        nebraska = {"C": "6106544", "D": "639242", "E": "2051725", "F": "1164342"}
        self.assertFalse(adds_up(nebraska), "Local money fell by more than half, and it never happened.")
        self.assertTrue(adds_up({**nebraska, "F": "3415577"}))
        self.assertTrue(adds_up({"C": "100", "D": "40", "E": "(X)", "F": "60"}), "Washington, D.C. has no state money.")

    def test_every_state_s_money_adds_up_to_no_fall_by_half(self):
        for state in ("ne", "wa", "ct"):
            local = {r["period"]: float(r["value"]) for r in national.rows_for(FOLDER, state, {}) if (r["measure"], r["category"]) == ("local", "")}
            self.assertGreater(local["2023-24"], local["2018-19"] / 2, state)

    def test_debt_has_the_short_term_notes(self):
        owed = functions(24)["owed"]
        self.assertEqual(owed("ny/schools/greenport-union-free", "4210", {"_66V": "16940"}, {"FL_41F": "R"}), 21_150_000)
        self.assertEqual(functions(19)["owed"]("az/schools/bisbee", "0", {"_66V": "510000"}, {"FL_41F": "R"}), 510_000)

    def test_a_zero_that_nobody_reported_is_no_number(self):
        owed = functions(24)["owed"]
        for place, mark in (("ct/danbury", "R"), ("hi/schools/hawaii", "R"), ("nd/schools/bowman", "I")):
            self.assertIsNone(owed(place, "0", {"_66V": "0"}, {"FL_41F": mark}), place)
        self.assertEqual(owed("tx/schools/marfa", "0", {"_66V": "0"}, {"FL_41F": "R"}), 0, "This one says that it owes nothing.")
        held = [r for r in national.rows_for(FOLDER, "ct/danbury", {}) if r["measure"] == "debt"]
        self.assertEqual([r["value"] for r in held if r["value"] == "0"], [])

    def test_no_amount_for_each_student_by_a_count_that_fits_no_year(self):
        text = (FOLDER / "extract.py").read_text(encoding="utf-8")
        held = {}
        exec(text[text.index("AROUND = {"):text.index("def without_doubtful(")], held)
        why = held["no_divisor"]
        self.assertEqual(why("in", 24, 650, "03", {19: 1575}, {"2020-21": 1499, "2025-26": 1432}), "the count fits no year")      # Mitchell
        self.assertEqual(why("ks", 24, 1715, "03", {19: 890}, {"2020-21": 843, "2025-26": 889}), "the count fits no year")        # Jefferson West
        self.assertEqual(why("tx", 24, 1400, "03", {19: 700}, {"2020-21": 800, "2025-26": 1600}), "", "This district grew.")
        self.assertEqual(why("ca", 24, 1300, "01", {19: 1250}, {"2020-21": 400, "2025-26": 380}), "", "Its charter schools are in the survey every year.")
        self.assertEqual(why("mo", 24, 2000, "05", {}, {}, 9), "shares its students")
        self.assertEqual(why("nj", 24, 400, "05", {}, {}, 4), "shares its students")
        for state in ("ma", "de", "nj"):
            self.assertEqual(why(state, 24, 1200, "05", {}, {}, 1.2), "", "A whole high school.")
        self.assertEqual(why("vt", 24, 40, "06", {}, {}), "runs no school")

    def test_the_districts_themselves(self):
        def amounts(place):
            return {r["period"] for r in national.rows_for(FOLDER, place, {}) if (r["measure"], r["category"]) == ("current", "")}
        for place in ("in/schools/mitchell", "ks/schools/jefferson-west", "mo/schools/appleton-city-r-ii", "vt/schools/sandgate"):
            self.assertNotIn("2023-24", amounts(place), place)
        self.assertEqual(amounts("mo/schools/st-louis-co-special-sch-dt"), set())
        for place in ("tx/schools/fort-stockton", "tx/schools/roscoe-collegiate", "de/schools/polytech", "ma/schools/minute-man-voc-tech"):
            self.assertEqual(len(amounts(place)), 3, place)


if __name__ == "__main__":
    unittest.main()
