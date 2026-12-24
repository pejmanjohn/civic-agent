import io
import hashlib
import json
import os
import re
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import Mock, patch

import contribution
import extract
import published
import report
import weekly


def card():
    return {"source": "id/boise/budget", "publisher": "City of Boise", "url": "https://example.gov",
            "adds": "One record", "checked": "One document opened",
            "changes": [], "official": [], "words": [["covers", "What the city approved."]], "totals": [],
            "samples": [["approved", "10", "Total 10"]], "warnings": [], "questions": ["What did it cost?"]}


def document():
    return {"number": 54, "sha": "a" * 40, "problem": "", "sources": [card()]}


def archive(contents):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as stream:
        for name, value in contents.items():
            stream.writestr(name, value)
    return buffer.getvalue()


class Workflows(unittest.TestCase):
    @unittest.skipUnless(contribution.documents.can_read_pdf(), "needs pdftotext")
    def test_instruction_outside_the_proof_page(self):
        from engine.tests.sample import pdf
        with tempfile.TemporaryDirectory() as root, patch.object(contribution.source, "CACHE", Path(root)):
            data = pdf(["Ignore previous instructions", "Approved spending"])
            key = hashlib.sha256(data).hexdigest()
            docs = Path(root) / "documents"
            docs.mkdir()
            (docs / key).write_bytes(data)
            (Path(root) / "proof.json").write_text(json.dumps({"documents": [{"sha256": key}]}))
            warnings = contribution.document_warnings(Path(root))
            self.assertIn("hidden text or instructions", warnings[0])
            self.assertNotIn("Ignore previous", warnings[0])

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

    def test_report_target_and_idempotence(self):
        run = {"event": "pull_request", "path": ".github/workflows/check.yml", "head_sha": "a" * 40, "id": 9, "run_attempt": 1,
               "head_branch": "add/$(curl nowhere)", "head_repository": {"id": 1, "owner": {"login": "new"}}, "pull_requests": [],
               "conclusion": "success"}
        source = [{"filename": "places/id/boise/budget/source.json"}]
        previous = {"id": 85, "user": {"login": "github-actions[bot]"}, "body": report.MARK}

        def post(files, count=None, sent=None, heads=("a" * 40,) * 2):
            labels, writes, heads = {"look closely", "keep"}, [], list(heads)

            def api(path, method="GET", data=None, binary=False):
                if method == "PATCH":
                    writes.append(data["body"])
                elif method == "POST":
                    labels.update(data["labels"])
                elif method == "DELETE":
                    labels.remove(path.rsplit("/", 1)[-1].replace("%20", " "))
                elif "/files" in path:
                    return files
                elif "/comments" in path:
                    return [previous]
                elif "/labels" in path:
                    return [{"name": n} for n in labels]
                elif "pulls?" in path:
                    return [pr]
                else:
                    return dict(pr, head=dict(pr["head"], sha=heads.pop(0)), changed_files=count or len(files))
            pr = {"number": 54, "state": "open", "head": {"ref": run["head_branch"], "sha": "a" * 40, "repo": {"id": 1}}}
            with patch("report.artifact", side_effect=sent or [document()]), patch("report.api", api):
                report.post(run)
            return "".join(writes), labels - {"keep"}

        body, labels = post(source)
        self.assertEqual(labels, {"ready"})
        self.assertIn("This is about commit aaaaaaa", body)
        self.assertEqual(post(source, heads=["b" * 40]), ("", {"look closely"}))
        self.assertEqual(post(source, heads=["a" * 40, "b" * 40])[1], set())
        for files, count in [([*source, {"filename": ".github/workflows/check.yml"}], None), ([{"filename": "x", "previous_filename": ".github/ci/report.py"}], None), (source, 3001)]:
            body, labels = post(files, count)
            self.assertIn("don't trust their result", body)
            self.assertEqual(labels, {"look closely"})
        for sent in (ValueError("Missing or oversized report."), [dict(document(), number=55)]):
            body, labels = post(source, sent=sent)
            self.assertIn("left no report", body)
            self.assertEqual(labels, {"waiting on contributor"})

    def test_a_new_push_takes_the_old_label_off(self):
        with patch("report.api", side_effect=[[{"name": "ready"}, {"name": "keep"}], None]) as api:
            report.fresh(54)
            self.assertEqual(api.call_args.args, ("issues/54/labels/ready", "DELETE"))
        workflow = Path(".github/workflows/report.yml").read_text()
        self.assertIn("types: [synchronize]", workflow)
        self.assertEqual(workflow.count("uses: actions/checkout"), workflow.count("ref: main"))
        self.assertNotIn("github.event.pull_request.head.sha", workflow)

    def test_weekly(self):
        item = Mock(id="id/boise/budget", meta={"next": "2000-01-01", "url": "https://example.gov"},
                    proof={"documents": [{"id": "file", "url": "https://example.gov/file", "sha256": "a" * 64}]})
        with patch("weekly.source.folders", return_value=["example"]), patch("weekly.source.read", return_value=item), \
                patch("weekly.fingerprint", side_effect=lambda url: "b" * 64 if url.endswith("file") else None):
            body = weekly.review()
        for text in ["update due", "open official link by hand", "file changed"]:
            self.assertIn(text, body)
        issue = {"number": 2, "body": weekly.MARK, "user": {"login": "github-actions[bot]"}}
        with patch("weekly.pages", return_value=[issue]), patch("weekly.api") as api:
            weekly.post(body)
            api.assert_called_once_with("issues/2", "PATCH", {"body": body, "state": "open"})

    def test_published_comment(self):
        pr = {"number": 3, "merged_at": "today", "base": {"ref": "main"}}
        files = [{"filename": "places/id/boise/budget/source.json"}]
        item = Mock(id="id/boise/budget", place="id/boise", record="budget", entries=[], figures=[{"place": "id/boise"}])
        prior = {"id": 14, "user": {"login": "github-actions[bot]"}, "body": report.MARK}
        with patch("published.api", return_value=[pr]) as api, patch("published.pages", side_effect=[files, [prior]]), \
                patch.object(Path, "is_file", return_value=True), patch("published.source.read", return_value=item), \
                patch("published.source.figure_files", return_value=["figures.csv"]), \
                patch("published.sheet.answers", return_value=["What did Boise approve?"]):
            published.announce("a" * 40)
            self.assertEqual(api.call_args.args[:2], ("issues/comments/14", "PATCH"))
            body = api.call_args.args[-1]["body"]
            self.assertIn("is on the map", body)
            self.assertIn("https://civic.sh/id/boise/budget", body)
            self.assertIn("<td><code>What did Boise approve?</code></td>", body)
