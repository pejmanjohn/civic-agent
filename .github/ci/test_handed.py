"""A record of Georgia's tax rates was "good" for the program that /keep-going handed out, and main refused it."""
import subprocess
import unittest
from unittest import mock

import handed
from engine import download

OLD = "b" * 40


class Handed(unittest.TestCase):
    def says(self, files, named=OLD):
        found = {"files": [{"filename": f} for f in files], "base_commit": {"commit": {"committer": {"date": "2026-12-25T13:46:10Z"}}}}
        with mock.patch.object(handed, "commit", return_value=named), mock.patch.object(handed, "api", return_value=found) as api:
            said = " ".join(handed.lines())
        self.asked = [c.args[0] for c in api.call_args_list]
        return said

    def test_a_stricter_check_on_main_is_said(self):
        said = self.says(["engine/check.py", "docs/table.md", "site/src/pages/index.astro", "places/tx/taxes/figures.csv"])
        self.assertIn("the one of December 25. Since then 2 files", said)
        self.assertIn("`docs/table.md`, `engine/check.py`. An agent can be told that a record is good, and GitHub says no.", said)
        self.assertEqual(self.asked, [f"compare/{OLD}...main"])

    def test_what_decides_nothing_is_not(self):
        self.assertEqual(self.says(["site/src/pages/index.astro", "engine/tests/test_check.py", "docs/owner.md", "mcp/src/next.ts", "civic-notes.md"]), "")
        self.assertEqual(self.says([]), "")

    def test_with_no_commit_or_no_answer_nothing_is_said(self):
        self.assertEqual(self.says(["engine/check.py"], named=""), "")
        self.assertEqual(self.asked, [])
        for trouble in (subprocess.CalledProcessError(1, "gh"), subprocess.TimeoutExpired("gh", 45), ValueError()):
            with mock.patch.object(handed, "commit", return_value=OLD), mock.patch.object(handed, "api", side_effect=trouble):
                self.assertEqual(handed.lines(), [])
        with mock.patch.object(download, "fetch", side_effect=download.CouldNotOpen("silence")):
            self.assertEqual(handed.lines(), [])

    def test_a_name_that_somebody_made_up_cannot_write_into_the_list(self):
        self.assertNotIn("@", self.says(["engine/check.py", "engine/`@everyone`.py"]))


if __name__ == "__main__":
    unittest.main()
