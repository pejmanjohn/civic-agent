"""A clone of the pretend project, a person who is signed in, and one good record to send."""
import csv
import io
import os
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

from engine import check, cli, send, source
from engine.tests import hub
from engine.tests.sample import PAGE, Case, pdf

NAME = "id/boise/budget"
ANSWERS = ("--yes", "--job", "no")


@unittest.skipIf(os.name == "nt", "the stand-ins for gh and git are scripts")
class SignedIn(Case):
    def setUp(self):
        super().setUp()
        self.hub = hub.Hub(self.home / "hub")
        self.clone = self.hub.clone(self.home / "clone")
        self.places = self.clone / "places"
        settings = self.home / "gitconfig"
        settings.write_text("[user]\n\tname = Sam Example\n\temail = sam@example.com\n")
        env = mock.patch.dict(os.environ, {"PATH": f"{self.hub.bin}{os.pathsep}{os.environ['PATH']}", "GIT_CONFIG_GLOBAL": str(settings), "GIT_CONFIG_NOSYSTEM": "1", "CLAUDECODE": "1"})
        env.start()
        self.addCleanup(env.stop)
        for gone in ("CIVIC_OFFLINE", "GH_TOKEN", "GITHUB_TOKEN"):
            os.environ.pop(gone, None)
        for patch in (mock.patch.object(source, "PLACES", self.places), mock.patch.object(send.time, "sleep", lambda seconds: None)):
            patch.start()
            self.addCleanup(patch.stop)
        self.settings = settings
        self.meta["watch"] = "Transfers are included."
        self.proof["examples"] = [
            dict(ask=f"How much for police in {period}?", measure="approved", category="Police", period=period, **({"answer": value} if value else {}))
            for period, value in (("FY2026", "101433245"), ("FY2027", "105117980"), ("FY2028", ""))]
        self.publish(pdf(["Cover of the adopted budget", PAGE]))
        self.forget()

    def send(self, *args, expect=0, name=NAME, answers=ANSWERS):
        out, err = io.StringIO(), io.StringIO()
        check.base.cache_clear()
        check._published_folders.cache_clear()
        with redirect_stdout(out), redirect_stderr(err):
            code = cli.main(["send", name, *answers, *args])
        self.assertEqual(code, expect, out.getvalue() + err.getvalue())
        return out.getvalue() + err.getvalue()

    def pulls(self):
        return self.hub.state["pulls"]

    def nothing_public(self):
        state = self.hub.state
        self.assertEqual((state["pulls"], state["forks"], state["comments"]), ([], {}, []))
        self.assertNotIn("git push", state["calls"])

    def local(self, *args):
        return hub.run("-C", str(self.clone), *args)

    def table(self, rows=None):
        text = io.StringIO()
        csv.writer(text, lineterminator="\n").writerows([source.FIGURE_FIELDS, *(rows or self.rows)])
        return text.getvalue()
