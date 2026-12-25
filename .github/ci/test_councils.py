"""A day of councils, with a real Git remote and a pretended city."""
import io
import json
import subprocess
import sys
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[2])]
import branch
import councils as job
import held
from engine import councils, source
from engine.tests import test_councils as pretend


class Day(pretend.City):
    def setUp(self):
        super().setUp()
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        self.remote = Path(held.name).resolve() / "remote.git"
        subprocess.run(["git", "init", "-q", "--bare", str(self.remote)], check=True)
        for patch in (mock.patch.object(branch, "remote", lambda: str(self.remote)), mock.patch.object(job, "START", Path(held.name) / "start"), mock.patch.object(job, "LEFT", Path(held.name) / "councils.json"),
                      mock.patch.object(sys, "stdout", io.StringIO())):
            patch.start()
            self.addCleanup(patch.stop)
        self.run_it()                                   # Lit once, by somebody's pull request. This is main.
        self.main = {p.relative_to(self.places): p.read_bytes() for p in self.places.rglob("*.*")}

    def fresh(self):
        """A fresh copy of main each time, the way GitHub starts."""
        for path in [p for p in self.places.rglob("*.*")]:
            path.unlink()
        for name, held in self.main.items():
            (self.places / name).parent.mkdir(parents=True, exist_ok=True)
            (self.places / name).write_bytes(held)

    def day(self, spoil=None, today=pretend.TODAY):
        """Two jobs on two computers, with one file between them."""
        self.fresh()
        job.ask(today)
        if spoil:
            held = json.loads(job.LEFT.read_text())
            spoil(held)
            job.LEFT.write_text(json.dumps(held))
        self.fresh()
        return job.save(today) > 0

    def news(self):
        self.events = [pretend.event(12, "2026-12-15", changed="2026-12-24"), *self.events]
        self.items[12], self.votes[90] = [pretend.item(90, "An ordinance on bike lanes downtown")], pretend.votes(no=(3,))

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.remote), *args], capture_output=True, text=True).stdout

    def told(self):
        return json.loads(self.git("show", f"{job.NAME}:asked.json"))

    def published(self):
        self.fresh()
        job.over()
        return {r["id"] for r in self.rows()}

    def test_a_day_starts_no_publish_while_each_one_costs_money(self):
        text = (Path(__file__).parents[1] / "workflows/councils.yml").read_text()
        self.assertNotIn("gh workflow run", text)
        self.assertNotIn("actions: write", text)

    def test_a_day_with_news_is_saved_and_the_branch_never_grows(self):
        self.assertFalse(self.day())
        self.news()
        self.assertTrue(self.day())
        self.assertFalse(self.day())
        self.assertEqual(self.git("rev-list", "--count", job.NAME).strip(), "1")
        self.assertEqual(self.published(), {"item-70", "item-90"})

    def test_a_folder_the_check_refuses_goes_back_and_the_others_go_out(self):
        self.news()
        def spoil(held):
            files = held["folders"]["ct/ledyard-town/laws"]
            files["votes.csv"] = files["votes.csv"].replace(",no,", ",present,")
        self.assertTrue(self.day(spoil))
        self.assertEqual(self.published(), {"item-70"})
        self.assertIn("meeting-12", {r["id"] for r in self.rows("meetings")})

    def test_the_file_between_the_jobs_can_only_change_a_councils_own_files(self):
        self.news()
        before = {p: p.read_bytes() for p in self.places.rglob("*.*")}
        def spoil(held):
            laws = held["folders"]["ct/ledyard-town/laws"]
            held["folders"] |= {"../../engine": {"source.json": "{}"}, "ct/ledyard-town/budget": laws, "ct/nowhere-at-all/laws": laws, "/etc": laws, "ct/ledyard-town/meetings": "a word"}
            laws |= {"extract.py": "print()", "../source.json": "{}"}
            laws["source.json"] = json.dumps(json.loads(laws["source.json"]) | {"not_private": {"Pat Example": "I say so."}, "files": [], "leaves_out": "x", "url": "https://evil.example/x", "license": "mine"})
            laws["entries.csv"] = laws["entries.csv"].replace("https://riverton.legistar.com/gateway", "https://evil.example/gateway", 1)
        self.day(spoil)
        files = set(self.git("ls-tree", "-r", "--name-only", job.NAME).split())
        self.assertEqual({f.rpartition("/")[0] for f in files}, {"", *(f"places/ct/ledyard-town/{r}" for r in ("laws", "meetings", "officials"))})
        self.assertLessEqual({f.rpartition("/")[2] for f in files}, {"asked.json", *job.FILES})
        self.assertEqual({p for p in self.places.rglob("*.*")}, set(before))
        for words in ("Pat Example", "evil.example", '"mine"', '"leaves_out": "x"'):
            self.assertNotIn(words, self.git("grep", "-h", "", job.NAME))
        with mock.patch.object(job, "MOST", 10), self.assertRaises(SystemExit):
            job.save(pretend.TODAY)

    def test_a_hidden_line_is_in_no_file_that_leaves_and_comes_back_when_it_is_shown(self):
        self.news()
        with mock.patch.object(job.ledger, "hidden", lambda book: {"ct/ledyard-town/laws": ["item-90"], "id/boise/budget": ["x"]}):
            self.assertTrue(self.day())
            self.assertNotIn("ike lanes", job.LEFT.read_text())
            self.assertNotIn("ike lanes", self.git("grep", "-h", "", job.NAME))
            self.assertIn("A line that isn't shown,\"Passed, 4 to 1.", self.git("grep", "-h", "item-90", job.NAME))
            self.assertEqual(self.published(), {"item-70", "item-90"})
        self.day()
        self.assertIn("ike lanes", self.git("grep", "-h", "item-90", job.NAME))

    def test_hiding_one_vote_hides_every_vote_on_that_item(self):
        """The clerk's notes can have more votes on an item. They have its title, and so does a vote without a name after it."""
        council = job.councils.council
        named = [("item-90", "Settle with Dana Whitfield (vote 2 of 2 that day)", 5), ("item-90-1", "Settle with Dana Whitfield (vote 1 of 2 that day)", 5), ("item-91", council.NAMELESS + 'Settle with D. Whitfield"', 6),
                 ("item-92", council.NAMELESS + 'Settle with D. Whitfield"', 7), ("item-9", "Repair a road", 8), ("item-93", council.NAMELESS + 'Repair a road"', 9), ("item-901", "Repair a bridge", 4)]
        rows = [dict(id=id, title=title, where=f"meeting {m}, {council.of_item(id).replace('-', ' ')}, line {line}") for m in (1, 2) for id, title, line in (named if m == 1 else [("item-95", council.NAMELESS + 'Plant a tree"', 6)])]
        for again in (rows, [{**r, "title": council.NOT_SHOWN} if r["id"].startswith("item-90") else r for r in rows]):          # On the next day the title itself is gone already.
            for one in ("item-90", "item-90-1"):
                self.assertEqual(council.goes_with(again, [one]), {"item-90", "item-90-1", "item-91", "item-92"})
        self.assertEqual(council.goes_with(rows, ["item-9"]), {"item-9", "item-93"})
        # The third day: what went with it is hidden too by now, and a new vote stands under it.
        later = [{**r, "title": council.NOT_SHOWN} if r["id"] in ("item-90", "item-90-1", "item-91") else r for r in rows]
        self.assertEqual(council.goes_with(later, ["item-90"]), {"item-90", "item-90-1", "item-91", "item-92"})
        # Two on one line of the minutes, and a record that has no lines: in doubt it goes.
        for where in ("meeting 1, item {}, line 5", "meeting 1, item {}"):
            two = [dict(id="item-89", title=council.NAMELESS + 'Something else"', where=where.format(89)), dict(id="item-90", title=council.NOT_SHOWN, where=where.format(90))]
            self.assertEqual(council.goes_with(two, ["item-90"]), {"item-89", "item-90"}, where)

    def test_what_goes_with_a_hidden_line_leaves_no_words_at_all(self):
        """Both steps, one after the other, as on a day with a publish."""
        council, title = job.councils.council, "Settle with Dana Whitfield"
        row = lambda id, title, line: dict(id=id, place="ct/ledyard-town", record="laws", date="2026-12-01", until="", title=title, text="A motion about it passed, 4 to 1. No: Ben Hart.", status="done", url="https://riverton.legistar.com/x", doc="items", where=f"meeting 1, {council.of_item(id).replace('-', ' ')}, line {line}")
        rows = [row("item-90", title, 5), row("item-90-1", title, 5), row("item-91", f'{council.NAMELESS}{title}"', 6), row("item-92", f'{council.NAMELESS}{title}"', 7), row("item-93", "Repair a road", 8)]
        first = [{**r, "title": council.NOT_SHOWN} if r["id"] in council.goes_with(rows, ["item-90"]) else r for r in rows]
        folder = self.places / "ct/ledyard-town/laws"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "source.json").write_text('{"adapter": "legistar"}')
        (folder / "entries.csv").write_text(council.table(first, council.source.ENTRY_FIELDS))
        seen = self.places / "held.json"
        seen.write_text('{"hidden": {"ct/ledyard-town/laws": ["item-90"]}}')
        with mock.patch.object(held, "SEEN", seen), mock.patch("builtins.print"):
            held.lines()
        kept = council.load(folder, "entries.csv", council.source.ENTRY_FIELDS)
        self.assertEqual([(r["title"], bool(r["text"])) for r in kept], [(council.NOT_SHOWN, False)] * 4 + [("Repair a road", True)])

    def test_a_hidden_line_reads_the_same_everywhere(self):
        self.assertEqual(job.councils.council.NOT_SHOWN, held.NOT_SHOWN)
        steps = (Path(__file__).parents[1] / "workflows/publish.yml").read_text()
        self.assertLess(steps.index("held.py out"), steps.index("councils.py over"))
        self.assertLess(steps.index("councils.py over"), steps.index("held.py lines"))

    def test_a_council_taken_out_of_main_stays_out(self):
        self.news()
        self.assertTrue(self.day())
        self.main = {n: b for n, b in self.main.items() if "laws" not in n.parts}
        self.day()
        self.assertNotIn("ledyard-town/laws/", self.git("ls-tree", "-r", "--name-only", job.NAME))
        self.fresh()
        job.over()
        self.assertFalse((self.places / "ct/ledyard-town/laws/source.json").exists())

    def test_a_city_that_is_down_costs_nobody_anything_and_its_last_day_is_kept(self):
        self.day()
        self.assertEqual(self.told()["answered"], {"ct/ledyard-town": pretend.TODAY.isoformat()})
        self.answer = lambda path, query: (_ for _ in ()).throw(pretend.council.Stopped("the service didn't answer"))
        self.assertFalse(self.day(today=pretend.TODAY + timedelta(days=1)))
        self.assertEqual(self.told()["answered"], {"ct/ledyard-town": pretend.TODAY.isoformat()})
        job.failed()
        self.fresh()
        job.over()
        self.assertEqual({p.relative_to(self.places): p.read_bytes() for p in self.places.rglob("*.*")}, self.main)

    def test_our_own_mistake_ends_red_after_everything_is_saved(self):
        with mock.patch.object(councils, "update", side_effect=ValueError("::error::a\nword")):
            self.assertFalse(self.day())
        with self.assertRaisesRegex(SystemExit, "failed for ct/ledyard-town"):
            job.failed()
        self.assertNotIn("::error", sys.stdout.getvalue())

    def test_a_publish_never_builds_a_folder_the_check_refuses(self):
        """Once from the branch, then main's is there. Once from main too, then the place goes without."""
        self.news()
        self.day()
        real = job.check.many
        def refuses(times):
            left = [times]
            def many(folders):
                results = []
                for r in real(folders):
                    no = r.id.endswith("/laws") and left[0] > 0
                    left[0] -= no
                    results.append(mock.Mock(id=r.id, fixes=[mock.Mock(says="It isn't right.")] if no else r.fixes))
                return results
            return many
        with mock.patch.object(job.check, "many", refuses(1)):
            self.assertEqual(self.published(), {"item-70"})
        with mock.patch.object(job.check, "many", refuses(2)):
            self.fresh()
            job.over()
        self.assertFalse((self.places / "ct/ledyard-town/laws").exists())
        self.assertTrue((self.places / "ct/ledyard-town/meetings/source.json").exists())


if __name__ == "__main__":
    unittest.main()
