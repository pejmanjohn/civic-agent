"""What one build keeps for the next: the same result as reading every folder again, and thrown away when anything it was made from changes."""
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from pathlib import Path
from unittest.mock import patch

from engine import answers, build, check, contradict, facts, kept, own, receipts, rise, source

ROOT = kept.ROOT
NATIONAL = ("about-federal-money", "about-inflation", "about-population", "laws-congress")
LOCAL = ("az/taxes-who-gets-it", "id/boise/budget", "tx/taxes-debt", "vt/taxes-who-gets-it", "wa/about-pay", "wy/taxes-rules")      # Arizona and Idaho are read before the national folders, the others after.
_watched, _watching = set(), []
sys.addaudithook(lambda event, args: _watched.add(str(args[0])) if _watching and event in ("open", "os.scandir", "os.listdir", "sqlite3.connect") and args else None)


@contextmanager
def watching():
    """Every file and folder of this repository that is opened, listed or asked about while this runs."""
    def asked(real):
        def ask(path, *args, **more):
            _watched.add(os.fsdecode(path) if isinstance(path, (str, bytes, os.PathLike)) else "")
            return real(path, *args, **more)
        return ask
    _watched.clear()
    _watching.append(1)
    try:
        with patch.object(os, "stat", asked(os.stat)), patch.object(os, "lstat", asked(os.lstat)):
            yield _watched
    finally:
        _watching.pop()


def with_parents(name):
    """This folder, what is in it, and the folders it is in."""
    parts = name.split("/")
    return "|".join([re.escape(name) + "(/|$)", *(re.escape("/".join(parts[:n])) + "$" for n in range(1, len(parts)))])


def strays(seen, *allowed):
    """What was read inside the repository, or among the downloads kept outside it, that no fingerprint covers."""
    files = [json.loads(p.read_text())["files"] for p in (source.PLACES / "us").glob("*/source.json") if '"files"' in p.read_text()]
    large = {str(source.cache_path(f)) for f in files}
    # Before a large file is fetched, every folder there is asked for one with its name. It counts only with the right fingerprint.
    asked = {Path(str(f["name"])).name for f in files if f.get("name")}
    fine = re.compile("|".join(allowed))
    found = set()
    for path in (os.path.abspath(re.sub(r"^file:|\?.*$", "", p)) for p in seen if p and not p.isdigit() and p != ":memory:"):
        inside = os.path.relpath(path, ROOT)
        if path.startswith(str(source.CACHE)):
            by_name = Path(path).name in asked and Path(path).parents[1] == source.CACHE
            found |= set() if by_name else {path} - large - {str(source.CACHE)}
        elif not inside.startswith("..") and inside not in (".", "places", "build", "build/kept") and "__pycache__" not in inside and not fine.match(inside):
            found.add(inside)
    return sorted(found)


def rows(db):
    """Every table with its rows as they are stored, and how each table and index is made."""
    found = {"how it is made": db.execute("SELECT type,name,sql FROM sqlite_master ORDER BY name").fetchall()}
    for name, sql in db.execute("SELECT name,sql FROM sqlite_master WHERE type='table'").fetchall():
        found[name] = db.execute(f'SELECT {"" if "WITHOUT ROWID" in (sql or "") else "rowid,"}* FROM "{name}"').fetchall()
    return found


def in_turn(folders):
    """us.db as it was made before anything was kept: every folder read in its turn, into one database."""
    db = sqlite3.connect(":memory:")
    db.executescript(build.US_SCHEMA)
    places, ids = build.directory(db)
    heads = {}
    for folder in folders:
        build.catalog(db, source.read(folder, figures=False), ids, heads)
    db.execute("CREATE INDEX ranking ON observations(measure,period,category,value,place)")
    contradict.write(db)
    db.executemany("INSERT INTO cards VALUES (?,?)", build.cards(db, places, heads))
    facts.write(db)
    receipts.write(db, folders)
    rise.write(db, folders)
    db.execute("ANALYZE")
    return db


class SameResult(unittest.TestCase):
    """The national tables are made once, kept, and copied into us.db. That has to give what reading every folder gave."""

    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.kept = Path(folder.name) / "kept"
        for name, value in (("NATIONAL", cls.kept / "national.db"), ("FACTS", cls.kept / "facts.db")):
            patcher = patch.object(kept, name, value)
            patcher.start()
            cls.addClassCleanup(patcher.stop)
        patcher = patch.object(build, "BUILD", Path(folder.name))
        patcher.start()
        cls.addClassCleanup(patcher.stop)
        cls.us = [source.PLACES / "us" / name for name in NATIONAL]
        cls.local = [source.PLACES / name for name in LOCAL]
        with watching() as seen:
            cls.old, cls.new = cls.built(cls.us, "first")
            cls.read = set(seen)

    @classmethod
    def built(self, us, key):
        folders = sorted(us + self.local)
        with open(os.devnull, "w") as quiet, patch.object(sys, "stdout", quiet):
            build.national_db(us, key, [], True)
            build.us_db(folders, key)
        with closing(sqlite3.connect(build.BUILD / "us.db")) as new, closing(in_turn(folders)) as old:
            return rows(old), rows(new)

    def test_every_table_is_what_reading_each_folder_in_its_turn_gives(self):
        old, new = self.old, self.new
        self.assertEqual(sorted(old), sorted(new))
        for table in old:
            self.assertEqual(old[table], new[table], table)
        for table in ("observations", "notes", "entries", "votes", "members", "words", "coverage", "links", "facts", "cards"):
            self.assertTrue(old[table], f"These folders put nothing in {table}, so this test says nothing about it.")
        self.assertTrue(any('"id":"receipt"' in row[-1] for row in old["facts"]), "No receipt was made, so this test says nothing about receipts.")
        self.assertEqual(strays(self.read, r"(engine|registry|records|places/us)(/|$)", *(with_parents("places/" + name) for name in (*LOCAL, *contradict.of_states(), *own.of_states()))), [],
                         "The national tables read something that their fingerprint in kept.national doesn't cover.")

    def test_a_national_folder_fewer_and_everything_kept_is_made_again(self):
        old, new = self.built(self.us[1:], "second")
        self.assertEqual((kept.made_from(kept.NATIONAL), kept.made_from(kept.FACTS)), ("second", "second"))
        self.assertEqual(old, new)
        self.assertNotEqual(new["observations"], self.new["observations"])

    def test_national_tables_from_other_folders_than_asked_for_are_refused(self):
        with self.assertRaisesRegex(ValueError, "national tables"):
            build.us_db(sorted(self.us + self.local), "another")


class Fingerprints(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        for name, text in {"engine/build.py": "code", "engine/names.txt": "Ada", "registry/id.csv": "id/riverton", "records/budget.json": "{}",
                           "places/us/about-people/source.json": json.dumps({"files": {"sha256": "ab" * 32, "url": "https://example.gov/people.zip"}}),
                           "places/us/about-people/figures.csv": "1", "places/us/answers/growing/data.py": 'LOADED = ("results",)\nbuild = None', "outside.txt": "x",
                           "places/us/answers/growing/page.md": "words", "places/id/riverton/budget/source.json": "{}",
                           "places/id/riverton/budget/figures.csv": "2", "places/wa/answers/police/page.md": "words",
                           "cache/" + "ab" * 32: "the large file"}.items():
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            (self.root / name).write_text(text)
        homes = {"wa": answers.Home("wa", self.root / "places/wa/answers", None, None), "us": answers.Home("us", self.root / "places/us/answers", None, None)}
        self.main = "\x00".join(["100644 blob 1111\tplaces/id/riverton/budget/source.json", "100644 blob 2222\tplaces/us/about-people/source.json", ""])
        for target, name, value in ((kept, "ROOT", self.root), (source, "PLACES", self.root / "places"), (source, "CACHE", self.root / "cache"), (answers, "HOMES", homes),
                                    (check, "base", lambda: "main"), (check, "_git", lambda *args, **more: self.main)):
            patcher = patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.town, self.country = self.root / "places/id/riverton/budget", self.root / "places/us/about-people"
        self.loaded = {"results": ["id/riverton"], "budget": ["id/riverton"]}

    def now(self):
        """The four things a build decides by: the national tables, the pages about the country, a national folder's check, a town's check."""
        common = kept.shared()
        checks = kept.verdicts([self.country, self.town], common)
        return kept.national(common), build.pages_from(kept.national(common), self.loaded), checks[self.country], checks[self.town]

    def changed(self, change):
        before = self.now()
        change()
        return [name for name, was, now in zip(("national", "pages", "national check", "town check"), before, self.now()) if was != now]

    def write(self, name, text):
        return lambda: ((self.root / name).parent.mkdir(parents=True, exist_ok=True), (self.root / name).write_text(text))

    def test_what_is_made_again_after_each_kind_of_change(self):
        everything, towns = ["national", "pages", "national check", "town check"], ["town check"]
        for what, change, again in (
                ("the engine's code", self.write("engine/build.py", "other code"), everything),
                ("a list the engine reads", self.write("engine/names.txt", "Ada\nGrace"), everything),
                ("a new file in the engine", self.write("engine/new.py", ""), everything),
                ("the registry", self.write("registry/id.csv", "id/riverton,Riverton"), everything),
                ("a record's description", self.write("records/budget.json", "{ }"), everything),
                ("a national number", self.write("places/us/about-people/figures.csv", "3"), everything),
                ("a national folder's new file", self.write("places/us/about-people/notes.json", "[]"), everything),
                ("a file renamed", lambda: (self.country / "figures.csv").rename(self.country / "figures.csv.gz"), everything),
                ("a file moved to another national folder", lambda: ((self.root / "places/us/about-homes").mkdir(), (self.country / "figures.csv.gz").rename(self.root / "places/us/about-homes/figures.csv.gz")), everything),
                ("a page about the country", self.write("places/us/answers/growing/page.md", "other words"), everything),
                ("a damaged download outside the repository", self.write("cache/" + "ab" * 32, "the large fil3"), everything),
                ("a compiled file that isn't Python's own", self.write("places/us/about-people/extract.pyc", "x"), everything),
                ("a link in the engine", lambda: os.symlink(self.root / "outside.txt", self.root / "engine/list.txt"), everything),
                ("what that link points to", self.write("outside.txt", "y"), everything),
                ("a state's own table that a mark on a national number is made from", self.write("places/ny/taxes/figures.csv", "5"), everything),
                ("a state's own table that a page says a number from", self.write("places/tx/taxes-debt/figures.csv", "6"), everything),
                ("a town's number", self.write("places/id/riverton/budget/figures.csv", "4"), towns),
                ("a town's new folder", self.write("places/id/riverton/taxes/source.json", "{}"), towns),
                ("a file the Mac's Finder leaves in a town's folder", self.write("places/id/riverton/budget/.DS_Store", "x" * 9), towns),
                ("what main has of the town's folder", lambda: setattr(self, "main", self.main.replace("1111", "3333")), towns),
                ("what main has of the national folder", lambda: setattr(self, "main", self.main.replace("2222", "4444")), ["national check"]),
                ("where a record is loaded that a page asks about", lambda: self.loaded.update(results=["id/riverton", "id/boise"]), ["pages"]),
                ("another home's new page, which a page may link to", self.write("places/wa/answers/taxes/page.md", "words"), ["pages", "town check"]),
                ("where a record is loaded that no page asks about", lambda: self.loaded.update(budget=[]), []),
                ("what Python compiled for itself", self.write("engine/__pycache__/build.cpython-311.pyc", "x"), [])):
            with self.subTest(what):
                self.assertEqual(self.changed(change), again)

    def test_the_python_and_the_sqlite_that_made_it_count(self):
        for target, name in ((sys, "version"), (sqlite3, "sqlite_version")):
            before = self.now()
            with patch.object(target, name, "another"):
                self.assertEqual([was == now for was, now in zip(before, self.now())], [False] * 4, name)

    def test_two_texts_are_never_read_as_one(self):
        self.assertNotEqual(kept.mark("ab", "c"), kept.mark("a", "bc"))
        self.assertNotEqual(kept.mark("ab"), kept.mark("a", "b"))

    def test_what_was_kept_and_touched_since_is_not_used(self):
        file, folder = self.root / "kept/national.db", self.root / "kept/us-answers"
        folder.mkdir(parents=True)
        for path, write, touch in ((file, lambda: file.write_text("tables"), lambda: file.write_text("tablez")),
                                   (folder, lambda: (folder / "page.json").write_text("{}"), lambda: (folder / "other.json").write_text("{}"))):
            self.assertEqual(kept.made_from(path), "")
            write()
            self.assertEqual(kept.made_from(path), "", "Nothing says what it was made from yet.")
            kept.keep(path, "a fingerprint")
            self.assertEqual(kept.made_from(path), "a fingerprint")
            touch()
            self.assertEqual(kept.made_from(path), "", "It was changed after it was kept.")
            kept.keep(path, "a fingerprint")
            kept.forget(path)
            self.assertEqual(kept.made_from(path), "")
        shutil.rmtree(folder)
        self.assertEqual(kept.made_from(folder), "")

    def test_only_the_folders_that_passed_as_they_are_now_are_remembered(self):
        with patch.object(kept, "KEPT", self.root / "kept"), patch.object(kept, "CHECKED", self.root / "kept/checked"):
            self.assertEqual(kept.passed(), set())
            kept.remember_passed(["one", "two"])
            kept.remember_passed(["two", "three"])
            self.assertEqual(kept.passed(), {"two", "three"})


class PullRequest(Fingerprints):
    """The check of a pull request fetches what main kept. Whatever the pull request changes is never taken from that folder."""

    def setUp(self):
        super().setUp()
        folder = self.root / "build/kept"
        for name, value in (("KEPT", folder), ("NATIONAL", folder / "national.db"), ("FACTS", folder / "facts.db"), ("US_ANSWERS", folder / "us-answers"), ("CHECKED", folder / "checked")):
            patcher = patch.object(kept, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        # main builds, and keeps.
        common = kept.shared()
        made = kept.national(common)
        (folder / "us-answers").mkdir(parents=True)
        for path, key in ((kept.NATIONAL, made), (kept.FACTS, made), (kept.US_ANSWERS, build.pages_from(made, self.loaded))):
            (path / "growing.json" if path.is_dir() else path).write_text("as main made it")
            kept.keep(path, key)
        kept.remember_passed(kept.verdicts([self.country, self.town], common).values())

    def taken(self):
        """What the build of this tree uses again from the folder, by the same questions that engine/build.py asks."""
        common = kept.shared()
        made = kept.national_kept(common)
        checks = kept.verdicts([self.country, self.town], common)
        return sorted([name for name, path, key in (("national tables", kept.NATIONAL, made), ("sentences", kept.FACTS, made),
                                                    ("pages about the country", kept.US_ANSWERS, made and build.pages_from(made, self.loaded)))
                       if key and kept.made_from(path) == key]
                      + [name for name, folder in (("the national folder's check", self.country), ("the town's check", self.town)) if checks[folder] in kept.passed()])

    def test_what_a_pull_request_changes_is_never_taken_from_what_main_kept(self):
        everything = ["national tables", "pages about the country", "sentences", "the national folder's check", "the town's check"]
        self.assertEqual(self.taken(), everything, "A pull request that changes nothing the build reads takes it all.")
        for what, change, still in (
                ("a changed record", self.write("places/id/riverton/budget/figures.csv", "20"), everything[:4]),
                ("a new record", self.write("places/id/riverton/taxes/source.json", "{}"), everything[:4]),
                ("a changed national number", self.write("places/us/about-people/figures.csv", "30"), []),
                ("a changed engine file", self.write("engine/build.py", "a stranger's code"), [])):
            with self.subTest(what):
                files = {p: p.read_bytes() for p in self.root.rglob("*") if p.is_file() and "build/kept" not in p.as_posix()}
                change()
                self.assertEqual(self.taken(), still)
                for path in [p for p in self.root.rglob("*") if p.is_file() and "build/kept" not in p.as_posix() and p not in files]:
                    path.unlink()
                for path, text in files.items():
                    path.write_bytes(text)
                self.assertEqual(self.taken(), everything, "The pull request is closed, and main is as it was.")

    def test_a_folder_that_a_pull_request_stored_under_mains_name_is_not_used(self):
        """GitHub never gives main a pull request's folder. If it did: a kept thing that isn't what was kept under this name is made again."""
        for path in (kept.NATIONAL, kept.FACTS, kept.US_ANSWERS / "growing.json"):
            path.write_text("as a stranger made it")
        self.assertEqual(self.taken(), ["the national folder's check", "the town's check"])


class NothingElseIsRead(unittest.TestCase):
    """A fingerprint can only speak for the files it was made from. So the work that is kept may read no others."""

    def test_a_national_folders_check_reads_national_folders_only(self):
        names = [f.name for f in source.folders("us")] if os.environ.get("CIVIC_SLOW") else NATIONAL
        for name in names:
            with self.subTest(name), watching() as seen:
                check.check(source.PLACES / "us" / name, {})
                self.assertEqual(strays(seen, r"(engine|registry|records|places/us)(/|$)"), [])

    def test_the_marks_on_national_numbers_read_only_the_states_tables_they_name(self):
        contradict._states.cache_clear()
        with watching() as seen:
            for rule in contradict.told():
                for side in (rule["one"], *([{"held_by": {rule["total"]["bill"]: ""}, "category": ""}] if "total" in rule else [])):
                    if "held_by" in side:
                        self.assertTrue(contradict._states(json.dumps(side)), rule["id"])
        self.assertEqual(strays(seen, r"(engine|registry|records)(/|$)", rf"places/({'|'.join(contradict.of_states())})(/|$)", r"places/[a-z]{2}$"), [])

    def test_a_towns_check_reads_folders_and_nothing_built(self):
        with watching() as seen:
            check.check(source.PLACES / "id/boise/budget", check.survey())
        self.assertEqual(strays(seen, r"(engine|registry|records|places)(/|$)"), [])

    @unittest.skipUnless(kept.NATIONAL.is_file() and kept.LOADED.is_file(), "needs ./civic build")
    def test_a_page_about_the_country_reads_national_tables_and_its_own_folder(self):
        us = answers.HOMES["us"]
        pages = answers.folders(us.pages) if os.environ.get("CIVIC_SLOW") else [us.pages / "is-my-water-safe", us.pages / "are-students-doing-better"]
        self.assertTrue(answers.all_records(us.pages / "who-gets-my-property-tax"), "It reads the receipts, which a state's own table changes.")
        for folder in (f for f in pages if not answers.all_records(f)):       # Those are made from us.db every time. Nothing of them is kept.
            with self.subTest(folder.name), watching() as seen:
                self.assertTrue(answers.one_page(us, folder)[0], folder.name)
                # A page links only to pages that are there, so it asks if another home's page is. Their names are in the fingerprint.
                self.assertEqual(strays(seen, r"(engine|places/us)(/|$)", r"build/kept/(national\.db|loaded\.json)", r"places/[a-z]{2}/answers/[a-z0-9-]+(/(page\.md|answer\.py))?$"), [])

    @unittest.skipUnless(kept.NATIONAL.is_file() and kept.LOADED.is_file(), "needs ./civic build")
    def test_a_page_about_the_country_cant_ask_what_a_town_has_loaded_without_saying_so(self):
        db = answers.Database("us")
        self.addCleanup(db.conn.close)
        for table in ("coverage", "links", "cards"):
            with self.assertRaisesRegex(sqlite3.DatabaseError, "prohibited|not authorized", msg=table):
                db.rows(f"SELECT count(*) FROM {table}")
        db.loaded(("results",))
        self.assertGreater(db.value("SELECT count(*) FROM coverage WHERE record='results' AND own='loaded'"), 0)


class TheChecksOfABuild(unittest.TestCase):
    def test_the_build_can_start_the_check_of_a_folder(self):
        """A new argument of the check stopped every build in December 2026, and only the build from nothing on GitHub saw it."""
        folder = source.PLACES / "id/boise/budget"
        check._share(check.survey())
        with ThreadPoolExecutor(1) as pool:
            self.assertEqual(build.checked([folder], build.ask(pool, [folder], {folder: "new"}, {}), True), [folder])


if __name__ == "__main__":
    unittest.main()
