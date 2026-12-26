"""The databases that ./civic build makes, for the tests that read them. They aren't in git.

    @small("us", "us/about-population")   the finished database when it is there, and otherwise a small copy with only these records in it, made in seconds
    @whole("us")                          only the finished one will do. Without it the test is skipped, and the line that says so is printed

On GitHub the build runs first. There a missing database is an error, so a test can't be left out without anybody noticing.
What a large national file says is asked here too. ./civic keeps that file in .civic/cache on a new computer, and a test looks in ~/.cache/civic."""
import atexit
import os
import shutil
import sqlite3
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from pathlib import Path
from unittest import mock

from engine import answers, build, source

MADE = {}


def whole(*homes):
    missing = [answers.HOMES[h].db for h in homes if not answers.HOMES[h].db.is_file()]
    why = f"It needs {' and '.join(f'build/{path.name}' for path in missing)}. Make it with ./civic build, which takes a few minutes."

    def mark(test):
        if missing and not os.environ.get("CI"):
            print(f"NOT RUN: {test.__module__}.{test.__qualname__}. {why}", file=sys.stderr)
            return unittest.skip(why)(test)
        return test
    return mark


def country(test):
    """us.db, open until this class of tests is done."""
    db = sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True)      # The kept national database has no sentences.
    test.addClassCleanup(db.close)
    return db


def small(home, *names):
    """For a class of tests, or for one test."""
    def mark(test):
        if answers.HOMES[home].db.is_file() or os.environ.get("CI"):
            return test
        if isinstance(test, type):
            first = test.__dict__.get("setUpClass")

            def ready(cls):
                cls.enterClassContext(using(home, names)) if hasattr(cls, "enterClassContext") else _enter(cls, using(home, names))
                if first:
                    first.__func__(cls)
            test.setUpClass = classmethod(ready)
            return test

        def run(self):
            with using(home, names):
                test(self)
        run.__name__, run.__doc__, run.__qualname__ = test.__name__, test.__doc__, test.__qualname__
        return run
    return mark


def _enter(cls, context):              # Python 3.9 and 3.10
    context.__enter__()
    cls.addClassCleanup(context.__exit__, None, None, None)


def using(home, names):
    return mock.patch.dict(answers.HOMES, {home: replace(answers.HOMES[home], db=_made(home, names))})


def _made(home, names):
    if (home, names) not in MADE:
        folder = Path(tempfile.mkdtemp())
        atexit.register(shutil.rmtree, folder, ignore_errors=True)
        with mock.patch.object(build, "BUILD", folder), redirect_stdout(sys.stderr):
            _write(home, [source.PLACES / n for n in names])
        MADE[home, names] = folder / f"{home}.db"
    return MADE[home, names]


def _write(home, folders):
    """The same tables from the same files, without the cards, the facts and the payments."""
    if home == "us":
        with build.database(build.BUILD / "us.db", build.US_SCHEMA) as db:
            _, ids = build.directory(db)
            heads = {}
            for folder in folders:
                build.catalog(db, source.read(folder, figures=False), ids, heads)
        return
    with build.database(build.BUILD / f"{home}.db", build.SCHEMA) as db:
        db.executemany("INSERT INTO governments VALUES (?,?,?,?,?)", build.governments(home))
        for folder in folders:
            build.insert_source(db, source.read(folder, figures=False), home)
        db.execute("CREATE INDEX figures_by_measure ON figures (measure_id, period, category, government_id, value)")
