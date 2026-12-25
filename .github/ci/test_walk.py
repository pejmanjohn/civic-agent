"""One record from the pull request to the map, and everything that has to be refused on the way."""
import json
import subprocess
import unittest
from pathlib import Path

from pretend import BOISE, NEIGHBOR, OWNER, READER, World, person
import ledger
import live
import merge
import published
import read
import report
import today
from engine import source
from engine.tests.sample import HAS_PDF


@unittest.skipUnless(HAS_PDF, "needs pdftotext")
class Walk(World):
    def order(self, words, user=OWNER, association="OWNER"):
        """The owner writes on "Today"."""
        number = next(n for n, i in self.hub.issues.items() if i["body"].startswith(today.MARK))
        event = self.hub.says(number, words, user, association)
        (self.home / "event.json").write_text(json.dumps(event))
        self.sync()
        with unittest.mock.patch.dict("os.environ", GITHUB_EVENT_PATH=str(self.home / "event.json")):
            merge.main()
        return number

    def live(self, before=None, history=""):
        self.sync()
        import graph
        made, table = live.build(self.hub.at, before or {}, history, graph.opened(talk=False), graph.merged(), ledger.newest(), lambda: live.people(graph.merged(talk=False)))
        return json.loads(json.dumps(made)), table

    def test_from_a_pull_request_to_the_map(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.assertEqual(self.live()[0]["now"][0]["step"], "sent")

        hub.later(minutes=4)
        self.assertEqual(self.checked(7), "")
        self.assertEqual(hub.labels(7), {"ready", "waiting for a reader"})
        self.assertIn("There is nothing for you to do now.** Somebody picked by lot reads it next.", hub.last(7))
        now = self.live()[0]["now"]
        self.assertEqual([(n["id"], n["name"], n["step"], n["pull"]) for n in now], [(BOISE, "Boise, Idaho", "checked", 7)])
        self.assertEqual(self.live()[0]["readers_wanted"], 1)
        today.main(hub.at)
        self.assertIn("1 for a reader", next(i["body"] for i in hub.issues.values() if i["body"].startswith(today.MARK)))

        # Its author can't have it, and somebody else can.
        self.commented(hub.says(7, "/read", NEIGHBOR))
        self.assertIn("nothing here for you to read", hub.last(7))
        draw = self.drawn(8)
        self.assertEqual((draw["source"], draw["pull"], draw["reader_id"], draw["author_id"]), (BOISE, 7, 200, 100))
        self.assertIn(f"./civic read 7 --draw {draw['draw']}", hub.last(8))
        self.assertEqual(self.drawn(8), draw)
        self.assertIn("you still have", hub.last(8))

        hub.later(minutes=9)
        self.commented(hub.says(7, self.answer(draw)))
        self.assertIn("**Read by @reader, picked by lot.**", hub.last(7))
        self.assertIn("3 of 3 are in the document where they said. 3 match ours.", hub.last(7))
        line = ledger.newest()["reads"][0]
        self.assertEqual((line["source"], line["verdict"], line["known"], len(line["rows"])), (BOISE, "agrees", True, 3))
        self.assertNotIn("by_hand", line)
        self.assertEqual(hub.labels(7), {"ready"})
        self.assertEqual(self.live()[0]["now"][0]["step"], "ready")
        self.commented(hub.says(7, self.answer(draw)))
        self.assertIn("read this one already", hub.last(7))
        self.assertEqual(len(ledger.newest()["reads"]), 1)

        today.main(hub.at)
        issue = next(i for i in hub.issues.values() if i["body"].startswith(today.MARK))
        self.assertIn("### B. 1 record\n", issue["body"])
        self.assertIn("- #7 **Boise, Idaho, budget** · 18 figures", issue["body"])
        self.assertIn("Read by `reader`", issue["body"])

        # Only the owner's words count, and only for what stood there long enough to be seen.
        for who, association in ((READER, "NONE"), (person("helper", 9), "MEMBER"), (person("owner", 5), "OWNER")):
            self.order("merge B", who, association)
        self.assertFalse(hub.pulls[7]["merged"])
        self.order("merge B")
        self.assertIn("you may not have seen it", hub.last(issue["number"]))
        self.assertEqual(hub.dispatched, [])
        hub.later(minutes=15)
        self.order("merge B")
        self.assertTrue(hub.pulls[7]["merged"])
        self.assertEqual(hub.dispatched, ["publish.yml"])
        put = next(data for method, path, data in hub.writes if method == "PUT")
        self.assertEqual(put["commit_title"], "Add id/boise/budget (#7)")
        self.assertNotIn("### B.", issue["body"])

        hub.later(minutes=50)
        self.sync()
        with unittest.mock.patch.object(published, "PAUSE", 0):
            published.announce(hub.at)
            told = hub.last(7)
            count = len(hub.comments[7])
            published.announce(hub.at)
        self.assertEqual(len(hub.comments[7]), count)
        self.assertIn("**Boise, Idaho is on the map.** https://civic.sh/id/boise", told)
        self.assertIn("You are the 1st person to add a record.", told)
        self.assertIn("I put Boise's budget on civic.sh", told)
        self.assertIn("on the map", hub.labels(7))

        made, table = self.live()
        self.assertEqual((made["now"], made["counts"]["people"], made["counts"]["merged_7d"], made["counts"]["lit"]), ([], 1, 1, 1))
        new = made["new"][0]
        self.assertEqual((new["id"], new["lights"], new["says"], new["test"], new["by"]), (BOISE, 1, "18 figures, FY2026 to FY2027", False, None))
        steps = [new["steps"][k] for k in ("sent", "checked", "read", "merged", "on")]
        self.assertEqual(steps, sorted(steps))
        self.assertEqual(table.splitlines()[1], "2026-12-26,1,1,2,1,2,1".replace(",2,1,2,1", f",{made['counts']['sources']},1,1,1"))
        # The next run asks only about what changed, and keeps the rest.
        self.assertEqual(live.came_on([], [], made["new"], hub.at), made["new"])

    def test_who_may_not_read_what(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        self.commented(hub.says(7, self.answer({"source": BOISE, "draw": "0f0f0f0f0f0f0f0f"})))
        self.assertIn("Nobody was given this read by lot".lower(), hub.last(7).lower())
        draw = self.drawn(8)
        self.commented(hub.says(7, self.answer(draw), person("friend", 300)))
        self.assertIn("given to somebody else", hub.last(7))
        good = self.answer(draw)
        self.commented(hub.says(7, self.answer({**draw, "draw": "0f0f0f0f0f0f0f0f"})))
        self.assertIn("Nobody was given this read by lot".lower(), hub.last(7).lower())
        # A number copied without opening the document has no page.
        self.commented(hub.says(7, self.answer(draw, rows={0: {"page": "", "near": ""}})))
        self.assertIn("It can't count yet".lower(), hub.last(7).lower())
        self.commented(hub.says(7, self.answer(draw, rows={0: {"as_printed": "12,345"}})))
        self.assertIn("It can't count yet".lower(), hub.last(7).lower())
        # Somebody pushes, so the read is about an older one.
        self.rows[2][5] = str(int(self.rows[2][5]) + 0)
        self.meta["covers"] += " And one more sentence."
        hub.pull(7, self.folder())
        report.fresh(7)
        self.assertEqual(hub.labels(7), set())
        self.commented(hub.says(7, good))
        self.assertIn("The record changed after you were given it".lower(), hub.last(7).lower())
        self.assertEqual(ledger.newest()["reads"], [])

    def test_a_small_model_reads_the_numbers_and_somebody_else_the_words(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        draw = self.drawn(8)
        self.commented(hub.says(7, self.answer(draw, model="claude-haiku-5-5")))
        self.assertIn("somebody else is asked about the words", hub.last(7))
        line = ledger.newest()["reads"][0]
        self.assertEqual((line["model"], line["words_count"], line["verdict"], len(line["rows"])), ("claude-haiku-5-5", False, "agrees", 3))
        self.assertIn("waiting for a reader", hub.labels(7))

    def test_two_people_cannot_read_each_other(self):
        book = {"reads": [{"reader_id": 200, "author_id": 100, "read": "2026-12-10T00:00:00Z", "draw": "a"}, {"reader_id": 300, "author_id": 200, "read": "2026-12-11T00:00:00Z", "draw": "b"},
                          {"reader_id": 200, "author_id": 400, "read": "2026-11-01T00:00:00Z", "draw": "c"}], "draws": [], "holds": []}
        self.assertEqual(read.apart(book, 200, self.hub.at), {100, 200, 300})

    def test_a_reader_who_finds_a_misleading_word_holds_the_record(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        hub.pull(7, self.folder())
        hub.pull(8, {"README.md": "mine\n"}, READER)
        self.checked(7)
        draw = self.drawn(8)
        n = next(i for i, w in enumerate(json.loads(self.answer(draw).split("```json")[1].split("```")[0])["words"]) if w["ours"] == "City vehicle repair")
        self.commented(hub.says(7, self.answer(draw, words={n: {"says": "misleads", "why": "It also buys fuel and new vehicles.", "page": "3",
                                                               "quote": "Fleet Services Fund provides fuel, repairs and new vehicles"}})))
        self.assertEqual(ledger.newest()["reads"][0]["verdict"], "words")
        self.assertEqual(hub.labels(7), {"ready", "disputed"})
        today.main(hub.at)
        body = next(i["body"] for i in hub.issues.values() if i["body"].startswith(today.MARK))
        self.assertIn("### Yours to judge: 2" if "#8" in body else "### Yours to judge: 1", body)
        self.assertNotIn("### B.", body)

    def test_an_order_takes_only_what_is_still_as_it_was(self):
        hub = self.hub
        hub.push({"places/id/meridian/budget/source.json": json.dumps(self.meta)})
        towns = ("nampa", "caldwell", "lewiston", "moscow", "pocatello", "twin-falls")
        for n, town in enumerate(towns, 20):
            meta = {k: v for k, v in self.meta.items() if k != "measures"} | {"title": f"The budget of {town}", "url": f"https://www.{town}.gov/budget"}
            self.web[meta["url"]] = f"<html><title>{town}</title><p>City of {town}, Idaho, budget for this year and the ones before it.</p></html>".encode()
            hub.pull(n, {f"places/id/{town}/budget/source.json": json.dumps(meta)}, person(town, n))
            self.checked(n)
            hub.label(n, "ready")
            for label in ("look closely",):
                hub.pulls[n]["labels"] = [l for l in hub.pulls[n]["labels"] if l["name"] != label]
            said = hub.last(n)
            hub.comments[n][-1]["body"] = report.FACTS.sub(lambda m: f"<!-- civic-facts {json.dumps(json.loads(m[1]) | {'warnings': 0})} -->", said)
        today.main(hub.at)
        body = next(i["body"] for i in hub.issues.values() if i["body"].startswith(today.MARK))
        self.assertIn("### A. 6 links", body)
        hub.later(minutes=20)
        hub.pull(21, {"places/id/caldwell/budget/source.json": "{}"}, person("caldwell", 21))
        hub.pulls[22]["blocked"] = True
        hub.pulls[23]["busy"] = 1
        hub.label(24, "disputed")
        hub.pulls[25]["labels"] = []
        number = self.order("Merge A except #20")
        self.assertEqual([n for n in range(20, 26) if hub.pulls[n]["merged"]], [23])
        said = hub.last(number)
        for words in ("**1 merged.**", "#20: you said except", "#21: its author changed it", "#22: GitHub says it can't be merged", "#24: its label changed", "#25: its label changed"):
            self.assertIn(words, said)
        self.assertEqual(hub.dispatched, ["publish.yml"])

    def test_only_the_owner_on_our_own_issue(self):
        today.main(self.hub.at)
        number = next(n for n, i in self.hub.issues.items() if i["body"].startswith(today.MARK))
        good = self.hub.says(number, "merge A", OWNER, "OWNER")
        self.assertTrue(merge.allowed(good))
        with_comment = lambda **more: {**good, "comment": {**good["comment"], **more}}
        with_issue = lambda **more: {**good, "issue": {**good["issue"], **more}}
        for wrong in (with_comment(user=person("owner", 5)), with_comment(author_association="COLLABORATOR"), with_comment(user={**OWNER, "type": "Bot"}), {**good, "action": "edited"},
                      with_issue(user=READER), with_issue(body="Today\n" + good["issue"]["body"]), with_issue(state="closed"), with_issue(pull_request={"url": "x"})):
            self.assertFalse(merge.allowed(wrong))

    def test_a_record_that_is_down_is_nowhere(self):
        hub = self.hub
        hub.pull(7, self.folder())
        hub.later(minutes=1)
        hub.api("pulls/7/merge", "PUT", {"sha": hub.pulls[7]["head"]["sha"], "commit_title": "x"})
        self.sync()
        book, empty = {"reads": [], "draws": [], "holds": [{"source": BOISE, "held": True, "at": "2026-12-26T09:00:00Z"}]}, {"reads": [], "draws": [], "holds": []}
        self.assertEqual([c[1] for c in read.published(empty, 200)], [BOISE])
        self.assertEqual(list(read.published(book, 200)), [])
        import graph
        shown = lambda b, before=None: live.build(hub.at, before or {}, "", [], graph.merged(), b, lambda: 0)[0]
        self.assertEqual((len(shown(empty)["new"]), shown(empty)["counts"]["lit"]), (1, 1))
        self.assertEqual((shown(book, shown(empty))["new"], shown(book)["counts"]["lit"]), ([], 0))
        with unittest.mock.patch.object(published, "PAUSE", 0):
            with unittest.mock.patch.object(ledger, "newest", return_value=book):
                published.announce(hub.at)
            self.assertNotIn(7, hub.comments)
            published.announce(hub.at)
            self.assertIn("is on the map", hub.last(7))

    def test_words_that_are_not_an_order(self):
        for words in ("merge", "please merge A", "merge A\nmerge B", "merge D", "merge A except bob", "hold ../../engine", "hold id/boise; rm -rf /", "hold"):
            self.assertFalse(merge.ASKED.fullmatch(words) or merge.DOWN.fullmatch(words), words)
        self.assertEqual(merge.ASKED.fullmatch("merge b except 214, #215 and 216")[2], "214, #215 and 216")

    def test_a_record_comes_down_and_back(self):
        self.hub.push(self.folder())
        today.main(self.hub.at)
        number = self.order(f"hold https://civic.sh/{BOISE}")
        self.assertIn("comes off the site", self.hub.last(number))
        self.assertEqual(ledger.held(ledger.newest()), [BOISE])
        self.assertIn("**Taken down now:** id/boise/budget", self.hub.issues[number]["body"])
        self.assertIn("down already", self.hub.last(self.order(f"hold {BOISE}")))
        self.assertIn("no record at", self.hub.last(self.order("hold id/nowhere/budget")))
        self.hub.push({"places/wa/payments/source.json": "{}"})
        self.assertIn("would stop the whole site from publishing", self.hub.last(self.order("hold wa/payments")))
        self.assertEqual(ledger.held(ledger.newest()), [BOISE])
        self.order(f"release {BOISE}")
        self.assertEqual(ledger.held(ledger.newest()), [])
        self.assertEqual(self.hub.dispatched, ["publish.yml"] * 2)

    def test_everybody_who_went_on_together_hears(self):
        hub = self.hub
        for n, town in enumerate(("nampa", "caldwell", "lewiston"), 30):
            hub.pull(n, self.folder(f"id/{town}/budget"), person(town, n))
            hub.later(minutes=1)
            hub.api(f"pulls/{n}/merge", "PUT", {"sha": hub.pulls[n]["head"]["sha"], "commit_title": "x"})
        self.sync()
        hub.pull(33, self.folder("id/moscow/budget"), person("moscow", 33))
        hub.api("pulls/33/merge", "PUT", {"sha": hub.pulls[33]["head"]["sha"], "commit_title": "x"})     # After this build began.
        hub.pull(34, {"places/id/nampa/budget/notes.json": "[]"}, person("fixer", 34), update=True)       # And so was this change to a record that was in it.
        hub.api("pulls/34/merge", "PUT", {"sha": hub.pulls[34]["head"]["sha"], "commit_title": "x"})
        with unittest.mock.patch.object(published, "PAUSE", 0):
            published.announce(hub.at)
            self.assertEqual([n for n in range(30, 35) if "on the map" in hub.labels(n)], [30, 31, 32])
            self.assertIn("You are the 2nd person", hub.last(31))
            self.sync()
            published.announce(hub.at)
        self.assertIn("on the map", hub.labels(33))
        self.assertIn("**Nampa, Idaho is up to date.** https://civic.sh/id/nampa/budget", hub.last(34))
        self.assertTrue(all(len(hub.comments[n]) == 1 for n in range(30, 35)))


if __name__ == "__main__":
    unittest.main()
