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

    def post(self, doc, files, more=0):
        import report
        sha = self.got.doc["sha"]
        run = {"event": "pull_request", "path": ".github/workflows/check.yml", "head_sha": sha, "head_branch": "add/id/boise/budget",
               "head_repository": {"id": 1, "owner": {"login": "neighbor"}}, "pull_requests": [], "conclusion": "success", "id": 5, "run_attempt": 1}
        pull = {"number": 7, "state": "open", "base": {"ref": "main"}, "labels": [{"name": "ready"}], "author_association": "CONTRIBUTOR", "user": {"login": "neighbor"},
                "head": {"ref": run["head_branch"], "sha": sha, "repo": {"id": 1}}, "changed_files": len(files) + more}
        said = {"label": "ready", "body": "The older report, which said ready."}

        def api(path, method="GET", data=None, binary=False):
            if method == "POST" and path.endswith("/comments"):
                said["body"] = data["body"]
            elif method == "POST":
                said["label"] = data["labels"][0]
                return None
            if path.endswith("/labels"):
                return [{"name": said["label"]}]
            return pull if path == "pulls/7" else [pull] if "pulls?" in path else [{"filename": f} for f in files] if "/files" in path else []

        def artifact(run):
            if doc is None:
                raise ValueError("Missing or oversized report.")
            return report.validate(doc)

        with mock.patch.object(report, "artifact", artifact), mock.patch.object(report, "api", api):
            report.post(run)
        return said

    def test_a_report_the_pull_request_wrote_itself(self):
        self.send()
        forged = json.loads((self.home / "report.json").read_text())
        forged["sources"][0]["words"] = [["title", "Boise's adopted budget"]]
        said = self.post(forged, ["places/id/boise/budget/source.json", ".github/workflows/check.yml"])
        self.assertNotEqual(said["label"], "ready", "MISSED. The owner reads: " + said["body"].splitlines()[-1])
        self.assertNotIn("Every machine check passed", said["body"])
        self.assertIn(".github/workflows/check.yml", said["body"])

    def test_a_changed_workflow_that_sends_no_report(self):
        self.send()
        self.assertNotEqual(self.post(None, ["places/id/boise/budget/source.json"])["label"], "ready", "MISSED. The label from an older commit stays ready")

    def test_more_files_than_github_lists(self):
        self.send()
        self.assertNotEqual(self.post(self.got.doc, ["places/id/boise/budget/source.json"], more=3000)["label"], "ready", "MISSED")

    def test_an_honest_report_still_says_ready(self):
        self.send()
        said = self.post(json.loads((self.home / "report.json").read_text()), ["places/id/boise/budget/source.json", "places/id/boise/budget/figures.csv", "places/id/boise/budget/proof.json"])
        self.assertEqual(said["label"], "ready")

    def test_a_report_that_does_not_say_what_it_checked(self):
        got = self.send()
        said = self.post(got.doc, ["places/id/boise/budget/source.json"])
        self.assertIn(got.doc["sha"][:7], said["body"], "MISSED. After another push the old report still says ready, and nothing in it tells the two apart")

