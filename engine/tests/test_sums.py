"""Whole columns that are wrong in the same way, in files that nobody published. Each kind once wrong and once right."""
import unittest
from pathlib import Path

from engine import counts, read, registry, report
from engine.tests.sample import Case, xlsx

URL = "https://data.illinois.gov/schools.xlsx"
SCHOOLS = [p for p in registry.places("il").values() if p.kind == "school" and p.active and p.population and "Community Unit" in p.name][:40]


class Sums(Case):
    def setUp(self):
        super().setUp()
        self.meta.update(title="Schools in Illinois", url="https://data.illinois.gov/", records=["schools"], covers="Forty school districts in 2025.", leaves_out="Other districts.", retrieved="2026-12-24")
        self.meta.pop("year_ends", None)
        self.meta.pop("headline", None)

    def measure(self, label, unit="students", definition="As the state counts them."):
        return {"record": "schools", "label": label, "unit": unit, "basis": "reported", "definition": definition}

    def says(self, kind, sheet, measures, rows, *specs, **more):
        """`rows` are (place, measure, category, value). `specs` are the ways the proof reads the sheet."""
        self.meta.update(measures=measures, **more)
        self.publish(xlsx({"2025": sheet}), URL)
        base = {"doc": "book", "sheet": "2025", "header_row": 1, "period": "2025"}
        self.proof = {"documents": [{**self.proof["documents"][0], "id": "book", "url": URL}], "checks": [], "totals": [], "replay": [{**base, **spec} for spec in specs]}
        self.rows = [[place, measure, category, "school_year", "2025", str(value), "final", "", "book"] for place, measure, category, value in rows]
        self.write("il/schools-counts")
        s = read.load("il/schools-counts")
        with read.tempfile.TemporaryDirectory() as folder:
            papers = read.Papers(s, folder)
            found = counts.facts(s, lambda doc: papers.path(doc)[0], Path(folder))
        return " ".join(f.says for f in found if f.kind == kind)

    def test_two_counts_and_their_share(self):
        """Counts that were added up from schools, where a small group is hidden, beside a share that the state printed for the district."""
        measures = {"tested": self.measure("Students tested"), "passed": self.measure("Students who passed"), "share": self.measure("Share who passed", "percent")}
        lines = [(p, 300 + 17 * n, 120 + 11 * n) for n, p in enumerate(SCHOOLS)]
        share = lambda tested, passed: f"{100 * passed / tested:.1f}"
        sheet = [["ID", "Name", "Tested", "Passed", "Share"], *([f"{n:03}", p.name, a, b, share(a, b)] for n, (p, a, b) in enumerate(lines))]
        spec = {"id_column": "ID", "columns": {"tested": "Tested", "passed": "Passed", "share": "Share"}, "places": {f"{n:03}": p.id for n, (p, *_) in enumerate(lines)}}
        for hidden in (0, 9):
            rows = [r for n, (p, a, b) in enumerate(lines) for r in ((p.id, "tested", "", a), (p.id, "passed", "", b - 30 * (n < hidden)), (p.id, "share", "", share(a, b)))]
            said = self.says("share", sheet, measures, rows, spec)
            if hidden:
                self.assertIn('"Students who passed" divided by "Students tested" gives "Share who passed" in 31 of 40 rows here, and in 9 it doesn\'t. The furthest off is ', said)
                self.assertIn("90 and 300 make 30%, and we say 40%.", said)
                rows = [(p, m, c, str(int(v) + 30)) if m == "passed" and n >= 3 and n < 3 * 7 else (p, m, c, v) for n, (p, m, c, v) in enumerate(rows)]          # Three of 40 are left, and that is a small remark.
                self.assertIn("in 3 it doesn't", self.says("parts", sheet, measures, rows, spec))
            else:
                self.assertEqual(said, "")

    def test_a_part_of_the_total_with_another_unit(self):
        lines = [(p, 40 + n, 3 + n % 5, 9 + n % 7) for n, p in enumerate(SCHOOLS)]
        sheet = [["ID", "Name", "Teachers", "Aides", "Others", "All"], *([f"{n:03}", p.name, a, b, c, a + b + c] for n, (p, a, b, c) in enumerate(lines))]
        spec = {"id_column": "ID", "columns": {"teachers": "Teachers", "aides": "Aides", "others": "Others", "all": "All"}, "places": {f"{n:03}": p.id for n, (p, *_) in enumerate(lines)}}
        rows = [r for p, a, b, c in lines for r in ((p.id, "teachers", "", a), (p.id, "aides", "", b), (p.id, "others", "", c), (p.id, "all", "", a + b + c))]
        for unit in ("fte", "people"):
            measures = {"teachers": self.measure("Teachers", "fte"), "aides": self.measure("Aides", unit), "others": self.measure("Other staff", "fte"), "all": self.measure("All staff", "fte")}
            said = self.says("unit", sheet, measures, rows, spec)
            self.assertEqual(said, "" if unit == "fte" else '"All staff" is "Teachers", "Aides" and "Other staff" added up in 40 of 40 rows here, so all of them count in one unit. But we say that "Aides" is in "people", and the others in "fte".')
        rows[3] = (*rows[3][:3], rows[3][3] + 5)          # One total from another row.
        self.assertIn("in 39 of 40 rows here, and in 1 it isn't. The furthest off is ", self.says("parts", sheet, {**measures, "aides": self.measure("Aides", "fte")}, rows, spec))

    def test_a_total_that_many_rows_do_not_fit_is_a_doubt(self):
        lines = [(p, 40 + n, 3 + n % 5) for n, p in enumerate(SCHOOLS)]
        sheet = [["ID", "Name", "A"], ["1", "Nobody", 1]]
        rows = [r for n, (p, a, b) in enumerate(lines) for r in ((p.id, "a", "", a), (p.id, "b", "", b), (p.id, "all", "", a + b + (n < 7)))]
        measures = {"a": self.measure("Teachers"), "b": self.measure("Aides"), "all": self.measure("All staff")}
        spec = {"id_column": "ID", "columns": {"a": "A"}, "places": {"2": SCHOOLS[0].id}}
        self.assertIn("in 33 of 40 rows here, and in 7 it isn't.", self.says("wholes", sheet, measures, rows, spec))
        self.assertEqual(self.says("parts", sheet, measures, rows, spec), "")
        self.assertNotIn("online-count-wholes", report.MILD)

    def test_the_wrong_rows_can_stand_at_the_end_of_a_long_file(self):
        sheet, rows, ids = [["ID", "Name", "Line", "Number"]], [], {}
        for n, p in enumerate(SCHOOLS * 5):          # Two hundred rows with a total, and only those after the first hundred hold a sum.
            sheet += [[f"{n:03}", p.name, "North", 20 + n], [f"{n:03}", p.name, "South", 31 + n], [f"{n:03}", p.name, "South total", 51 + 2 * n if n >= 100 else 31 + n]]
            if n < 40:
                ids[f"{n:03}"] = p.id
        ids = {f"{n:03}": p.id for n, p in enumerate(SCHOOLS * 5)}
        spec = {"id_column": "ID", "columns": {"students": "Number"}, "category_column": "Line", "categories": {"North": "North", "South total": "South"}, "places": ids, "adds": True}
        rows = [(p.id, "students", g, 100 + n) for n, p in enumerate(SCHOOLS) for g in ("North", "South")]
        self.assertIn('says "South total" in the official file.', self.says("member", sheet, {"students": self.measure("Students")}, rows, spec))

    def test_a_sum_row_that_was_taken_for_one_of_its_group(self):
        """Every line of the block has the group's name, so a test of names lets it pass."""
        groups = ["Asian", "Black", "Hispanic", "White"]
        sheet, wrong, right = [["ID", "Name", "Group", "Line", "Number"]], [], []
        for n, p in enumerate(SCHOOLS):
            numbers = [20 + n, 31 + 2 * n, 47 + 3 * n, 58 + 5 * n]
            sheet += [[f"{n:03}", p.name, "Race", f"Race, {g}", v] for g, v in zip(groups, numbers)] + [[f"{n:03}", p.name, "Race", "Race, White and total", sum(numbers)]]
            right += [(p.id, "students", g, v) for g, v in zip(groups, numbers)]
            wrong += [(p.id, "students", g, v) for g, v in zip(groups, [*numbers[:3], sum(numbers)])]
        ids = {f"{n:03}": p.id for n, p in enumerate(SCHOOLS)}
        spec = lambda last: {"id_column": "ID", "columns": {"students": "Number"}, "category_column": "Line", "categories": {**{f"Race, {g}": g for g in groups[:3]}, last: "White"}, "places": ids}
        measures = {"students": self.measure("Students")}
        self.assertEqual(self.says("member", sheet, measures, right, spec("Race, White")), "")
        said = self.says("member", sheet, measures, wrong, spec("Race, White and total"))
        self.assertRegex(said, r'^The row that the record takes for "White" of .+, 2025, says "Race, White and total" in the official file\. Its number, 156, is that of 4 other rows added up: "Race, Asian", "Race, Black", "Race, Hispanic", "Race, White"\. 39 more rows are like that\.$')

    def test_the_total_of_a_county_taken_for_a_city_in_it(self):
        cities = ["il/belleville", "il/ofallon", "il/fairview-heights", "il/swansea"]
        cities = [c for c in cities if registry.place(c)][:3]
        sheet = [["County", "Name", "Number"], *(["St. Clair", registry.place(c).name, 100 * n] for n, c in enumerate(cities, 1)), ["St. Clair", f"{registry.place(cities[0]).name} and all others, total", 600]]
        measures = {"students": self.measure("Students")}
        spec = lambda first: {"id_column": "Name", "columns": {"students": "Number"}, "places": {first: cities[0], **{registry.place(c).name: c for c in cities[1:]}}}
        rows = lambda first: [(c, "students", "", v) for c, v in zip(cities, (first, 200, 300))]
        self.assertEqual(self.says("member", sheet, measures, rows(100), spec(registry.place(cities[0]).name)), "")
        self.assertIn("Its number, 600, is that of 3 other rows added up", self.says("member", sheet, measures, rows(600), spec(sheet[-1][1])))
        county = {"id_column": "Name", "columns": {"students": "Number"}, "places": {sheet[-1][1]: "il/st-clair-county"}}          # The county's total is the county's.
        self.assertEqual(self.says("member", sheet, measures, [("il/st-clair-county", "students", "", 600)], county), "")

    def test_a_total_that_belongs_to_whoever_has_its_number(self):
        """A school district shares its name with one of its towns, and a county's funds stand under one number. All 460 such rows were right."""
        measures, place = {"students": self.measure("Students")}, "il/schools/abingdon-avon" if registry.place("il/schools/abingdon-avon") else SCHOOLS[0].id
        name = registry.place(place).name
        towns = [["10", f"Town of {name.split()[0]}", 200], ["11", "Town of Corning", 300], ["12", "Town of Erwin", 140]]
        spec = {"id_column": "Name", "columns": {"students": "Number"}, "places": {f"{name} Total": place}}
        self.assertEqual(self.says("member", [["Code", "Name", "Number"], *towns, ["13", f"{name} Total", 640]], measures, [(place, "students", "", 640)], spec), "")
        funds = [["0160", "Cook County", "Bonds", 200], ["0160", "Cook County", "Elections", 300], ["0160", "", "Roads", 140], ["0160 Total", "", "", 640]]
        spec = {"id_column": "Code", "columns": {"students": "Number"}, "places": {"0160 Total": "il/cook-county"}}
        self.assertEqual(self.says("member", [["Code", "Name", "Fund", "Number"], *funds], measures, [("il/cook-county", "students", "", 640)], spec), "")

    def test_a_group_that_is_all_the_others_added_up(self):
        measures = {"students": self.measure("Students")}
        rows = lambda last: [(p.id, "students", g, v) for n, p in enumerate(SCHOOLS) for g, v in (("Asian", 20 + n), ("Black", 31 + 2 * n), ("White", 58 + 5 * n), (last, 109 + 8 * n))]
        sheet, spec = [["ID", "Name", "Number"], ["1", "Nobody", 1]], {"id_column": "ID", "columns": {"students": "Number"}, "places": {"2": SCHOOLS[0].id}}
        self.assertIn('In 40 of 40 rows, our "Hispanic" of "Students" is exactly all its other groups added up.', self.says("member", sheet, measures, rows("Hispanic"), spec))
        self.assertEqual(self.says("member", sheet, measures, rows("All students"), spec), "")

    def test_a_persons_name_in_the_file_is_never_printed_and_the_doubt_stays(self):
        for kind in ("member", "ahead"):
            said = counts._named_or_quiet(["SMITH, JOHN"], kind, "SMITH, JOHN is ahead.", "Is it so?")
            self.assertNotIn("SMITH", said.says)
            self.assertIn("Its name isn't printed here", said.says)
        lines = [(p, 500 + n, "Partial, John Smith" if n < 7 else "Complete") for n, p in enumerate(SCHOOLS)]
        spec = {"id_column": "ID", "columns": {"students": "Number"}, "places": {f"{n:03}": p.id for n, (p, *_) in enumerate(lines)}}
        said = self.says("complete", [["ID", "Name", "Number", "Report status"], *([f"{n:03}", p.name, v, x] for n, (p, v, x) in enumerate(lines))], {"students": self.measure("Students")}, [(p.id, "students", "", v) for p, v, _ in lines], spec)
        self.assertIn("for 7 of the 40 rows", said)
        self.assertNotIn("Smith", said)

    def test_rows_that_the_file_itself_calls_incomplete(self):
        lines = [(p, 500 + n, "Partial" if n < 7 else "Complete") for n, p in enumerate(SCHOOLS)]
        spec = {"id_column": "ID", "columns": {"students": "Number"}, "places": {f"{n:03}": p.id for n, (p, *_) in enumerate(lines)}}
        rows, measures = [(p.id, "students", "", v) for p, v, _ in lines], {"students": self.measure("Students")}
        sheet = lambda says: [["ID", "Name", "Number", "Report status"], *([f"{n:03}", p.name, v, says or status] for n, (p, v, status) in enumerate(lines))]
        self.assertEqual(self.says("complete", sheet("Complete"), measures, rows, spec), "")
        self.assertEqual(self.says("complete", sheet(""), measures, rows, spec, covers="Forty school districts in 2025. All of them were complete."),
                         'The official file has a column "Report status", and for 7 of the 40 rows that this record uses it doesn\'t say complete: "Partial" 7 times. Our words say "All of them were complete".')
        self.assertIn("Our words don't mention it.", self.says("complete", sheet(""), measures, rows, spec, covers="Forty school districts in 2025."))
        self.assertEqual(self.says("complete", sheet(""), measures, rows, spec, covers="Forty school districts in 2025. The numbers of 7 are partial."), "")

    def test_who_is_really_first(self):
        """For a time or a rate nobody looked at the rows that match no place."""
        lines = [(p, 6 + n / 10) for n, p in enumerate(SCHOOLS)]
        sheet = [["ID", "Name", "Minutes"], *([f"{n:03}", p.name, f"{v:.1f}"] for n, (p, v) in enumerate(lines)), ["900", "Quick Response Authority", "4.2"], ["901", "Slow Response Authority", "30.5"]]
        spec = {"id_column": "ID", "columns": {"minutes": "Minutes"}, "places": {f"{n:03}": p.id for n, (p, _) in enumerate(lines)}}
        rows, measures = [(p.id, "minutes", "", f"{v:.1f}") for p, v in lines], {"minutes": self.measure("Average minutes", "minutes")}
        first = SCHOOLS[0].name.split(" Community")[0]
        headline = {"asks": "Who is fastest?", "answers": f"{first} is the fastest, with 6.0 minutes on average."}
        said = self.says("ahead", sheet, measures, rows, spec, headline=headline)
        self.assertIn('1 name in the official file matches no place here and stands ahead of it: "Quick Response Authority", 4.2.', said)
        self.assertIn('the lowest "Average minutes" here for 2025.', said)
        self.assertEqual(self.says("ahead", sheet[:-2] + sheet[-1:], measures, rows, spec, headline=headline), "")

    def test_last_years_row_for_a_few(self):
        lines = [(p, 500 + n) for n, p in enumerate(SCHOOLS)]
        sheet = [["ID", "Name", "Year", "Number"], *([f"{n:03}", p.name, year, v + (year == "2024")] for n, (p, v) in enumerate(lines) for year in ("2024", "2025"))]
        ids = {f"{n:03}": p.id for n, (p, _) in enumerate(lines)}
        spec = lambda year, first, last: {"id_column": "ID", "columns": {"students": "Number"}, "where": {"Year": year}, "places": dict(list(ids.items())[first:last])}
        measures = {"students": self.measure("Students")}
        self.assertEqual(self.says("older", sheet, measures, [(p.id, "students", "", v) for p, v in lines], spec("2025", 0, 40)), "")
        rows = [(p.id, "students", "", v + (n < 3)) for n, (p, v) in enumerate(lines)]
        said = self.says("older", sheet, measures, rows, spec("2024", 0, 3), spec("2025", 3, 40))
        self.assertIn('For 2025, "Students" comes from the rows where "Year" is 2025 for 37 places, and where "Year" is 2024 for 3, such as ', said)


if __name__ == "__main__":
    unittest.main()
