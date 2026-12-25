"""The rules that keep strangers, mistakes and bills out: what the workflow files may do, who reads what, what goes on which list."""
import json
import re
import subprocess
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

from pretend import BOISE, GitHub, World, git, person
import branch
import changed
import contribution
import extract
import graph
import ledger
import live
import merge
import proposed
import read
import report
import standing
import today
import weekly
from engine import source

FILES = {p.name: p.read_text() for p in sorted((Path(__file__).parents[1] / "workflows").glob("*.y*ml"))}
FACTS = {"kind": "figures", "figures": 10, "places": 1, "reads": 1, "warnings": 0, "changes": 0, "script": 0, "mark": "b" * 16, "tree": "c" * 40, "host": "city.gov"}


def pull(number, name=BOISE, labels=("ready",), author=None, facts=None, new=True, files=None, draft=False, touched="2026-12-26T08:00:00Z", merged="", sent="2026-12-26T07:00:00Z", talk=True):
    sha = f"{number:040x}"
    return graph.Pull(number, f"p{author or number}", author or number, name, new, tuple(files or (f"places/{name}/source.json",)), sha, draft, frozenset(labels), sent, touched, merged, "d" * 40,
                      {"sha": sha, "source": name, **FACTS, **(facts or {})} if talk else {}, "", "")


class Files(unittest.TestCase):
    def test_nothing_here_can_cost_money(self):
        for name, text in FILES.items():
            self.assertEqual(set(re.findall(r"runs-on:\s*(.+)", text)), {"ubuntu-latest"}, f"{name}: only the standard computer is free for a public repository.")
            self.assertEqual(text.count("runs-on:"), len(re.findall(r"(?m)^    timeout-minutes:", text)), f"{name}: every job says when to stop.")
            self.assertNotIn("actions/cache", text)
            self.assertEqual(text.count("actions/setup-node@"), text.count("package-manager-cache: false"), name)
            kept = re.findall(r"(?s)actions/upload-artifact@.*?path: (\S+).*?retention-days: (\d+)", text)
            self.assertEqual(text.count("upload-artifact@"), len(kept), f"{name}: every stored file says how long it stays.")
            for path, days in kept:
                self.assertRegex(path, r"^(report|verdict|\$\{\{ runner\.temp \}\}/weekly)\.json$|^\$\{\{$", f"{name}: only one small file may be stored.")
                self.assertLessEqual(int(days), 15)

    def test_every_script_starts_the_way_its_workflow_starts_it(self):
        """With -I, Python doesn't look beside the script or in this folder, so each one has to say where its neighbors are."""
        used = sorted({(flag, name) for text in FILES.values() for flag, name in re.findall(r"python3 (-I )?(?:trusted/)?\.github/ci/(\w+\.py)", text)})
        self.assertGreater(len(used), 9)
        started = [(name, subprocess.Popen([sys.executable, *flag.split(), "-c", f"import runpy; runpy.run_path('.github/ci/{name}', run_name='only imported')" if flag else
                                            f"import sys; sys.path.insert(0, '.github/ci'); import {name[:-3]}"], stderr=subprocess.PIPE, text=True)) for flag, name in used]
        for name, process in started:
            self.assertEqual((name, process.communicate()[1]), (name, ""))

    def test_every_action_is_named_by_its_commit(self):
        for name, text in FILES.items():
            for used in re.findall(r"uses:\s*(\S+)", text):
                self.assertRegex(used, r"^actions/[a-z-]+@[0-9a-f]{40}$", name)

    def test_a_job_that_can_write_runs_only_our_code_from_main(self):
        self.assertEqual([n for n, t in FILES.items() if re.search(r"(?m)^  pull_request_target:", t)], ["check.yml", "report.yml"])
        for name, text in FILES.items():
            self.assertNotIn("allow-unsafe-pr-checkout", text)
            self.assertEqual(text.count("actions/checkout@"), text.count("persist-credentials: false"), name)
            head = re.search(r"(?ms)^permissions:(.*?)^\S", text)[1].strip()
            self.assertIn(head, ("{}", "contents: read"), f"{name}: every right to write is given to one job.")
            if name != "code.yml":
                self.assertEqual(text.count("actions/checkout@"), len(re.findall(r"ref: (?:main|\$\{\{ needs\.release\.outputs\.revision \}\})$", text, re.M)), name)
                self.assertFalse(re.search(r"(?m)^  pull_request:", text), name)
        self.assertNotRegex(FILES["code.yml"], r"secrets\.|github\.token|: write")
        self.assertNotRegex(FILES["check.yml"], r"secrets\.|github\.token|GH_TOKEN|: write")
        self.assertEqual([n for n, t in FILES.items() if "secrets." in t], ["publish.yml"])
        for name in ("read.yml", "weekly.yml"):          # Whoever opens a stranger's document holds no token.
            job = re.search(r"(?ms)^  (?:judge|review):\n(.*?)(?=^  \w+:\n|\Z)", FILES[name])[1]
            self.assertIn("contents: read", job)
            self.assertNotRegex(job, r"GH_TOKEN|: write")

    def test_no_words_of_a_stranger_reach_an_expression(self):
        fine = re.compile(r"(needs|steps|runner)\.[\w.-]+|secrets\.CLOUDFLARE_API_TOKEN|github\.(token|event\.number|run_attempt|event\.workflow_run\.head_repository\.id|event\.pull_request\.head\.repo\.id)")
        for name, text in FILES.items():
            for expression in re.findall(r"\$\{\{(.*?)\}\}", text):
                for part in re.findall(r"[a-z_]+(?:\.[\w-]+)+", expression):
                    self.assertTrue(fine.fullmatch(part), f"{name}: {part}")
            for words in ("comment.body", "issue.title", "issue.body", "pull_request.title", "pull_request.body", "head.ref", "head_branch", "head_ref"):
                self.assertNotIn(words, text, name)

    def test_the_required_check_has_a_name_of_its_own(self):
        names = [n for text in FILES.values() for n in re.findall(r"(?m)^  ([\w-]+):\n    (?:name|needs|if|runs-on)", text)] + [n for t in FILES.values() for n in re.findall(r"(?m)^    name: (.+)$", t)]
        self.assertEqual(names.count("checks"), 1)
        self.assertRegex(FILES["check.yml"], r"(?m)^  checks:\n    runs-on")

    def test_reads_never_wait_in_a_line_that_drops_people(self):
        self.assertNotIn("concurrency:", FILES["read.yml"])
        for name in ("merge.yml", "report.yml"):
            self.assertIn("queue: max", FILES[name])

    def test_what_a_change_to_the_code_runs(self):
        need = lambda *names: {k for k, yes in changed.needs(names).items() if yes}
        self.assertEqual(need("places/id/boise/budget/extract.py"), {"extract"})
        self.assertEqual(need("engine/check.py"), {"engine", "pages", "mcp"})
        self.assertEqual(need(".github/ci/read.py"), {"ci"})
        self.assertEqual(need("places/wa/stories/x/data.json"), {"pages"})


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
                branch.add("ledger", "faster", lambda f: ledger.write(f, "draws.jsonl", {"draw": "a"}))
            ledger.write(folder, "draws.jsonl", {"draw": "b"})
        branch.add("ledger", "slower", slow)
        self.assertEqual([d["draw"] for d in ledger.newest()["draws"]], ["a", "b"])
        self.assertEqual(git(self.hub.remote, "rev-list", "--count", "ledger"), "3")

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
        return {"draw": f"d{days}", "reader_id": 200, "given": ledger.stamp(given), "until": ledger.stamp(given + timedelta(hours=48)), "source": BOISE, "tree": "c" * 40, **more}

    def book(self, *draws, reads=()):
        return {"draws": list(draws), "reads": list(reads), "holds": []}

    def test_one_at_a_time_and_one_other_a_day(self):
        held = self.draw(1)
        self.assertEqual(read.turn(self.book(held), 200, False, self.AT), held)
        self.assertIsNone(read.turn(self.book(held), 200, True, self.AT))
        with self.assertRaisesRegex(read.No, "once a day"):
            read.turn(self.book(held, self.draw(0, instead="d1")), 200, True, self.AT)
        self.assertIsNone(read.turn(self.book(held), 300, False, self.AT))

    def test_three_unread_ones_and_the_account_waits_a_week(self):
        three = [self.draw(9), self.draw(7), self.draw(5)]
        with self.assertRaisesRegex(read.No, "January 4"):
            read.turn(self.book(*three, self.draw(-1, given="2026-12-26T08:00:00Z", until="2026-12-28T08:00:00Z")), 200, False, ledger.when("2026-12-29T00:00:00Z"))
        with self.assertRaises(read.No):
            read.turn(self.book(*three), 200, False, self.AT)
        self.assertIsNone(read.turn(self.book(*three, reads=[{"draw": "d5"}]), 200, False, self.AT))
        self.assertIsNone(read.turn(self.book(*three), 200, False, self.AT + timedelta(days=10)))

    def test_what_can_be_drawn(self):
        def waiting(p, book=None, known=True, no=(200,)):
            return [(c[0], c[2]) for c in read.waiting([p], book or self.book(), 200, known, set(no), self.AT)]
        ask = ("ready", "waiting for a reader")
        self.assertEqual(waiting(pull(7, labels=ask)), [(4, 7)])
        self.assertEqual(waiting(pull(7, labels=ask), self.book(self.draw(0, reader_id=5))), [(1, 7)])       # Somebody has it already.
        self.assertEqual(waiting(pull(7, labels=("ready", "disputed")), self.book(self.draw(0, reader_id=5))), [(4, 7)])
        for p in (pull(7, labels=ask, author=200), pull(7, labels=("ready",)), pull(7, labels=ask, draft=True), pull(7, "wa/payments", labels=ask), pull(7, "us/results-crime", labels=ask),
                  pull(7, labels=(*ask, "waiting on contributor")), pull(7, labels=ask, talk=False), pull(7, labels=ask, facts={"reads": 0})):
            self.assertEqual(waiting(p), [])
        mine = {"source": BOISE, "tree": "c" * 40, "reader_id": 200, "draw": "x", "known": False}
        self.assertEqual(waiting(pull(7, labels=ask), self.book(reads=[mine])), [])
        # The last of two readers of a vote has to be somebody we have seen before.
        votes = pull(7, "id/boise/laws", labels=ask, facts={"kind": "entries", "reads": 2})
        half = self.book(reads=[{**mine, "source": "id/boise/laws", "reader_id": 9}])
        self.assertEqual((waiting(votes, half, known=False), waiting(votes, half)), ([], [(4, 7)]))

    def test_how_many_reads(self):
        facts = {**FACTS, "reads": 2}
        one = {"reader_id": 1, "verdict": "agrees", "known": False}
        self.assertEqual(standing.label(FACTS, []), "waiting for a reader")
        self.assertEqual(standing.label(FACTS, [one]), "")
        self.assertEqual(standing.label(facts, [one, one]), "waiting for a reader")
        self.assertEqual(standing.label(facts, [one, {**one, "reader_id": 2}]), "waiting for a reader")
        self.assertEqual(standing.label(facts, [one, {**one, "reader_id": 2, "known": True}]), "")
        small = {**one, "words_count": False}
        self.assertEqual((standing.label(FACTS, [small]), standing.label(FACTS, [small, {**one, "reader_id": 2}])), ("waiting for a reader", ""))
        self.assertEqual(standing.label(facts, [small, {**one, "reader_id": 2, "known": True}]), "waiting for a reader")
        self.assertEqual(standing.label(FACTS, [one, {**one, "verdict": "words"}]), "disputed")
        self.assertEqual(standing.label(FACTS, [one, {**one, "verdict": "two numbers"}]), "two numbers")
        kind = lambda record, entries=0, figures=0, **meta: standing.facts(meta, record, entries, figures, 1, 0, 0, 0, "", "", "")["reads"]
        self.assertEqual([kind("budget"), kind("lawsuits", none="Somebody else"), kind("budget", figures=9), kind("laws", 4), kind("officials", figures=2)], [0, 1, 1, 2, 2])

    def test_what_is_written_down_for_good(self):
        draw = {**self.draw(), "pull": 7, "reader": "r", "author_id": 1, "known": True, "mark": "b" * 16}
        verdict = {"verdict": "agrees", "draw": "d0", "mark": "b" * 16, "expected": "Call Maria Gonzalez at 555-867-5309", "extra": "no",
                   "rows": [{"key": "k", "found": True, "matches": True, "near": "Library", "evil": {"a": 1}}] * 50, "words": []}
        line = read.lines_for(verdict, draw, self.AT)
        self.assertEqual((len(line["rows"]), line["expected"]), (10, ""))
        self.assertEqual(len(read.lines_for({**verdict, "expected": "x" * 9000}, draw, self.AT)["expected"]), 500)
        self.assertNotIn("evil", line["rows"][0])
        self.assertNotIn("extra", line)
        self.assertEqual((line["model"], line["words_count"]), (None, False))
        line = read.lines_for({**verdict, "model": "claude-opus-5-6", "words_count": True}, draw, self.AT)
        self.assertEqual((line["model"], line["words_count"]), ("claude-opus-5-6", True))
        for wrong in ({"verdict": "great"}, {"draw": "other"}, {"mark": "z"}, {"rows": []}):
            with self.assertRaises(ValueError):
                read.lines_for({**verdict, **wrong}, draw, self.AT)
        said = read.quoted("[x](https://evil.example) @owner\nCall 555-867-5309", draw)
        self.assertNotIn("867", said)
        self.assertNotIn("@owner", re.sub("<code>.*?</code>", "", said))


class Lists(World):
    DAY = date(2026, 12, 26)

    def sort(self, *pulls, reads=(), day=None):
        found = today.sort(pulls, {"reads": list(reads), "draws": [], "holds": []}, day or self.DAY)
        return {k: [(p.number, why) for p, why in items] for k, items in found.items() if items}

    def test_which_list(self):
        self.write("id/meridian/budget")
        self.write()
        done = {"source": BOISE, "tree": "c" * 40, "reader_id": 5, "reader": "r", "verdict": "agrees", "known": True, "read": "2026-12-26T08:00:00Z"}
        link = {"kind": "link", "reads": 0}
        self.assertEqual(self.sort(pull(1, facts=link)), {"A": [(1, "")]})
        self.assertEqual(self.sort(pull(1), reads=[done]), {"B": [(1, "")]})
        self.assertEqual(self.sort(pull(1)), {"wait": [(1, "reader")]})
        self.assertEqual(self.sort(pull(1, talk=False, labels=())), {"wait": [(1, "check")]})
        self.assertIn("too long", self.sort(pull(1, talk=False))["judge"][0][1])
        self.assertEqual(self.sort(pull(1, draft=True)), {"wait": [(1, "author")]})
        judge = lambda *p, **more: self.sort(*p, reads=[done], **more)["judge"][0][1]
        self.assertIn("more than one open", judge(pull(1, facts=link, author=3), pull(2, "id/nampa/budget", facts=link, author=3)))
        self.assertIn("same record", judge(pull(1), pull(2)))
        self.assertIn("something to look at", judge(pull(1, labels=("look closely",))))
        self.assertIn("something to look at", judge(pull(1, facts={"warnings": 1})))
        self.assertIn("1,200 places", judge(pull(1, facts={"places": 1200})))
        self.assertIn("less than 60 days", judge(pull(1), day=date(2027, 9, 20)))
        self.assertIn("two different numbers", judge(pull(1, labels=("ready", "two numbers"))))
        self.assertIn("shared files", judge(pull(1, "")))
        self.assertIn("private people", self.sort(pull(1, "id/boise/payments", facts=link))["judge"][0][1])
        self.assertIn("first record from Oregon", self.sort(pull(1, "or/eugene/budget", facts=link))["judge"][0][1])
        self.assertIn("people in office", self.sort(pull(1, "id/boise/officials", facts={"reads": 0}))["judge"][0][1])
        folder = f"places/{BOISE}/"
        fix = dict(new=False, files=(folder + "figures.csv", folder + "corrections.csv"), labels=("look closely",), facts={"changes": 2})
        self.assertEqual(self.sort(pull(1, **fix), reads=[done]), {"C": [(1, "2 published numbers change.")]})
        # A correction that also rewrites the words, or changes a lot, isn't a small one.
        self.assertIn("judge", self.sort(pull(1, **{**fix, "files": (*fix["files"], folder + "source.json")}), reads=[done]))
        self.assertIn("judge", self.sort(pull(1, **{**fix, "facts": {"changes": 11}}), reads=[done]))
        self.assertIn("less than 60 days", self.sort(pull(1, **fix), reads=[done], day=date(2027, 9, 20))["judge"][0][1])

    def test_a_published_record_somebody_doubts_comes_first(self):
        self.write("id/meridian/budget")
        doubt = {"source": BOISE, "tree": "c" * 40, "reader_id": 5, "reader": "r", "verdict": "disputed", "known": True, "pull": None, "read": "2026-12-26T08:00:00Z",
                 "rows": [{"matches": False}, {"matches": True}]}
        at = ledger.when("2026-12-26T09:00:00Z")
        say = lambda holds: today.write(today.sort([pull(1, "id/nampa/budget", facts={"kind": "link", "reads": 0})], book := {"reads": [doubt], "draws": [], "holds": holds}, self.DAY), book, {}, {}, None, {}, at)
        body = say([])
        self.assertLess(body.index("A reader doubts 1 published record\n- [id/boise/budget]"), body.index("### A. 1 link"))
        self.assertIn("Readers looked up 2 numbers in 90 days. 1 matched.", body)
        self.assertNotIn("Nothing needs you", today.write(today.sort([], {"reads": [doubt], "draws": [], "holds": []}, self.DAY), {"reads": [doubt], "draws": [], "holds": []}, {}, {}, None, {}, at))
        self.assertNotIn("A reader doubts", say([{"source": BOISE, "held": True, "at": "x"}]))

    def test_an_issue_with_300_open(self):
        self.write("id/meridian/budget")
        towns = [p.id for p in __import__("engine.registry", fromlist=["x"]).places("id").values() if p.active and p.kind == "city"]
        pulls = [pull(n, f"{towns[n % len(towns)]}/{('budget', 'spending', 'taxes')[n // len(towns)]}", facts={"kind": "link", "reads": 0}) for n in range(1, 301)]
        at = ledger.when("2026-12-26T09:00:00Z")
        body = today.write(today.sort(pulls, {"reads": [], "draws": [], "holds": []}, self.DAY), {"reads": [], "draws": [], "holds": []}, {}, {}, None, {}, at)
        self.assertLess(len(body), 65_536)
        self.assertEqual(len(today.lists_in(body)["A"]), today.MOST)
        # The next hour keeps when each first stood there, unless its commit changed.
        before = today.lists_in(body)
        first = next(iter(before["A"]))
        before["A"][first][0] = "0" * 40
        after = today.lists_in(today.write(today.sort(pulls, {"reads": [], "draws": [], "holds": []}, self.DAY), {"reads": [], "draws": [], "holds": []}, {}, {}, None, before, at + timedelta(hours=1)))
        times = {since for sha, since in after["A"].values()}
        self.assertEqual(times, {"2026-12-26T09:00:00Z", "2026-12-26T10:00:00Z"})
        self.assertEqual(after["A"][first][1], "2026-12-26T10:00:00Z")

    def test_300_open_pull_requests_cost_a_few_questions(self):
        for n in range(1, 301):
            self.hub.pulls[n] = {"number": n, "state": "open", "draft": False, "merged": False, "merged_at": None, "user": person(f"p{n}", n), "labels": [], "head": {"sha": f"{n:040x}"}, "merge_commit_sha": None,
                                 "created_at": "2026-12-26T08:00:00Z", "updated_at": "2026-12-26T08:00:00Z", "changed": [f"places/{BOISE}/source.json", f"places/{BOISE}/$(evil).csv"]}
        self.hub.asked = 0
        found = graph.opened()
        self.assertEqual((len(found), self.hub.asked, {p.source for p in found}), (300, 6, {BOISE}))

    def test_the_place_comes_from_the_files_and_its_name_from_the_registry(self):
        files = lambda *names, count=None: {"totalCount": count or len(names), "nodes": [{"path": n} for n in names]}
        self.assertEqual(graph.source_of(files(f"places/{BOISE}/source.json", f"places/{BOISE}/figures.csv")), BOISE)
        self.assertEqual(graph.source_of(files("places/wa/spending-police/figures/wa.csv.gz")), "wa/spending-police")
        for wrong in (files("places/id/<b>nowhere</b>/budget/source.json"), files("places/id/atlantis/budget/source.json"), files("places/id/boise/hello/source.json"), files("README.md"),
                      files(f"places/{BOISE}/source.json", "engine/check.py"), files(f"places/{BOISE}/source.json", count=21), files()):
            self.assertEqual(graph.source_of(wrong), "")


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
        said = "\n".join(today.weekly_lines(today.shaped(json.loads(json.dumps(second)))))
        self.assertIn("The government published something new", said)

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


class Script(unittest.TestCase):
    def test_it_runs_alone_and_its_tables_are_compared(self):
        with tempfile.TemporaryDirectory() as root:
            git(root, "init", "-q")
            git(root, "commit", "-qm", "main", "--allow-empty")
            folder = Path(root) / f"places/{BOISE}"
            folder.mkdir(parents=True)
            (folder / "extract.py").write_text("print()")
            (folder / "source.json").write_text("{}")
            (folder / "figures.csv").write_text("10")
            git(root, "add", "-A")
            git(root, "commit", "-qm", "work")
            given = []

            def run(copy, made="10"):
                given.append({p.name for p in copy.iterdir()})
                (copy / "figures.csv").write_text(made)
            with patch("extract.run", run), patch("builtins.print"):
                extract.main(Path(root))
            self.assertEqual(given, [{"extract.py", "source.json"}])          # Not the answer.
            with patch("extract.run", lambda copy: run(copy, "11")), self.assertRaisesRegex(SystemExit, "exact files it creates"):
                extract.main(Path(root))


if __name__ == "__main__":
    unittest.main()
