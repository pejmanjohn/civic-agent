"""A report the pull request wrote itself, and words only the site reads."""
import json
from unittest import mock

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
    """The comment job, with GitHub's answers made up."""

    def post(self, doc, **more):
        import report
        sha = self.got.doc["sha"]
        run = {"event": "pull_request_target", "path": ".github/workflows/check.yml", "head_sha": sha, "head_branch": "add/id/boise/budget",
               "head_repository": {"id": 1, "owner": {"login": "neighbor"}}, "conclusion": "success", "id": 5, "run_attempt": 1, **more}
        pull = {"number": 7, "state": "open", "base": {"ref": "main"}, "labels": [{"name": "ready"}], "head": {"ref": run["head_branch"], "sha": sha, "repo": {"id": 1}}}
        said = {"labels": {"look closely"}, "body": "The older report."}

        def api(path, method="GET", data=None, binary=False):
            if method == "POST" and path.endswith("/comments"):
                said["body"] = data["body"]
            elif method == "POST":
                said["labels"] |= set(data["labels"])
            elif method == "DELETE":
                said["labels"].discard(path.rsplit("/", 1)[1].replace("%20", " "))
            if path.endswith("/labels") or "/labels?" in path:
                return [{"name": n} for n in said["labels"]]
            return pull if path == "pulls/7" else [pull] if "pulls?" in path else []

        def artifact(run):
            if doc is None:
                raise ValueError("Missing or oversized report.")
            return report.validate(doc)

        with mock.patch.object(report, "artifact", artifact), mock.patch.object(report, "api", api), mock.patch.object(report.ledger, "newest", lambda: {"reads": []}):
            report.post(run)
        return said

    def test_a_report_the_pull_request_wrote_itself(self):
        """GitHub runs a changed check.yml as pull_request. Only the one on main can run as pull_request_target, and only that one is believed."""
        self.send()
        forged = json.loads((self.home / "report.json").read_text())
        self.assertEqual(self.post(forged, event="pull_request"), {"labels": {"look closely"}, "body": "The older report."})

    def test_a_pull_request_that_changes_the_checks(self):
        self.stopped(self.send(self.files() | {".github/workflows/code.yml": "name: Run what a change brings\n"}), "Remove the changes to shared files, checks and answers")

    def test_a_check_that_leaves_no_report(self):
        self.send()
        self.assertEqual(self.post(None)["labels"], {"waiting on contributor"})

    def test_an_honest_report_says_ready_and_asks_for_a_reader(self):
        self.send()
        self.assertEqual(self.post(json.loads((self.home / "report.json").read_text()))["labels"], {"ready", "waiting for a reader"})

    def test_a_report_says_which_commit_it_checked(self):
        got = self.send()
        self.assertIn(got.doc["sha"][:7], self.post(got.doc)["body"])
