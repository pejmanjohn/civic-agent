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
            "facts": {"kind": "figures", "figures": 10, "places": 1, "reads": 1, "whole": 10, "compared": 10, "differ": 0, "cleared": 0, "warnings": 0, "changes": 0, "script": 0, "mark": "b" * 16, "tree": "c" * 40, "host": "example.gov", "by": ""}}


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

    def test_a_script_gets_its_own_folder_and_nothing_else(self):
        with tempfile.TemporaryDirectory() as root:
            source = Path(root)
            with patch.dict(os.environ, {"GH_TOKEN": "never-pass"}), patch("extract.subprocess.Popen") as run:
                run.return_value.wait.return_value, run.return_value.communicate.return_value = 0, (b"", None)
                extract.run(source)
            args = run.call_args_list[0].args[0]
            self.assertEqual(args[args.index(extract.IMAGE) + 1:], ["timeout", "-k", "5", "160", "python", "-IB", "extract.py"])
            self.assertEqual(args.count("--mount"), 1)
            self.assertEqual(args[args.index("--mount") + 1], f"type=bind,src={source.resolve()},dst=/source")
            self.assertFalse(any(a.startswith(("--env", "-e", "--privileged")) for a in args))
            self.assertIn("--read-only", args)

    def test_archive(self):
        doc = document()
        for files in [{"report.json": " " * (report.LIMIT + 1)}, {"report.json": json.dumps(doc), "other": "extra"}, {"report.json": json.dumps(dict(doc, command="stop"))},
                      {"report.json": json.dumps(dict(doc, number=True))}, {"report.json": json.dumps(dict(doc, sources=[dict(card(), words=[["covers"]])]))}]:
            with self.assertRaises(ValueError):
                report.unpack(archive(files))
        self.assertEqual(report.unpack(archive({"report.json": json.dumps(doc)})), doc)

    def test_text_stays_in_its_cell_and_links_stay_in_open_documents(self):
        doc = document()
        item = doc["sources"][0]
        item.update(official=[["book", "https://example.gov/book.pdf", "original"]], opened=["book"],
                    examples=[["Police?", "book", "Page 1", "#page=1"]], spots=[["Police", "book", "Page 1", "#page=1"]])
        self.assertIn('href="https://example.gov/book.pdf#page=1"', report.render(report.validate(doc), True)[0])
        item["spots"].append(["Not matched by the program. Mayor, Pat Jones", "book", "Page 2", "#page=2"])
        shown = report.render(report.validate(doc), True)[0]
        self.assertLess(shown.index("Pat Jones"), shown.index("Police?"))
        self.assertIn('href="https://example.gov/book.pdf#page=2"', shown)
        for key, bad in (("opened", []), ("official", [["book", "file:///etc", ""]]), ("spots", [["x", "other", "", ""]])):
            with self.assertRaises(ValueError):
                report.validate(dict(doc, sources=[{**item, key: bad}]))
        with self.assertRaises(ValueError):
            report.validate(dict(doc, sources=[dict(item, facts=dict(item["facts"], reads="-->"))]))
        attack = '--> <b>mention</b>'
        self.assertEqual(json.loads(report.FACTS.fullmatch(report.comment({"x": attack}))[1])["x"], attack)
        def check_fields(value):
            for key in list(value) if isinstance(value, dict) else range(len(value)):
                old = value[key]
                if isinstance(old, (dict, list)):
                    check_fields(old)
                elif isinstance(old, str):
                    value[key] = attack
                    try:
                        report.validate(doc)
                    except ValueError:
                        pass
                    else:
                        self.assertNotIn(attack, report.render(doc, True)[0])
                    value[key] = old
        check_fields(doc)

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
        doc = document()
        doc["sources"][0]["facts"]["script"] = 1
        for ran, words, label in (("none", "Approve and run", "look closely"), ("running", "running now", "look closely"), ("success", "made the same tables", "ready"),
                                  ("failure", "didn't make the same tables", "waiting on contributor")):
            body, earned = report.about(doc, True, ran)
            self.assertIn(words, body)
            self.assertEqual(earned, label)
        self.assertIn("left no report", report.about(None, False)[0])
        doc["sources"][0]["words"] = [["covers", "x" * 500]] * 200
        self.assertIn("too long", report.about(doc, True, "success")[0])
