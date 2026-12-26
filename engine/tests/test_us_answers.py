"""Pages about the country: read from us.db, with one small file of places for each state."""

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from engine import answers as A
from engine.tests import built

PAGE = """# Is my town growing?

About half are not. {fewer} cities and towns have fewer people than in 2020.

[place: mine]

## What does a small change mean?
Very little.

---
## What this leaves out
- Places without a match.

## Related pages
- wa/police-spending
- not-written-yet

## Dates and other fixed labels
- 2020
"""
DATA = '''from engine.answers import PageData, Places

TOWNS = """SELECT b.id, b.value AS now, abs(b.value - a.value) AS change, b.value < a.value AS down
FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure AND b.category = '' AND b.period = '2025'
WHERE a.measure = 'about-population/population' AND a.category = '' AND a.period = '2020' AND a.active = 1 AND a.kind IN ({}) {}"""


def build(db):
    source = "us/about-population"
    figures = {
        "fewer": db.figure("SELECT sum(down) FROM (" + TOWNS.format("'city','town'", "") + ")", unit="count", period="2020 to 2025", source_id=source),
    }
    spec = dict(now=dict(unit="count", period="2025", source_id=source), change=dict(unit="count", period="2020 to 2025", source_id=source))
    say = lambda r: "**{now}** people live in {place}, {change} " + ("fewer" if r["down"] else "more") + "."
    rows = [*db.place_rows(TOWNS.format("'city','town'", "AND a.state IN ('or', 'oh')"), say=say, **spec),
            *db.place_rows(TOWNS.format("'state'", ""), say=say, **spec)]
    return PageData("people", figures, {}, {"mine": Places("Is {place} growing?", "", "or/eugene", {}, rows)})
'''


@built.small("us", "us/about-population")
class NationalTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.root = Path(folder.name)
        page = cls.root / "answers/is-my-town-growing"
        page.mkdir(parents=True)
        (page / "page.md").write_text(PAGE, encoding="utf-8")
        (page / "data.py").write_text(DATA, encoding="utf-8")
        cls.home = A.Home("us", cls.root / "answers", A.HOMES["us"].db, cls.root / "out")
        cls.said = io.StringIO()
        with contextlib.redirect_stdout(cls.said):
            cls.failed = A.build_home(cls.home, {"is-my-town-growing"})

    def read(self, path):
        return json.loads((self.root / "out" / path).read_text())

    def test_it_builds_and_prints_the_page(self):
        self.assertEqual(self.failed, 0, self.said.getvalue())
        self.assertIn("16,853 cities and towns", self.said.getvalue())
        self.assertIn("people live in Eugene", self.said.getvalue())

    def test_the_page_holds_the_starting_place_and_every_state(self):
        page = self.read("is-my-town-growing.json")
        block = page["places"]["mine"]
        self.assertEqual((page["slug"], block["id"]), ("us/is-my-town-growing", "us/is-my-town-growing"))
        self.assertEqual([r["id"] for r in block["rows"]], ["or/eugene"])
        self.assertEqual(len(block["states"]), 52)
        self.assertEqual(set(block["held"]), {"or", "oh"})
        self.assertGreater(len(block["held"]["oh"]), 5)
        self.assertEqual((block["kinds"], list(block["few"])), (["city", "town"], []))

    def test_each_state_has_a_file_of_its_own_places(self):
        firsts = self.read("is-my-town-growing.json")["places"]["mine"]["held"]["oh"]
        parts = [self.read(f"is-my-town-growing/oh-{i}.json")["rows"] for i in range(len(firsts))]
        self.assertEqual([part[0]["id"] for part in parts], firsts)
        self.assertEqual(firsts, sorted(firsts))
        self.assertLessEqual(max(map(len, parts)), A.IN_A_FILE)
        rows = {r["id"]: r for part in parts for r in part}
        self.assertTrue(all(name.startswith("oh/") for name in rows))
        self.assertIn("719 fewer", rows["oh/dayton"]["say"])
        self.assertEqual(rows["oh/dayton"]["sub"], "Montgomery and Greene counties")
        self.assertNotIn("link", rows["oh/dayton"])

    def test_related_pages_can_be_washingtons_and_have_to_exist(self):
        self.assertEqual(self.read("is-my-town-growing.json")["related"], ["police-spending"])
        self.assertIn("there is no page called not-written-yet yet", self.said.getvalue())

    def test_the_view_holds_every_national_number(self):
        db = A.Database("us")
        self.addCleanup(db.conn.close)
        held = db.value("SELECT count(*) FROM observations")
        self.assertEqual(db.value("SELECT count(*) FROM f"), held)

    def test_a_place_that_is_not_in_the_registry_stops_the_page(self):
        db = A.Database("us")
        self.addCleanup(db.conn.close)
        with self.assertRaisesRegex(A.AnswerError, "no active place called 'or/atlantis'"):
            db.place_rows("SELECT 'or/atlantis' AS id")


class NamesTest(unittest.TestCase):
    def test_a_bare_name_finds_every_page_called_that(self):
        self.assertEqual(A.wanted_pages(["wa/police-spending"]), {"wa": {"police-spending"}, "us": set()})
        self.assertIn("police-spending", A.wanted_pages(["police-spending"])["wa"])
        for bad in ("no-such-page", "or/police-spending"):
            with self.assertRaises(SystemExit):
                A.wanted_pages([bad])


if __name__ == "__main__":
    unittest.main()
