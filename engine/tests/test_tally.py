import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from engine import read, registry, source, tally
from engine.tests.sample import HAS_PDF, Case, pdf, xlsx

URL = "https://tea.texas.gov/results.xlsx"
HEAD = ["ID", "Name", "Adjusted", "Class", "Rate", "Region"]
A, B, C, STATE = "tx/schools/abbott", "tx/schools/abilene", "tx/schools/clarksville", "tx"


class Counting(Case):
    """Three districts and their state, in two years of one official file."""

    def setUp(self):
        super().setUp()
        self.meta.update(title="Texas graduation", url="https://tea.texas.gov/", records=["results"], covers="Graduation for school districts.", leaves_out="Student groups.",
                         measures={"class": {"record": "results", "label": "Students in the class", "unit": "students", "basis": "count", "definition": "Everyone in it."},
                                   "rate": {"record": "results", "label": "Graduated in four years", "unit": "percent", "basis": "context", "definition": "A share of the class."}})
        self.meta.pop("year_ends", None)
        self.sheets = {"2024": [["1", "Abbott", "No", "100", "90", "1"], ["2", "Abilene", "No", "200", "80", "1"], ["3", "Clarksville", "No", "50", "70", "2"]],
                       "2025": [["1", "Abbott", "No", "110", "91", "1"], ["2", "Abilene", "No", "210", "81", "1"], ["3", "Clarksville", "No", "55", "71", "2"]]}
        self.state, self.extra, self.totals = {"2024": 350, "2025": 375}, [], False

    def facts(self, kind=None, **files):
        self.publish(xlsx({y: [HEAD, *rows] for y, rows in self.sheets.items()}), URL)
        ids = {"1": A, "2": B, "3": C}
        self.proof = {"documents": self.proof["documents"], "checks": [], "totals": [], "replay": [
            {"doc": "book", "sheet": y, "header_row": 1, "id_column": "ID", "period": y, "where": {"Adjusted": "No"}, "columns": {"class": "Class", "rate": "Rate"}, "places": {f"{k} Total": v for k, v in ids.items()} if self.totals and y == "2025" else ids} for y in self.sheets]}
        self.rows = [[STATE, "class", "", "calendar_year", y, str(n), "final", "", "book"] for y, n in self.state.items()]
        for y, rows in self.sheets.items():
            for id, _, adjusted, size, rate, _ in rows:
                id = id.replace(" Total", "")
                if id in ids and adjusted == "No" and not (self.totals and y == "2025" and size == "60"):
                    self.rows += [[ids[id], m, "", "calendar_year", y, v, "final", "", "book"] for m, v in (("class", size), ("rate", rate)) if v.replace(".", "").isdigit()]
        self.rows += self.extra
        self.write("tx/results", **files)
        s = read.load("tx/results")
        with read.tempfile.TemporaryDirectory() as folder:
            found = tally.facts(s, read.Papers(s, folder), 30)
        return " ".join(f.says for f in found if kind in (None, f.kind))

    def test_a_record_that_holds_what_it_says_raises_nothing(self):
        self.assertEqual(self.facts(), "")

    def test_a_year_with_holes_beside_our_every(self):
        self.meta["covers"] = "Graduation for every school district."
        self.sheets["2025"] = self.sheets["2025"][:1]
        said = self.facts("years")
        self.assertIn('Our words say "every school district".', said)
        self.assertIn("school districts: 3 in 2024 and 1 in 2025.", said)

    def test_towns_are_counted_with_the_cities_among_them(self):
        """Massachusetts has 351 towns, and some of them are cities by law. Two readers were told that 18 were missing from a record without a mistake, and held it."""
        towns, cities = ([p.id for p in registry.places("ma").values() if p.kind == kind and p.active][:n] for kind, n in (("town", 40), ("city", 18)))
        self.meta.update(covers="Graduation for 58 towns.", measures={"class": self.meta["measures"]["class"]})
        said = {}
        for here in (towns + cities, towns):
            self.rows = [[id, "class", "", "calendar_year", "2025", str(100 + n), "final", "", "book"] for n, id in enumerate(here)]
            self.proof = {"documents": self.proof["documents"], "checks": [], "totals": []}
            self.write("ma/results")
            record = tally.Record(read.load("ma/results"))
            said[len(here)] = [f.says for f in tally._numbers(record)]
        self.assertEqual(said, {58: [], 40: ['Our words say "58 towns". The record holds 40 for "Students in the class".']})

    def test_a_number_of_places_that_is_all_the_years_together(self):
        self.meta["covers"] = "Graduation for 13 districts."
        many = [[str(n), f"District {n}", "No", "100", "90", "1"] for n in range(1, 14)]
        self.sheets = {"2024": many, "2025": many[:2]}
        # Only three of them have a place here, so the count and the words can't agree.
        self.assertNotIn("all the years together", self.facts("numbers"))

    def test_the_same_words_in_another_process(self):
        """The workflow counts again and looks for the same sentence. A set gives another order in every process, and a flag was lost."""
        self.sheets["2025"] += [[str(n), f"Charter {n}", "No", "10", "9", "1"] for n in range(20, 40)]
        self.facts()
        code = ("import sys, tempfile; from pathlib import Path; from engine import read, source, tally\n"
                "source.PLACES = Path(sys.argv[1]); s = read.load('tx/results')\n"
                "print([f.says for f in tally.facts(s, read.Papers(s, tempfile.mkdtemp()))])")
        said = {subprocess.run([sys.executable, "-c", code, str(source.PLACES)], capture_output=True, text=True, check=True, cwd=Path(tally.__file__).parents[1],
                               env={**os.environ, "PYTHONHASHSEED": str(seed), "CIVIC_CACHE": str(source.CACHE), "CIVIC_OFFLINE": "1"}).stdout for seed in range(1, 5)}
        self.assertEqual(len(said), 1)
        self.assertIn("Charter 2", said.pop())

    def test_marks_that_hide_a_number(self):
        self.sheets["2025"] += [[str(n), f"Small {n}", "No", "*", ">95%", "1"] for n in range(4, 8)] + [["8", "Tiny", "No", "-1", "-1", "1"]]
        said = self.facts("hidden")
        self.assertIn("has no number for some: 5 in 2025.", said)
        self.assertIn('">95%" 4 times, "-1" 1 times. 4 of them give only a limit.', said)

    def test_a_second_set_of_rows_for_the_same_places(self):
        for rows in self.sheets.values():
            rows += [[id, name, "Yes", size, "95", region] for id, name, _, size, _, region in rows[:3]]
        self.assertIn('The record takes those where "Adjusted" is "No". 3 of 3 also have one where it is "Yes".', self.facts("second"))

    def test_one_year_when_the_total_holds_somebody_else(self):
        self.state["2024"] = 400
        self.assertIn('In 2024 the state\'s "Students in the class" is 50 more than the school districts here add up to. In 2025 they match.', self.facts("totals"))

    def test_two_numbers_that_change_places_once(self):
        self.meta["measures"]["left"] = {"record": "results", "label": "Finished school", "unit": "students", "basis": "count", "definition": "Those with a diploma."}
        self.extra = [[p, "left", "", "calendar_year", y, str(n), "final", "", "book"] for y, by in (("2024", (90, 180, 45)), ("2025", (99, 260, 50))) for p, n in zip((A, B, C), by)]
        self.assertIn('"Finished school" is less than "Students in the class" 5 times of 6. Not in Abilene Independent School District, 2025: 260 and 210.', self.facts("flips"))

    def test_every_one_of_them_beside_the_list_of_places(self):
        """Three districts of Texas's thousand can't stand for all, so only a record that has nearly all is asked."""
        self.meta["covers"] = "Graduation for every school district."
        self.assertEqual(self.facts("everyone"), "")
        few = {p.id: p for p in (registry.place(id) for id in (A, B, C, "tx/schools/dallas"))}
        state_itself, self.meta["leaves_out"] = registry.place("tx"), "Groups of students."
        with mock.patch.object(registry, "places", lambda state: {**few, "tx": state_itself}):
            self.assertIn('We know 4 school districts in Texas, and the record has 3. The largest that aren\'t in it: Dallas', self.facts("everyone"))

    def test_two_lines_of_ours_that_disagree(self):
        self.meta.update(covers="Graduation for every school district.", leaves_out="Some districts are missing in 2025.")
        self.assertIn('One line of ours says "every school district". Another says "Some districts are missing in 2025."', self.facts("pairs"))

@unittest.skipUnless(HAS_PDF, "pdftotext isn't installed")
class Plans(Case):
    def test_a_plan_that_our_words_call_spent(self):
        from engine.tests.test_read import BOOK
        self.publish(pdf(BOOK))
        self.meta["measures"]["approved"].update(label="Spent by department", definition="What the city paid.")
        self.write()
        s = read.load("id/boise/budget")
        with read.tempfile.TemporaryDirectory() as folder:
            said = [f.says for f in tally.facts(s, read.Papers(s, folder)) if f.kind == "kinds"]
        self.assertEqual(len(said), 1)
        self.assertIn('Our words say "Spent"', said[0])
        self.assertIn("Adopted", said[0])


class Entries(unittest.TestCase):
    def test_a_count_of_votes_that_is_one_too_low(self):
        e = lambda n, text: {"title": f"Item {n}", "text": text, "date": "2026-12-01"}
        s = mock.Mock(entries=[*(e(n, "Passed, 9 to 0.") for n in range(20)), *(e(n, "Passed, 6 to 3.") for n in range(3))], meta={"covers": "The council's 22 votes in 2026."}, figures=[], measures={})
        self.assertEqual([f.says for f in tally._entries(mock.Mock(s=s))], ['Our words say "22 votes". The record holds 23, of which 23 say how the vote went and 3 were split.'])
        s.meta["covers"] = "The council's 23 votes in 2026, 3 split votes and 9 members."
        self.assertEqual(list(tally._entries(mock.Mock(s=s))), [])

    def test_a_day_that_is_one_off(self):
        papers = mock.Mock(docs={"book": {}}, pages=lambda path: ["Adopted September 9, 2026", "Printed on October 1, 2026"], path=lambda name: ("x", ""))
        s = mock.Mock(meta={"covers": "The budget as adopted on September 8, 2026.", "retrieved": "2026-12-25"})
        self.assertEqual([f.says for f in tally._printed_day(s, papers)], ["Our words say 2026-09-08. The document never prints that day, and it prints 2026-09-09."])
        s.meta["covers"] = "The budget as adopted on September 9, 2026, read on December 25, 2026."
        self.assertEqual(list(tally._printed_day(s, papers)), [])


if __name__ == "__main__":
    unittest.main()
