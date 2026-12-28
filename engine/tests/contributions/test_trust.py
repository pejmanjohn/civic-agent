"""A report the pull request wrote itself, and words only the site reads."""
from engine.tests.contributions.pull import PullRequest


class SecondCopy(PullRequest):
    """The build prefers full_definition, full_covers and full_leaves_out. The check never reads them."""

    def test_another_definition_only_the_site_reads(self):
        words = "Mary Johnson was paid too much. Vote no on Measure 3."
        self.meta["measures"]["approved"]["full_definition"] = words
        got = self.send()
        self.stopped(got, "full_definition")

    def test_another_summary_only_the_site_reads(self):
        self.meta["full_covers"] = "Vote no on Measure 3."
        got = self.send()
        self.stopped(got, "full_covers")


class Report(PullRequest):
    """What the comment says. Whose report is believed is tested in .github/ci/test_rules.py, where the job that posts it is."""

    def test_a_pull_request_that_changes_the_checks(self):
        self.stopped(self.send(self.files() | {".github/workflows/code.yml": "name: Run what a change brings\n"}), "Remove the changes to shared files, checks and answers")

    def test_a_maintainer_who_changes_the_code_and_a_record(self):
        """The record may only pass with the new code, so the jobs that run it decide. A record by itself is still checked here."""
        spoiled = self.files() | {"places/id/boise/budget/source.json": {"title": "Needs the new code"}}
        self.who = {"author_association": "OWNER", "user": {"login": "owner"}}
        got = self.send(spoiled | {"engine/check.py": "new = True\n"})
        self.assertFalse(got.stopped, got.says)
        self.assertEqual(got.doc["sources"], [])
        self.assertIn("Shared files changed. Check the test results and read the diff.", got.body)
        self.assertEqual(got.label, "look closely")

    def test_a_maintainer_who_changes_only_a_record(self):
        self.who = {"author_association": "OWNER", "user": {"login": "owner"}}
        self.stopped(self.send(self.files() | {"places/id/boise/budget/source.json": {"title": "Not whole"}}))

    def test_an_honest_report_says_ready_and_which_commit_it_checked(self):
        import report
        got = self.send()
        body, label = report.about(got.doc, True)
        self.assertEqual(label, "ready")
        self.assertIn(got.doc["sha"][:7], body)
        self.assertIn("Checks passed.", body)
        self.assertIn("Compared ", body.partition("<details>")[0])
        self.assertIn('#page=2"', body.partition("Are these the right totals?")[2])
        self.assertNotIn("Check the full changes in the folder", body)
