"""One record from the pull request to the map, and everything that has to be refused on the way."""
import json
import subprocess
import unittest
from datetime import timedelta
from unittest import mock

from pretend import BOISE, BOT, NEIGHBOR, OWNER, READER, World, person, refuse
import auto
import branch
import graph
import keep
import ledger
import live
import merge
import published
import read
import report
import today
from engine.tests.sample import HAS_PDF


@unittest.skipUnless(HAS_PDF, "needs pdftotext")
class Walk(World):
    def ready(self, number=7, folder=BOISE, user=NEIGHBOR, reader=READER):
        """A record that was checked and read again, an hour and more ago."""
        hub = self.hub
        if "places/id/meridian/budget/source.json" not in subprocess.run(["git", "-C", str(hub.remote), "ls-tree", "-r", "--name-only", "main"], capture_output=True, text=True).stdout:
            hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(number, self.folder(folder), user)
        hub.pull(8, {"README.md": "mine\n"}, READER, draft=True)
        self.checked(number)
        draw = self.drawn(8, reader)
        self.commented(hub.says(number, self.answer(draw), reader))
        self.assertEqual(hub.labels(number), {"ready"})
        hub.later(minutes=70)

    def test_from_a_pull_request_to_the_map(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        made = self.keep()
        self.assertEqual([(n["step"], n["by"]) for n in made["now"]], [("sent", "neighbor")])
        self.assertEqual(hub.said, [])

        hub.later(minutes=4)
        self.assertEqual(self.checked(7), "")
        self.assertEqual(hub.labels(7), {"ready", "waiting for a reader"})
        self.assertIn("A second agent, picked by lot, reads it next.", hub.last(7))
        self.assertIn("This is about commit " + hub.pulls[7]["head"]["sha"][:7], hub.last(7))
        made = self.keep()
        self.assertEqual([(n["id"], n["name"], n["step"], n["pull"]) for n in made["now"]], [(BOISE, "Boise, Idaho", "checked", 7)])
        self.assertEqual((made["readers_wanted"], made["counts"]["sent_7d"], made["full"]), (1, 1, False))
        self.assertIn("1 for a second agent", self.today()["body"])

        # Its author can't have it, and another account can.
        self.commented(hub.says(7, "/read", NEIGHBOR))
        self.assertIn("nothing here for you to read", hub.last(7))
        draw = self.drawn(8)
        self.assertEqual((draw["source"], draw["pull"], draw["reader_id"], draw["author_id"]), (BOISE, 7, 200, 100))
        self.assertIn(f"./civic read 7 --draw {draw['draw']}", hub.last(8))
        self.assertEqual(self.drawn(8), draw)
        self.assertIn("you still have", hub.last(8))

        hub.later(minutes=9)
        said = len(hub.comments[7])
        self.commented(hub.says(7, self.answer(draw) + "\n/read\n"))
        self.assertEqual(len(hub.comments[7]), said + 2)                 # Theirs, and one answer with both the result and what comes next.
        self.assertIn("**Read by a second agent, picked by lot:** @reader.", hub.last(7))
        self.assertIn("nothing here for you to read right now", hub.last(7))
        self.assertIn("3 of 3 are in the document where they said. 3 match ours.", hub.last(7))
        line = self.reads()[0]
        self.assertEqual((line["source"], line["verdict"], line["known"], len(line["rows"]), line["words"]), (BOISE, "agrees", True, 3, []))
        self.assertGreater(line["fair"], 3)
        self.assertNotIn("by_hand", line)
        self.assertEqual(hub.labels(7), {"ready"})
        self.commented(hub.says(7, self.answer(draw)))
        self.assertIn("read this one already", hub.last(7))
        self.assertEqual(len(self.reads()), 1)

        issue = self.today()
        self.assertIn("### B. 1 record\n", issue["body"])
        self.assertIn("- #7 **Boise, Idaho, budget** · 18 figures", issue["body"])
        self.assertIn("Read again by a second agent (reader)", issue["body"])
        self.assertIn("**Nothing goes in by itself.**", issue["body"])

        # Only the owner's words count, and only for what stood there long enough to be seen.
        self.assertIn("you may not have seen it", self.order("merge B"))
        self.assertEqual(hub.dispatched, [])
        hub.later(minutes=15)
        self.assertIn("**1 merged.**", self.order("merge B"))
        self.assertTrue(hub.pulls[7]["merged"])
        self.assertEqual(hub.dispatched, ["publish.yml"])
        put = next(data for method, path, data in hub.writes if method == "PUT")
        self.assertEqual(put["commit_title"], "Add id/boise/budget (#7)")
        self.assertNotIn("### B.", issue["body"])

        hub.later(minutes=50)
        made = self.keep()
        self.assertEqual((made["now"], made["new"][0]["steps"]["on"]), ([], None))
        hub.later(minutes=1)
        made = self.published()
        told, count = hub.last(7), len(hub.comments[7])
        self.assertEqual(self.keep()["new"][0]["steps"]["on"], made["new"][0]["steps"]["on"])
        self.assertEqual(len(hub.comments[7]), count)
        for words in ("**Boise, Idaho is on the map.** https://civic.sh/id/boise", "You are the 1st person to add a record.", "I put Boise's budget on civic.sh", "Light up your town: one pasted line, about ten minutes, free."):
            self.assertIn(words, told)
        self.assertIn("on the map", hub.labels(7))
        self.assertEqual((made["counts"]["people"], made["counts"]["merged_7d"], made["counts"]["lit"], made["counts"]["sources"]), (1, 1, 1, 2))
        new = made["new"][0]
        self.assertEqual((new["id"], new["lights"], new["says"], new["test"], new["by"]), (BOISE, 1, "18 figures, FY2026 to FY2027", False, None))
        steps = [new["steps"][k] for k in ("sent", "checked", "read", "merged", "on")]
        self.assertEqual(steps, sorted(steps))
        with self.subTest("history"):
            table = subprocess.run(["git", "-C", str(hub.remote), "show", "live:history.csv"], capture_output=True, text=True).stdout
            self.assertEqual(table.splitlines()[1], "2026-12-26,1,1,2,1,1,1")

    def test_who_may_not_read_what(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        draw = self.drawn(8)
        good = self.answer(draw)
        for body, user, words in ((self.answer({**draw, "draw": "0f0f0f0f0f0f0f0f"}), READER, "wasn't given out by lot"), (good, person("friend", 300), "given to another account"),
                                  # A number copied without opening the document has no page.
                                  (self.answer(draw, rows={0: {"page": "", "near": ""}}), READER, "it can't count yet"), (self.answer(draw, rows={0: {"as_printed": "12,345"}}), READER, "it can't count yet")):
            self.commented(hub.says(7, body, user))
            self.assertIn(words, hub.last(7))
        # A push, so the read is about an older one.
        self.meta["covers"] += " And one more sentence."
        hub.later(minutes=1)
        hub.pull(7, self.folder())
        self.keep()
        self.assertEqual(hub.labels(7), set())
        self.commented(hub.says(7, good))
        self.assertIn("the record changed after you were given it", hub.last(7))
        self.assertEqual(self.reads(), [])
        # They ask again and are given the newer one, and not the old one forever.
        self.checked(7)
        again = self.drawn(7)
        self.assertNotEqual((again["draw"], again["sha"]), (draw["draw"], draw["sha"]))
        self.assertIn(again["draw"], hub.last(7))

    def test_a_record_that_goes_in_while_somebody_reads_it(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        answer = self.answer(self.drawn(8))
        hub._merge(hub.pulls[7], {"sha": hub.pulls[7]["head"]["sha"], "commit_title": "x"})
        self.keep()
        self.commented(hub.says(7, answer + "/read"))
        self.assertIn("Read by a second agent", hub.last(7))
        self.assertEqual([r["pull"] for r in self.reads()], [None])              # Like any published record, so a doubt is seen.
        self.commented(hub.says(7, "/read", person("friend", 300)))              # On one that is closed we only answer who read it.
        self.assertIn("@reader", hub.last(7))

    def test_a_record_that_was_closed_while_somebody_read_it(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        answer = self.answer(self.drawn(8))
        hub.pulls[7].update(state="closed", updated_at=hub.now)
        self.commented(hub.says(7, answer))
        self.assertIn("the record changed after you were given it", hub.last(7))
        self.assertEqual(self.reads(), [])

    def test_a_small_model_reads_the_numbers_and_another_agent_the_words(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        self.commented(hub.says(7, self.answer(self.drawn(8), model="claude-haiku-5-5")))
        self.assertIn("else is asked about the words", hub.last(7))
        line = self.reads()[0]
        self.assertEqual((line["model"], line["words_count"], line["verdict"], len(line["rows"])), ("claude-haiku-5-5", False, "agrees", 3))
        self.assertIn("waiting for a reader", hub.labels(7))

    def test_a_misleading_word_holds_the_record(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER, draft=True)
        self.checked(7)
        draw = self.drawn(8)
        n = next(i for i, w in enumerate(json.loads(self.answer(draw).split("```json")[1].split("```")[0])["words"]) if w["ours"] == "City vehicle repair")
        self.commented(hub.says(7, self.answer(draw, words={n: {"says": "misleads", "why": "It also buys fuel and new vehicles.", "page": "3",
                                                               "quote": "Fleet Services Fund provides fuel, repairs and new vehicles"}})))
        self.assertEqual((self.reads()[0]["verdict"], len(self.reads()[0]["words"])), ("words", 1))
        self.assertEqual(hub.labels(7), {"ready", "disputed"})
        body = self.today()["body"]
        self.assertIn("### Yours to judge: 1", body)
        self.assertNotIn("### B.", body)

    def test_an_order_takes_only_what_is_still_as_it_was(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        towns = ("nampa", "caldwell", "lewiston", "moscow", "pocatello", "twin-falls")
        for n, town in enumerate(towns, 20):
            hub.pull(n, {f"places/id/{town}/budget/source.json": "{}"}, person("one-agent", 5))     # Many at once from one account.
        self.keep()
        self.pass_all(range(20, 26), town_of=dict(enumerate(towns, 20)), facts={"kind": "link", "reads": 0})
        self.assertIn("### A. 6 links", self.today()["body"])
        hub.later(minutes=20)
        hub.pull(21, {"places/id/caldwell/budget/source.json": "[]"}, person("one-agent", 5))
        hub.pulls[22]["blocked"] = True
        hub.pulls[23]["busy"] = 1
        hub.pulls[24]["draft"] = True
        said = self.order("Merge A except #20")
        self.assertEqual([n for n in range(20, 26) if hub.pulls[n]["merged"]], [23, 25])
        for words in ("**2 merged.**", "#20: you said except", "#21: its author changed it", "#22: GitHub says it can't be merged", "#24: it is in already, or was closed or taken back"):
            self.assertIn(words, said)
        self.assertEqual(hub.dispatched, ["publish.yml"])

    def pass_all(self, numbers, town_of, facts=None):
        """Say in the notes that these passed, without running the check for each."""
        def change(state):
            for n in numbers:
                p = state["pulls"][n]
                known = {"sha": p.sha, "source": p.source, "kind": "figures", "figures": 9, "places": 1, "reads": 1, "warnings": 0, "changes": 0, "script": 0, "mark": "b" * 16, "tree": f"{n:040x}", "host": "city.gov", "by": ""}
                state["pulls"][n] = keep.replace(p, result="ready", facts={**known, **(facts or {})}, told=f"{p.sha}:ready:none")
        self.rewrite(change)

    def rewrite(self, change):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            branch.files(branch.fetch("live", folder), [keep.NOTES, "live.json", "history.csv"])
            state = keep.notes(folder)
            change(state)
            (keep.Path(folder) / keep.NOTES).write_text(json.dumps({**state, "pulls": {n: p.plain() for n, p in state["pulls"].items()}}))
            branch.save("live", folder, "x", alone=True)

    def test_only_the_owner_on_our_own_issue(self):
        number = self.today()["number"]
        good = self.hub.says(number, "merge A", OWNER, "OWNER")
        self.assertTrue(merge.allowed(good))
        with_comment = lambda **more: {**good, "comment": {**good["comment"], **more}}
        with_issue = lambda **more: {**good, "issue": {**good["issue"], **more}}
        for wrong in (with_comment(user=person("owner", 5)), with_comment(author_association="COLLABORATOR"), with_comment(user={**OWNER, "type": "Bot"}), {**good, "action": "edited"},
                      with_issue(user=READER), with_issue(body="Today\n" + good["issue"]["body"]), with_issue(state="closed"), with_issue(pull_request={"url": "x"})):
            self.assertFalse(merge.allowed(wrong))
        for words in ("auto on", "hold " + BOISE, "merge A"):
            self.assertIsNone(self.order(words, READER, "NONE"))
        self.assertEqual(self.book()["orders"], [])

    def test_what_is_an_order(self):
        for words in ("merge", "please merge A", "merge A\nmerge B", "merge D", "merge A except bob", "hold ../../engine", "hold id/boise; rm -rf /", "auto", "auto maybe", "auto on C", "turn auto on"):
            self.assertFalse(merge.ASKED.fullmatch(words) or merge.DOWN.fullmatch(words) or merge.AUTO.fullmatch(words), words)
        self.assertEqual(merge.ASKED.fullmatch("merge b except 214, #215 and 216")[2], "214, #215 and 216")
        self.assertEqual([bool((merge.AUTO.fullmatch(w)[1] or "").lower() == "on") for w in ("auto on", "Auto On.", "auto on b", "auto off", "hold", "stop")], [True, True, True, False, False, False])

    def test_a_record_comes_down_and_back(self):
        self.hub.push(self.folder())
        issue = self.today()
        self.assertIn("comes off the site", self.order(f"hold https://civic.sh/{BOISE}"))
        self.assertEqual(ledger.held(self.book()), [BOISE])
        self.assertIn("**Held back now:** id/boise/budget", issue["body"])
        self.assertIn("held already", self.order(f"hold {BOISE}"))
        self.assertIn("no record at", self.order("hold id/nowhere/budget"))
        self.hub.push({"places/wa/payments/source.json": "{}"})
        self.assertIn("would stop the whole site from publishing", self.order("hold wa/payments"))
        self.assertEqual(ledger.held(self.book()), [BOISE])
        self.order(f"release {BOISE}")
        self.assertEqual(ledger.held(self.book()), [])
        self.assertEqual(self.hub.dispatched, ["publish.yml"] * 2)

    def test_a_record_that_is_held_is_nowhere(self):
        hub = self.hub
        hub.pull(7, self.folder())
        self.keep()
        hub.later(minutes=1)
        hub.api("pulls/7/merge", "PUT", {"sha": hub.pulls[7]["head"]["sha"], "commit_title": "x"})
        self.assertEqual(len(self.keep()["new"]), 1)
        self.today()
        with mock.patch("published.branch.remote", branch.remote):
            self.order(f"hold {BOISE}")
        self.assertEqual([c[1] for c in read.published(self.book_folder(), set())], [BOISE])
        self.assertEqual(list(read.published(self.book_folder(), {BOISE})), [])
        made = self.published()
        self.assertEqual((made["new"], made["counts"]["lit"]), ([], 0))
        self.assertNotIn(7, hub.comments)
        self.order(f"release {BOISE}")
        self.published()
        self.assertIn("is on the map", hub.last(7))

    def book_folder(self):
        folder = self.home / "book"
        subprocess.run(["rm", "-rf", str(folder)], check=True)
        folder.mkdir()
        return branch.fetch(ledger.NAME, folder)

    def test_a_publish_stops_only_when_something_was_taken_away(self):
        import held
        self.hub.push(self.folder())
        self.sync()
        held.out()
        self.hub.push({"places/id/nampa/budget/source.json": "{}"})
        self.assertTrue(held.still())
        self.hub.push({f"places/{BOISE}/notes.json": "[]"})
        self.hub.push({f"places/{BOISE}/proof.json": None})
        self.assertFalse(held.still())
        self.sync()
        held.out()
        self.assertEqual(sorted(p.name for p in held.LEDGER.iterdir() if p.name != ".git"), [])       # No ledger yet, and that is fine.
        self.today()
        self.order(f"hold {BOISE}")
        branch.add(ledger.NAME, "x", lambda folder: ledger.write(folder, ledger.file_of(BOISE), {"reader": "reader"}))
        self.sync()
        held.out()
        self.assertEqual((held.LEDGER / "reads/id__boise__budget.jsonl").read_text(), '{"reader":"reader"}\n')
        self.assertFalse((self.places / BOISE).exists())
        subprocess.run(["mkdir", "-p", "build"], check=True)
        held.SEEN.write_text("[]")
        self.assertFalse(held.still())

    def test_the_owner_publishes_from_their_own_computer(self):
        """No workflow published, so nobody wrote it down. The website itself shows what is on."""
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(9, {"places/id/nampa/budget/source.json": json.dumps(self.meta)}, person("other", 9))
        self.checked(7)
        self.assertEqual(hub.labels(7), {"ready", "waiting for a reader"})
        for n in (7, 9):
            hub.later(minutes=1)
            hub.api(f"pulls/{n}/merge", "PUT", {"sha": hub.pulls[n]["head"]["sha"], "commit_title": "x"})
        said = len(hub.comments[7])
        made = self.keep()
        # Merged before anybody read it. The labels that asked for something come off, and nobody is thanked too early.
        self.assertEqual((hub.labels(7), len(hub.comments[7]), made["new"][0]["steps"]["on"]), (set(), said, None))
        hub.later(minutes=10)
        self.web[f"https://civic.sh/{BOISE}"] = b"<html>Boise</html>"
        with mock.patch("builtins.print") as printed:
            made = self.keep()
        self.assertIn("0 open, 0 went in, 0 reports, 0 handed out to read, 0 read again, 1 comments written, 0 still to write, 1 not on the site yet", printed.call_args.args[0])
        self.assertIn("**Boise, Idaho is on the map.**", hub.last(7))
        self.assertEqual((hub.labels(7), {n["id"]: bool(n["steps"]["on"]) for n in made["new"]}), ({"on the map"}, {BOISE: True, "id/nampa/budget": False}))
        # It asks the website at most every ten minutes, and a change to an old record counts once something newer is there.
        hub.pull(10, {f"places/{BOISE}/notes.json": "[]"}, person("fixer", 10), update=True)
        hub.later(minutes=1)
        hub.api("pulls/10/merge", "PUT", {"sha": hub.pulls[10]["head"]["sha"], "commit_title": "x"})
        with mock.patch.object(keep.download, "fetch", side_effect=AssertionError("too soon")):
            self.keep()
        hub.pull(11, {"places/id/moscow/budget/source.json": json.dumps(self.meta)}, person("late", 11))
        hub.later(minutes=1)
        hub.api("pulls/11/merge", "PUT", {"sha": hub.pulls[11]["head"]["sha"], "commit_title": "x"})
        hub.later(minutes=10)
        self.web["https://civic.sh/id/moscow/budget"] = b"<html>Moscow</html>"
        self.keep()
        self.assertIn("is up to date", hub.last(10))
        self.assertNotIn(9, hub.comments)

    def test_everybody_who_went_on_together_hears_once(self):
        hub = self.hub
        towns = ("nampa", "caldwell", "lewiston", "moscow", "pocatello")
        who = [person("one", 31), person("many", 32), person("many", 32), person("many", 32), person("late", 35)]
        for n, town in enumerate(towns, 30):
            hub.pull(n, self.folder(f"id/{town}/budget"), who[n - 30])
        self.keep()
        merge_it = lambda n: (hub.later(minutes=1), hub.api(f"pulls/{n}/merge", "PUT", {"sha": hub.pulls[n]["head"]["sha"], "commit_title": "x"}))
        for n in range(30, 34):
            merge_it(n)
        self.sync()
        with mock.patch.object(World, "sync", lambda self: None):
            merge_it(34)                               # After this build began.
            keep.main()
            published.main()
        self.keep()
        self.assertEqual([n for n in range(30, 35) if "on the map" in hub.labels(n)], [30, 31, 32, 33])
        self.assertEqual([len(hub.comments.get(n, [])) for n in range(30, 35)], [1, 0, 0, 1, 0])
        self.assertIn("**3 of your records are on the map,** in 3 places.", hub.last(33))
        self.assertIn("- #31 [Caldwell, Idaho, budget](https://civic.sh/id/caldwell/budget)", hub.last(33))
        self.published()
        self.assertIn("You are the 3rd person to add a record.", hub.last(34))


@unittest.skipUnless(HAS_PDF, "needs pdftotext")
class Alone(World):
    """`auto on`, and everything that has to stop it."""
    ready, pass_all, rewrite = Walk.ready, Walk.pass_all, Walk.rewrite

    def auto(self, meanwhile=lambda: None):
        self.sync()
        self.waited = 0

        def sleep(seconds):
            self.waited += seconds
            self.hub.later(seconds=seconds)
            meanwhile()
        with mock.patch("auto.time", mock.Mock(sleep=sleep, monotonic=lambda: 0)):
            auto.main()
        return [n for n, p in self.hub.pulls.items() if p["merged"]]

    def pushed(self, minutes):
        self.rewrite(lambda state: state["pulls"].update({7: keep.replace(state["pulls"][7], pushed=ledger.stamp(self.hub.at - timedelta(minutes=minutes)))}))

    def test_it_waits_for_a_record_that_may_go_in_within_the_hour(self):
        """GitHub's clock may not come again, and nothing else happens at that moment."""
        self.ready()
        self.today()
        self.order("auto on")
        self.pushed(20)
        self.assertEqual(self.auto(), [7])
        self.assertTrue(39 * 60 <= self.waited <= 43 * 60, self.waited)

    def test_the_owner_can_stop_it_while_it_waits(self):
        self.ready()
        self.today()
        self.order("auto on")
        self.pushed(20)
        self.assertEqual(self.auto(lambda: self.waited == 300 and branch.add("ledger", "x", lambda folder: ledger.write(folder, "orders.jsonl", {"auto": "", "at": self.hub.now, "by": "owner", "why": ""}))), [])
        self.assertEqual(self.waited, 300)

    def test_off_until_the_owner_says_so(self):
        self.ready()
        self.today()
        self.assertEqual(self.auto(), [])
        said = self.order("auto on")
        for words in ("**On.**", "No second agent reads these", "at most 100", "Votes, people in office, tribal nations"):
            self.assertIn(words, said)
        self.assertEqual(self.auto(), [7])
        self.assertEqual(self.hub.dispatched, ["publish.yml"])
        self.assertEqual([(a["source"], a["pull"]) for a in self.book()["auto"]], [(BOISE, 7)])
        body = self.today()["body"]
        self.assertIn("**Going in by themselves: links and records with numbers.** To stop: `auto off`", body)
        self.assertIn("1 went in by themselves in the last day.", body)
        put = next(data for method, path, data in self.hub.writes if method == "PUT")
        self.assertEqual(put["commit_message"], "It went in by itself. Read again by a second agent, picked by lot.")

    def test_nothing_goes_in_that_should_wait(self):
        hub = self.hub
        self.ready()
        self.today()
        self.order("auto on B")
        state = self.notes()
        p = state["pulls"][7]
        may = lambda q, **more: [x.number for x, _ in auto.candidates([q], {**self.book(), **more}, hub.at)]
        change = keep.replace
        self.sync()
        self.assertEqual(may(p), [7])
        soon = change(p, pushed=ledger.stamp(hub.at - timedelta(minutes=59)))
        stranger = change(p, reads=({**p.reads[0], "known": False},))
        small = change(p, reads=({**p.reads[0], "words_count": False},))
        facts = lambda **more: change(p, facts={**p.facts, **more})
        for q in (soon, stranger, small, change(p, reads=()), facts(places=1000), facts(kind="entries", reads=2), facts(warnings=1), facts(kind="link", reads=0), facts(script=1), change(p, result="look closely"),
                  change(p, source="id/boise/payments"), change(p, source="id/boise/officials"), change(p, source="or/eugene/budget"), change(p, reads=({**p.reads[0], "verdict": "words"},))):
            self.assertEqual(may(q), [], q)
        self.assertEqual(may(p, orders=[*self.book()["orders"], {"source": BOISE, "held": True, "at": "x", "by": "owner"}]), [])

    def test_a_word_from_the_owner_stops_it_between_two(self):
        hub = self.hub
        self.ready()
        towns = {n: f"t{n}" for n in (30, 31)}
        for n, town in ((30, "nampa"), (31, "caldwell")):
            hub.pull(n, {f"places/id/{town}/budget/source.json": "{}"}, person(f"p{n}", n))
        self.keep()
        self.pass_all((30, 31), towns, {"kind": "link", "reads": 0})
        hub.later(minutes=70)
        self.today()
        for stop in ("auto off", "hold", "hold id/caldwell/budget"):
            with self.subTest(stop):
                self.order("auto on")
                before = sum(p["merged"] for p in hub.pulls.values())
                one = merge.one

                def first(*args):
                    done = one(*args)
                    self.order(stop)
                    return done
                self.sync()
                with mock.patch.object(merge, "one", first):
                    auto.main()
                self.assertEqual(sum(p["merged"] for p in hub.pulls.values()), before + (stop != "hold id/caldwell/budget"))
                self.keep()
                if stop == "hold":
                    self.assertEqual(ledger.switch(self.book())["auto"], "")
                    break

    def test_it_turns_itself_off(self):
        hub = self.hub
        self.ready()
        self.today()
        self.order("auto on")
        self.auto()
        hub.later(minutes=61)
        for sign, book, weekly, files in (("corrected", {}, None, {f"places/{BOISE}/corrections.csv": "place,measure,category,period_type,period,was,now,doc,where,reason,date\nid/boise,approved,Police,fiscal_year,FY2027,1,2,book,page 2,x,2026-12-27\n"}),
                                          ("in doubt", {"done": [{"source": BOISE, "pull": None, "verdict": "words", "read": "2026-12-27T00:00:00Z"}]}, None, {}),
                                          ("held by you", {"orders": [{"source": BOISE, "held": True, "at": "2026-12-27T00:00:00Z", "by": "owner"}]}, None, {}),
                                          ("a number isn't in the document", {}, {"sources": {BOISE: {"gone": 1, "changed": False, "at": "2026-12-28T00:00:00Z"}}}, {})):
            with self.subTest(sign):
                self.sync()
                for name, data in files.items():
                    (self.home / "trusted" / name).write_text(data)
                now = self.book()
                now = {**now, **{k: now[k] + v for k, v in book.items()}}
                bad = auto.wrong(now, weekly)
                self.assertEqual([why for _, why in bad], [sign])
                self.assertTrue(auto.too_many(now, bad))
                self.assertFalse(auto.too_many({**now, "auto": now["auto"] * 50}, bad))
        self.assertEqual(auto.wrong(self.book(), {"sources": {BOISE: {"gone": 1, "changed": True, "at": "2026-12-28T00:00:00Z"}}}), [])
        with mock.patch.object(auto, "wrong", lambda book, weekly=None: [(book["auto"][0], "corrected")] if ledger.switch(book)["auto"] else []):
            self.auto()
        self.assertEqual((ledger.switch(self.book())["auto"], ledger.switch(self.book())["by"]), ("", "itself"))
        issue = next(i for i in hub.issues.values() if i["body"].startswith(today.MARK))
        self.assertIn("**Records no longer go in by themselves.** 1 of the 1 that went in by themselves had something wrong", hub.last(issue["number"]))
        self.assertIn("**It turned itself off** on December 26.", self.today()["body"])
        self.order("auto on")
        self.assertEqual(auto.went_in(self.book()), [])


@unittest.skipUnless(HAS_PDF, "needs pdftotext")
class Trouble(World):
    """GitHub says no, or a run breaks halfway. Nothing is lost and nobody is told twice."""

    def test_when_github_says_slow_down(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.check(7)
        real = graph.say
        with mock.patch.object(graph, "say", lambda things: refuse(403, "You have exceeded a secondary rate limit")), mock.patch("builtins.print"):
            made = self.keep()
        self.assertEqual((hub.said, made["now"][0]["step"]), ([], "checked"))           # The work went on without the comment.
        self.commented(hub.says(8, "/read", READER))
        self.assertEqual((hub.said, len(self.book()["draws"])), ([], 1))                 # Quiet for five minutes.
        hub.later(minutes=6)
        self.keep()
        self.assertIn("the lot gave you", hub.last(8))
        self.assertIn("**1. Is this the official publisher?**", hub.last(7))
        self.keep()
        self.assertEqual((len(hub.said), graph.say), (2, real))

    def test_agents_that_wait_come_first(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.check(7)
        with mock.patch.object(keep, "A_RUN", 1):
            self.commented(hub.says(8, "/read", READER))
            self.assertIn(8, hub.comments)
            self.assertNotIn(7, hub.comments)
            self.keep()
        self.assertIn("official publisher", hub.last(7))

    def test_a_run_that_breaks_after_the_ledger(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        draw = self.drawn(8)
        with mock.patch.object(keep, "speak", side_effect=OSError("gone")), self.assertRaises(OSError):
            self.commented(hub.says(7, self.answer(draw)))
        self.assertEqual(len(self.reads()), 1)
        self.keep()
        self.assertEqual((len(self.reads()), hub.labels(7)), (1, {"ready"}))

    def test_one_bad_answer_does_not_stop_the_others(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        draw = self.drawn(8)
        half = self.answer(draw).replace('"expected": "What was spent"', '"expected": "\\ud800 half a character"')
        real, edited, gone = read.lines_for, hub.says(8, "/read", person("late", 9)), hub.says(8, "/read", person("deleted", 10))
        with mock.patch.object(read, "lines_for", lambda verdict, d, at: real(verdict, d, at) if d["reader"] == "reader" else 1 / 0), mock.patch.object(keep, "print", create=True):
            self.commented(gone, hub.says(7, half), edited)
        self.assertEqual(self.reads()[0]["expected"], "half a character")
        self.assertEqual(sum(c["user"] is BOT for c in hub.comments[8]), 3)              # The first draw, and an answer for each of the others.
        # Judged as one thing and changed into another before anybody looked.
        self.meta["covers"] += " And one more sentence."
        hub.later(minutes=1)
        hub.pull(7, self.folder())
        self.checked(7)
        third = person("third", 12)
        event = hub.says(7, self.answer(self.drawn(8, third)), third)
        self.sync()
        read.judge(event)
        hub.run(".github/workflows/read.yml", "issue_comment", "", files=("read", {"read.json": read.FOUND.read_text()}))
        hub.comment(event["comment"]["node_id"])["body"] = event["comment"]["body"].replace("What was spent", "Something else")
        self.keep()
        self.assertIn("you changed this comment after it was looked at", hub.last(7))
        with mock.patch.object(keep.read, "lot", side_effect=ZeroDivisionError), mock.patch.object(keep, "print", create=True):
            self.commented(hub.says(8, "/read", person("late", 9)))
        self.assertIn("broke our reader", hub.last(8))

    def test_a_deleted_comment_and_a_tired_github(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        gone = hub.says(8, "/read", person("deleted", 10))
        hub.comments[8].remove(hub.comment(gone["comment"]["node_id"]))
        with mock.patch.object(graph, "since", lambda logins: refuse(403, "slow down")), mock.patch("builtins.print"):
            self.commented(gone, hub.says(8, "/read", READER))
        self.assertEqual(self.book()["draws"], [])
        self.keep()
        self.assertEqual([d["reader"] for d in self.book()["draws"]], ["reader"])

    def test_a_file_that_is_there_before_its_run_is_done(self):
        hub = self.hub
        hub.pull(7, self.folder())
        self.check(7)
        run = list(hub.runs.values())[-1]
        run.update(status="in_progress", conclusion=None)
        self.keep()
        self.assertEqual(hub.labels(7), set())
        run.update(status="completed", conclusion="success")
        hub.later(minutes=2)
        self.keep()
        self.assertEqual(hub.labels(7), {"ready", "waiting for a reader"})

    def test_more_files_than_one_run_can_open(self):
        hub = self.hub
        for name in ("report", "report", "report", "junk"):              # Somebody else's files come first, under our name and under another.
            hub.run(".github/workflows/theirs.yml", "pull_request", "x", files=(name, {"report.json": "{}"}))
        for n, town in enumerate(("nampa", "caldwell", "moscow"), 20):
            hub.pull(n, {f"places/id/{town}/budget/source.json": "{}"}, person(town, n))
            hub.run(report.CHECK, "pull_request", hub.pulls[n]["head"]["sha"], "failure", ("report", {"report.json": json.dumps({"number": n, "sha": hub.pulls[n]["head"]["sha"], "problem": "invalid", "sources": []})}))
        with mock.patch.object(keep, "FILES", 2):
            for want in (2, 3, 3):
                self.keep()
                self.assertEqual(sum(hub.labels(n) == {"waiting on contributor"} for n in range(20, 23)), want)
        self.assertEqual(len(self.notes()["files"]), 3)
        hub.later(minutes=61)
        self.keep()
        self.assertEqual(self.notes()["files"], [])

    def test_a_file_that_is_gone_does_not_stop_the_line(self):
        hub = self.hub
        for n, town in enumerate(("nampa", "caldwell"), 20):
            hub.pull(n, {f"places/id/{town}/budget/source.json": "{}"}, person(town, n))
            hub.run(report.CHECK, "pull_request", hub.pulls[n]["head"]["sha"], "failure", ("report", {"report.json": json.dumps({"number": n, "sha": hub.pulls[n]["head"]["sha"], "problem": "invalid", "sources": []})}))
        first, real = min(hub.zips), hub.api
        with mock.patch.object(keep, "api", lambda path, *a, **k: refuse(404, "Not Found") if path == f"actions/artifacts/{first}/zip" else real(path, *a, **k)):
            self.keep()
        self.assertEqual((self.notes()["files"], hub.labels(21)), ([], {"waiting on contributor"}))

    def test_when_the_notes_are_gone(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        self.commented(hub.says(7, self.answer(self.drawn(8))))
        said = len(hub.said)
        hub.later(minutes=20)
        subprocess.run(["git", "-C", str(hub.remote), "update-ref", "-d", "refs/heads/live"], check=True)
        made = self.keep()
        self.assertEqual((made["now"][0]["step"], hub.labels(7)), ("ready", {"ready"}))
        self.assertLessEqual(len(hub.said) - said, 1)

    def test_a_full_reading_room(self):
        hub = self.hub
        hub.pull(8, self.folder(), READER)
        self.keep()
        old = next(n for n, i in hub.issues.items() if i.get("title") == "Reading room")
        with mock.patch.object(keep, "FULL_ROOM", 2):
            self.commented(hub.says(old, "/read", READER))
            made = self.keep()
        self.assertEqual(hub.issues[old]["state"], "closed")
        self.assertNotEqual(made["room"], old)
        self.assertEqual(hub.issues[made["room"]]["state"], "open")


if __name__ == "__main__":
    unittest.main()
