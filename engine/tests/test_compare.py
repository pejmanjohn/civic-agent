import copy
import json
import unittest
from unittest import mock

from engine import check, compare, registry, source
from engine.tests.sample import HAS_PDF, Case, pdf, single, xlsx

LINES = [("Library", 16873889, 18104231, 19093738, 20164159), ("Police", 91771413, 96175698, 101433245, 105117980), ("Fire", 70200111, 74355222, 79800333, 85700444),
         ("Parks", 40100555, 41200666, 42300777, 43400888), ("Solid Waste", 42340128, 48953669, 51134727, 55927083), ("Planning", 8100999, 8200111, 8300222, 8400333),
         ("Legal", 3100444, 3200555, 3300666, 3400777), ("Finance", 11100888, 11200999, 11300111, 11400222)]
YEARS = ("FY2024", "FY2025", "FY2026", "FY2027")


def page(lines, title="ALL FUNDS BUDGET SUMMARY"):
    return "\n".join([title, "Year ending September 30, 2027", "      Fund                " + "".join(f"{y:>16}" for y in YEARS),
                      *(f" {name:<25}" + "".join(f"{v:>16,}" for v in values) for name, *values in lines)])


class ReadOnce(unittest.TestCase):
    """Pages and lines are held between two looks at one document. A stranger's document mustn't fill the memory that way."""

    def setUp(self):
        import tempfile
        from pathlib import Path
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.file = Path(folder.name) / "book.pdf"
        self.file.write_text("one")
        for name, value in (("_READ", {}), ("MOST_READ", 1000), ("LARGEST_READ", 400)):
            patcher = mock.patch.object(compare, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.times = 0

    def read(self, what, found):
        def once():
            self.times += 1
            return found
        return compare._read_once(self.file, what, once)

    def test_a_page_is_read_once_while_its_file_stays_as_it_is(self):
        self.assertEqual([self.read(1, ["a page"]), self.read(1, ["never read"])], [["a page"], ["a page"]])
        self.assertEqual(self.times, 1)
        self.file.write_text("another book")
        self.assertEqual(self.read(1, ["the new page"]), ["the new page"])

    def test_it_holds_so_many_letters_and_not_so_many_pages(self):
        for n in range(10):      # Ten pages of 300 letters, where 1,000 may be held.
            self.read(n, ["x" * 300])
        self.assertLessEqual(sum(held for _, held in compare._READ.values()), 1000)
        self.assertEqual(sorted(key[-1] for key in compare._READ), [7, 8, 9], "The oldest go first.")
        self.read("too long", ["x" * 401])
        self.assertNotIn("too long", [key[-1] for key in compare._READ], "What is too large alone isn't held.")
        self.assertEqual([self.read("too long", ["x" * 401]), self.times], [["x" * 401], 12], "It is read again each time.")

    def test_a_line_counts_by_its_words_and_by_the_digits_of_its_numbers(self):
        from decimal import Decimal
        short, long = compare.Line(1, "Police", "", {1: Decimal(5)}), compare.Line(2, "Police", "", {1: Decimal("9" * 5000)})
        self.assertLess(compare._held([short]), 400)
        self.assertGreater(compare._held([long]), 5000)
        self.read("a sheet", [long])
        self.assertEqual(compare._READ, {}, "One line with a number of five thousand digits is too large to hold.")


class Printed(Case):
    """A budget with eight lines and four years. The proof points at two of its numbers, and the program has to find the other thirty."""

    def setUp(self):
        super().setUp()
        self.meta.pop("headline")
        self.ours = {(name if name != "Solid Waste" else "Trash", y): v for name, *values in LINES for y, v in zip(YEARS, values)}
        self.proof["totals"] = []
        self.proof["checks"] = [single("Police", "Police", "FY2027", "105,117,980"), single("Trash", "Solid Waste", "FY2026", "51,134,727")]

    def compared(self, pages=None, **files):
        self.rows = [["id/boise", "approved", c, "fiscal_year", y, str(v), "final", "", "book"] for (c, y), v in self.ours.items()]
        self.publish(pdf(pages or ["Contents", page(LINES)]))
        with mock.patch("engine.online._counted"):
            result = self.online(**files)
        return result, self.evidence["numbers"]

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_every_number_of_a_printed_table(self):
        result, numbers = self.compared()
        self.assertEqual((numbers["all"], numbers["compared"]), (32, 32))
        self.assertEqual([f.rule for f in result.findings if "beside" in f.rule], [])

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_the_mistakes_that_no_reader_was_shown(self):
        true = dict(self.ours)
        swapped = {("Parks", "FY2025"): true["Planning", "FY2025"], ("Planning", "FY2025"): true["Parks", "FY2025"]}
        for wrong, says in ((swapped, 'Ours stands in the line "Planning".'), ({("Fire", "FY2026"): true["Fire", "FY2025"]}, "Ours stands in the same line, under another heading."),
                            ({("Legal", "FY2024"): 3104044}, 'line "Legal" has $3,100,444 there.')):
            self.ours = {**true, **wrong}
            result, numbers = self.compared()
            self.assertIn(says, self.says(result), wrong)
            self.assertEqual(sum(f.rule == "online-beside" for f in result.fixes), len(wrong))
        old = {("id/boise", "approved", c, "fiscal_year", y): (str(v),) for (c, y), v in self.ours.items()}
        with mock.patch("engine.online.is_published", lambda folder: True), mock.patch("engine.online.published", lambda folder: old):       # What is on the site already waits for a look, and a number that changes with this doesn't.
            result, numbers = self.compared()
            self.assertEqual(compare.line(numbers), "All 32 numbers compared with the document. 1 is different there. That shows the others are copied right, each from a line with the name we give it.")
            self.assertEqual({f.level for f in result.findings if f.rule == "online-beside"}, {"look"})
            self.ours["Fire", "FY2026"] = true["Fire", "FY2025"]
            result, _ = self.compared()
            self.assertEqual({f.level for f in result.findings if f.rule == "online-beside"}, {"look", "fix"})

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_what_isnt_found_is_never_called_compared(self):
        self.ours["Sports and pools", "FY2027"] = 777_123_456      # Worked out, and printed nowhere.
        result, numbers = self.compared()
        self.assertEqual((numbers["all"], numbers["compared"]), (33, 32))
        self.assertIn("No program found 1 of the 33 numbers in the document, such as Sports and pools, FY2027.", self.says(result, "look"))
        self.assertNotIn("online-beside", [f.rule for f in result.findings])
        self.assertIn("32 of 33 numbers compared with the document. Nobody has compared the last one.", compare.line(numbers))

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_the_page_that_the_proof_names_goes_first(self):
        """Portland prints a table of all money and one of its general fund, and three lines are the same in both."""
        other = [(name, *([v * 3 for v in values] if name not in ("Library", "Legal", "Planning") else values)) for name, *values in LINES]
        self.ours["Fire", "FY2027"] = other[2][4]
        result, _ = self.compared(["Contents", page(LINES), page(other, "WITH FEDERAL MONEY")])
        self.assertIn("Fire, FY2027: the record says $257,101,332. On page 2 the document's line \"Fire\" has $85,700,444 there.", self.says(result))

    def test_the_line_on_a_record(self):
        say = lambda whole, compared, of="numbers": compare.line({"all": whole, "compared": compared, "of": of})
        self.assertEqual(say(3694, 3694), "All 3,694 numbers compared with the document.")
        self.assertEqual(say(150, 14), "14 of 150 numbers compared with the document. Nobody has compared the others.")
        self.assertEqual(say(150, 0), "Nobody has compared its 150 numbers with the document.")
        self.assertEqual(say(0, 0), "")

    def test_compared_says_what_it_shows(self):
        """A city can have its neighbor's number, copied right. Then the line has the neighbor's name."""
        say = lambda compared, named, whole=20: compare.line({"all": whole, "compared": compared, "named": named, "of": "numbers"}).partition("document. ")[2]
        self.assertEqual(say(20, 20), "That shows they are copied right, each from a line with the name we give it.")
        self.assertEqual(say(20, 17), "That shows they are copied right. 3 of them stand in a line without the name we give them, so only a reader can say whether it is the right line.")
        self.assertEqual(say(1, 0, 1), "That shows it is copied right. It stands in a line without the name we give it, so only a reader can say whether it is the right line.")


class Blocks(Case):
    """A workbook with a block for each town, and another way of counting on the next line."""
    TOWNS = [p for p in registry.places("nj").values() if p.kind == "city" and p.active and len(compare._core(p.id)) == 1 and compare._alone(p.id, p.name)][:12]
    KINDS = ("Murder", "Robbery", "Burglary", "Larceny")
    SHEET = "2023"

    def setUp(self):
        super().setUp()
        self.true = {p.id: [n % 3, 12 + n, 140 + 7 * n, 1500 + 31 * n] for n, p in enumerate(self.TOWNS)}
        rows = [["Number", "Agency", *self.KINDS]]
        for n, p in enumerate(self.TOWNS):
            rows += [[f"NJ{n:07}", f"{p.name.upper()} PD", 8000 + n], ["", "Number of Offenses", *self.true[p.id]], ["", "Number of Clearances", 0, 3 + n, 14 + n, 25 + n]]
        self.sheet = xlsx({self.SHEET: rows})
        self.ours = copy.deepcopy(self.true)

    def found(self):
        self.publish(self.sheet, "https://www.nj.gov/crime.xlsx")
        self.meta.update(url="https://www.nj.gov/", measures={"offenses": {"record": "results", "label": "Crimes", "unit": "offenses", "definition": "Reported."}})
        self.proof = {"documents": [{**self.proof["documents"][0]}], "totals": [], "checks": [
            {"place": p.id, "measure": "offenses", "category": "Larceny", "period": "2023", "doc": "book", "sheet": self.SHEET, "cell": f"F{3 + 3 * n}", "near": "Number of Offenses", "as_printed": str(self.true[p.id][3])} for n, p in enumerate(self.TOWNS[:3])]}
        self.rows = [[id, "offenses", k, "calendar_year", "2023", str(v), "final", "", "book"] for id, values in self.ours.items() for k, v in zip(self.KINDS, values)]
        s = source.read(self.write("nj/results-safety"))
        path = self.home / "book.xlsx"
        path.write_bytes(self.sheet)
        return compare.tables(s, lambda doc: path)

    def test_a_town_is_found_by_the_name_over_its_lines(self):
        found = self.found()
        self.assertEqual((len(found.same), found.other), (48, {}))

    def test_two_towns_that_hold_each_others_numbers(self):
        a, b = self.TOWNS[4].id, self.TOWNS[7].id
        self.ours[a], self.ours[b] = self.ours[b], self.ours[a]
        found = self.found()
        self.assertFalse([k for k in found.same if k[0] in (a, b) and self.ours[a][self.KINDS.index(k[2])] != self.ours[b][self.KINDS.index(k[2])]])
        self.assertTrue({(a, "offenses", "Larceny", "2023"), (b, "offenses", "Larceny", "2023")} <= set(found.other))


    def test_a_sheet_about_another_county_proves_nothing(self):
        self.SHEET = "Atlantic"
        self.setUp()
        a, b = self.TOWNS[4].id, self.TOWNS[7].id
        self.ours[a], self.ours[b] = self.ours[b], self.ours[a]
        self.assertFalse([k for k in self.found().other if "nj/atlantic-county" not in registry.place(k[0]).counties])


class Small(unittest.TestCase):
    def test_shares_and_long_decimals(self):
        lines = compare._as_shares([compare.Line(1, "AHSTW", "", {"C": compare.Decimal("93.442622951")}), compare.Line(2, "Alton", "", {"C": compare.Decimal("0.08725")})], {1, 3})
        values = {line.cells["C"] for line in lines}
        self.assertTrue({compare.Decimal("93.4"), compare.Decimal("8.725")} <= values)

    def test_a_name_inside_another_name(self):
        """North Union isn't Union, and one of six Washington Townships needs its county."""
        self.assertFalse(compare._alone("oh/schools/union", "North Union Local School District Union"))
        self.assertTrue(compare._alone("nj/absecon", "NJ0010100 ABSECON CITY PD"))
        self.assertFalse(compare._alone("nj/washington-township-morris-county", "WASHINGTON TWP PD"))
        self.assertTrue(compare._alone("nj/washington-township-morris-county", "WASHINGTON TWP PD", "the sheet Morris"))
        self.assertFalse(compare._alone("nj/ocean-township-ocean-county", "OCEAN TWP PD", "the sheet Monmouth"))
        self.assertFalse(compare._alone("nj/delaware-township", "DELAWARE RIVER PORT AUTHORITY PD", "the sheet Camden"))
        self.assertTrue(compare._alone("nj/ocean-township-ocean-county", "OCEAN TWP PD", "the sheet Ocean"))

    def test_dates_as_people_write_them(self):
        self.assertEqual(compare.dates_in("Sworn 20250103, until 2027-01-03T00:00:00. Elected November 5, 2024, seated 1/6/2025 and Dec. 31st, 2026. Call 555-0199."),
                         {"2025-01-03", "2027-01-03", "2024-11-05", "2025-01-06", "2026-12-31"})


class People(Case):
    FEED = [{"PersonId": 175, "Name": "Ralph Hellmich", "Start": "2024-11-04T00:00:00", "End": "2028-11-06T00:00:00"}, {"PersonId": 224, "Name": "Roderick Burkle", "Start": "2025-05-02T00:00:00", "End": "2029-05-05T00:00:00"},
            {"PersonId": 225, "Name": "Charles Ebert", "Start": "2025-05-02T00:00:00", "End": "2029-05-05T00:00:00"}]

    def found(self, **change):
        path = self.home / "people.json"
        path.write_text(json.dumps(self.FEED))
        rows = [{"id": f"m{p['PersonId']}", "text": p["Name"], "record": "officials", "date": p["Start"][:10], "until": p["End"][:10], "doc": "list", "where": f"person {p['PersonId']}"} for p in self.FEED]
        for n, (day, until) in change.items():
            rows[int(n[1:])].update(date=day, until=until)
        s = mock.Mock(entries=rows, meta={"retrieved": "2026-12-25"})
        return compare.dates(s, {"list": path})

    def test_each_date_stands_beside_its_person(self):
        found = self.found()
        self.assertEqual((found.all, found.same, found.other), (6, 6, []))

    def test_two_people_with_each_others_dates(self):
        found = self.found(_0=("2025-05-02", "2029-05-05"), _1=("2024-11-04", "2028-11-06"))
        self.assertEqual([(e["text"], what, ours) for e, what, ours, *_ in found.other],
                         [("Ralph Hellmich", "date", "2025-05-02"), ("Ralph Hellmich", "until", "2029-05-05"), ("Roderick Burkle", "date", "2024-11-04"), ("Roderick Burkle", "until", "2028-11-06")])
        self.assertEqual(found.same, 2)

    def test_the_quoted_meeting_date_is_not_an_item_number(self):
        path = self.home / "minutes.html"
        path.write_text("<html><h1>Tuesday, July 14, 2026</h1><ul><li>Approved minutes of July 8, 2026</li></ul></html>")
        row = dict(id="meeting", date="2026-07-14", record="meetings", where="Tuesday, July 14, 2026", doc="list")
        def found():
            days = compare.dates(mock.Mock(entries=[row], meta={}), {"list": path})
            return days.same, days.other
        self.assertEqual(found(), (1, []))
        row.update(where="July 15, 2026", date="2026-07-15")
        self.assertEqual(found(), (0, []))

    def test_a_rule_holds_for_a_tax_year(self):
        path = self.home / "rule.txt"
        path.write_text("For tax year 2026 the first $50,000 of a home's value isn't taxed.")
        rows = [{"id": "home", "text": "x", "record": record, "date": "2026-01-01", "until": "", "doc": "list", "where": "Exemptions"} for record in ("taxes", "laws")]
        found = compare.dates(mock.Mock(entries=rows, meta={}), {"list": path})
        self.assertEqual((found.all, found.same), (2, 1))

    def test_a_date_that_nobody_has_is_not_compared(self):
        found = self.found(_2=("2025-06-01", "2029-05-05"))
        self.assertEqual((found.all, found.same, found.other), (6, 5, []))


if __name__ == "__main__":
    unittest.main()
