"""One printed number speaks for one figure. When two are proven by it, the number and its proof agree, and one of them is still wrong."""
import copy
import json
import unittest
from unittest import mock

from engine import check, source, spots
from engine.tests.sample import HAS_PDF, Case, pdf, single

TOWNS = ("id/boise", "id/nampa", "id/meridian", "id/caldwell", "id/eagle")
LINES = [("Boise", "612,345"), ("Nampa", "188,120"), ("Meridian", "201,700"), ("Caldwell", "95,310"), ("Eagle", "41,020")]


class OneSpot(Case):
    def setUp(self):
        super().setUp()
        self.meta["measures"]["approved"]["label"] = "Approved budget"
        self.rows = [[id, "approved", "", "fiscal_year", "FY2027", v.replace(",", ""), "final", "", "book"] for id, (_, v) in zip(TOWNS, LINES)]
        self.proof["totals"], self.proof["checks"] = [], [single("", name, "FY2027", v, place=id) for id, (name, v) in zip(TOWNS, LINES)]

    def neighbor(self, **spot):
        """Nampa gets Meridian's number, and its proof points to Meridian's line, too. Before, nothing said a word."""
        self.rows[1][5] = "201700"
        self.proof["checks"][1].update(near="Meridian", as_printed="201,700", **spot)

    def test_the_number_of_a_neighbor(self):
        self.assertNotIn("stands behind", self.says(self.check("id/budgets")))
        self.neighbor()
        self.assertIn('book, page 2, near "Meridian" stands behind 2 different numbers, and one printed number speaks for one: Nampa, FY2027; Meridian, FY2027. They differ in the place.', self.says(self.check("id/budgets")))

    def test_another_year_and_another_group(self):
        for part, value, says in ((4, "FY2026", "in the year"), (2, "Police", "in the group")):
            with self.subTest(says):
                rows, checks = copy.deepcopy(self.rows), copy.deepcopy(self.proof["checks"])
                self.rows.append(list(self.rows[0]))
                self.rows[-1][part] = value
                self.proof["checks"].append({**self.proof["checks"][0], {4: "period", 2: "category"}[part]: value})
                self.assertIn(says, self.says(self.check("id/budgets")))
                self.rows, self.proof["checks"] = rows, checks

    def test_a_total_under_two_names_is_only_asked_about(self):
        self.meta["measures"]["spent"] = {**self.meta["measures"]["approved"], "label": "Spent"}
        self.rows.append([*self.rows[0][:1], "spent", *self.rows[0][2:]])
        self.proof["checks"].append({**self.proof["checks"][0], "measure": "spent"})
        result = self.check("id/budgets")
        self.assertNotIn("stands behind", self.says(result))
        self.assertIn("They differ in the name of the measure", self.says(result, "look"))

    def test_a_cell_and_a_row_of_a_file(self):
        for spot in ({"sheet": "Budget", "cell": "C$7"}, {"row": "Meridian", "column": "FY27"}):
            with self.subTest(spot):
                self.proof["checks"][1:3] = [{**{k: v for k, v in c.items() if k not in ("page", "near", "sheet", "cell", "row", "column")}, **spot} for c in self.proof["checks"][1:3]]
                self.assertIn("They differ in the place", self.says(self.check("id/budgets")))
        self.proof["checks"][1]["column"] = "FY26"          # Another column is another number.
        self.assertNotIn("stands behind", self.says(self.check("id/budgets")))

    def test_two_columns_of_one_line_and_two_zeros_are_fine(self):
        self.neighbor(column="FY26")
        self.proof["checks"][2]["column"] = "FY27"
        self.assertNotIn("stands behind", self.says(self.check("id/budgets")))
        for c, r in ((self.proof["checks"][1], self.rows[1]), (self.proof["checks"][2], self.rows[2])):
            c.pop("column")
            c["as_printed"] = r[5] = "0"
        self.assertNotIn("stands behind", self.says(self.check("id/budgets")))

    def test_what_is_published_already_is_asked_about(self):
        """So a new rule doesn't stop the build. A new pair in the same record is stopped."""
        self.neighbor()
        with mock.patch.object(check, "published_proof", lambda folder: copy.deepcopy(self.proof)):
            result = self.check("id/budgets")
            self.assertNotIn("stands behind", self.says(result))
            self.assertIn("stands behind", self.says(result, "look"))
            old = copy.deepcopy(self.proof)
        self.proof["checks"][3].update(near="Eagle", as_printed="41,020")
        self.rows[3][5] = "41020"
        with mock.patch.object(check, "published_proof", lambda folder: old):
            self.assertIn('near "Eagle" stands behind', self.says(self.check("id/budgets")))

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_the_same_line_in_other_words(self):
        """The two proofs name the line differently, so only the open document shows that it is one line."""
        page = "\n".join(f"{'City of ' + name:<30}{v:>12}" for name, v in LINES)
        self.publish(pdf(["Budgets of Idaho cities, fiscal year 2027", page]))
        self.assertNotIn("stands behind", self.says(self.online(name="id/budgets")))
        self.neighbor()
        self.proof["checks"][1]["near"] = "City of Meridian"
        self.assertNotIn("stands behind", self.says(self.check("id/budgets")))
        self.assertIn("They differ in the place", self.says(self.online(name="id/budgets")))


    def test_the_same_cell_written_two_ways(self):
        for n, cell in ((1, {"sheet": "Budget", "cell": "C07", "page": 1}), (2, {"sheet": "Budget", "cell": "$c$7", "page": 2})):
            self.proof["checks"][n] = {**{k: v for k, v in self.proof["checks"][n].items() if k not in ("page", "near")}, **cell}
        self.assertIn("They differ in the place", self.says(self.check("id/budgets")))

    def test_a_private_name_is_not_said_again(self):
        for n, r in enumerate(self.rows[:2]):
            r[2] = ("Payment to John Q. Smith, 123 Main Street", "Payment to Jane R. Doe, 124 Main Street")[n]
            self.proof["checks"][n].update(category=r[2], near="Total", as_printed="612,345")
        said = self.says(self.check("id/budgets"))
        line = next((l for l in said.splitlines() if "stands behind" in l), "")
        self.assertIn("a category", line)
        self.assertNotIn("Smith", line)


class OwnLine(Case):
    """"Chester" was looked for, and "Cheraw, Chesterfield" was found. The number there was called compared."""

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_a_name_inside_another_line(self):
        rows = [("Cheraw", "Chester", "8%"), ("Chester", "Chester", "7%"), ("Rushford Village", "Fillmore", "7%"), ("Rushford", "Fillmore", "7%")]
        self.publish(pdf(["Rates of cities", "\n".join(f"{a:<20}{b:<20}{c:>8}" for a, b, c in rows)]))
        self.proof["totals"] = []
        for printed, stops in (("7%", False), ("8%", True)):
            self.meta.update(records=["taxes"], measures={"rate": {"record": "taxes", "label": "Rate", "unit": "percent", "basis": "levy", "definition": "In all."}})
            self.rows = [["id/boise", "rate", "", "calendar_year", "2027", printed.strip("%"), "final", "", "book"]]
            self.proof["checks"] = [{"measure": "rate", "period": "2027", "place": "id/boise", "doc": "book", "page": 2, "near": "Chester", "as_printed": printed}]
            said = self.says(self.online(name="id/boise/taxes"))
            if printed == "7%":
                self.assertEqual(self.evidence["lines"][0], "Chester Chester 7%")
                self.proof["checks"][0]["near"] = "Rushford"
                self.online(name="id/boise/taxes")
                self.assertEqual(self.evidence["lines"][0], "Rushford Fillmore 7%")
            self.assertEqual('8% is in the line "Cheraw Chester 8%", and "Chester" has a line of its own: "Chester Chester 7%"' in said, stops, said)


class OwnRow(Case):
    """A day is compared in the row with the item's own number. Every wrong day stands somewhere in a file with a thousand meetings."""
    FEED = "https://webapi.legistar.com/v1/boise/events"

    def day(self, date, feed, more=None, where="meeting 2443"):
        self.meta.update(records=["meetings"], measures=None, headline={"asks": "When does the council meet?", "answers": "At 6 pm."})
        self.web[self.FEED] = json.dumps(feed).encode()
        for id, row in (more or {}).items():
            self.web[f"{self.FEED}/{id}"] = json.dumps(row).encode()
        self.proof = {"documents": [{"id": "feed", "url": self.FEED, "changes": "every day", "official": "The service behind the city's pages.", "official_url": "https://www.cityofboise.org/"}]}
        row = ["meeting-2443", "id/boise", "meetings", date, "", "City Council", "6 pm, Council Chambers.", "done", self.FEED, "feed", where]
        return self.online(name="id/boise/meetings", **{"figures.csv": None, "entries.csv": [source.ENTRY_FIELDS, row]})

    def test_a_day_of_another_row_is_not_this_ones(self):
        event = lambda id, day, wrote="2026-01-01": {"EventId": id, "EventDate": f"{day}T00:00:00", "EventLastModifiedUtc": f"{wrote}T10:00:00"}
        feed = [event(2442, "2026-12-08"), event(2443, "2026-12-15", "2026-12-16"), event(2444, "2026-12-22")]
        looked = lambda r: (r.numbers["all"], r.numbers["compared"])
        right = self.day("2026-12-15", feed)
        self.assertNotIn("the record says", self.says(right, "fix") + self.says(right, "look"))
        for wrong in ("2026-12-08", "2026-12-16"):          # The meeting before it, and the day somebody wrote the row. Both stand in the file.
            said = self.says(self.day(wrong, feed))
            self.assertIn(f"City Council: the record says {wrong}, and the document gives 2026-12-15 for it.", said)
        # A feed that ends years before this meeting. Its own address has it.
        old = [event(n, "2020-10-06") for n in range(1000, 1010)] + [event(1011, "2026-12-15")]
        gone, there = self.day("2026-12-15", old), self.day("2026-12-15", old, {2443: event(2443, "2026-12-15")})
        self.assertEqual(looked(there)[1] - looked(gone)[1], 1)
        self.assertIn("gives 2026-12-15 for it", self.says(self.day("2026-12-08", old, {2443: event(2443, "2026-12-15")})))


class Tables(unittest.TestCase):
    def one(self, **more):
        return {"doc": "book", "period": "FY2027", "id_column": "ID", "columns": {"approved": "FY27"}, "places": {"1": "id/boise", "2": "id/nampa"}, **more}

    def differs(self, *more):
        found = spots.tables([self.one(), *(self.one(**m) for m in more)])
        return [s.differs for s in found]

    def test_one_column_given_out_twice(self):
        self.assertEqual(self.differs({"period": "FY2026"}), [["year"]])          # The group of columns beside the right one.
        self.assertEqual(self.differs({"columns": {"approved/Police": "FY27"}}), [["group"]])
        self.assertEqual(self.differs({"columns": {"spent": "FY27"}}), [[]])
        self.assertEqual(self.differs({"places": {"1": "id/nampa"}}), [["place"]])

    def test_what_reads_other_cells(self):
        self.assertEqual(self.differs({"period": "FY2026", "columns": {"approved": "FY26"}}, {"period": "FY2025", "sheet": "2025"}, {"period": "FY2024", "doc": "old"}, {"period": "FY2023", "where": {"Year": "2023"}}), [])
        self.assertEqual(self.differs({}, {"period": "FY2026", "places": {"3": "id/eagle"}}), [])
        groups = {"category_column": "Kind", "columns": {"approved": "Sum"}}
        self.assertEqual(self.differs({**groups, "categories": {"A": "Police"}}, {**groups, "categories": {"B": "Parks"}, "columns": {"approved/x": "Sum"}}), [])


if __name__ == "__main__":
    unittest.main()
