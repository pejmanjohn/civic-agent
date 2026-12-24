"""Exercise the resident's editing path, including mistakes in the web editor."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from answers import AnswerError, Database, build_answer, check, page_json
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
