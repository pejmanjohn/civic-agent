import io
import json
import os
import re
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import contribution
import extract
import report


def card():
    return {"source": "id/boise/budget", "publisher": "City of Boise", "url": "https://example.gov",
            "adds": "One record", "checked": "One document opened",
            "changes": [], "official": [], "words": [["covers", "What the city approved."]], "totals": [],
            "samples": [["approved", "10", "Total 10"]], "warnings": [], "noted": [], "questions": ["What did it cost?"],
            "facts": {"kind": "figures", "figures": 10, "places": 1, "reads": 1, "warnings": 0, "changes": 0, "script": 0, "mark": "b" * 16, "tree": "c" * 40, "host": "example.gov"}}


def document():
    return {"number": 54, "sha": "a" * 40, "problem": "", "sources": [card()]}


def archive(contents):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as stream:
        for name, value in contents.items():
            stream.writestr(name, value)
    return buffer.getvalue()


class Workflows(unittest.TestCase):
    def test_scope(self):
        pr = {"author_association": "FIRST_TIME_CONTRIBUTOR", "user": {"login": "new"},
              "head": {"ref": "add/$(curl nowhere)"}}
        source = "places/id/boise/budget/source.json"
        with patch.object(Path, "exists", return_value=False):
            self.assertEqual(contribution.scope(pr, [source]), ([Path(source).parent], set()))
        for files, reason in [([source, "engine/check.py"], "shared"),
                              ([source, ".github/workflows/check.yml"], "shared"),
                              ([source.replace("boise", f"city{i}") for i in range(40)], "folder"),
                              (["places/id/boise/answers/work/data.py"], "shared"),
                              (["places/wa/payments/figures.csv"], "restricted"),
                              (["places/id/boise/budget/data.pdf"], "files")]:
            with self.assertRaisesRegex(contribution.Refusal, reason):
                contribution.scope(pr, files)
        with patch.object(Path, "exists", return_value=True), patch.object(Path, "read_text", return_value="{}"):
            self.assertEqual(contribution.scope(pr, [source]), ([Path(source).parent], set()), "anyone can bring a record up to date")

    def test_reject_oversize_and_symlink(self):
        with tempfile.TemporaryDirectory() as root, patch.object(contribution, "PROPOSED", Path(root)):
            folder = Path("places/id/boise/budget")
            incoming = Path(root) / folder
            incoming.mkdir(parents=True)
            with (incoming / "figures.csv").open("wb") as table:
                table.truncate(300_000_000)
            with self.assertRaisesRegex(contribution.Refusal, "size"):
                contribution.stage([str(folder / "figures.csv")], [folder])
            (incoming / "source.json").symlink_to("figures.csv")
            with self.assertRaisesRegex(contribution.Refusal, "files"):
                contribution.stage([str(folder / "source.json")], [folder])

    def test_isolated_inputs_and_digest(self):
        with tempfile.TemporaryDirectory() as root:
            source = Path(root)
            (source / "figures.csv").write_text("10")
            before = extract.digest([source])
            (source / "figures.csv").write_text("100")
            self.assertNotEqual(extract.digest([source]), before)
            with patch.dict(os.environ, {"GH_TOKEN": "never-pass"}), patch("extract.subprocess.run") as run:
                extract.run(source)
            args = run.call_args.args[0]
            self.assertEqual(args.count("--mount"), 1)
            self.assertEqual(args[args.index("--mount") + 1], f"type=bind,src={source.resolve()},dst=/source")
            self.assertFalse(any(a.startswith(("--env", "-e", "--privileged")) for a in args))
            self.assertIn("--read-only", args)

    def test_archive(self):
        doc = document()
        run = {"id": 12, "run_attempt": 1}
        for files in [{"report.json": " " * (report.LIMIT + 1)},
                      {"report.json": json.dumps(doc), "other": "extra"},
                      {"report.json": json.dumps(dict(doc, command="stop"))},
                      {"report.json": json.dumps(dict(doc, number=True))},
                      {"report.json": json.dumps(dict(doc, sources=[dict(card(), words=[["covers"]])]))}]:
            blob = archive(files)
            with patch("report.api", side_effect=[{"artifacts": [{"size_in_bytes": len(blob), "id": 2}]}, blob]):
                with self.assertRaises(ValueError):
                    report.artifact(run)

    def test_render(self):
        data = document()
        data["sources"][0]["words"] = [["covers", "\x60\x60\x60\n</code>@person <https://example.gov>\u202e#42"]]
        body, label = report.render(report.validate(data), True)
        self.assertEqual(label, "ready")
        cell = "<code>&#96;&#96;&#96; &lt;/code&gt;@person &lt;https://example.gov&gt; #42</code>"
        self.assertIn(cell, body)
        self.assertNotIn("\u202e", body)
        outside = re.sub("<code>.*?</code>", "", body)
        for bad in ("@", "#42", "\x60", "person"):
            self.assertNotIn(bad, outside)
        for field in ("adds", "checked", "publisher", "url"):
            tricky = document()
            tricky["sources"][0][field] = "[text](https://evil.example)\n\n![x](https://evil.example/x.png)"
            for line in report.render(report.validate(tricky), True)[0].splitlines():
                if "evil.example" in line:
                    self.assertTrue(line.startswith("<table>") and line.endswith("</table>"), line)
        self.assertNotIn("<a ", report.link('https://city.gov/"onclick="x'))
        self.assertNotIn("<a ", report.link("https://city.gov@evil.com/a"))
        data["sources"][0]["warnings"] = ["Check the publisher"]
        self.assertEqual(report.render(data, True)[1], "look closely")
        self.assertEqual(report.render(data, False)[1], "waiting on contributor")
        data["problem"] = "invalid"
        self.assertNotIn("person", report.render(data, False)[0])

    def test_the_report_is_about_the_commit_that_was_checked(self):
        run = {"event": "pull_request_target", "path": ".github/workflows/check.yml", "head_sha": "a" * 40, "id": 9, "run_attempt": 1,
               "head_branch": "add/$(curl nowhere)", "head_repository": {"id": 1, "owner": {"login": "new"}}, "conclusion": "success"}
        previous = {"id": 85, "user": {"login": "github-actions[bot]"}, "body": report.MARK}

        def post(doc=None, heads=("a" * 40,) * 2, reads=(), scripts=(), **changed):
            labels, writes, heads = {"look closely", "disputed", "keep"}, [], list(heads)

            def api(path, method="GET", data=None, binary=False):
                if method == "PATCH":
                    writes.append(data["body"])
                elif method == "POST":
                    labels.update(data["labels"])
                elif method == "DELETE":
                    labels.remove(path.rsplit("/", 1)[-1].replace("%20", " "))
                elif "/comments" in path:
                    return [previous]
                elif "/labels" in path:
                    return [{"name": n} for n in labels]
                elif "pulls?" in path:
                    return [pr]
                elif "code.yml/runs" in path:
                    return {"workflow_runs": list(scripts)}
                else:
                    return dict(pr, head=dict(pr["head"], sha=heads.pop(0)))
            pr = {"number": 54, "state": "open", "base": {"ref": "main"}, "labels": [], "head": {"ref": run["head_branch"], "sha": "a" * 40, "repo": {"id": 1}}}
            sent = {"side_effect": ValueError("Missing or oversized report.")} if doc == "none" else {"return_value": doc or document()}
            with patch("report.artifact", **sent), patch("report.api", api), patch("report.ledger.newest", return_value={"reads": list(reads)}):
                report.post({**run, **changed})
            return "".join(writes), labels - {"keep"}

        nothing = ("", {"look closely", "disputed"})
        body, labels = post()
        self.assertEqual(labels, {"ready", "waiting for a reader"})
        self.assertIn("This is about commit aaaaaaa", body)
        self.assertEqual(report.facts_in(body)["sha"], "a" * 40)
        done = {"source": "id/boise/budget", "tree": "c" * 40, "reader_id": 5, "verdict": "agrees", "known": True}
        self.assertEqual(post(reads=[done])[1], {"ready"})
        self.assertEqual(post(reads=[{**done, "tree": "d" * 40}])[1], {"ready", "waiting for a reader"})
        self.assertEqual(post(heads=["b" * 40]), nothing)
        self.assertEqual(post(heads=["a" * 40, "b" * 40])[1], set())
        # A pull request can bring its own copy of check.yml. GitHub runs that one as pull_request, and it isn't believed.
        self.assertEqual(post(event="pull_request"), nothing)
        self.assertEqual(post(path=".github/workflows/other.yml"), nothing)
        body, labels = post("none")
        self.assertIn("left no report", body)
        self.assertEqual(labels, {"waiting on contributor"})
        # extract.py waits for the owner, then runs.
        scripted = document()
        scripted["sources"][0]["facts"]["script"] = 1
        done = lambda conclusion, status="completed": [{"conclusion": conclusion, "status": status}]
        for runs, words, label in ((), "Approve and run", "look closely"), (done("action_required"), "Approve and run", "look closely"), (done(None, "in_progress"), "running now", "look closely"), \
                (done("success"), "made the same tables", "ready"), (done("failure"), "didn't make the same tables", "waiting on contributor"):
            body, labels = post(scripted, scripts=runs)
            self.assertIn(words, body)
            self.assertIn(label, labels)

    def test_a_script_that_finishes_later_changes_its_line_and_the_label(self):
        doc = document()
        doc["sources"][0]["facts"]["script"] = 1
        said = {"id": 3, "user": {"login": "github-actions[bot]"}, "body": report.render(doc, True)[0]}
        pr = {"number": 54, "labels": [{"name": "waiting for a reader"}]}
        run = {"event": "pull_request", "path": ".github/workflows/code.yml@refs/pull/54/merge", "head_sha": "a" * 40}
        for state, label in ("success", "ready"), ("failure", "waiting on contributor"):
            with patch("report.pull", return_value=pr), patch("report.pages", return_value=[said]), patch("report.ran", return_value=state), \
                    patch("report.api") as api, patch("report.relabel") as relabel:
                report.post(run)
                self.assertIn("container" if state == "success" else "didn't make", api.call_args.args[2]["body"])
                relabel.assert_called_once_with(54, "a" * 40, {label, "waiting for a reader"})
        with patch("report.pull", return_value=pr), patch("report.pages", return_value=[said]), patch("report.api") as api:
            report.post({**run, "head_sha": "b" * 40})
            api.assert_not_called()

    def test_a_new_push_takes_the_old_labels_off(self):
        with patch("report.api", side_effect=[[{"name": "ready"}, {"name": "disputed"}, {"name": "keep"}], None, None]) as api:
            report.fresh(54)
            self.assertEqual([c.args for c in api.call_args_list[1:]], [("issues/54/labels/disputed", "DELETE"), ("issues/54/labels/ready", "DELETE")])
