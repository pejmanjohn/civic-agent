"""Send a made-up pull request through what a real one goes through, on this computer only.

contribution.py, ./civic and report.py are the project's own, on a real Git repository. Only the web is made up,
and every address a case doesn't name leads nowhere. Every name in these cases is invented."""
import contextlib
import copy
import csv
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from engine.tests import sample            # First, because it drops the Git variables a hook sets.
from engine import check, cli, documents, download, online, source

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT / ".github/ci") not in sys.path:
    sys.path.insert(0, str(ROOT / ".github/ci"))

WHY_NOT = "" if sys.version_info >= (3, 11) and documents.can_read_pdf() else "needs Python 3.11 and pdftotext, as GitHub has"


class Answer:
    """What a website says: a document, an error, or another address to go to."""

    def __init__(self, page):
        self.status = page if isinstance(page, int) else 302 if isinstance(page, str) else 200
        self.to, self.body = page if isinstance(page, str) else None, io.BytesIO(page if isinstance(page, bytes) else b"")

    def getheader(self, name, default=None):
        return self.to if name == "Location" and self.to else default

    def read(self, size):
        return self.body.read(size)


def git(folder, *args):
    who = ["-c", "user.name=Somebody", "-c", "user.email=somebody@example.invalid", "-c", "core.hooksPath=/dev/null", "-c", "core.ignoreCase=false", "-c", "core.autocrlf=false"]
    return subprocess.run(["git", "-C", str(folder), *who, *args], check=True, capture_output=True, text=True).stdout


def write(root, files):
    """None takes a file out, and a Path makes a link."""
    for name, data in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        if data is None:
            path.unlink()
        elif isinstance(data, Path):
            path.symlink_to(data)
        elif isinstance(data, (bytes, str)):
            path.write_bytes(data if isinstance(data, bytes) else data.encode())
        elif name.endswith(".csv"):
            with path.open("w", encoding="utf-8", newline="") as stream:
                csv.writer(stream, lineterminator="\n").writerows(data)
        else:
            path.write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")
    git(root, "add", "-Af", ".")
    git(root, "commit", "-qm", "work")


class Outcome:
    """What the author and the reviewer would see."""

    def __init__(self, stopped, says, told, body, label, doc):
        self.stopped, self.says, self.told, self.body, self.label, self.doc = stopped, says, told, body, label, doc
        self.warnings = "\n".join(w for s in doc["sources"] for w in s["warnings"])
        self.noted = "\n".join(w for s in doc["sources"] for w in s["noted"])


@unittest.skipIf(WHY_NOT, WHY_NOT)
class PullRequest(unittest.TestCase):
    """One case is one test. Each starts from a true Boise budget and spoils it."""

    def setUp(self):
        self.home = Path(tempfile.mkdtemp()).resolve()
        self.addCleanup(shutil.rmtree, self.home, ignore_errors=True)
        self.trusted, self.proposed = self.home / "trusted", self.home / "proposed"
        (self.trusted / "places").mkdir(parents=True)
        git(self.trusted, "init", "-q", "-b", "main")
        write(self.trusted, {"README.md": "main\n"})
        self.web, old = {}, os.getcwd()
        for target, values in ((source, {"PLACES": self.trusted / "places", "CACHE": self.home / "cache"}),
                               (download, {"_connect": lambda host, ends: mock.Mock(), "_ask": lambda _, url: Answer(self.web.get(url, 404))})):
            patch = mock.patch.multiple(target, **values)
            patch.start()
            self.addCleanup(patch.stop)
        os.chdir(self.trusted)
        self.addCleanup(os.chdir, old)
        self.meta, self.proof = copy.deepcopy(sample.META), copy.deepcopy(sample.PROOF)
        self.rows = [["id/boise", "approved", c, "fiscal_year", p, str(v), "final", "", "book"] for c, p, v in sample.FIGURES]
        self.who = {"author_association": "FIRST_TIME_CONTRIBUTOR", "user": {"login": "neighbor"}}
        self.title, self.branch, self.older = "Add Boise's adopted budget", "add/id/boise/budget", {}
        self.publish(sample.pdf(["FY 2027 Adopted Budget\nCity of Boise, Idaho\nCover", sample.PAGE]))

    # What the contributor writes

    def publish(self, data, url=sample.PDF, doc=0):
        self.web[url] = data
        self.proof["documents"][doc].update(url=url, sha256=hashlib.sha256(data).hexdigest())

    def row(self, category, period="FY2027"):
        return next(r for r in self.rows if r[2] == category and r[4] == period)

    def files(self, folder="places/id/boise/budget", **more):
        found = {"source.json": self.meta, "proof.json": self.proof, "figures.csv": [source.FIGURE_FIELDS, *self.rows], **more}
        return {f"{folder}/{name}": data for name, data in found.items() if data is not None}

    def published(self, files):
        """Merge these first, so the pull request starts from them."""
        write(self.trusted, files)

    # What the project does with it

    def send(self, files=None):
        """The review job, then the comment job."""
        import contribution
        import report
        git(self.home, "clone", "-q", "--no-hardlinks", str(self.trusted), str(self.proposed))
        write(self.proposed, files or self.files())
        self.sha = git(self.proposed, "rev-parse", "HEAD").strip()
        event = {"number": 7, "pull_request": {"created_at": "2026-12-20T00:00:00Z", **self.who, "title": self.title, "body": "", "head": {"sha": self.sha, "ref": self.branch}}}
        (self.home / "event.json").write_text(json.dumps(event))
        for cached in (download._robots, check.base, check.blind, check._published_files, check._published_folders, documents.page, documents._shown_words, documents._drawn, documents.text, documents._records, documents._strings, documents.sheets):
            cached.cache_clear()
        self.said = ""
        places = {"CIVIC_BASE": "HEAD", "GITHUB_EVENT_PATH": str(self.home / "event.json"), "GITHUB_OUTPUT": str(self.home / "output")}
        with mock.patch.dict(os.environ, places), mock.patch.object(contribution, "civic", self.civic), mock.patch.object(check, "_older", lambda: self.older):
            try:
                contribution.main()
                stopped = ""
            except SystemExit as error:
                stopped = str(error)
        doc = report.validate(json.loads((self.home / "report.json").read_text()))
        body, label = report.render(doc, not stopped, "success")      # As if extract.py had made the same tables.
        self.got = Outcome(bool(stopped), stopped, self.said, body, label, doc)
        return self.got

    def civic(self, *args):
        """./civic without starting a program for each call."""
        import contribution
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            failed = cli.main(list(args))
        self.said = out.getvalue()
        if failed:
            raise contribution.said_no(args, out.getvalue())
        return self.said

    # The result we want

    def stopped(self, got, *words):
        """A machine refuses it, and the author is told what to change."""
        self.assertTrue(got.stopped, f"It passed. Label: {got.label}. Warnings: {got.warnings}")
        for word in words:
            self.assertIn(word, got.says + "\n" + got.told)

    def shown(self, got, *words):
        """It passes, and the reviewer is warned."""
        self.assertFalse(got.stopped, got.says + got.told)
        for word in words:
            self.assertIn(word, got.warnings, "Nothing warns the reviewer.")
        self.assertEqual(got.label, "look closely")

    def visible(self, got, *words):
        """It passes, and the reviewer reads the words themselves in the report."""
        self.assertFalse(got.stopped, got.says + got.told)
        for word in words:
            self.assertIn(word, got.body, "The report doesn't show it.")

    def welcome(self, got):
        self.assertFalse(got.stopped, got.says + got.told)
        self.assertEqual((got.warnings, got.label), ("", "ready"))
