"""New words in an answer and no new data: python3 -m engine.export words."""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from engine import export

OLD = [dict(name="Old state question?", kind="answer", path="/wa/answers/schools", aliases=["schools"]), dict(name="Seattle", kind="city", path="/wa/seattle"),
       dict(name="Old question?", kind="answer", path="/us/answers/schools", aliases=["schools"])]


class NewWordsTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.site, self.db = Path(folder.name) / "site", Path(folder.name) / "wa.db"
        sqlite3.connect(self.db).execute("CREATE TABLE t(x)")
        kept = export.Files(self.site)
        kept.write("answers/gone.json", {})
        kept.write("cards/wa/seattle.json", {"name": "Seattle"})
        kept.write("search.json", OLD)
        kept.report(dict(counts=dict(answers=1), files=dict(kept.sizes)))
        self.asked = ["New state question?", "New question?"]

    def run_it(self, slug="schools"):
        def state(files, db):
            files.write(f"answers/{slug}.json", {"question": self.asked[0]})
            return [dict(slug=slug, question=self.asked[0])]

        def country(files, db):
            files.write("answers/us/schools.json", {"question": self.asked[1]})
            return [dict(slug="us/schools", question=self.asked[1])]
        with mock.patch.multiple(export, SITE=self.site, DB=self.db, US=self.db, answers=state, country=country), mock.patch("builtins.print"):
            export.only_words()

    def test_the_search_box_has_the_new_questions_and_nothing_else_changes(self):
        self.run_it()
        self.assertEqual([row["name"] for row in json.loads((self.site / "search.json").read_text())], ["New state question?", "Seattle", "New question?"])
        self.assertEqual(json.loads((self.site / "cards/wa/seattle.json").read_text()), {"name": "Seattle"})
        self.assertFalse((self.site / "answers/gone.json").exists())
        lengths = json.loads((self.site / "manifest.json").read_text())["files"]
        self.assertEqual(lengths, {path.relative_to(self.site).as_posix(): path.stat().st_size for path in self.site.rglob("*.json")})

    def test_a_new_answer_takes_the_whole_export(self):
        with self.assertRaises(SystemExit):
            self.run_it("another")
