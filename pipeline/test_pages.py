"""Exercise the resident's editing path, including mistakes in the web editor."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from answers import AnswerError, Database, Point, build_answer, check, page_json
from convert_pages import convert

OLD = '''from answers import Answer, Database, Figure, Outside

def build(db: Database) -> Answer:
    return Answer(
        slug="example", topic="state", question="How much?",
        answer="It cost {cost}.", figures={"cost": Figure(10, "usd", "today", "test", "SELECT 10")},
        body=[{"heading": "Why?", "answer": "It costs {cost}.", "key": "cost"}, {"text": "Some text."}],
        charts={}, leaves_out=["Other spending."], how_we_know=["We checked."],
        outside=[Outside("The scope.", "A report", "https://example.org/a(b)")],
    )
'''


class PageTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.folder = self.root / "example"
        self.folder.mkdir()
        self.old = self.folder / "answer.py"
        self.old.write_text(OLD)
        self.page = self.folder / "page.md"
        self.db = Database()
        self.addCleanup(self.db.conn.close)
        self.db.conn.execute("CREATE TEMP TABLE sources(id TEXT)")
        self.db.conn.execute("INSERT INTO sources VALUES ('test')")

    def test_edit_and_rebuild(self):
        before = page_json(build_answer(self.folder, self.db))
        convert(self.root, self.db)
        self.assertFalse(self.page.exists())
        convert(self.root, self.db, write=True)
        self.assertFalse(self.old.exists())
        self.assertEqual(page_json(build_answer(self.folder, self.db)), before)
        self.assertNotIn("Some text.", (self.folder / "data.py").read_text())
        self.page.write_text(self.page.read_text().replace("Some text.", "Here is the correction."))
        answer = build_answer(self.folder, self.db)
        check(answer, {"test"})
        self.assertEqual(answer.body[-1]["text"], "Here is the correction.")

    def test_mistakes_point_to_the_edited_line(self):
        convert(self.root, self.db, write=True)
        original = self.page.read_text()
        for old, new in [("It cost {cost}.", "{typo}."), ("Some text.", "[chart: wrong]"),
                         ("Some text.", "It was 50."), ("Some text.", "It was {cost."),
                         ("https://", "javascript:"), ("Key: cost", "Key: missing"),
                         ("## Sources", "## Source")]:
            with self.subTest(change=new):
                self.page.write_text(original.replace(old, new))
                line = original[:original.index(old)].count("\n") + 1
                with self.assertRaisesRegex(AnswerError, rf"page\.md:{line}:"):
                    build_answer(self.folder, self.db)

    def test_parts_steps_and_quiz(self):
        convert(self.root, self.db, write=True)
        page = self.page.read_text().replace("Some text.", """Some text.

1. First it cost {cost}.

2. Then it stopped.

## Do you have it?
Part: The end
Contents: Check yourself

? What did it cost?
- Nothing.
* It cost {cost}.
= We counted it.""")
        self.page.write_text(page)
        answer = build_answer(self.folder, self.db)
        check(answer, {"test"})
        self.assertEqual(answer.body[2], {"steps": ["First it cost {cost}.", "Then it stopped."]})
        self.assertEqual(answer.body[3]["part"], "The end")
        self.assertEqual(answer.body[4], {"quiz": [{"question": "What did it cost?", "choices": ["Nothing.", "It cost {cost}."],
                                                    "right": 1, "why": "We counted it."}]})
        for good, bad, words in [
            ("* It cost {cost}.", "- It cost {cost}.", "mark the right one"),
            ("- Nothing.", "* Nothing.", "only one choice"),
            ("= We counted it.", "", "needs a line starting with ="),
            ("- Nothing.", "- It cost $5.", "typed number"),
            ("1. First it cost {cost}.", "1. First it cost $5.", "typed number"),
        ]:
            self.page.write_text(page.replace(good, bad))
            with self.assertRaises(AnswerError) as caught:
                build_answer(self.folder, self.db)
            self.assertIn(words, str(caught.exception))

    def with_chart(self):
        """A page with a chart of three years and one of two parts."""
        self.old.write_text(OLD.replace("Figure, Outside", "Figure, Outside, Series, Chart, Point")
                            .replace("body=[", 'body=[{"chart": "years"}, {"chart": "parts"}, ')
                            .replace("charts={}", """charts={
            "years": Chart("columns", "Cost", "usd", [Series("Cost", [Point("2021", 1), Point("2022", 3), Point("2023", 2)])], ["test"]),
            "parts": Chart("shares", "Parts", "usd", [Series("Cost", [Point("Roads: new", 3), Point("Parks", 1)])], ["test"])}"""))
        convert(self.root, self.db, write=True)
        return self.page.read_text()

    def test_words_on_a_chart(self):
        page = self.with_chart().replace("[chart: years]", "[chart: years]\n\n@ 2021 to 2022: Prices jumped. It cost {cost}.\n\n@ 2023: It fell.")
        page = page.replace("[chart: parts]", "[chart: parts]\n\n@ Roads: new: Mostly bridges.")
        self.page.write_text(page)
        answer = build_answer(self.folder, self.db)
        check(answer, {"test"})
        self.assertEqual(answer.charts["years"].callouts, [
            {"from": "2021", "to": "2022", "text": "Prices jumped. It cost {cost}."}, {"from": "2023", "text": "It fell."}])
        self.assertEqual(answer.charts["parts"].callouts, [{"from": "Roads: new", "text": "Mostly bridges."}])
        self.assertIn("callouts", json.loads(page_json(answer))["charts"]["years"])
        for good, bad, words in [
            ("@ 2023: It fell.", "@ 2024: It fell.", "label from the chart"),
            ("@ 2023: It fell.", "@ 2022: It fell.", "overlap"),
            ("@ 2021 to 2022:", "@ 2022 to 2021:", "run backward"),
            ("@ 2023: It fell.", "@ 2023: It fell by 5.", "typed number"),
            ("@ 2023: It fell.", "@ 2023: It fell by {typo}.", "figure names"),
            ("@ Roads: new: Mostly", "@ Roads: new to Parks: Mostly", "only one bar"),
            ("Some text.", "Some text.\n\n@ 2023: Words with no chart.", "right under its"),
        ]:
            with self.subTest(change=bad):
                self.page.write_text(page.replace(good, bad))
                line = page.replace(good, bad)[:page.index(good) + (len(good) + 2 if words == "right under its" else 0)].count("\n") + 1
                with self.assertRaisesRegex(AnswerError, rf"page\.md:{line}: .*{words}"):
                    build_answer(self.folder, self.db)

    def test_notes_belong_to_a_place_in_the_text(self):
        convert(self.root, self.db, write=True)
        original = self.page.read_text()
        page = original.replace("Some text.", "It rose.^ Then it fell.^ {cost} is left.\n\n^ Only {cost}.\n\n^ A little.")
        self.page.write_text(page)
        answer = build_answer(self.folder, self.db)
        check(answer, {"test"})
        self.assertEqual(answer.body[-1], {"text": "It rose. Then it fell. {cost} is left.", "notes": [
            {"at": len("It rose."), "text": "Only {cost}."}, {"at": len("It rose. Then it fell."), "text": "A little."}]})
        self.page.write_text(original.replace("Some text.", "Some text.\n\n^ At the end."))
        self.assertEqual(build_answer(self.folder, self.db).body[-1]["notes"], [{"at": len("Some text."), "text": "At the end."}])
        for bad, words in [
            ("It rose.^ Then it fell.^ Done.\n\n^ One note.", "its own note"), ("It rose.^\n\n^ One.\n\n^ Two.", "more notes than places"),
            ("It rose.\n\n^ One.\n\n^ Two.", "Mark the place"), ("It rose.\n\n^ It cost 5.", "typed number"),
            ("1. A step.\n\n^ A note.", "right under the paragraph"),
        ]:
            with self.subTest(change=bad):
                self.page.write_text(original.replace("Some text.", bad))
                with self.assertRaisesRegex(AnswerError, rf"page\.md:\d+: .*{words}"):
                    build_answer(self.folder, self.db)

    def test_a_source_names_the_section_it_supports(self):
        convert(self.root, self.db, write=True)
        page = self.page.read_text().replace("- [A report]", "- [For the page](https://example.org/b) All of it.\n\n### Why?\n\n- [A report]")
        self.page.write_text(page)
        answer = build_answer(self.folder, self.db)
        check(answer, {"test"})
        self.assertEqual([o.section for o in answer.outside], ["", "Why?"])
        self.assertEqual(["section" in o for o in json.loads(page_json(answer))["outside"]], [False, True])
        self.page.write_text(page.replace("### Why?", "### When?"))
        with self.assertRaisesRegex(AnswerError, "short name of a section"):
            build_answer(self.folder, self.db)

    def test_marks_and_totals_need_the_right_chart(self):
        self.with_chart()
        answer = build_answer(self.folder, self.db)
        answer.charts["parts"].marks = [{"value": 3.5, "label": "Needed"}]
        check(answer, {"test"})
        for change, words in [
            (lambda a: setattr(a.charts["parts"], "marks", [{"value": 9, "label": "Needed"}]), "inside the whole"),
            (lambda a: setattr(a.charts["parts"], "marks", [{"value": 3, "label": "Needed 5"}]), "typed by hand"),
            (lambda a: setattr(a.charts["years"], "marks", [{"value": 1, "label": "Needed"}]), "shares chart"),
            (lambda a: setattr(a.charts["years"].series[0].points[0], "part_of", "Both"), "needs bars"),
        ]:
            bad = build_answer(self.folder, self.db)
            change(bad)
            with self.assertRaisesRegex(AnswerError, words):
                check(bad, {"test"})

    def test_a_total_needs_all_its_parts_together(self):
        self.with_chart()

        def page(*parts):
            answer = build_answer(self.folder, self.db)
            answer.charts["parts"].kind = "bars"
            answer.charts["parts"].series[0].points = [Point(name, value, part_of=total) for name, value, total in parts]
            return answer

        check(page(("a", 1, "Care"), ("b", 2, "Care"), ("c", 3, "")), {"test"})
        for parts, words in [
            ([("a", 1, "Care"), ("c", 3, ""), ("b", 2, "Care")], "follow each other"),
            ([("a", 1, "Care"), ("c", 3, "")], "two or more"),
            ([("a", 1, "Care"), ("b", -2, "Care")], "above zero"),
            ([("Care", 1, "Care"), ("b", 2, "Care")], "name of its own"),
        ]:
            with self.assertRaisesRegex(AnswerError, words):
                check(page(*parts), {"test"})

    def test_never_overwrite_an_edit(self):
        self.page.write_text("Keep this edit.")
        with self.assertRaisesRegex(AnswerError, "already has"):
            convert(self.root, self.db, write=True)
        self.assertEqual(self.page.read_text(), "Keep this edit.")
        self.assertEqual(self.old.read_text(), OLD)

    def test_forecasts_and_verbs_survive_conversion(self):
        self.old.write_text(OLD.replace("Figure, Outside", "Figure, Outside, Series, Chart, Point")
                            .replace("body=[", 'body=[{"chart": "annual"}, ')
                            .replace('charts={}', '''charts={"annual": Chart(
            "pace", "Tax", "usd", [Series("Tax", [Point(str(y), 1) for y in range(2025, 2029)])],
            ["test"], prices=Series("Prices", [Point("2025", 1), Point("2027", 2)]),
            forecast={"from": "2027", "note": "Staff estimate"}, verb="billed")}'''))
        convert(self.root, self.db, write=True)
        answer = build_answer(self.folder, self.db)
        chart = answer.charts["annual"]

        def output():
            return json.loads(page_json(answer))["charts"]["annual"]

        self.assertEqual(output()["forecast"], {"from": "2027", "note": "Staff estimate"})
        self.assertEqual(output()["verb"], "billed")
        for verb in ("spent", "paid", "collected", "billed"):
            chart.verb = verb
            check(answer, {"test"})
        chart.verb = "borrowed"
        with self.assertRaisesRegex(AnswerError, "paid"):
            check(answer, {"test"})
        chart.verb = ""
        for i in (2, 3):
            chart.series[0].points[i].partial = True
            with self.assertRaisesRegex(AnswerError, "forecast and partial"):
                check(answer, {"test"})
            chart.series[0].points[i].partial = False
        for bad in ("2027", {}, {"from": "2034"}, {"from": "2027", "note": 1}, {"from": "2027", "note": "{cost}"}):
            chart.forecast = bad
            with self.assertRaisesRegex(AnswerError, "forecast"):
                check(answer, {"test"})
        chart.forecast = None
        self.assertNotIn("verb", output())
        self.assertNotIn("forecast", output())
