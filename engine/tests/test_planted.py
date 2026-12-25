"""The kinds of planted mistakes that got through on December 25, each small. engine/tests/mutations.py plants all of them in real records."""
import importlib.util
import unittest
from pathlib import Path

from engine import source
from engine.tests.sample import HAS_PDF, Case, pdf, single

YEARS = ("FY2025", "FY2026", "FY2027")
BILLED, PAID = (152_310, 161_948, 170_221), (149_877, 158_402, 166_905)


class Planted(Case):
    def two_measures(self, rows=PAID, paid=True):
        """What a district billed stands on page 2, and what it was paid on page 3."""
        self.meta["measures"]["paid"] = {**self.meta["measures"]["approved"], "label": "Paid by June"}
        self.meta["measures"]["approved"]["label"] = "Billed"
        self.rows = [["id/boise", m, c, "fiscal_year", y, str(v), "final", "", "book"] for m, values in (("approved", BILLED), ("paid", rows)) for c in ("", "Library") for y, v in zip(YEARS, values)]
        billed = [single(c, f"{c or 'All'} billed {y[2:]}", y, f"{v:,}", page=2) for c in ("", "Library") for y, v in zip(YEARS, BILLED)]
        self.proof["totals"], self.proof["checks"] = [], billed + ([single("", f"All paid {y[2:]}", y, f"{v:,}", measure="paid", page=3) for y, v in zip(YEARS, rows)] if paid else [])

    def test_one_page_leaves_a_measure_without_a_printed_number(self):
        """All proofs from one page, and the totals stand on that page, too. So nothing said that the other page has none."""
        self.two_measures()
        self.assertNotIn("No printed number speaks for", self.says(self.check(), "look"))
        self.two_measures(paid=False)
        self.assertIn("No printed number speaks for Paid by June, and the others have 6.", self.says(self.check(), "look"))

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_the_next_column_of_the_right_row(self):
        """The line is right, and the number in it belongs to the measure beside ours."""
        line = lambda y, a, b: f"Fiscal year {y[2:]:<12}{a:>14,}{b:>14,}"
        self.publish(pdf(["FY 2027 Adopted Budget", "Levy          Billed          Paid\n" + "\n".join(map(line, YEARS, BILLED, PAID))]))
        self.meta["measures"]["paid"] = {**self.meta["measures"]["approved"], "label": "Paid by June"}
        for wrong in (False, True):
            values = [*PAID[:2], BILLED[2] if wrong else PAID[2]]
            self.rows = [["id/boise", m, "", "fiscal_year", y, str(v), "final", "", "book"] for m, some in (("approved", BILLED), ("paid", values)) for y, v in zip(YEARS, some)]
            self.proof["totals"], self.proof["checks"] = [], [single("", f"Fiscal year {y[2:]}", y, f"{v:,}", measure="paid") for y, v in zip(YEARS, values)]
            self.assertEqual("the line has this number once, and the record gives it to" in self.says(self.online(), "look"), wrong)

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_two_years_that_are_equal_by_chance(self):
        """187 crimes in one year and 187 three years later. Only a long number that comes twice is worth a question."""
        for value, asked in ((187, False), (4_870, False), (187_310, True)):
            values = (value, 2_345, value)
            self.publish(pdf(["FY 2027 Adopted Budget", "\n".join(f"Fiscal year {y[2:]:<12}{v:>14,}" for y, v in zip(YEARS, values))]))
            self.rows = [["id/boise", "approved", "", "fiscal_year", y, str(v), "final", "", "book"] for y, v in zip(YEARS, values)]
            self.proof["totals"], self.proof["checks"] = [], [single("", f"Fiscal year {y[2:]}", y, f"{v:,}") for y, v in zip(YEARS[1:], values[1:])]
            self.assertEqual("the record gives it to" in self.says(self.online(), "look"), asked, value)

    def test_an_outcome_turned_around(self):
        """The planter only knew a small "passed", so after the records said "Passed 11 to 1" it planted nothing."""
        self.meta.update(records=["laws"], measures=None, headline={"asks": "Did it pass?", "answers": "Yes."})
        for text, odd in (("Passed 11 to 1. This starts the review.", False), ("Failed 11 to 1. This starts the review.", True), ("Failed 1 to 12.", False), ("Passed 1 to 12.", True), ("Amendment failed 7 to 5.", True)):
            row = ["8c", "id/boise", "laws", "2026-09-28", "", "Create a district", text, "done", "https://www.cityofboise.org/m", "book", "Page 4, item 8c"]
            said = self.says(self.check("id/boise/laws", **{"figures.csv": None, "entries.csv": [source.ENTRY_FIELDS, row]}), "look")
            self.assertEqual("The outcome and the majority disagree" in said, odd, text)

    def test_the_planter_plants_something_or_stops(self):
        spec = importlib.util.spec_from_file_location("mutations", Path(__file__).with_name("mutations.py"))
        planter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(planter)
        planted, rng = [], __import__("random").Random(1)
        row = {"place": "x", "date": "2026-09-28", "text": "Passed 11 to 1. Yes: Brevik, Lord. No: Ryan.", "where": "Page 4", "title": "A"}
        planter.examples("x/laws", [row], {}, {}, lambda items, limit=None: items[:1], rng, lambda kind, i, edit, *a, **k: planted.append((kind, edit)))
        self.assertEqual(dict(planted)["outcome"]["text"][:14], "Failed 11 to 1")
        with self.assertRaises(ValueError):
            planter.examples("x/laws", [{**row, "text": "Adopted 11 to 1. Yes: Brevik. No: Ryan."}], {}, {}, lambda items, limit=None: items[:1], rng, lambda *a, **k: None)


if __name__ == "__main__":
    unittest.main()
