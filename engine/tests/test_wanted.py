import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest import mock

from engine import registry, wanted
from engine.build import US_SCHEMA
from engine.tests import sample  # noqa: F401  (keeps the tests offline)

ROW = dict.fromkeys(wanted.FIELDS, "") | {"source": "id/taxes", "record": "taxes", "topic": "general", "title": "Property tax rates by district", "publisher": "Tax Commission",
                                          "url": "https://tax.idaho.gov/", "covers": "county|city", "places": "240", "years": "2025", "format": "xlsx", "access": "open"}


class Wanted(unittest.TestCase):
    def build(self, rows=(ROW,), loaded=(), live=None, reads=()):
        """Write the lists for Idaho and Oregon from a national database that holds only what a test says."""
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        folder = Path(held.name)
        places = [p for state in ("id", "or") for p in registry.places(state).values()]
        keys = {p.id: n for n, p in enumerate(places, 1)}
        with closing(sqlite3.connect(folder / "us.db")) as db:
            db.executescript(US_SCHEMA)
            db.executemany("INSERT INTO places(pk,id,kind,state,population) VALUES(?,?,?,?,?)", ((keys[p.id], p.id, p.kind, p.state, p.population) for p in places))
            db.execute("INSERT INTO leads VALUES(?,'laws','','Minutes','https://boise.example/minutes','')", (keys["id/boise"],))
            for n, (sid, place, record) in enumerate(loaded, 1):
                db.execute("INSERT INTO sources(pk,id,place,title,url) VALUES(?,?,?,'A budget','https://a.example')", (n, sid, keys[place]))
                db.execute("INSERT INTO coverage VALUES(?,?,?,'loaded','','',0,'')", (keys[place], record, n))
            db.commit()
        saved = ledger = None
        if live is not None:
            saved = folder / "live.json"
            saved.write_text(json.dumps(live))
        if reads:
            ledger = folder / "ledger"
            (ledger / "reads").mkdir(parents=True)
            for sid in reads:
                (ledger / "reads" / (sid.replace("/", "__") + ".jsonl")).write_text("{}\n")
        with mock.patch.object(registry, "states", lambda: ["id", "or", "us"]), \
             mock.patch.object(wanted, "rows", lambda state: rows if state == "id" else ()), mock.patch("builtins.print"):
            wanted.write(folder, ledger, saved)
        return {str(f.relative_to(folder / "site/wanted"))[:-5]: json.loads(f.read_text()) for f in (folder / "site/wanted").rglob("*.json")}

    def test_the_document_hosts_come_from_our_own_records(self):
        found = wanted.document_hosts()
        self.assertIn("legistar.com", found)          # seattle.legistar.com, in Washington's records.
        # Anybody can put a file on these, and records here use them.
        self.assertFalse({"amazonaws.com", "arcgis.com", "box.com", "windows.net", "github.com"} & set(found))
        self.assertEqual([wanted._bare(n) for n in ("City of Seattle", "seattle", "cityofseattle", "Lane County", "St. Joseph County")], ["seattle"] * 3 + ["lane", "stjoseph"])

    def test_an_item_has_the_shape_the_contract_names(self):
        first = self.build()["id"][0]
        self.assertEqual(set(first), {"id", "place", "record", "kind", "title", "why", "lights", "people", "where", "file", "format", "known", "notes", "asked", "score"})
        self.assertEqual((first["id"], first["kind"], first["known"], first["asked"]), ("id/taxes", "load", "opened", 0))
        self.assertEqual(first["why"], "What property tax rate does every city, county and school district in Idaho charge?")
        # Everyone in a city is in its county as well.
        self.assertLessEqual(first["people"], registry.place("id").population)

    def test_what_is_loaded_is_not_wanted_and_a_state_with_no_light_comes_first(self):
        dark = {i["id"]: i for i in self.build()["id"]}
        made = self.build(loaded=[("id/boise/budget", "id/boise", "budget")])
        lit = {i["id"]: i for i in made["id"]}
        self.assertIn("id/boise/budget", dark)
        self.assertEqual(lit["id/boise/budget"]["kind"], "check")
        self.assertAlmostEqual(dark["id/taxes"]["score"], 3 * lit["id/taxes"]["score"], delta=1)
        self.assertEqual(lit["id/boise/laws"]["known"], "found")
        self.assertEqual(lit["id/boise/laws"]["where"], "https://boise.example/minutes")
        self.assertEqual(made["about"], {"covers": {"id/taxes": ["county", "city"]}, "lit": ["id"]})
        self.assertEqual([i["score"] for i in made["us"]], sorted((i["score"] for i in made["us"]), reverse=True))

    def test_payments_and_sign_ins_are_never_offered_and_a_refusal_needs_a_person(self):
        rows = [{**ROW, "source": "id/payments", "record": "payments", "url": "https://1"}, {**ROW, "source": "id/audits", "record": "audits", "access": "sign-in", "url": "https://2"},
                {**ROW, "source": "id/spending", "record": "spending", "access": "refused", "url": "https://3"}]
        made = self.build(rows, loaded=[("id/boise/payments", "id/boise", "payments")])
        found = {i["id"]: i for i in made["id"]}
        self.assertFalse([i for i in made["id"] + made["us"] if i["record"] == "payments"])
        # The state's own square is still there, as something to find.
        self.assertEqual(found["id/audits"]["title"], "Idaho’s audits")
        self.assertEqual(found["id/spending"]["kind"], "link")

    def test_a_record_somebody_read_is_not_offered_again(self):
        loaded = [("id/boise/budget", "id/boise", "budget"), ("or/eugene/budget", "or/eugene", "budget")]
        made = self.build(loaded=loaded, reads=["id/boise/budget"])
        self.assertFalse([i for i in made["id"] if i["kind"] == "check"])
        self.assertEqual([i["id"] for i in made["or"] if i["kind"] == "check"], ["or/eugene/budget"])

    def test_what_people_ask_for_and_what_waits_for_a_reader_come_from_the_live_file(self):
        small = "id/riggins/budget"
        quiet = self.build()["id"]
        self.assertNotIn(small, {i["id"] for i in quiet})
        live = {"asked": [{"id": small, "times": 42}, {"id": "id/taxes", "times": 4}],
                "now": [{"id": "id/nampa/budget", "place": "id/nampa", "record": "budget", "step": "checked", "pull": 7},
                        {"id": "id/nampa/laws", "place": "id/nampa", "record": "laws", "step": "held", "pull": None}]}
        found = {(i["kind"], i["id"]): i for i in self.build(live=live)["id"]}
        self.assertEqual(found["load", small]["asked"], 42)
        self.assertEqual(found["load", "id/taxes"]["asked"], 0)      # Four people is too few to show
        self.assertEqual(found["check", "id/nampa/budget"]["pull"], 7)
        self.assertNotIn(("check", "id/nampa/laws"), found)

    def test_an_agent_that_keeps_going_gets_the_files_then_the_biggest_places(self):
        made = self.build(loaded=[("id/boise/budget", "id/boise", "budget")])
        index, first = made["keep/index"], made["keep/0"]
        self.assertEqual([i["id"] for i in index["files"]], ["id/taxes"])
        self.assertEqual([i["id"] for i in index["reads"]], ["id/boise/budget"])
        self.assertEqual(first[:3], ["or/budget", "or/taxes", "id/budget"])
        self.assertNotIn("id/boise/budget", first)
        self.assertLess(first.index("or/portland/budget"), first.index("or/eugene/budget"))
        everything = [id for n in range(index["chunks"]) for id in made[f"keep/{n}"]]
        self.assertEqual(len(everything), len(set(everything)))
        self.assertFalse([id for id in everything if id.endswith("/payments")])

    def test_a_record_is_due_on_the_day_its_source_says(self):
        lit = mock.Mock(sources=[("id/boise/budget", "id/boise", "Boise's budget", "https://a.example", "id", 1, 238000), ("id/nampa/budget", "id/nampa", "Nampa's", "https://b.example", "id", 1, 100000)])
        meta = {"id/boise/budget": "2027-08-31", "id/nampa/budget": "2027-01-31"}
        with mock.patch.object(wanted.source, "read", lambda folder, figures: mock.Mock(meta={"next": meta[str(folder.relative_to(wanted.source.PLACES))]})), \
             mock.patch.object(Path, "is_file", lambda self: True):
            due = wanted.due(lit)
        self.assertEqual([(i["id"], i["kind"], i["next"]) for i in due], [("id/nampa/budget", "update", "2027-01-31"), ("id/boise/budget", "update", "2027-08-31")])


if __name__ == "__main__":
    unittest.main()
