"""The rules that keep strangers, mistakes and bills out: what the workflow files may do, who reads what, what goes on which list."""
import gzip
import hashlib
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import Mock, patch

from pretend import BOISE, NEIGHBOR, World, git, memories, person, remembered
import auto
import branch
import changed
import clock
import contribution
import extract
import graph
import keep
import ledger
import links
import proposed
import published
import read
import report
import sites
import standing
import stay
import today
import weekly
from engine import registry, source

FILES = {p.name: p.read_text() for p in sorted((Path(__file__).parents[1] / "workflows").glob("*.y*ml"))}
FACTS = {"kind": "figures", "figures": 10, "places": 1, "reads": 1, "whole": 10, "compared": 10, "differ": 0, "named": 10, "cleared": 0, "warnings": 0, "changes": 0, "script": 0, "mark": "b" * 16, "tree": "c" * 40, "host": "city.gov", "by": ""}


def pull(number, name=BOISE, result="ready", author=None, facts=None, new=True, files=None, draft=False, touched="2026-12-26T08:00:00Z", reads=(), passed=True):
    sha = f"{number:040x}"
    return graph.Pull(number, f"p{author or number}", author or number, name, new, tuple(files or (f"places/{name}/source.json",)), sha, draft, frozenset(), "2026-12-26T07:00:00Z", touched, f"PR_{number}",
                      pushed="2026-12-26T07:00:00Z", facts={"sha": sha, "source": name, **FACTS, **(facts or {})} if passed else {}, result=result, reads=tuple(reads))


def said(reader=5, verdict="agrees", known=True, **more):
    return {"reader": f"r{reader}", "reader_id": reader, "author_id": 1, "read": "2026-12-26T08:00:00Z", "verdict": verdict, "known": known, "words_count": True, "tree": "c" * 40, **more}


class Files(unittest.TestCase):
    def test_nothing_here_can_cost_money(self):
        for name, text in FILES.items():
            self.assertEqual(set(re.findall(r"runs-on:\s*(.+)", text)), {"ubuntu-latest"}, f"{name}: only the standard computer is free for a public repository.")
            self.assertEqual(text.count("runs-on:"), len(re.findall(r"(?m)^    timeout-minutes:", text)), f"{name}: every job says when to stop.")
            # One folder is kept between builds, by the one job that builds main and runs no stranger's code. GitHub keeps
            # 10 GB for a repository free and throws the oldest away past that. Nobody may raise that limit in the settings.
            self.assertEqual(len(re.findall(r"actions/cache@", text)), name == "publish.yml", f"{name}: only publishing keeps anything between runs.")
            # The check of a pull request may fetch that folder. It has the half of the action that can't store. GitHub gives a
            # stored folder to the branch that stored it and to pull requests into it, never back: what a pull request brings can't reach main.
            self.assertEqual(text.count("actions/cache/restore@"), name == "code.yml", f"{name}: only the check of a pull request fetches what main kept.")
            self.assertEqual(text.count("actions/cache"), name in ("publish.yml", "code.yml"), name)
        self.assertRegex(FILES["publish.yml"], r"(?m)^on:\n  push:\n    branches: \[main\]\n  workflow_dispatch:\n")
        self.assertIn("if: github.ref == 'refs/heads/main'", FILES["publish.yml"], "Publishing, which stores the folder, runs for main alone.")
        for name, uses in (("publish.yml", "actions/cache"), ("code.yml", "actions/cache/restore")):
            kept = re.search(r"(?s)uses: " + uses + r"@[0-9a-f]{40}\n        with:\n(.*?)\n      - ", FILES[name])[1]
            self.assertEqual(re.findall(r"(?m)^          (\w[\w-]*): (.*)$", kept), [
                ("path", "build/kept"), ("key", "kept-${{ steps.kept.outputs.national }}-${{ steps.kept.outputs.answers }}"),
                ("restore-keys", "kept-${{ steps.kept.outputs.national }}-")], f"{name}: what is kept is named by what it was made from, and nothing else is kept.")
        for name, text in FILES.items():
            self.assertEqual(text.count("actions/setup-node@"), text.count("package-manager-cache: false"), name)
            kept = re.findall(r"(?s)actions/upload-artifact@.*?path: (\S+).*?retention-days: (\d+)", text)
            self.assertEqual(text.count("upload-artifact@"), len(kept), f"{name}: every stored file says how long it stays.")
            for path, days in kept:
                self.assertRegex(path, r"^(report|read|script|councils|addresses|\$\{\{ runner\.temp \}\}/(?:weekly|websites|renewals|newer))\.json$|^\$\{\{$", f"{name}: only one small file may be stored.")
                self.assertLessEqual(int(days), 40 if name == "monthly.yml" else 15)     # The next round, a month later, compares with it.

    def test_every_script_starts_the_way_its_workflow_starts_it(self):
        """With -I, Python doesn't look beside the script or in this folder, so each one has to say where its neighbors are."""
        used = sorted({("-I ", "keep.py")} | {(flag, name) for text in FILES.values() for flag, name in re.findall(r"python3 (-I )?(?:trusted/)?\.github/ci/(\w+\.py)", text)})
        self.assertGreater(len(used), 11)
        started = [(name, subprocess.Popen([sys.executable, *flag.split(), "-c", f"import runpy; runpy.run_path('.github/ci/{name}', run_name='only imported')" if flag else
                                            f"import sys; sys.path.insert(0, '.github/ci'); import {name[:-3]}"], stderr=subprocess.PIPE, text=True)) for flag, name in used]
        for name, process in started:
            self.assertEqual((name, process.communicate()[1]), (name, ""))

    def test_every_action_is_named_by_its_commit(self):
        for name, text in FILES.items():
            for used in re.findall(r"uses:\s*(\S+)", text):
                # GitHub's own actions, and of its cache action the half that only fetches, for code.yml.
                self.assertRegex(used, r"^actions/(?:[a-z-]+|cache/restore)@[0-9a-f]{40}$", name)
                self.assertEqual("/restore@" in used, name == "code.yml" and used.startswith("actions/cache/restore@"), name)

    def test_a_job_that_can_write_runs_only_our_code_from_main(self):
        # The one file that may use the event GitHub blocks until the owner allows it. Not yet.
        self.assertLessEqual({n for n, t in FILES.items() if re.search(r"(?m)^  pull_request_target:", t)}, {"check.yml"})
        self.assertEqual({n for n, t in FILES.items() if re.search(r"(?m)^  pull_request:", t)}, {"check.yml", "code.yml"})
        for name, text in FILES.items():
            self.assertNotIn("allow-unsafe-pr-checkout", text)
            self.assertEqual(text.count("actions/checkout@"), text.count("persist-credentials: false"), name)
            head = re.search(r"(?ms)^permissions:(.*?)^\S", text)[1].strip()
            self.assertIn(head, ("{}", "contents: read"), f"{name}: every right to write is given to one job.")
            if name != "code.yml":
                self.assertEqual(text.count("actions/checkout@"), len(re.findall(r"ref: (?:main|\$\{\{ needs\.release\.outputs\.revision \}\})$", text, re.M)), name)
        self.assertNotRegex(FILES["code.yml"], r"secrets\.|github\.token|: write")
        self.assertNotRegex(FILES["check.yml"], r"secrets\.|github\.token|GH_TOKEN|: write")
        self.assertEqual([n for n, t in FILES.items() if "secrets." in t], ["publish.yml"])
        for name, many in (("read.yml", 1), ("weekly.yml", 2), ("monthly.yml", 1), ("councils.yml", 1), ("addresses.yml", 1)):          # Whoever opens a stranger's document, or runs a script, holds no token.
            jobs = re.findall(r"(?ms)^  (?:read|review|ask|renew|open):\n(.*?)(?=^  \w+:\n|\Z)", FILES[name])
            jobs = [job for job in jobs if "renewals.json" not in job or "renew.py find" in job]          # weekly.yml's "open" writes, and opens nothing but our own file.
            self.assertEqual(len(jobs), many)
            for job in jobs:
                self.assertIn("contents: read", job)
                self.assertNotRegex(job, r"GH_TOKEN|: write")

    def test_no_words_of_a_stranger_reach_an_expression(self):
        fine = re.compile(r"(needs|steps|runner)\.[\w.-]+|secrets\.CLOUDFLARE_API_TOKEN|github\.(token|event_name|run_attempt|event\.number|ref)")
        for name, text in FILES.items():
            for expression in re.findall(r"\$\{\{(.*?)\}\}", text):
                for part in re.findall(r"[a-z_]+(?:\.[\w-]+)+", re.sub("'[^']*'", "", expression)):
                    self.assertTrue(fine.fullmatch(part), f"{name}: {part}")
            for words in ("comment.body", "issue.title", "issue.body", "pull_request.title", "pull_request.body", "head.ref", "head_branch", "head_ref"):
                self.assertNotIn(words, text, name)

    def test_the_required_check_has_a_name_of_its_own(self):
        names = [n for text in FILES.values() for n in re.findall(r"(?m)^  ([\w-]+):\n    (?:name|needs|if|runs-on)", text)] + [n for t in FILES.values() for n in re.findall(r"(?m)^    name: (.+)$", t)]
        self.assertEqual(names.count("checks"), 1)
        self.assertRegex(FILES["check.yml"], r"(?m)^  checks:\n    runs-on")

    def test_the_names_main_requires_are_always_reported(self):
        """GitHub leaves a required check "Pending", and the merge blocked, when a filter kept its workflow from starting. A job that a condition skips counts as passed.
        So none of these three files may have a filter, and `checks` itself no condition."""
        for name, jobs in (("check.yml", ["checks"]), ("code.yml", ["Data, answers and website", "MCP with sample data"])):
            text = FILES[name]
            self.assertNotRegex(text, r"(?m)^    (paths|paths-ignore|branches-ignore):", name)
            for job in jobs:
                self.assertEqual(len(re.findall(rf"(?m)^  {job}:$|^    name: {job}$", text)), 1, job)
        self.assertNotRegex(re.search(r"(?ms)^  checks:\n(.*?)    steps:", FILES["check.yml"])[1], r"(?m)^    if:|needs:")
        # When the job that decides what to run breaks, the others fail. Skipped, they would count as passed.
        self.assertEqual(FILES["code.yml"].count("needs.plan.result != 'success' ||"), 4)
        self.assertEqual(FILES["code.yml"].count("- if: needs.plan.result != 'success'\n        run: exit 1"), 4)

    def test_without_the_token_a_publish_ends_green(self):
        text = FILES["publish.yml"]
        self.assertIn("::notice::Nothing was published, because CLOUDFLARE_API_TOKEN isn't there yet", text)
        ready = re.search(r"(?ms)^  ready:\n(.*?)^  \w+:\n|\Z", text)[1]
        script = re.search(r"(?ms)run: \|\n(.*?)(?:^\n|\Z)", ready)[1].partition("\n  #")[0]
        with tempfile.NamedTemporaryFile("r") as output:
            for switch, token, said, there in (("on", "", "::notice::", ""), ("on", "x", "", "there=yes\n"), ("off", "x", "::notice::", ""), ("", "x", "::notice::", "")):
                open(output.name, "w").close()
                done = subprocess.run(["bash", "-e", "-c", script], env={"PUBLISH": switch, "CLOUDFLARE_API_TOKEN": token, "GITHUB_OUTPUT": output.name}, capture_output=True, text=True)
                self.assertEqual((done.returncode, done.stdout[:10], open(output.name).read()), (0, said, there))
        self.assertIn("if: needs.ready.outputs.token == 'yes'", text)
        self.assertNotIn("exit 1", text)

    def test_nothing_publishes_while_each_publish_costs_money(self):
        """One switch in two places. Nobody else may start a publish, whatever the switch says."""
        self.assertIn(f'PUBLISH: "{"on" if published.ON else "off"}"\n', FILES["publish.yml"])
        self.assertEqual(len(re.findall(r"(?m)^\s+PUBLISH:", FILES["publish.yml"])), 1)
        for name, text in FILES.items():
            self.assertNotRegex(text, r"workflow run|workflow_call|publish\.mjs(?! --prepare)", name)
        here = Path(__file__).parent
        self.assertEqual([p.name for p in sorted(here.glob("*.py")) if "publish.yml/dispatches" in p.read_text() and not p.name.startswith("test_")], ["published.py"])
        for on, asked in ((True, 1), (False, 0)):
            with patch.object(published, "ON", on), patch.object(published, "api") as api:
                published.start()
                self.assertEqual(api.call_count, asked)
                self.assertEqual("starts now" in published.when(), on)

    def test_no_run_is_dropped_that_somebody_waits_for(self):
        self.assertNotIn("concurrency:", FILES["read.yml"])
        for name in ("merge.yml", "auto.yml"):
            self.assertRegex(FILES[name], r"group: merge\n +queue: max")
        # Stopping may never wait for what it has to stop.
        self.assertNotIn("concurrency", FILES["merge.yml"][FILES["merge.yml"].index("  hear:"):FILES["merge.yml"].index("  merge:\n    name")])

    def test_a_record_wakes_the_writer_once(self):
        """The first evening it was four times, and half of its runs were cancelled ones."""
        text = FILES["keep.yml"]
        self.assertNotIn("concurrency", text[:text.index("  keep:\n")])               # Asking never waits, and is never cancelled.
        self.assertRegex(text, r"(?s)  keep:\n.*needs: ask\n.*group: keep\n +cancel-in-progress: false")
        self.assertGreater(60 * int(re.findall(r"timeout-minutes: (\d+)", text)[1]), (stay.MOST + stay.CALM).total_seconds() + stay.ONE_LOOK)
        wakes = re.search(r"(?ms)^  workflow_run:\n(.*?)^  \w", text)[1]
        self.assertIn("types: [completed]", wakes)
        for name in re.search(r"workflows: \[(.*?)\]", wakes)[1].split(", "):
            self.assertTrue(any(t.startswith(f"name: {name}\n") for t in FILES.values()), name)

    def test_only_one_job_answers_and_writes_live_json(self):
        writers = {n for n, t in FILES.items() if "issues: write" in t}
        self.assertEqual(writers, {"keep.yml", "merge.yml", "auto.yml", "today.yml"})

    def test_nobody_is_asked_to_validate(self):
        """Agents read. The words for it are "read again by a second agent"."""
        here = Path(__file__).parent
        texts = {p.name: p.read_text() for p in [*here.glob("*.py"), here.parents[1] / "docs/owner.md"] if not p.name.startswith(("test_", "pretend"))} | FILES
        for name, text in texts.items():
            for words in ("by hand", "a person read", "somebody read", "someone read", "somebody picked by lot", "their own eyes", "by_hand", "person reads", "second person", "human", "read by a person", "validate it"):
                found = [l for l in text.splitlines() if words in l.lower() and "by the clock or by hand" not in l]
                self.assertEqual(found, [], f"{name}: {words}")

    def test_what_a_change_to_the_code_runs(self):
        need = lambda *names: {k for k, yes in changed.needs(names).items() if yes}
        self.assertEqual(need("places/id/boise/budget/extract.py"), {"extract"})
        self.assertEqual(need("engine/check.py"), {"engine", "pages", "mcp"})
        self.assertEqual(need(".github/ci/read.py"), {"ci"})
        self.assertEqual(need("places/wa/stories/x/data.json"), {"pages"})
        self.assertEqual(need("places/id/boise/budget/source.json"), set())
        self.assertEqual(need("docs/format.md"), set())
        self.assertEqual(need("docs/format.md", "places/id/boise/budget/source.json"), {"pages"}, "contribution.py leaves these records to that job")
        self.assertNotIn("extract", need("places/id/boise/budget/extract.py", "engine/check.py"))


class Data(World):
    """A pull request is fetched as data."""

    def test_only_plain_files_under_places_arrive(self):
        hub = self.hub
        hub.push({"places/id/boise/budget/source.json": "{}", "places/id/boise/budget/notes.json": "[]"})
        self.sync()
        hub.pull(7, {"places/id/boise/budget/figures.csv": "a", "places/id/boise/budget/notes.json": None, ".gitattributes": "*.csv filter=evil", "engine/check.py": "evil", ".github/ci/report.py": "evil",
                     "places/id/boise/budget/sub/.gitmodules": "x"}, links=[("places/id/boise/budget/source2.json", "/etc/passwd")])
        into = self.home / "proposed"
        proposed.fetch(7, hub.pulls[7]["head"]["sha"], git(".", "rev-parse", "HEAD"), into)
        there = {p.relative_to(into).as_posix() for p in into.rglob("*") if ".git" not in p.relative_to(into).parts and not p.is_dir()}
        self.assertEqual(there, {"places/id/boise/budget/figures.csv", "places/id/boise/budget/sub/.gitmodules", "places/id/boise/budget/source2.json"})
        self.assertEqual((into / "places/id/boise/budget/source2.json").readlink().as_posix(), "a-link-is-never-followed")
        self.assertIn("places/id/boise/budget/notes.json", proposed.names(into))
        with self.assertRaisesRegex(contribution.Refusal, "files"):
            contribution.stage(["places/id/boise/budget/source2.json"], [Path("places/id/boise/budget")])

    def test_a_conflict_and_a_newer_push(self):
        hub = self.hub
        hub.push({f"places/{BOISE}/source.json": "one\n"})
        hub.pull(7, {f"places/{BOISE}/source.json": "two\n"})
        old = hub.pulls[7]["head"]["sha"]
        hub.push({f"places/{BOISE}/source.json": "three\n"})
        self.assertIn("Somebody else changed the same lines", self.checked(7))
        self.assertEqual(hub.labels(7), {"waiting on contributor"})
        hub.pull(7, {f"places/{BOISE}/source.json": "four\n"})
        subprocess.run(["rm", "-rf", "../proposed"], check=True)
        with self.assertRaises(proposed.Moved):
            proposed.fetch(7, old, git(".", "rev-parse", "HEAD"), self.home / "proposed")

    def test_the_ledger_only_grows_and_two_writers_both_get_in(self):
        self.hub.push({"x": "1"}, onto="none", to="refs/heads/ledger")
        first = []

        def slow(folder):
            if not first:                 # Somebody else pushes while this one is thinking.
                first.append(1)
                branch.add("ledger", "faster", lambda f: ledger.write(f, "draws/2026-12-26.jsonl", {"draw": "a"}))
            ledger.write(folder, "draws/2026-12-26.jsonl", {"draw": "b"})
        branch.add("ledger", "slower", slow)
        self.assertEqual([d["draw"] for d in self.book()["draws"]], ["a", "b"])
        self.assertEqual(git(self.hub.remote, "rev-list", "--count", "ledger"), "3")

    def test_the_ledger_reads_only_what_it_needs(self):
        def fill(folder):
            for n in range(40):
                ledger.write(folder, ledger.file_of(f"id/t{n}/budget"), {"read": "x", "n": n})
            ledger.write(folder, "draws/2026-10-01.jsonl", {"draw": "old"})
            ledger.write(folder, "draws/2026-12-25.jsonl", {"draw": "new"}, {"done": "new"})
        branch.add("ledger", "x", fill)
        folder = self.home / "book"
        folder.mkdir()
        book = ledger.load(branch.fetch("ledger", folder), self.hub.at)
        self.assertEqual(([d["draw"] for d in book["draws"]], [d["done"] for d in book["done"]]), (["new"], ["new"]))
        self.assertEqual([p.name for p in folder.glob("*/*") if ".git" not in p.parts and p.parent.name != ".git"], ["2026-12-25.jsonl"])
        self.assertEqual(ledger.reads_of(folder, "id/t7/budget"), [{"read": "x", "n": 7}])
        # What wasn't read is still there after a write.
        ledger.write(folder, "auto.jsonl", {"x": 1})
        self.assertTrue(branch.save("ledger", folder, "y"))
        self.assertEqual(len(git(self.hub.remote, "ls-tree", "-r", "--name-only", "ledger").splitlines()), 43)

    def test_the_live_branch_keeps_one_commit(self):
        for n in range(3):
            with tempfile.TemporaryDirectory() as folder:
                branch.fetch("live", folder)
                Path(folder, "live.json").write_text(str(n))
                branch.save("live", folder, "now", alone=True)
        self.assertEqual((git(self.hub.remote, "rev-list", "--count", "live"), git(self.hub.remote, "show", "live:live.json")), ("1", "2"))

    def test_the_token_is_never_in_a_command(self):
        with patch.dict("os.environ", GH_TOKEN="s3cret"), patch("branch.subprocess.run") as run:
            run.return_value.returncode = 0
            branch.git(".", "push", token=True)
            self.assertNotIn("s3cret", str(run.call_args.args))
            self.assertIn("GIT_CONFIG_VALUE_0", run.call_args.kwargs["env"])
            branch.git(".", "commit")
            self.assertNotIn("GIT_CONFIG_VALUE_0", run.call_args.kwargs["env"])


class Lot(unittest.TestCase):
    AT = ledger.when("2026-12-26T09:00:00Z")

    def draw(self, days=0, **more):
        given = self.AT - timedelta(days=days)
        return {"draw": f"d{days}", "reader_id": 200, "given": ledger.stamp(given), "until": ledger.stamp(given + timedelta(hours=48)), "source": BOISE, "tree": "c" * 40, "pull": 7, "sha": pull(7).sha, **more}

    def book(self, *draws, done=()):
        return {"draws": list(draws), "done": list(done), "orders": [], "auto": [], "on": []}

    def test_one_at_a_time_and_one_other_a_day(self):
        held = self.draw(1)
        self.assertEqual(read.turn(self.book(held), 200, False, self.AT, [pull(7)]), held)
        self.assertIsNone(read.turn(self.book(held), 200, True, self.AT, [pull(7)]))
        with self.assertRaisesRegex(read.No, "once a day"):
            read.turn(self.book(held, self.draw(0, instead="d1")), 200, True, self.AT, [pull(7)])
        self.assertIsNone(read.turn(self.book(held), 300, False, self.AT, [pull(7)]))

    def test_a_record_that_changed_or_went_in_is_let_go(self):
        """Or an agent would be given the old one again and again, and told each time that it is an older one."""
        for pulls in ([], [replace(pull(7), sha="e" * 40)]):
            self.assertIsNone(read.turn(self.book(self.draw(1)), 200, False, self.AT, pulls))
            self.assertIsNone(read.turn(self.book(self.draw(3), self.draw(2), self.draw(1)), 200, False, self.AT, pulls))              # It isn't their fault.
        there = self.draw(1, pull=None)
        for tree, held in (("c" * 40, there), ("d" * 40, None)):
            with patch.object(read.proposed, "tree", lambda where, name: tree):
                self.assertEqual(read.turn(self.book(there), 200, False, self.AT), held)

    def test_three_unread_ones_and_the_account_waits_a_week(self):
        three = [self.draw(9), self.draw(7), self.draw(5)]
        with self.assertRaisesRegex(read.No, "January 4"):
            read.turn(self.book(*three, self.draw(-1, given="2026-12-26T08:00:00Z", until="2026-12-28T08:00:00Z")), 200, False, ledger.when("2026-12-29T00:00:00Z"), [pull(7)])
        with self.assertRaises(read.No):
            read.turn(self.book(*three), 200, False, self.AT, [pull(7)])
        self.assertIsNone(read.turn(self.book(*three, done=[{"done": "d5"}]), 200, False, self.AT, [pull(7)]))
        self.assertIsNone(read.turn(self.book(*three), 200, False, self.AT + timedelta(days=10), [pull(7)]))

    def test_what_can_be_drawn(self):
        def waiting(p, book=None, known=True, no=(200,)):
            return [(c[0], c[2]) for c in read.waiting([p], book or self.book(), 200, known, set(no), self.AT)]
        self.assertEqual(waiting(pull(7)), [(4, 7)])
        self.assertEqual(waiting(pull(7), self.book(self.draw(0, reader_id=5))), [(1, 7)])       # Another agent has it already.
        self.assertEqual(waiting(pull(7, reads=[said(verdict="words")]), self.book(self.draw(0, reader_id=5))), [(4, 7)])
        for p in (pull(7, author=200), pull(7, reads=[said()]), pull(7, draft=True), pull(7, "wa/payments"), pull(7, "us/results-crime"), pull(7, result="waiting on contributor"), pull(7, passed=False),
                  pull(7, facts={"reads": 0}), pull(7, reads=[said(200, verdict="words")])):
            self.assertEqual(waiting(p), [])
        # The last of two readers of a vote has to be an account we have seen before.
        votes = pull(7, "id/boise/laws", facts={"kind": "entries", "reads": 2}, reads=[said(9, known=False)])
        self.assertEqual((waiting(votes, known=False), waiting(votes)), ([], [(4, 7)]))

    def test_two_accounts_do_not_vouch_for_each_other(self):
        done = lambda reader, author, day=10, times=1, pull=7: [{"done": "x", "pull": pull, "reader_id": reader, "author_id": author, "read": f"2026-12-{day:02}T00:00:00Z"}] * times
        apart = lambda *lines: read.apart(self.book(done=[l for some in lines for l in some]), 200, self.AT)
        self.assertEqual(apart(done(200, 100), done(300, 200), done(5, 6)), {100, 200, 300})
        self.assertEqual(read.apart(self.book(done=[{**done(200, 400)[0], "read": "2026-11-01T00:00:00Z"}]), 200, self.AT), {200})
        # Somebody who sends a lot is read by one account at most one time in ten.
        self.assertEqual(apart(done(200, 100, times=3), done(5, 100, times=27)), {100, 200})
        self.assertEqual(apart(done(200, 100, times=3), done(5, 100, times=37)), {200})
        self.assertEqual(apart(done(200, 100, pull=None), done(300, 200, pull=None)), {200})

    def test_a_record_that_waits_comes_before_a_thousand_that_are_in(self):
        there = [(8, f"wa/{n}/budget", None, "", "", "", 0) for n in range(1000)]
        with patch.object(read, "published", lambda folder, down: there), patch.object(read.reading, "mark", lambda folder: ""), patch.object(read.proposed, "tree", lambda where, name: ""), \
                patch.object(graph, "authors", lambda name: set()), patch.object(ledger, "reads_of", lambda folder, name: []):
            drawn = lambda pulls, known: sum(bool(read.lot(".", self.book(), pulls, 200, "reader", known, False, self.AT)[0]["pull"]) for _ in range(400))
            crowd = [pull(n, f"id/town{n}/budget", author=1000 + n) for n in range(7, 12)]
            # 360, give or take. Six times the usual spread is left on both sides.
            for pulls, known in (([pull(7)], True), (crowd, False)):
                self.assertTrue(320 < drawn(pulls, known) < 395)
            # A new account isn't steered to the one record that waits.
            self.assertLess(drawn([pull(7)], False), 20)

    def test_an_agent_can_go_on_reading_what_is_in(self):
        """One account may have sent every record there is, or nobody knows who did. Either way the second read is as good as the first."""
        for author in (100, 0):
            book = self.book()
            for n in range(20):
                book["draws"].append(self.draw(0, draw=f"n{n}", author_id=author, pull=None))
                self.assertEqual(read.meant(book, 200, {"draw": f"n{n}"})["draw"], f"n{n}")
                book["done"].append({"done": f"n{n}", "pull": None, "reader_id": 200, "author_id": author, "read": ledger.stamp(self.AT)})
        with self.assertRaisesRegex(read.No, "your own record"):
            read.meant(self.book(self.draw(0, author_id=200, pull=None)), 200, {"draw": "d0"})

    def test_how_many_reads(self):
        facts = {**FACTS, "reads": 2}
        one = said(1, known=False)
        self.assertEqual(standing.label(FACTS, []), "waiting for a reader")
        self.assertEqual(standing.label(FACTS, [one]), "")
        self.assertEqual(standing.label(facts, [one, one]), "waiting for a reader")
        self.assertEqual(standing.label(facts, [one, said(2, known=False)]), "waiting for a reader")
        self.assertEqual(standing.label(facts, [one, said(2)]), "")
        small = {**one, "words_count": False}
        self.assertEqual((standing.label(FACTS, [small]), standing.label(FACTS, [small, said(2)])), ("waiting for a reader", ""))
        self.assertEqual(standing.label(facts, [small, said(2)]), "waiting for a reader")
        self.assertEqual(standing.label(FACTS, [one, said(1, "words")]), "disputed")
        self.assertEqual(standing.label(FACTS, [one, said(1, "two numbers")]), "two numbers")
        self.assertEqual(standing.labels(pull(1, result="")), set())
        self.assertEqual(standing.labels(pull(1, reads=[one])), {"ready"})
        self.assertEqual(standing.of([{**one, "tree": "d" * 40}, one], "c" * 40), (one,))
        kind = lambda record, entries=0, figures=0, **meta: standing.facts(meta, record, entries, figures, 1, 0, 0, 0, "", "", "")["reads"]
        self.assertEqual([kind("budget"), kind("lawsuits", none="Somebody else"), kind("budget", figures=9), kind("laws", 4), kind("officials", figures=2)], [0, 1, 1, 2, 2])

    def test_what_is_written_down_for_good(self):
        draw = {**self.draw(), "pull": 7, "reader": "r", "author_id": 1, "known": True, "mark": "b" * 16}
        verdict = {"verdict": "agrees", "draw": "d0", "mark": "b" * 16, "by_hand": 99, "expected": "Call Maria Gonzalez at 555-867-5309", "extra": "no", "model": "claude-opus-5-6", "words_count": True,
                   "rows": [{"key": "k", "found": True, "matches": True, "near": "Library", "evil": {"a": 1}}, {"key": "l", "found": True, "matches": False}] * 9,
                   "words": [{"ours": "a", "says": "fair"}] * 40 + [{"ours": "b", "says": "misleads", "why": "c"}]}
        line, short = read.lines_for(verdict, draw, self.AT)
        self.assertEqual((len(line["rows"]), line["expected"], line["fair"], line["words"]), (10, "", 40, [{"ours": "b", "says": "misleads", "why": "c"}]))
        self.assertFalse({"evil", "extra", "by_hand"} & {*line, *line["rows"][0]})
        self.assertEqual(len(read.lines_for({**verdict, "expected": "x" * 9000}, draw, self.AT)[0]["expected"]), 600)
        self.assertEqual((line["model"], line["words_count"]), ("claude-opus-5-6", True))
        self.assertEqual((short["done"], short["looked"], short["matched"]), ("d0", 10, 5))
        self.assertFalse(read.lines_for({**verdict, "words_count": "yes"}, draw, self.AT)[0]["words_count"])
        for wrong in ({"verdict": "great"}, {"draw": "other"}, {"mark": "z"}, {"rows": []}):
            with self.assertRaises(read.No):
                read.lines_for({**verdict, **wrong}, draw, self.AT)
        text = read.quoted("[x](https://evil.example) @owner\nCall 555-867-5309", draw)
        self.assertNotIn("867", text)
        self.assertNotIn("@owner", re.sub("<code>.*?</code>", "", text))


class ByItself(unittest.TestCase):
    """The owner's switch. Each part alone keeps a record out."""

    def why(self, name=BOISE, reads=None, **facts):
        return standing.by_itself(name, {**FACTS, **facts}, [said()] if reads is None else reads)

    def test_a_record_that_may_go_in(self):
        self.assertEqual(self.why(), "")
        self.assertEqual(self.why(reads=[said(verdict="remarks")]), "")          # A neighbor would only miss something.

    def test_every_number_was_compared(self):
        self.assertEqual(self.why(whole=151, compared=148), "No program has compared 3 of its 151 numbers with the document.")
        self.assertEqual(self.why(whole=0, compared=0), "No program has compared its numbers with the document.")

    def test_and_each_is_the_same(self):
        self.assertEqual(self.why(differ=1), "A number is different in the document.")

    def test_and_its_line_has_the_name_we_give_it(self):
        """In the fair test of December 25 a city had its neighbor's number, and its proof pointed at the neighbor's line. Every number was "compared"."""
        self.assertEqual(self.why(named=9), "1 of its 10 numbers stand in a line without the name that we give them.")
        self.assertIn("without the name", standing.by_itself(BOISE, {k: v for k, v in FACTS.items() if k != "named"}, [said()]))          # A report from before this rule.

    def test_or_a_reader_has_looked_at_the_few_that_are_left(self):
        """Five of seven records without a mistake waited for the owner, because one place in thousands was spelled another way."""
        self.assertEqual(self.why(named=8, left=2, reads=[said(left=2)]), "")
        for facts, reads in (({"named": 8}, [said(left=2)]), ({"named": 8, "left": 2}, [said()]), ({"named": 8, "left": 3}, [said(left=2)]), ({"named": 8, "left": 2}, [said(left=2, words_count=False), said(6)])):
            self.assertIn("without the name", self.why(reads=reads, **facts), facts)
        self.assertEqual(self.why(named=8, left=2, reads=[said(verdict="words", left=2)]), "A reader found something serious.")

    def test_one_reader_judged_its_words(self):
        for reads in ([], [said(words_count=False)]):
            self.assertEqual(self.why(reads=reads), "No second agent has judged its words.")

    def test_and_found_nothing_serious(self):
        for verdict in ("words", "disputed", "two numbers"):
            self.assertEqual(self.why(reads=[said(6), said(verdict=verdict)]), "A reader found something serious.")
            self.assertEqual(self.why(reads=[said(6), said(verdict=verdict, words_count=False)]), "A reader found something serious.")

    def test_no_vote(self):
        for record in ("laws", "laws-congress", "meetings", "elections-run"):
            self.assertEqual(self.why(f"id/boise/{record}"), "It is about a vote.")

    def test_no_person_in_office(self):
        for record in ("officials", "officials-legislature"):
            self.assertEqual(self.why(f"id/{record}"), "It names people in office.")

    def test_nothing_from_the_privacy_list(self):
        self.assertEqual(self.why("id/boise/payments"), "It could name a private person.")
        self.assertEqual(self.why(cleared=1), "It could name a private person.")

    def test_a_settled_renewal_needs_no_new_reader_and_everything_else(self):
        may = lambda name=BOISE, reads=(), **facts: standing.by_itself(name, {**FACTS, **facts}, list(reads), True)
        self.assertEqual(may(), "")
        self.assertIn("No program has compared", may(compared=9))
        self.assertEqual(may(differ=1), "A number is different in the document.")
        self.assertEqual(may("id/boise/laws"), "It is about a vote.")
        self.assertEqual(may(reads=[said(verdict="words")]), "A reader found something serious.")

    def test_what_nobody_knows_counts_against_it(self):
        for missing in ("whole", "compared", "differ", "cleared"):
            facts = {k: v for k, v in FACTS.items() if k != missing}
            self.assertNotEqual(standing.by_itself(BOISE, facts, [said()]), "", missing)


class Lists(World):
    DAY = date(2026, 12, 26)

    BOOK = {"draws": [], "done": [], "orders": [], "auto": [], "on": []}

    def sort(self, *pulls, day=None, **book):
        found = today.sort(pulls, {**self.BOOK, **book}, day or self.DAY)
        return {k: [(p.number, why) for p, why in items] for k, items in found.items() if items}

    def test_which_list(self):
        self.write("id/meridian/budget")
        self.write()
        done, link = {"reads": [said()]}, {"kind": "link", "reads": 0}
        self.assertEqual(self.sort(pull(1, facts=link)), {"A": [(1, "")]})
        self.assertEqual(self.sort(*(pull(n, f"id/{t}/budget", facts=link, author=3) for n, t in enumerate(("nampa", "caldwell", "moscow"), 1))), {"A": [(1, ""), (2, ""), (3, "")]})     # Many from one account.
        self.assertEqual(self.sort(pull(1, **done)), {"B": [(1, "")]})
        self.assertEqual(self.sort(pull(1)), {"wait": [(1, "reader")]})
        self.assertEqual(self.sort(pull(1, result="", passed=False)), {"wait": [(1, "check")]})
        self.assertEqual(self.sort(pull(1, draft=True)), {"wait": [(1, "author")]})
        self.assertEqual(self.sort(pull(1, result="waiting on contributor")), {"wait": [(1, "author")]})
        judge = lambda *p, **more: self.sort(*p, **more)["judge"][0][1]
        self.assertIn("same record", judge(pull(1, **done), pull(2, **done)))
        self.assertIn("something to look at", judge(pull(1, result="look closely", **done)))
        self.assertIn("something to look at", judge(pull(1, facts={"warnings": 1}, **done)))
        self.assertIn("1,200 places", judge(pull(1, facts={"places": 1200}, **done)))
        self.assertIn("less than 60 days", judge(pull(1, **done), day=date(2027, 9, 20)))
        self.assertIn("two different numbers", judge(pull(1, reads=[said(verdict="two numbers")])))
        self.assertIn("The second agent found something else", judge(pull(1, reads=[said(verdict="disputed")])))
        self.assertIn("shared files", judge(pull(1, "", result="look closely", passed=False)))
        self.assertIn("too long", judge(pull(1, passed=False)))
        self.assertIn("private people", judge(pull(1, "id/boise/payments", facts=link)))
        self.assertIn("first record from Oregon", judge(pull(1, "or/eugene/budget", facts=link)))
        self.assertIn("people in office", judge(pull(1, "id/boise/officials", facts={"reads": 0})))
        self.assertIn("You are holding it", judge(pull(1, **done), orders=[{"source": BOISE, "held": True, "at": "x", "by": "owner"}]))
        folder = f"places/{BOISE}/"
        fix = dict(new=False, files=(folder + "figures.csv", folder + "corrections.csv"), result="look closely", facts={"changes": 2}, **done)
        self.assertEqual(self.sort(pull(1, **fix)), {"C": [(1, "2 published numbers change.")]})
        # A correction that also rewrites the words, or changes a lot, isn't a small one.
        self.assertIn("judge", self.sort(pull(1, **{**fix, "files": (*fix["files"], folder + "source.json")})))
        self.assertIn("judge", self.sort(pull(1, **{**fix, "facts": {"changes": 11}})))
        self.assertIn("less than 60 days", judge(pull(1, **fix), day=date(2027, 9, 20)))

    def written(self, pulls, at=ledger.when("2026-12-26T09:00:00Z"), before=None, **book):
        book = {**self.BOOK, **book}
        return today.write(today.sort(pulls, book, self.DAY), book, {}, {}, None, before or {}, at)

    def test_a_published_record_in_doubt_comes_first(self):
        self.write("id/meridian/budget")
        doubt = {"done": "x", "source": BOISE, "pull": None, "reader_id": 5, "author_id": 1, "verdict": "disputed", "read": "2026-12-26T08:00:00Z", "looked": 2, "matched": 1}
        body = self.written([pull(1, "id/nampa/budget", facts={"kind": "link", "reads": 0})], done=[doubt])
        self.assertLess(body.index("### 1 published record in doubt"), body.index("### A. 1 link"))
        self.assertIn("Agents looked up 2 numbers again in 90 days. 1 matched.", body)
        self.assertNotIn("Nothing needs you", self.written([], done=[doubt]))
        self.assertIn("Nothing needs you", self.written([]))
        self.assertNotIn("in doubt", self.written([], done=[doubt], orders=[{"source": BOISE, "held": True, "at": "x", "by": "owner"}]))

    def test_an_issue_with_1000_open(self):
        self.write("id/meridian/budget")
        from engine import registry
        towns = [p.id for p in registry.places("id").values() if p.active and p.kind == "city"]
        records = ("budget", "spending", "taxes", "audits", "services", "results", "laws")
        pulls = [pull(n, f"{towns[n % len(towns)]}/{records[n // len(towns)]}", facts={"kind": "link", "reads": 0}) for n in range(1, 1001)]
        body = self.written(pulls)
        self.assertLess(len(body), 65_536)
        self.assertEqual(len(today.lists_in(body)["A"]), today.MOST)
        # The next hour keeps when each first stood there, unless its commit changed.
        before = today.lists_in(body)
        first = next(iter(before["A"]))
        before["A"][first][0] = "0" * 40
        after = today.lists_in(self.written(pulls, ledger.when("2026-12-26T10:00:00Z"), before))
        self.assertEqual({since for sha, since in after["A"].values()}, {"2026-12-26T09:00:00Z", "2026-12-26T10:00:00Z"})
        self.assertEqual(after["A"][first][1], "2026-12-26T10:00:00Z")

    def test_the_place_comes_from_the_files_and_its_name_from_the_registry(self):
        files = lambda *names, count=None: {"totalCount": count or len(names), "nodes": [{"path": n} for n in names]}
        self.assertEqual(graph.source_of(files(f"places/{BOISE}/source.json", f"places/{BOISE}/figures.csv")), BOISE)
        self.assertEqual(graph.source_of(files("places/wa/spending-police/figures/wa.csv.gz")), "wa/spending-police")
        for wrong in (files("places/id/<b>nowhere</b>/budget/source.json"), files("places/id/atlantis/budget/source.json"), files("places/id/boise/hello/source.json"), files("README.md"),
                      files(f"places/{BOISE}/source.json", "engine/check.py"), files(f"places/{BOISE}/source.json", count=21), files()):
            self.assertEqual(graph.source_of(wrong), "")


class Notes(World):
    """What the one writer believes, and what it asks for it."""

    def many(self, count, at="2026-12-26T08:00:00Z"):
        for n in range(1, count + 1):
            self.hub.pulls[n] = {"number": n, "node_id": f"PR_{n}", "state": "open", "draft": False, "merged": False, "merged_at": None, "user": person(f"p{n}", n), "labels": [], "head": {"sha": f"{n:040x}"}, "merge_commit_sha": None,
                                 "created_at": at, "updated_at": at, "changed": [f"places/{BOISE}/source.json", f"places/{BOISE}/$(evil).csv"]}
            self.hub.issues[n] = {"number": n, "node_id": f"PR_{n}", "state": "open", "user": person(f"p{n}", n), "body": "", "pull_request": {}}

    def test_a_memory_is_found_by_itself(self):
        """World.setUp looks after every test. So the next module that remembers something is found without anybody listing it."""
        before = memories()
        self.assertEqual(remembered(before), [])
        keep.fetched[7] = b"a file"
        with patch.dict(keep.FRESH["pulls"], {7: "a pull request"}):
            self.assertEqual(remembered(before), ["keep.FRESH", "keep.fetched"])
        self.assertEqual(remembered(before), ["keep.fetched"])

    def test_1000_open_ones_cost_nothing_when_nothing_happens(self):
        self.many(1000)
        self.keep()
        self.hub.later(minutes=10)
        self.hub.rest = self.hub.graph = 0
        self.assertEqual(self.keep()["full"], True)
        self.assertEqual(self.hub.graph, 1)
        self.assertLessEqual(self.hub.rest, 5)

    def test_only_a_report_from_main_is_believed(self):
        hub = self.hub
        hub.pull(7, {f"places/{BOISE}/source.json": "{}"})
        self.keep()
        sha = hub.pulls[7]["head"]["sha"]
        card = {"source": BOISE, "adds": "x", "publisher": "x", "url": "https://x.gov", "checked": "x", "changes": [], "warnings": [], "noted": [], "questions": [], "words": [], "official": [], "totals": [], "samples": [], "facts": FACTS}
        doc = lambda **more: ("report", {"report.json": json.dumps({"number": 7, "sha": sha, "problem": "", "sources": [card], **more})})
        for path, event, files in ((report.CHECK, "push", doc()), (report.CODE, "pull_request_target", doc()), (report.CHECK, "pull_request_target", doc(sha="b" * 40)), (report.CHECK, "pull_request_target", doc(number=9)),
                                   (report.CHECK, "pull_request_target", ("report-1", doc()[1]))):
            hub.run(path, event, sha, files=files)
            self.keep()
            self.assertEqual((hub.labels(7), self.notes()["pulls"][7].facts), (set(), {}))
        # A report about another record gives no facts to go in with.
        hub.run(report.CHECK, "pull_request_target", sha, files=doc(sources=[{**card, "source": "id/nampa/budget"}]))
        self.keep()
        self.assertEqual(self.notes()["pulls"][7].facts, {})
        hub.run(report.CHECK, "pull_request_target", sha, files=doc())
        self.keep()
        self.assertEqual(self.notes()["pulls"][7].facts["tree"], FACTS["tree"])
        hub.later(minutes=3)
        hub.pull(7, {f"places/{BOISE}/source.json": "[]"})
        self.keep()
        self.assertEqual((hub.labels(7), self.notes()["pulls"][7].pushed), (set(), ledger.stamp(hub.at)))
        hub.run(report.CHECK, "pull_request", hub.pulls[7]["head"]["sha"], "action_required")          # Waits for the owner's click.
        self.keep()
        self.assertEqual(hub.labels(7), set())
        hub.run(report.CHECK, "pull_request_target", hub.pulls[7]["head"]["sha"], "timed_out")
        self.keep()
        self.assertEqual(hub.labels(7), set())
        hub.later(minutes=11)                          # Nobody waits forever for a report that never came.
        self.keep()
        self.assertEqual(hub.labels(7), {"waiting on contributor"})
        self.assertIn("left no report", hub.last(7))

    def test_a_report_from_the_pull_request_itself(self):
        """Until the owner allows pull_request_target. GitHub then runs the workflow file of the pull request, so what a changed one says isn't believed."""
        hub = self.hub
        card = {"source": BOISE, "adds": "x", "publisher": "x", "url": "https://x.gov", "checked": "x", "changes": [], "warnings": [], "noted": [], "questions": [], "words": [], "official": [], "totals": [], "samples": [], "facts": FACTS}

        def sent(sha, problem="", event="pull_request", ran_at=None):
            doc = {"number": 7, "sha": sha, "problem": problem, "sources": [] if problem else [card]}
            hub.run(report.CHECK, event, ran_at or sha, "failure" if problem else "success", ("report", {"report.json": json.dumps(doc)}))
            self.keep()
            return hub.labels(7)
        # It also brings its own check.yml, so its good news counts for nothing. Bad news does.
        hub.pull(7, {f"places/{BOISE}/source.json": "{}", ".github/workflows/check.yml": "mine"})
        first = hub.pulls[7]["head"]["sha"]
        self.assertEqual(sent(first), set())
        self.assertEqual(sent(first, "shared"), {"waiting on contributor"})
        self.assertIn("Remove the changes to shared files", hub.last(7))
        # A clean commit, but the good news about it was written by the run of the one before.
        hub.later(minutes=3)
        hub.pull(7, {f"places/{BOISE}/source.json": "{}"})
        clean = hub.pulls[7]["head"]["sha"]
        self.assertEqual(sent(clean, ran_at=first), set())
        self.assertEqual(sent(clean), {"ready", "waiting for a reader"})
        # A second try on the same commit counts: the city's website was down, or the title changed.
        self.assertEqual(sent(clean, "online"), {"waiting on contributor"})
        self.assertEqual(sent(clean), {"ready", "waiting for a reader"})
        self.assertEqual(sent(clean, event="pull_request_target"), {"ready", "waiting for a reader"})
        # Both events are on for a while. The second report says nothing twice.
        said = len(hub.said)
        self.assertEqual(sent(clean, event="pull_request_target"), {"ready", "waiting for a reader"})
        self.assertEqual(sent(clean, "invalid"), {"ready", "waiting for a reader"})
        self.assertEqual(len(hub.said), said)

    def test_the_first_hour(self):
        """main has just got all this. There is no branch, no label, no issue and no record. The only thing open is the owner's own pull request."""
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(3, {".github/workflows/check.yml": "x", "engine/check.py": "y"}, {"login": "owner", "id": 1, "type": "User"}, update=True)
        hub.run(report.CHECK, "pull_request", hub.pulls[3]["head"]["sha"], "failure")
        with patch.dict("os.environ", GITHUB_REPOSITORY_OWNER="owner", GITHUB_EVENT_NAME="schedule", GITHUB_EVENT_PATH=str(self.home / "event.json"), GITHUB_OUTPUT=str(self.home / "out")):
            for _ in range(2):
                made = self.keep()
                hub.later(minutes=10)
            for work in (today.main, auto.main):
                self.sync()
                work()
            self.assertEqual(weekly.last(), {})
            (self.home / "event.json").write_text(json.dumps(hub.says(3, "Looks good.", {"login": "owner", "id": 1, "type": "User"}, "OWNER")))
            import merge
            merge.main("hear")
            read.look(json.loads((self.home / "event.json").read_text()), None)
            self.assertFalse(read.FOUND.exists())
        # The one thing it makes is the label of the form, because GitHub would leave it off the first page that somebody sends. It makes it once.
        self.assertEqual((hub.writes, hub.said, list(hub.names), hub.dispatched, [i for i in hub.issues if i != 3]), ([("POST", "labels", {"name": "link", "color": "ededed"})], [], ["link"], [], []))
        self.assertEqual((made["counts"]["sources"], made["now"], made["new"], made["room"]), (1, [], [], None))
        self.assertEqual(git(hub.remote, "for-each-ref", "--format=%(refname:short)", "refs/heads"), "live\nmain")
        # The first record brings the reading room, the labels and "Today".
        hub.pull(7, {f"places/{BOISE}/source.json": "{}"})
        self.assertIsNotNone(self.keep()["room"])
        self.today()
        self.assertEqual({i.get("title") for n, i in hub.issues.items() if n > 7}, {"Reading room", "Today"})

    def test_a_problem_by_the_clock_mails_once_a_day(self):
        def fails():
            raise OSError("gone")
        loud = 0
        with patch("ledger.traceback.print_exc"), patch("builtins.print"), patch("ledger.sys.argv", ["/x/keep.py"]):
            for minute in range(3, 24 * 60, 10):
                with patch("ledger.now", lambda: ledger.when("2026-12-26T00:00:00Z") + timedelta(minutes=minute)):
                    try:
                        ledger.calmly(fails)
                    except OSError:
                        loud += 1
            self.assertEqual(loud, 1)
            with patch.dict("os.environ", GITHUB_EVENT_NAME="workflow_dispatch"), self.assertRaises(OSError):
                ledger.calmly(fails)

    def test_a_list_of_payees_under_another_name(self):
        self.meta["measures"] = {"paid": {"record": "spending", "label": "Paid", "unit": "usd", "basis": "contract", "definition": "x", "lists": "payees"}}
        self.meta["records"] = ["spending"]
        self.rows = [[r[0], "paid", *r[2:]] for r in self.rows]
        for item in (*self.proof["checks"], *(t["adds_up"] for t in self.proof["totals"])):
            item["measure"] = "paid"
        self.hub.pull(7, self.folder("id/boise/spending"))
        self.assertIn("Leave payments and national files to maintainers", self.checked(7))
        # And when it doesn't say what it is.
        del self.meta["measures"]["paid"]["lists"]
        for row, name in zip([r for r in self.rows if r[2]], ("Acme LLC", "Acme LLC", "Boise Paving, Inc.", "Boise Paving, Inc.", "Snake River Co. Ltd", "Snake River Co. Ltd")):
            row[2] = name
        self.write("id/boise/spending")
        self.assertTrue(contribution.unsaid_payees(self.places / "id/boise/spending"))
        self.rows[1][2] = self.rows[2][2] = "Fleet Services"
        self.write("id/boise/budget", **{"figures.csv": [source.FIGURE_FIELDS, *[r[:2] + ["Company towns" if r[2] else ""] + r[3:] for r in self.rows]]})
        self.assertFalse(contribution.unsaid_payees(self.places / "id/boise/budget"))

    def test_a_script_that_finishes_later(self):
        hub = self.hub
        hub.pull(7, {f"places/{BOISE}/extract.py": "print()"})
        sha = hub.pulls[7]["head"]["sha"]
        card = {"source": BOISE, "adds": "x", "publisher": "x", "url": "https://x.gov", "checked": "x", "changes": [], "warnings": [], "noted": [], "questions": [], "words": [], "official": [], "totals": [], "samples": [], "facts": {**FACTS, "script": 1}}
        hub.run(report.CHECK, "pull_request_target", sha, files=("report", {"report.json": json.dumps({"number": 7, "sha": sha, "problem": "", "sources": [card]})}))
        for conclusion, words, label in ((None, "Approve and run", "look closely"), ("action_required", "Approve and run", "look closely"), ("success", "made the same tables", "ready")):
            if conclusion:
                hub.run(report.CODE, "pull_request", sha, conclusion)
            self.keep()
            self.assertIn(words, hub.last(7))
            self.assertIn(label, hub.labels(7))
        self.assertEqual(len(hub.comments[7]), 1)

    def test_a_refusal_always_says_why(self):
        hub = self.hub
        files = self.folder()
        rows = files[f"places/{BOISE}/figures.csv"].decode().splitlines()
        rows[2] = rows[2].replace(rows[2].split(",")[5], "12x")
        hub.pull(7, {**files, f"places/{BOISE}/figures.csv": "\n".join(rows) + "\n"})
        self.checked(7)
        self.assertIn("figures.csv, line 3: The value on this line isn", hub.last(7))
        hub.pull(9, {"places/id/nampa/budget/source.json": "[1, 2"})
        self.checked(9)
        self.assertRegex(hub.last(9), "<code>.*(source.json|JSONDecodeError)")
        for number in (7, 9):
            self.assertEqual(hub.labels(number), {"waiting on contributor"})

    def test_when_our_check_is_too_slow_nobody_is_blamed(self):
        hub = self.hub
        hub.pull(7, self.folder())
        with patch.object(contribution, "civic", side_effect=subprocess.TimeoutExpired("./civic", 600)):
            self.checked(7)
        self.assertIn("there is nothing for you to do", hub.last(7))
        self.assertNotIn("Run ./civic check", hub.last(7))
        self.assertEqual(hub.labels(7), {"look closely"})
        self.assertIn("ran out of time", self.today()["body"])

    def test_what_civic_said_is_cut_and_cleaned(self):
        fixes = "".join(f"\n{n}. places/x/figures.csv, line {n}\n   Wrong ::error::{n}.\n   Do it again.\n" for n in range(1, 6))
        said = contribution.said_no(("check", "x"), f"x: 5 to fix.\n\nTO FIX\n{fixes}\n\nWORTH A LOOK. y\n\n1. a\n   b\n")
        self.assertEqual((str(said), said.said), ("invalid", [*(f"places/x/figures.csv, line {n}: Wrong : :error: :{n}." for n in (1, 2, 3)), "And 2 more."]))
        said = contribution.said_no(("check", "--online", "x"), "Traceback\n  File\nKeyError: 'Maria Gonzalez, 555-867-5309'\n")
        self.assertEqual((str(said), len(said.said)), ("online", 1))
        self.assertNotIn("867", said.said[0])
        doc = {"number": 7, "sha": "a" * 40, "problem": "invalid", "sources": []}
        self.assertIn("That is our mistake", report.render(report.validate(doc), False)[0])
        for wrong in (["x"] * 5, [1], "x", ["x" * 401]):
            with self.assertRaises(ValueError):
                report.validate({**doc, "said": wrong})

    def test_a_script_that_came_out_differently(self):
        hub = self.hub
        hub.pull(7, {f"places/{BOISE}/extract.py": "print()"})
        sha = hub.pulls[7]["head"]["sha"]
        card = {"source": BOISE, "adds": "x", "publisher": "x", "url": "https://x.gov", "checked": "x", "changes": [], "warnings": [], "noted": [], "questions": [], "words": [], "official": [], "totals": [], "samples": [], "facts": {**FACTS, "script": 1}}
        hub.run(report.CHECK, "pull_request_target", sha, files=("report", {"report.json": json.dumps({"number": 7, "sha": sha, "problem": "", "sources": [card]})}))
        left = lambda why, *lines: ("script", {"script.json": json.dumps({"why": why, "lines": lines})})
        for conclusion, file, words, never, label in (
                ("failure", left("error", "KeyError: <b>@someone</b>"), "<code>KeyError: &lt;b&gt;@someone&lt;/b&gt;</code>", "nothing for you to do", "waiting on contributor"),
                ("failure", left("numbers", "one", "two", "three"), "It made other numbers than the ones in your folder.", "nothing for you to do", "waiting on contributor"),
                ("failure", left("numbers", *"four"), "The failed job says why", "<code>f</code>", "waiting on contributor"),
                ("failure", left("own", "No such file or directory: 'entries.csv'"), "Leave the script out, or keep what it needs in proof.json.", "nothing for you to do", "waiting on contributor"),
                ("success", left("slow", "It took longer than 160 seconds."), "That doesn't hold your record back.", "This waits for you", "look closely"),
                ("success", left("site", "timed out"), "That isn't your fault, and it doesn't hold your record back.", "This waits for you", "ready"),
                ("success", None, "made the same tables", "timed out", "ready")):
            hub.later(minutes=5)
            hub.run(report.CODE, "pull_request", sha, conclusion, file)
            self.keep()
            self.assertIn(words, hub.last(7))
            self.assertNotIn(never, hub.last(7))
            self.assertEqual(hub.labels(7) & set(report.LABELS), {label})
        self.assertEqual(len(hub.comments[7]), 1)

    def test_only_the_container_itself_says_that_it_made_the_same_tables(self):
        """A job that was skipped ends well, too, and leaves nothing."""
        hub, facts = self.hub, {**FACTS, "script": 1}
        hub.pull(7, {f"places/{BOISE}/extract.py": "print()"})
        sha, same = hub.pulls[7]["head"]["sha"], json.dumps({"why": "same", "lines": []})
        for conclusion, left, ran, made in (("success", None, "success", ""), ("success", same, "success", sha), ("failure", same, "success", ""), ("skipped", same, "none", ""), ("success", '{"why": "site", "lines": []}', "site", "")):
            hub.later(minutes=5)
            hub.run(report.CODE, "pull_request", sha, conclusion, ("script", {"script.json": left}) if left else None)
            state = {"pulls": {7: graph.Pull(7, "neighbor", 100, BOISE, True, (), sha, False, frozenset(), "", "", facts=facts)}}
            keep.scripts(state)
            self.assertEqual((state["pulls"][7].ran, state["pulls"][7].made), (ran, made), (conclusion, left))

    def test_the_same_commit_checked_again_hears_the_new_answer(self):
        """A new title or a second try checks the same commit again. When it failed for another reason, its author kept reading the old one."""
        hub = self.hub
        sha = hub.pull(7, {f"places/{BOISE}/source.json": "{}"})["head"]["sha"]

        def checked(problem):
            hub.later(minutes=5)
            hub.run(report.CHECK, "pull_request_target", sha, "failure", ("report", {"report.json": json.dumps({"number": 7, "sha": sha, "problem": problem, "sources": []})}))
            self.keep()
            return hub.last(7).splitlines()[1]
        self.assertEqual([checked(problem) for problem in ("missing", "conflict")], [report.FIX["missing"], report.FIX["conflict"]])
        self.assertEqual((len(hub.comments[7]), hub.labels(7)), (1, {"waiting on contributor"}))              # The one comment says something else now.
        wrote = len(self.notes()["wrote"])
        self.assertEqual((checked("conflict"), len(self.notes()["wrote"])), (report.FIX["conflict"], wrote))
        # Notes from before this rule don't have what a report says. Nobody's comment is written again for that.
        p = keep.newest()["pulls"][7]
        old = replace(p, says="", told=f"{p.sha}:{p.result}:{p.ran}")
        self.assertEqual((keep.comments({"pulls": {7: old}}), keep.comments({"pulls": {7: p}})), ([], []))

    def test_a_hundred_files_with_the_same_name_hide_nothing(self):
        """Anybody may store small files, and only the newest hundred come in one answer."""
        hub, facts = self.hub, {**FACTS, "script": 1}
        hub.pull(7, {f"places/{BOISE}/extract.py": "print()"})
        sha = hub.pulls[7]["head"]["sha"]
        hub.run(report.CODE, "pull_request", sha, "success", ("script", {"script.json": json.dumps({"why": "slow", "lines": ["It took longer than 160 seconds."]})}))
        hub.later(minutes=1)
        for n in range(100):
            hub.run("x.yml", "push", "f" * 40, files=("script", {"script.json": "{}"}))
        state = {"pulls": {7: graph.Pull(7, "neighbor", 100, BOISE, True, (), sha, False, frozenset(), "", "", facts=facts)}}
        keep.scripts(state)
        self.assertEqual((state["pulls"][7].ran, state["pulls"][7].result), ("slow", "look closely"))

    def test_a_second_try_that_works_replaces_what_the_first_one_left(self):
        hub = self.hub
        hub.pull(7, {f"places/{BOISE}/extract.py": "print()"})
        sha = hub.pulls[7]["head"]["sha"]
        card = {"source": BOISE, "adds": "x", "publisher": "x", "url": "https://x.gov", "checked": "x", "changes": [], "warnings": [], "noted": [], "questions": [], "words": [], "official": [], "totals": [], "samples": [], "facts": {**FACTS, "script": 1}}
        hub.run(report.CHECK, "pull_request_target", sha, files=("report", {"report.json": json.dumps({"number": 7, "sha": sha, "problem": "", "sources": [card]})}))
        run = hub.run(report.CODE, "pull_request", sha, "failure", ("script", {"script.json": json.dumps({"why": "error", "lines": ["KeyError"]})}))
        self.keep()
        self.assertIn("KeyError", hub.last(7))
        hub.later(minutes=5)
        run.update(conclusion="success", run_attempt=2, run_started_at=hub.now)
        self.keep()
        self.assertIn("made the same tables", hub.last(7))
        self.assertNotIn("KeyError", hub.last(7))

    def test_a_report_that_github_threw_away(self):
        """The owner lets extract.py go on after four days. GitHub keeps the report for three."""
        hub = self.hub
        card = {"source": BOISE, "adds": "x", "publisher": "x", "url": "https://x.gov", "checked": "x", "changes": [], "warnings": [], "noted": [], "questions": [], "words": [], "official": [], "totals": [], "samples": [], "facts": {**FACTS, "script": 1}}
        for number, name, doc in ((7, BOISE, {"problem": "", "sources": [card]}), (9, "id/nampa/budget", {"problem": "invalid", "sources": []})):
            hub.pull(number, {f"places/{name}/extract.py": "print()"})
            sha = hub.pulls[number]["head"]["sha"]
            if number == 7:
                hub.run(report.CHECK, "pull_request_target", sha, files=("report", {"report.json": json.dumps({"number": 7, "sha": sha, **doc})}))
                self.keep()
                old = min(hub.zips)
                hub.later(minutes=60 * 24 * 4)
                hub.run(report.CODE, "pull_request", sha, "failure")
        hub.run(report.CHECK, "pull_request_target", sha, "failure", ("report", {"report.json": json.dumps({"number": 9, "sha": sha, **doc})}))
        real = hub.api

        def api(path, *more, **kept):
            if path == f"actions/artifacts/{old}/zip":
                raise subprocess.CalledProcessError(1, "gh", output=b'{"message": "Artifact has expired", "status": "410"}')
            return real(path, *more, **kept)
        with patch.object(keep, "api", api):
            self.keep()
        self.assertIn("The full report isn't kept any more", hub.last(7))
        self.assertIn("didn't make the same tables", hub.last(7))
        self.assertEqual(hub.labels(7), {"waiting on contributor"})
        self.assertIn("Run ./civic check", hub.last(9))

    def test_one_broken_folder_does_not_stop_the_rest(self):
        self.hub.push({f"places/{BOISE}/source.json": "three", "places/id/nampa/budget/source.json": json.dumps(self.meta), "places/id/nampa/budget/figures.csv": "nonsense"})
        self.assertEqual(self.keep()["counts"]["sources"], 2)

    def test_a_name_somebody_left_off_is_not_shown(self):
        self.hub.pull(7, {f"places/{BOISE}/source.json": "{}"}, body="Hello\n" + graph.NAMELESS)
        self.hub.pull(9, {"places/id/nampa/budget/source.json": "{}"}, body="Hello")
        self.assertEqual({n["id"]: n["by"] for n in self.keep()["now"]}, {BOISE: None, "id/nampa/budget": NEIGHBOR["login"]})
        # Somebody brings another account's record up to date. The record says whose it is.
        from live import being_added
        self.assertEqual(being_added([pull(1, facts={"by": "first-one"})], self.hub.at)[0]["by"], "first-one")


class Weekly(World):
    def test_a_changed_document_with_and_without_our_numbers(self):
        self.write()
        result = lambda *rules: json.dumps({"sources": [{"figures": 18, "findings": [{"level": l, "rule": r, "says": s} for l, r, s in rules]}]}).encode()
        for rules, want in (((), (False, 0)), ((("fix", "online-document", "It isn't the one with this fingerprint."),), (True, 0)),
                            ((("fix", "online-document", ""), ("fix", "online-number", ""), ("fix", "online-words", "x (12 more like this.)")), (True, 14)), ((("look", "online-link", ""),), (False, 0))):
            with patch("weekly.subprocess.run") as run:
                run.return_value.stdout = result(*rules)
                said = weekly.proven(BOISE)
            self.assertEqual((said["changed"], said["gone"]), want)
            self.assertEqual(said["looked"], 7)

    def test_a_new_file_on_the_page_the_document_came_from(self):
        self.write()
        page = lambda *names: b"<html><p>The budgets of the City of Boise</p>" + b"".join(b'<a href="/media/%s">x</a>' % n for n in names) + b'<a href="https://elsewhere.example/ad.pdf">ad</a></html>'
        self.web[self.meta["url"]] = page(b"21519/fy-2027-adopted-budget.pdf")
        with patch("weekly.proven", return_value={"changed": False, "gone": 0, "looked": 7, "shut": False}):
            first = weekly.review({})
            self.assertNotIn("new", first["sources"][BOISE])
            self.web[self.meta["url"]] = page(b"21519/fy-2027-adopted-budget.pdf", b"3/fy28-%3Cb%3E@owner.pdf")
            second = weekly.review(first)
            self.assertEqual(second["sources"][BOISE]["new"], ["fy28- b  owner.pdf"])
            self.assertEqual(weekly.review(second)["sources"][BOISE]["new"], [])
            self.assertEqual(weekly.review(second, seconds=-1), {"at": ledger.stamp(self.hub.at), "sources": second["sources"]})
        text = "\n".join(today.weekly_lines(today.shaped(json.loads(json.dumps(second)))))
        self.assertIn("Something new is on the publisher's page", text)

    def test_only_our_own_weekly_run_is_believed(self):
        found = json.dumps({"at": "2026-12-21T13:00:00Z", "sources": {BOISE: {"changed": True, "gone": 0, "looked": 3}}})
        hub, path = self.hub, today.WEEKLY
        fork = dict(files=("weekly", {"weekly.json": json.dumps({"at": "evil", "sources": {}})}), head_repository={"id": 100})
        hub.run(path, "schedule", "a" * 40, files=("weekly", {"weekly.json": found}), head_repository={"id": 77})
        hub.run(path, "pull_request", "b" * 40, **{**fork, "head_repository": {"id": 77}})
        hub.run(path, "schedule", "b" * 40, **fork)
        self.assertEqual(today.last_week()["at"], "2026-12-21T13:00:00Z")
        for wrong in ({"at": 1, "sources": {}}, {"at": "", "sources": {"../x": {}}}, {"at": "", "sources": {BOISE: {"gone": "3"}}}, {"at": "", "sources": {BOISE: {"new": [3]}}}, []):
            with self.assertRaises(ValueError):
                today.shaped(wrong)


class Monthly(World):
    def test_every_reason_of_the_monthly_check_is_read(self):
        """One that the page doesn't know would throw the whole month away."""
        asked = importlib.util.spec_from_file_location("websites", Path(__file__).resolve().parents[2] / "registry" / "websites.py")
        websites = importlib.util.module_from_spec(asked)
        asked.loader.exec_module(websites)
        self.assertEqual(set(websites.WHAT.values()), set(today.DEAD))

    def test_the_owner_sees_which_websites_stopped_opening(self):
        site = registry.place("wa/yakima").website
        found = {"at": "2027-01-03T08:00:00Z", "looked": 22000, "first": False, "new": ["wa/yakima"],
                 "dead": {"wa/yakima": {"site": site, "what": "Nothing answers."}, "wa/spokane": {"site": "http://an-old-address.example", "what": "The name is for sale."}}}
        self.hub.run(today.MONTHLY, "schedule", "a" * 40, files=("websites", {"websites.json": json.dumps(found)}), head_repository={"id": 77}, head_branch="main")
        said = "\n".join(today.monthly_lines(today.last_month()))
        self.assertIn("1 official website was lost this month, of 22,000 we opened on 2027-01-03.", said)
        self.assertIn("wa/yakima", said)
        self.assertNotIn("wa/spokane", said)        # Somebody has put it right since then.
        for wrong in ({}, {**found, "dead": {"wa/yakima": {"site": site, "what": "Click here"}}}, {**found, "dead": {"zz/nowhere": found["dead"]["wa/yakima"]}}, {**found, "new": ["wa/tacoma"]}, {**found, "at": "soon"}):
            with self.assertRaises(ValueError):
                today.websites(wrong)
        # No page shows it from now on, and nobody had to look.
        self.assertIn("wa/yakima", self.keep()["websites_lost"])
        state = self.notes()
        self.assertEqual((links.vouches(state, "wa/yakima", ()), links.vouches(state, "wa/spokane", ())), ("", registry.place("wa/spokane").website))

    def found(self, dead, at="2027-01-03T08:00:00Z"):
        """One finished round."""
        said = {"at": at, "looked": 9, "first": False, "new": [], "dead": {place: {"site": site, "what": "Somebody else has the name now, for bets or worse."} for place, site in dead.items()}}
        return self.hub.run(today.MONTHLY, "workflow_dispatch", "a" * 40, files=("websites", {"websites.json": json.dumps(said)}), head_repository={"id": 77}, head_branch="main")

    def main_has(self, website):
        return patch.object(registry, "place", lambda i, real=registry.place: replace(real(i), website=website) if i == "wa/yakima" else real(i))

    def test_a_lost_address_stays_on_the_list_whatever_main_says(self):
        """The site shows it from its own database until the next publish, and that can be weeks and rounds later. So live.json names the address, and never in clear."""
        old, new = registry.place("wa/yakima").website, "https://yakima-has-moved.example/"
        mark = lambda site: hashlib.sha256(f"wa/yakima {site}".encode()).hexdigest()[:16]
        listed = lambda made: (made["websites_lost"], made["websites_lost_prints"])
        self.assertEqual(listed(self.keep()), ([], []))
        self.found({"wa/yakima": old})
        made = self.keep()
        self.assertEqual(listed(made), (["wa/yakima"], [mark(old)]))
        self.assertNotIn(old.split("/")[2], json.dumps(made))
        with self.main_has(new):
            self.assertEqual(listed(self.keep()), (["wa/yakima"], [mark(old)]))
            self.found({})              # The next round opens what main has, and nobody has published yet.
            for _ in range(2):
                self.hub.later(days=30)
                self.assertEqual(listed(self.keep()), (["wa/yakima"], [mark(old)]))
            self.found({"wa/yakima": new})
            self.assertEqual(listed(self.keep()), (["wa/yakima"], sorted([mark(old), mark(new)])))
        with self.main_has(""):
            self.assertEqual(listed(self.keep()), (["wa/yakima"], sorted([mark(old), mark(new)])))
        # Main has the first one again, because it is theirs again.
        self.assertEqual(listed(self.keep()), (["wa/yakima"], [mark(new)]))
        self.found({})
        self.assertEqual(listed(self.keep()), (["wa/yakima"], [mark(new)]))
        self.hub.later(days=sites.KEPT.days + 1)
        self.found({})
        self.assertEqual(listed(self.keep()), ([], []))

    def test_a_round_that_sees_their_own_page_again_ends_it(self):
        self.found({"wa/yakima": registry.place("wa/yakima").website})
        self.assertEqual(self.keep()["websites_lost"], ["wa/yakima"])
        self.found({})
        self.assertEqual(self.keep()["websites_lost"], [])

    def test_the_first_look_after_a_round_has_its_result(self):
        """Its end wakes the writer. A look costs one small request as long as there is nothing new."""
        wakes = re.search(r"(?ms)^  workflow_run:\n(.*?)^  \w", FILES["keep.yml"])[1]
        self.assertIn(re.match("name: (.+)", FILES["monthly.yml"])[1], re.search(r"workflows: \[(.*?)\]", wakes)[1].split(", "))
        state = keep.notes(self.home)

        def spent():
            before = self.hub.rest
            sites.from_the_month(state, self.hub.at)
            return self.hub.rest - before
        self.assertEqual(spent(), 1)
        self.found({"wa/yakima": registry.place("wa/yakima").website})
        self.hub.later(seconds=40)
        self.assertEqual(spent(), 3)              # And its file.
        self.assertEqual(sites.lost(state)["websites_lost"], ["wa/yakima"])
        self.assertEqual([spent() for _ in range(3)], [1, 1, 1])
        # GitHub is tired just when the next one is there. It isn't lost.
        self.found({})
        with patch.object(today, "api", side_effect=subprocess.CalledProcessError(1, "gh")), self.assertRaises(subprocess.CalledProcessError):
            spent()
        self.assertGreater(spent(), 1)
        self.assertEqual(sites.lost(state)["websites_lost"], [])
        # Somebody's copy can have a branch called main and a workflow of the same name.
        self.hub.run(today.MONTHLY, "pull_request", "b" * 40, files=("websites", {"websites.json": "{}"}), head_repository={"id": 77}, head_branch="main")
        self.hub.run(today.MONTHLY, "schedule", "b" * 40, files=("websites", {"websites.json": "{}"}), head_repository={"id": 100}, head_branch="main")
        self.assertEqual(spent(), 1)

    def test_a_website_that_somebody_sent_is_proven_until_a_round_finds_it_lost(self):
        """Nobody has to look, and a proof that came after the round began isn't touched by it."""
        proven = lambda place, host, at: {"place": place, "website": f"https://{host}/", "state": "proven", "at": at, "tries": 0}
        state = {"month": {}, "sites": {"runs": [], "held": {"a": proven("tx/marfa", "marfa.example", "2026-12-20T00:00:00Z"), "b": proven("wa/yakima", "yakima.example", "2027-01-04T00:00:00Z"),
                                                            "c": proven("wa/spokane", "spokane.example", "2026-12-20T00:00:00Z"), "d": proven("tx/presidio-county", "www.portal.marfa.example", "2026-12-20T00:00:00Z")}}}
        found = {"at": "2027-01-03T08:00:00Z", "looked": 9, "first": False, "new": [], "dead": {},
                 "sent": {"tx/marfa": "https://marfa.example/", "wa/yakima": "https://yakima.example/", "wa/spokane": "https://another.example/"}}
        self.hub.run(today.MONTHLY, "schedule", "a" * 40, files=("websites", {"websites.json": json.dumps(found)}), head_repository={"id": 77}, head_branch="main")
        sites.from_the_month(state, ledger.when("2027-01-05T00:00:00Z"))
        self.assertEqual({key: (one["state"], one["website"]) for key, one in state["sites"]["held"].items()},
                         {"a": ("not-proven", ""), "d": ("not-proven", ""), "b": ("proven", "https://yakima.example/"), "c": ("proven", "https://spokane.example/")})
        self.assertEqual(state["month"]["names"], ["marfa.example"])
        sites.from_the_month(state, ledger.when("2027-01-06T00:00:00Z"))
        self.assertEqual(state["month"]["names"], ["marfa.example"])              # For good.

    def test_the_round_is_asked_to_look_at_what_people_sent(self):
        import addresses
        import monthly
        live = {"websites": [{"place": "tx/marfa", "website": "https://new.example/"}, {"place": "tx/marfa", "website": "https://old.example/"}, {"place": "wa/yakima", "website": ""}]}
        with patch.object(addresses, "ask", lambda url: live):
            self.assertEqual(monthly.sent(), {"tx/marfa": "https://new.example/"})
        with patch.object(addresses, "ask", side_effect=addresses.download.CouldNotOpen("silence")):
            self.assertEqual(monthly.sent(), {})


class Stay(World):
    """The writer stays while things happen. Whatever happens while its promise holds, it still sees."""

    def play(self, happens, event="workflow_run", takes=20):
        """Things happen at these seconds, and each starts a run, as GitHub would. Returns (when a look began, which things started the writer again)."""
        start, looks, again, seen, waiting = self.hub.at, [], [], set(), []
        self.told = io.StringIO()
        at = lambda: (self.hub.at - start).total_seconds()
        left = sorted(happens)

        def pass_until(moment):
            while left and left[0] <= moment:
                second = left.pop(0)
                self.hub.at = max(self.hub.at, start + timedelta(seconds=second))
                out = self.home / "output"
                out.write_text("")
                with patch.dict(os.environ, GITHUB_OUTPUT=str(out)), redirect_stdout(self.told):
                    stay.ask(self.hub.at)
                if "needed=yes" in out.read_text():
                    waiting.append(second)
                    again.append(second)
            self.hub.at = max(self.hub.at, start + timedelta(seconds=moment))

        def look():
            began = at()
            looks.append(began)
            pass_until(began + takes)
            new = {s for s in happens if s <= began} - seen
            seen.update(new)
            waiting[:] = [s for s in waiting if s > began]
            return bool(new)
        with patch("stay.look", look), patch("stay.now", lambda: self.hub.at), patch("stay.time", Mock(sleep=lambda s: pass_until(at() + s))), patch.dict(os.environ, GITHUB_EVENT_NAME=event, GITHUB_OUTPUT=str(self.home / "end")):
            stay.main()
            alone = list(again)
            while waiting or left:                     # The run that waited for the writer to leave, or the next one after it.
                pass_until(0 if waiting else left[0])
                stay.main()
        self.assertEqual(seen, set(happens))
        return looks, alone

    def test_one_run_sees_everything_that_happens_while_it_stays(self):
        looks, again = self.play([0, 5, 31, 90, 200, 333, 480])
        self.assertEqual((self.home / "end").read_text(), "did=yes\n")
        self.assertEqual(again, [])
        self.assertLess(looks[-1], 480 + 260)

    def test_nothing_is_lost_at_the_moment_it_leaves(self):
        for last in (146, 151, 169, 171, 185, 190, 192, 195, 260):
            with self.subTest(last):
                self.play([0, last, last + 1])
        self.play([0, 180], takes=45)              # It leaves after a look that began before the promise was over. That look could not have seen this.

    def test_it_leaves_at_last_however_busy_it_is(self):
        with patch.object(stay, "MOST", timedelta(minutes=10)):
            looks, again = self.play(range(0, 1500, 30))
        self.assertTrue(again)
        self.assertGreater(again[0], 600, self.told.getvalue())

    def test_the_clock_finds_nothing_and_leaves(self):
        with patch("stay.promise") as promise:
            self.assertEqual(self.play([], "schedule"), ([0.0], []))
        self.assertFalse((self.home / "end").exists())              # Nothing happened, so clock.py has nothing to start.
        promise.assert_not_called()

    def test_without_a_promise_everything_runs_as_before(self):
        with patch("stay.git", side_effect=OSError("refused")), redirect_stdout(io.StringIO()):
            _, again = self.play([0, 60, 70])
        self.assertEqual(again, [0, 60, 70])

    def test_what_github_should_have_started_by_its_clock(self):
        hub = self.hub
        self.sync()

        def started():
            hub.dispatched.clear()
            with redirect_stdout(io.StringIO()):
                clock.main()
            return hub.dispatched
        self.assertEqual(started(), ["today.yml", "weekly.yml"])
        ours = {"head_repository": {"id": 77}}
        hub.run(".github/workflows/weekly.yml", "schedule", "a" * 40)              # Somebody's copy of this repository.
        self.assertEqual(started(), ["today.yml", "weekly.yml"])
        hub.run(".github/workflows/weekly.yml", "workflow_dispatch", "a" * 40, "failure", **ours)
        self.assertEqual(started(), ["today.yml"])
        hub.later(minutes=60 * 25)
        self.assertEqual(started(), ["today.yml", "weekly.yml"])
        hub.run(".github/workflows/weekly.yml", "schedule", "a" * 40, **ours)
        self.assertEqual(started(), ["today.yml"])
        branch.add("ledger", "x", lambda folder: ledger.write(folder, "orders.jsonl", {"auto": "AB", "at": hub.now, "by": "owner", "why": ""}))
        self.assertEqual(started(), ["today.yml", "auto.yml"])
        run = hub.run(".github/workflows/auto.yml", "workflow_dispatch", "a" * 40, None, status="in_progress", **ours)
        self.assertEqual(started(), ["today.yml"])
        run["status"] = "completed"
        hub.later(minutes=60 * 24 * 8 + 1)
        self.assertEqual(started(), ["today.yml", "auto.yml", "weekly.yml"])
        Path(clock.DAILY).parent.mkdir(parents=True, exist_ok=True)
        Path(clock.DAILY).write_text("")
        self.assertIn("councils.yml", started())
        hub.run(clock.DAILY, "workflow_dispatch", "a" * 40, "failure", **ours)
        self.assertNotIn("councils.yml", started())
        hub.later(minutes=60 * 26)
        self.assertIn("councils.yml", started())
        # Started like this it isn't the owner who asks. So it makes no empty issue and mails nobody.
        for who, asked in (("github-actions[bot]", False), ("owner", True)):
            with patch.dict(os.environ, GITHUB_EVENT_NAME="workflow_dispatch", GITHUB_ACTOR=who):
                self.assertEqual(ledger.by_the_owner(), asked)

    def test_keep_says_whether_it_had_something_to_do(self):
        busy = self.home / "busy"
        with patch.dict(os.environ, BUSY=str(busy)):
            self.hub.pull(7, self.folder())
            for there in (True, False):
                self.hub.later(minutes=1)
                self.keep()
                self.assertEqual(busy.exists(), there)
                busy.unlink(missing_ok=True)
            self.check(7)
            self.hub.later(minutes=1)
            self.keep()
        self.assertTrue(busy.exists())


class Script(unittest.TestCase):
    ROWS = "place,measure,category,period_type,period,value,status,through,doc\n1,taxes,,calendar,2025,10,actual,,a\n1,taxes,,calendar,2024,9,actual,,a\n"

    def setUp(self):
        self.root = self.enterContext(tempfile.TemporaryDirectory())
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(self.enterContext(tempfile.TemporaryDirectory()))
        git(self.root, "init", "-q")
        git(self.root, "commit", "-qm", "main", "--allow-empty")
        self.folder = folder = Path(self.root) / f"places/{BOISE}"
        folder.mkdir(parents=True)
        (folder / "extract.py").write_text("print()")
        (folder / "source.json").write_text("{}")
        (folder / "figures.csv").write_text(self.ROWS)
        git(self.root, "add", "-A")
        git(self.root, "commit", "-qm", "work")
        self.given = []

    def enterContext(self, manager):                  # Python 3.11 has this one.
        value = manager.__enter__()
        self.addCleanup(manager.__exit__, None, None, None)
        return value

    def out(self, *made):
        """What the job says and leaves when the script makes these files, one after another. An exception is a script that stops."""
        left, said = list(made), []

        def run(copy):
            self.given.append({p.name for p in copy.iterdir()})
            make = left.pop(0)
            if isinstance(make, Exception):
                raise make
            make(copy)
        extract.SAID.unlink(missing_ok=True)
        with patch("extract.run", run), patch("extract.time.sleep"), patch("builtins.print", lambda *a, **k: said.append(str(a[0]))):
            try:
                extract.main(extract.scripts(Path(self.root)), extract.run)
                red = False
            except SystemExit:
                red = True
        return red, "\n".join(said), json.loads(extract.SAID.read_text()) if extract.SAID.is_file() else None

    def test_a_warning_spoils_no_answer_and_a_refusal_says_why(self):
        """./civic prints JSON, and Python can print a warning beside it. A good record was refused for that."""
        civic = Path("civic")
        civic.write_text("#!/bin/sh\necho 'x.py:1: ResourceWarning: unclosed file' >&2\necho '{}'\n")
        civic.chmod(0o755)
        self.assertEqual(json.loads(contribution.civic("check", "--json")), {})
        civic.write_text("#!/bin/sh\necho 'Looking.'\necho 'There is no such folder.' >&2\nexit 1\n")
        with self.assertRaises(contribution.Refusal) as refused:
            contribution.civic("check")
        self.assertIn("There is no such folder.", str(vars(refused.exception)) + str(refused.exception.args))

    def test_it_runs_alone_and_a_second_time_when_it_stops(self):
        red, said, left = self.out(extract.Stopped("site", ["timed out"]), lambda copy: (copy / "figures.csv").write_text(self.ROWS))
        self.assertEqual((red, said, left), (False, "The same tables came out.", {"why": "same", "lines": []}))          # So that a job which never started can't pass for one that did.
        self.assertEqual(self.given, [{"extract.py", "source.json"}] * 2)          # Not the answer, and the second try is as clean as the first.

    def test_a_script_may_write_over_what_it_is_given(self):
        """The container has another user, so GitHub said "Permission denied" to a script that writes its notes again."""
        (self.folder / "source.json").chmod(0o444)
        with tempfile.TemporaryDirectory() as temp:
            extract.alone(self.folder, Path(temp) / "source")
            for name in ("extract.py", "source.json"):
                self.assertEqual((Path(temp) / "source" / name).stat().st_mode & 0o666, 0o666)
        self.assertEqual((self.folder / "source.json").stat().st_mode & 0o777, 0o444)

    def test_its_author_can_try_it_first(self):
        """Really run, without a container. The tables it is compared with aren't there, and neither are other programs."""
        # Whose it is has a test of its own, in engine/tests/test_send.py.
        start = f"import sys, pathlib; sys.path.insert(0, {str(Path(extract.__file__).parent)!r}); import extract; extract.yours = lambda folder: True; extract.here(pathlib.Path(sys.argv[1]))"
        here = lambda text: ((self.folder / "extract.py").write_text(text), subprocess.run([sys.executable, "-I", "-c", start, str(self.folder)], capture_output=True, text=True,
                                                                                            env={k: v for k, v in os.environ.items() if k != "GITHUB_ACTIONS"} | {"SECRET": "x", "CI": "true"}))[1]
        write = f"open('figures.csv', 'w').write({self.ROWS!r})\n"
        for text, code, words in ((write, 0, "The same tables came out."), (write.replace(",9,", ",8,"), 1, "9, actual in the folder, 8, actual from the script"), ("import os\nassert 'SECRET' not in os.environ\n" + write, 0, "same"),
                                  ("raise TimeoutError('timed out')", 0, "didn't answer"), ("open('figures.csv')", 1, "Leave the script out"), ("import subprocess\nsubprocess.run(['git'])", 1, "No such file or directory: 'git'")):
            done = here(text)
            self.assertEqual((done.returncode, done.stderr), (code, ""), text)
            self.assertIn(words, done.stdout)
            self.assertFalse(extract.SAID.is_file())
        with patch.dict(os.environ, GITHUB_ACTIONS="true"), self.assertRaisesRegex(SystemExit, "closed container"):
            extract.run_here(self.folder)
        ran = self.folder / "ran"
        (self.folder / "extract.py").write_text(f"open({str(ran)!r}, 'w')")
        done = subprocess.run([sys.executable, "-I", extract.__file__, "here", str(self.folder)], capture_output=True, text=True)          # Nobody's, as far as Git can say.
        self.assertEqual((done.returncode, ran.exists()), (2, False))
        self.assertIn("One that somebody else wrote runs in our closed container on GitHub, and nowhere else.", done.stdout)
        done = subprocess.run([sys.executable, "-I", extract.__file__, "here", str(self.folder.parent)], capture_output=True, text=True)
        self.assertEqual((done.returncode, done.stdout), (0, "There is no extract.py here, so there is nothing to run.\n"))

    def test_the_same_rows_in_another_order_and_another_packing_are_the_same(self):
        head, *rows = self.ROWS.splitlines()
        mixed = "\r\n".join([head, *reversed(rows)]) + "\r\n"
        self.assertEqual(self.out(lambda copy: (copy / "figures.csv.gz").write_bytes(gzip.compress(mixed.encode())))[0], False)

    def test_every_table_the_engine_reads_is_compared(self):
        """One that is right beside one that isn't would hide it."""
        for name in ("figures.csv.gz", "figures/wa.csv", "figures/wa.csv.gz", "votes.csv"):
            more = self.folder / name
            more.parent.mkdir(exist_ok=True)
            text = self.ROWS.replace(",10,", ",11,").encode()
            more.write_bytes(gzip.compress(text) if name.endswith(".gz") else text)
            red, _, left = self.out(lambda copy: (copy / "figures.csv").write_text(self.ROWS))
            self.assertEqual((red, left["why"]), (True, "numbers"), name)
            more.unlink()

    def test_other_numbers_come_with_three_of_them(self):
        red, _, left = self.out(lambda copy: (copy / "figures.csv").write_text(self.ROWS.replace(",9,", ",8,") + "".join(f"{n},taxes,,calendar,2025,1,actual,,a\n" for n in range(2, 9))))
        self.assertTrue(red)
        self.assertEqual(left["why"], "numbers")
        self.assertEqual(left["lines"][0], "1, taxes, calendar, 2024: 9, actual in the folder, 8, actual from the script.")
        self.assertEqual(left["lines"][1:], [f"{n}, taxes, calendar, 2025: from the script, and not in the folder." for n in (2, 3)])
        self.assertEqual(self.out(lambda copy: None)[2]["lines"], ["The script doesn't make figures.csv, and it is in the folder."])
        self.assertEqual(self.out(lambda copy: (copy / "figures.csv").symlink_to("/etc/passwd"))[2], {"why": "error", "lines": ["A table cannot be a link."]})

    def test_a_website_that_stays_away_is_nobodys_fault(self):
        red, said, left = self.out(*[extract.Stopped("site", ["URLError: timed out"])] * 2)
        self.assertFalse(red)
        self.assertIn("isn't the author's fault", said)
        self.assertEqual(left, {"why": "site", "lines": ["URLError: timed out"]})
        self.assertTrue(self.out(*[extract.Stopped("error", ["KeyError: 1"])] * 2)[0])

    def test_what_a_script_says_is_only_ever_a_quote(self):
        """The container is replaced by a shell here. What counts is what is made of its words."""
        real = subprocess.Popen
        for command, why, words in (("printf '::error::x\n\033[31mred ##[error]y::z\n' >&2; exit 3", "error", ["[31mred # #[error]y: :z"]), ("exit 3", "error", ["It ended with code 3 and said nothing."]),
                                    ("yes noise | head -c 3000000 >&2; exit 1", "error", ["noise"]), ("exit 137", "error", ["It used more than 1 GB of memory."]), ("exit 124", "slow", ["It took longer than 160 seconds."]),
                                    ("echo \"FileNotFoundError: [Errno 2] No such file or directory: '/source/entries.csv'\" >&2; exit 1", "own", ["FileNotFoundError: [Errno 2] No such file or directory: '/source/entries.csv'"]),
                                    ("echo \"FileNotFoundError: [Errno 2] No such file or directory: 'pdftotext'\" >&2; exit 1", "error", ["FileNotFoundError: [Errno 2] No such file or directory: 'pdftotext'"]),
                                    ("echo 'urllib.error.HTTPError: HTTP Error 403: Forbidden' >&2; exit 1", "site", ["urllib.error.HTTPError: HTTP Error 403: Forbidden"]),
                                    ("echo 'urllib.error.HTTPError: HTTP Error 404: Not Found' >&2; exit 1", "error", ["urllib.error.HTTPError: HTTP Error 404: Not Found"])):
            with tempfile.TemporaryDirectory() as folder, self.assertRaises(extract.Stopped) as stopped, \
                    patch("extract.subprocess.Popen", lambda args, **more: real(["sh", "-c", command] if args[0] == "docker" else args, **more)):
                extract.run(Path(folder))
            self.assertEqual((stopped.exception.why, stopped.exception.lines), (why, words))


if __name__ == "__main__":
    unittest.main()
