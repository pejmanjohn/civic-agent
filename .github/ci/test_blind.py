"""A published number that somebody changes without a correction is refused, whatever the pull request looks like. And a check that can't see what is published says so."""
import csv
import io
import json
import os
import subprocess
import unittest
from datetime import timedelta
from pathlib import Path
from unittest import mock

import pretend
from pretend import BOISE, OWNER, World, git
import auto
import contribution
import report
from engine import build, check, source

CHANGED = "A published number changed without a correction"
FLOW = {".github/workflows/check.yml": "env: {CIVIC_BASE: refs/nothing}\n"}


class Blind(World):
    def setUp(self):
        super().setUp()
        self.record = self.folder()
        rows = list(csv.reader(io.StringIO(self.record[f"places/{BOISE}/figures.csv"].decode())))
        library = next(r for r in rows if r[2] == "Library")
        library[5] = str(int(library[5]) + 1000)
        out = io.StringIO()
        csv.writer(out, lineterminator="\n").writerows(rows)
        self.hub.push({"README.md": "older\n"})
        self.branch("older", "main")
        # Main has another number for the library than the record that comes in, and nothing else is wrong with that one.
        self.hub.push({**self.record, f"places/{BOISE}/figures.csv": out.getvalue().encode()})
        self.sync()

    def branch(self, name, at):
        git(self.hub.remote, "update-ref", f"refs/heads/{name}", git(self.hub.remote, "rev-parse", at))

    def sent(self, files, onto="main", **more):
        """Pull request 7, on a branch that left main at `onto`."""
        held = self.hub.pull(7, files, **more)
        held["head"]["sha"] = self.hub.push(files, onto=onto, to="refs/pull/7/head")
        return self.checked(7)

    def refused(self, said, *words):
        for word in words:
            self.assertIn(word, said)
        self.assertEqual(self.hub.labels(7), {"waiting on contributor"})
        self.assertIn(words[0], self.hub.last(7).replace("&#x27;", "'"))

    def test_the_plain_case(self):
        self.refused(self.sent(self.record), "Fix the rows it names", CHANGED)

    def test_a_shallow_checkout_of_main_is_enough(self):
        real = subprocess.run

        def run(args, *more, **how):
            if args[:3] == ["git", "clone", "-q"]:              # What actions/checkout does: one commit deep.
                args = ["git", "clone", "-q", "--depth=1", "--branch", "main", f"file://{self.hub.remote}", "trusted"]
            return real(args, *more, **how)
        self.hub.pull(7, self.record)
        with mock.patch.object(subprocess, "run", run):
            said = self.check(7)
            self.assertEqual(git(".", "rev-parse", "--is-shallow-repository"), "true")
        self.assertIn(CHANGED, said)

    def test_a_fork_that_is_months_old(self):
        self.refused(self.sent(self.record, onto="older"), "Somebody else changed the same lines")              # It never had the record, and brings one of its own.
        self.branch("months", "main")
        self.hub.push({"places/id/nampa/x.txt": "Main went on.\n"})
        self.refused(self.sent(self.record, onto="months"), "Fix the rows it names", CHANGED)

    def test_a_branch_with_no_common_commit_hears_why(self):
        self.refused(self.sent(self.record, onto="nowhere"), "no commit in common with main", "Start a new branch from the newest main")

    def test_a_pull_request_that_changes_the_workflow_is_believed_by_nobody(self):
        """GitHub runs the workflow it brings, so its run can be green, and its report can say anything."""
        held = self.hub.pull(7, {**self.record, **FLOW})
        said = {"number": 7, "sha": held["head"]["sha"], "problem": "", "sources": []}
        self.hub.run(report.CHECK, "pull_request", held["head"]["sha"], "success", ("report", {"report.json": json.dumps(said)}))
        self.keep()
        p = self.pulled()
        self.assertEqual((p.source, p.facts, p.result, self.by_itself(p)), ("", {}, "", []))
        # The owner sees a green check on GitHub, so "Today" says what it is worth.
        body = self.today()["body"]
        self.assertIn("#7 **Shared files**. It changes something in .github, where the checks are", body)
        self.assertIn('{"A":{},"B":{},"C":{}}', body)              # And no list has it.
        # Our own check refuses it.
        self.refused(self.checked(7), "Keep one source folder under places/")

    def test_a_workflow_behind_twenty_other_files_is_still_named(self):
        self.hub.pull(7, {**{f"!{n}.txt": "x" for n in range(20)}, **FLOW})
        self.keep()
        self.assertIn("more files than we are shown", self.today()["body"])

    def test_a_record_with_shared_files(self):
        """From a stranger it is refused as a whole. A maintainer may do that, and their published numbers are compared, too."""
        self.refused(self.sent({**self.record, "engine/x.py": "1\n"}), "Keep one source folder under places/")
        self.assertEqual((self.pulled().source, self.by_itself(self.pulled())), ("", []))
        ours = dict(author_association="OWNER", user=OWNER)
        self.refused(self.sent({**self.record, "engine/x.py": "1\n"}, **ours), "A published number changed here", CHANGED)
        self.refused(self.sent({**{f: None for f in self.record}, "engine/x.py": "1\n"}, **ours), "A published number changed here", "the whole record is gone, with 18 published numbers")
        self.assertEqual(self.sent({f"places/{BOISE}/notes.json": "[]\n", "engine/x.py": "1\n"}, **ours), "")

    def test_a_record_that_our_code_cannot_read_yet_is_compared_by_its_table(self):
        """It comes with the code that reads it. The check gave up on such a record, and nobody heard that its numbers weren't compared."""
        at, ours = f"places/{BOISE}/", dict(author_association="OWNER", user=OWNER)
        new = {at + "proof.json": '{"documents": {"a new": "form"}}', "engine/x.py": "1\n"}
        table = self.record[at + "figures.csv"].decode()
        published = git(self.hub.remote, "show", f"main:{at}figures.csv") + "\n"
        line, was = (next(row for row in text.splitlines() if ",Library," in row) for text in (table, published))
        key, value = line.split(",")[:5], was.split(",")[5]

        def fixed(**wrong):
            row = {**dict(zip(source.KEY, key)), "was": value, "now": line.split(",")[5], "reason": "The city printed it anew.", **wrong}
            return ",".join(source.CORRECTION_FIELDS) + "\n" + ",".join(row.get(k, "") for k in source.CORRECTION_FIELDS) + "\n"
        changed = "a published number changed without a correction, or is gone: id/boise, approved, Library"
        for files, said in (({"figures.csv": published}, ""), ({"figures.csv": table, "corrections.csv": fixed()}, ""), ({"figures.csv": table}, changed),
                            # An old correction, one about another number, one without a reason, and one that hides it. None of them explains this change.
                            *(({"figures.csv": table, "corrections.csv": fixed(**wrong)}, changed) for wrong in ({"was": "7"}, {"now": "7"}, {"reason": ""}, {"was": "hidden", "now": ""})),
                            # Another way to write the same number is no change.
                            ({"figures.csv": published.replace(f",{value},", f",{value}.0,")}, ""),
                            ({"figures.csv": published.replace(was, was + "\n" + line)}, "a published number changed without a correction"), ({"figures.csv": table.replace("value", "amount", 1)}, "its table can't be compared"),
                            ({"figures.csv": None}, "That is one of 18.")):
            with self.subTest(said=said, files=list(files)):
                heard = self.sent({**new, **{at + name: text for name, text in files.items()}}, **ours)
                self.assertIn(said, heard) if said else self.assertEqual(heard, "")

    def test_the_build_in_code_yml_compares_with_main_or_stops(self):
        """It takes the merge commit alone. One commit deep there is no main in it, and every record looked new."""
        self.hub.push({**self.record, "engine/x.py": "1\n"}, to="refs/pull/7/merge")
        job, here = self.home / "job", "refs/remotes/pull/7/merge"
        job.mkdir()
        git(job, "init", "-q")
        git(job, "remote", "add", "origin", f"file://{self.hub.remote}")
        for deep, base, said in ((1, "", "can't see what is published"), (1, "HEAD^1", "can't see what is published"), (2, "", "can't see what is published"), (2, "HEAD^1", f"{BOISE} failed changed")):
            git(job, "fetch", "-q", "--no-tags", f"--depth={deep}", "origin", f"+refs/pull/7/merge:{here}")
            git(job, "checkout", "-q", "--force", here)
            source.PLACES = job / "places"
            self.forget()
            with mock.patch.dict(os.environ, {"CIVIC_BASE": base, "GITHUB_ACTIONS": "true"}), self.assertRaisesRegex(ValueError, said):
                folder = source.PLACES / BOISE
                if deep == 2 and base:
                    self.assertIsNone(check.blind())
                    build.checked([folder], {folder: mock.Mock(result=lambda: check.check(folder))}, True)
                build.build(release=True)
        job = (Path(pretend.__file__).parents[1] / "workflows/code.yml").read_text(encoding="utf-8").partition("\n  pages:\n")[2].partition("\n  mcp:\n")[0]
        self.assertIn("fetch-depth: 2", job)
        self.assertIn("- run: ./civic build --release\n        env:\n          CIVIC_BASE: HEAD^1", job)
        self.assertEqual(job.count("./civic build --release"), 1)

    def test_our_own_check_stops_when_it_is_blind(self):
        self.hub.pull(7, self.record)
        with mock.patch.object(check, "blind", mock.Mock(return_value=("This check can't see what is published.", "Get main."))):
            said = self.checked(7)
        self.assertIn("That is our mistake and not yours", said)
        self.assertEqual(self.hub.labels(7), {"look closely"})

    def pulled(self):
        import keep
        return keep.newest()["pulls"][7]

    def by_itself(self, p):
        return auto.candidates([p], {**self.book(), "orders": [{"auto": "AB", "at": self.hub.now, "by": "owner", "why": ""}]}, self.hub.at + timedelta(days=9))


if __name__ == "__main__":
    unittest.main()
