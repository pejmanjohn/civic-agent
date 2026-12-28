"""Published Washington figures still go through the checker."""
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from engine import build, check, registry, source


class PublishedTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        places = Path(tmp.name).resolve()
        self.folder = places / "wa/about-pay"
        shutil.copytree(source.PLACES / "wa/about-pay", self.folder)
        self.places = patch.object(source, "PLACES", places)
        self.places.start()
        self.addCleanup(self.places.stop)

    def rejects(self, rule, field, value):
        if field == "url":
            path = self.folder / "source.json"
            meta = json.loads(path.read_text())
            meta[field] = value
            path.write_text(json.dumps(meta))
        else:
            path = self.folder / "figures.csv"
            header, first, rest = path.read_text().split("\n", 2)
            row = first.split(",")
            row[header.split(",").index(field)] = value
            path.write_text("\n".join((header, ",".join(row), rest)))
        older = {"wa/about-pay": check.fingerprint(self.folder)}
        with patch.object(check, "_older", return_value=older), patch.object(check, "published", return_value={}):
            result = check.check(self.folder)
        self.assertTrue(result.older)
        self.assertIn(rule, [f.rule for f in result.fixes])

    def test_the_build_can_submit_a_folder_without_contribution_flags(self):
        with patch.object(check, "_others", {}, create=True), ThreadPoolExecutor(1) as pool:
            asked = build.ask(pool, [self.folder], {self.folder: "new"}, set())
            self.assertEqual(asked[self.folder].result().id, "wa/about-pay")

    def test_bad_period(self):
        self.rejects("period", "period", "FY20202")

    def test_infinity(self):
        self.rejects("value", "value", "Infinity")

    def test_script_link(self):
        self.rejects("link", "url", "javascript:alert(1)")

    def test_private_name(self):
        self.rejects("private", "category", "Jane Smith")


class CoverageTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(build.US_SCHEMA)
        self.places = [registry.place(s) for s in ("us", "wa", "wa/seattle", "wa/spokane")]
        self.ids = {p.id: i for i, p in enumerate(self.places, 1)}
        self.heads = {}

    def add(self, owner, rows, notes=()):
        meta = dict(title="Spending", publisher="Auditor", url="https://sao.wa.gov", retrieved="2025-10-10",
                    covers="Cities.", leaves_out="Counties.", records=["spending"])
        measure = dict(record="spending", label="Total", unit="usd", basis="filed_actual", definition="Total spending.")
        item = source.Source(owner + "/spending", owner, "spending", Path(), meta, {"total": measure}, notes=list(notes))
        with patch.object(source, "rows", return_value=rows):
            build.catalog(self.db, item, self.ids, self.heads)

    def test_only_local_rows_light_a_square(self):
        row = dict(place="wa/seattle", measure="total", category="", period_type="fiscal_year", period="FY2022",
                   value="125", status="final", through="", doc="")
        note = dict(place="wa/seattle", measure="total", category="", period="FY2022", kind="other", note="Includes schools.")
        self.add("us", [row], [note, dict(note, period="FY2021")])
        self.add("wa/spokane", [])
        self.db.executemany("INSERT INTO leads VALUES (4,'spending','','Link','https://sao.wa.gov',?)",
                            [(str(y),) for y in range(2017, 2025)])
        cards = {k: json.loads(v) for k, v in build.cards(self.db, self.places, self.heads)}
        self.assertEqual(cards["wa/seattle"]["lit"], 0)
        self.assertTrue(cards["wa/seattle"]["squares"]["spending"]["national"])
        self.assertEqual([n["measure"] for n in cards["wa/seattle"]["notes"]], ["us/spending/total"])
        self.assertEqual(cards["wa/spokane"]["notes"], [])
        self.assertEqual(len(cards["wa/spokane"]["leads"]), 5)
        self.assertEqual(cards["wa/spokane"]["squares"]["spending"]["own"], "link")
        self.assertEqual(cards["wa/spokane"]["lit"], 0)
        self.add("wa", [row, dict(row, period_type="calendar_year", period="2023")])
        cards = {k: json.loads(v) for k, v in build.cards(self.db, self.places, self.heads)}
        self.assertEqual(cards["wa/spokane"]["lit"], 0)
        self.assertEqual(cards["wa/seattle"]["lit"], 1)
        self.assertEqual(cards["wa/seattle"]["squares"]["spending"]["last_period"], "2023")
        self.assertEqual(self.db.execute("SELECT * FROM figures").fetchall(),
                         [(3, 1, "", "fiscal_year", "FY2022", 125, "final", "", "")])
        # The page says "own website" only where a program could tell that it is.
        with patch.object(registry, "unsure", lambda: frozenset(["wa/spokane"])):
            cards = {k: json.loads(v) for k, v in build.cards(self.db, self.places, self.heads)}
        self.assertEqual((cards["wa/spokane"].get("website_unsure"), "website_unsure" in cards["wa/seattle"]), (True, False))
