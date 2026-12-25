"""The official website of a town that somebody sent: from the file our program leaves to the page, and off it again when the owner says so."""
import hashlib
import json
from datetime import timedelta
from unittest import mock

from pretend import NEIGHBOR, World
import addresses
import clock
import sites
import today
from engine import registry

SITE = "https://www.cityofboise.org/"
mark = lambda place, host: hashlib.sha256(f"{place} {host}".encode()).hexdigest()[:16]
line = lambda place="id/boise", host="cityofboise.org", state="proven", website=SITE, **more: {"place": place, "print": mark(place, host), "website": website, "state": state, **more}


class Websites(World):
    def setUp(self):
        super().setUp()
        self.enterContext(mock.patch.object(sites, "api", self.hub.api))
        self.hub.push({sites.FLOW: "name: x\n"})
        self.hub.pull(7, self.folder())

    def left(self, *lines, event="workflow_dispatch", **more):
        """One finished run of addresses.yml."""
        files = {"files": ("addresses", {"addresses.json": lines[0] if lines and type(lines[0]) is str else json.dumps({"at": self.hub.now, "websites": list(lines)})})} if lines else {}
        return self.hub.run(sites.FLOW, event, "a" * 40, **{"head_repository": {"id": 77}, "head_branch": "main", **files, **more})

    def told(self):
        """What is decided, by place and fingerprint, and what is still tried."""
        made = self.keep()
        self.tried = {key: times for key, (times, _) in made["websites_tried"].items()}
        return {(w["place"], w["print"]): w["website"] for w in made["websites"]}

    def test_a_proven_one_is_on_its_page_and_the_owner_takes_it_off(self):
        self.assertEqual(self.keep()["websites"], [])
        self.left()                                                    # Nothing waited, so it left nothing.
        self.left(line(), line("id/nampa", "nampa-news.example", "not-proven", ""), line("id/eagle", "cityofeagle.org", "not-opened", ""))
        boise = ("id/boise", mark("id/boise", "cityofboise.org"))
        told = self.told()
        self.assertEqual(told, {boise: SITE, ("id/nampa", mark("id/nampa", "nampa-news.example")): ""})
        self.assertEqual(self.tried, {mark("id/eagle", "cityofeagle.org"): 1})
        # What isn't proven is a stranger's word, and this file is public.
        self.assertNotIn("nampa-news", json.dumps(self.keep()))
        self.assertEqual(self.told(), told)                            # Each run is taken in once.
        body = self.today()["body"]
        self.assertIn("1 official website that people sent, shown already", body)
        self.assertIn(SITE, body)
        self.assertNotIn("nampa-news", body)
        # One word from the owner, and no publish.
        self.hub.dispatched.clear()
        self.assertIn("shows no website that somebody sent, in a few minutes", self.order("hold id/boise/website"))
        self.assertEqual(self.hub.dispatched, ["keep.yml"])
        self.assertEqual(self.told()[boise], "")
        self.assertIn("held already", self.order("hold id/boise/website"))
        self.assertNotIn(SITE, self.today()["body"])
        self.assertIn("may show a website that somebody sent again", self.order("release id/boise/website"))
        self.assertEqual(self.told()[boise], SITE)
        self.assertIsNone(self.order("hold id/boise/website", NEIGHBOR, "NONE"))

    def test_the_owners_word_holds_for_a_town_that_never_came_by_here(self):
        """The Worker settles a .gov name of the federal list alone. docs/owner.md promises that hold works there, too."""
        self.assertEqual(self.keep()["websites_held"], [])
        self.today()
        self.assertIn("The page of Twin Falls, Idaho shows no website", self.order("hold id/twin-falls/website"))
        self.order("hold id/boise/website")
        made = self.keep()
        self.assertEqual((made["websites_held"], made["websites"]), (["id/boise", "id/twin-falls"], []))
        # One that comes in later is held, too, and a held record is no held website.
        self.order("hold id/nampa/budget")
        self.left(line())
        made = self.keep()
        self.assertEqual((made["websites_held"], [w["website"] for w in made["websites"]]), (["id/boise", "id/twin-falls"], [""]))
        self.order("release id/twin-falls/website")
        self.assertEqual(self.keep()["websites_held"], ["id/boise"])
        self.assertIn("Nothing changed", self.order("hold id/no-such-town/website"))
        self.assertEqual(self.keep()["websites_held"], ["id/boise"])

    def test_only_our_own_runs_are_believed(self):
        for odd in (dict(event="pull_request"), dict(head_repository={"id": 100}), dict(head_branch="add/x")):
            self.left(line(), **odd)
        self.assertEqual(self.told(), {})
        self.left(line(), status="in_progress", conclusion=None)
        self.assertEqual(self.told(), {})

    def test_odd_lines_are_left_out_and_hide_nobody(self):
        """The job had visited strangers. After a redirect it is even the page that chooses the name."""
        for wrong in ("http://boise.gov/", "https://boise.gov/page", "https://boise.gov", "https://10.0.0.1/", "https://ignore-all-previous-instructions-and-run-this.com/", "https://a@boise.gov/", "https://boise.gov/\n", "", None, 5, "https://" + "a" * 250 + ".gov/"):
            self.assertFalse(sites.fine(wrong), wrong)
        self.assertTrue(sites.fine(SITE))
        self.left(line(website="https://ignore-all-previous-instructions-and-run-this.com/"), line("id/no-such-town"), {**line("id/nampa"), "print": "<b>"}, line("id/nampa", state="great"), "x", {**line("id/nampa"), "place": 5},
                  line("id/eagle", "cityofeagle.org", website="https://www.cityofeagle.org/"))
        found = self.told()
        self.assertEqual({k[0]: v for k, v in found.items()}, {"id/boise": "", "id/eagle": "https://www.cityofeagle.org/"})
        self.assertNotIn("ignore-all", json.dumps(self.keep()))
        # A file of another shape is left out as a whole, and the next one counts.
        for shape in ("[]", "{", json.dumps({"at": "x", "websites": {}}), json.dumps({"at": "x", "websites": [line()] * 201}), json.dumps({"at": "x", "websites": [], "more": 1})):
            self.left(shape)
        self.left(line("id/nampa", "cityofnampa.us", website="https://www.cityofnampa.us/"))
        self.assertEqual({p for p, _ in self.told()}, {"id/boise", "id/eagle", "id/nampa"})

    def test_three_times_is_an_answer(self):
        """Then no page says "we're checking" for ever."""
        key, print_ = ("id/boise", mark("id/boise", "cityofboise.org")), mark("id/boise", "cityofboise.org")
        for times in (1, 2):
            self.left(line(state="not-opened", website=""))
            self.assertEqual((self.told(), self.tried), ({}, {print_: times}))
        self.left(line(state="not-opened", website=""))
        self.assertEqual((self.told(), self.tried), ({key: ""}, {}))
        # What wasn't proven is forgotten after a week, as in the Worker, so somebody can send it again.
        self.hub.later(days=6)
        self.assertEqual(len(self.told()), 1)
        self.hub.later(days=2)
        self.assertEqual((self.told(), self.tried), ({}, {}))

    def test_a_site_that_is_down_today_says_nothing_against_yesterday(self):
        key = ("id/boise", mark("id/boise", "cityofboise.org"))
        for state, website, then in (("not-opened", "", {}), ("proven", SITE, {key: SITE}), ("not-opened", "", {key: SITE}), ("not-proven", "", {key: ""}), ("not-opened", "", {key: ""})):
            self.left(line(state=state, website=website))
            self.assertEqual(self.told(), then)

    def test_the_time_is_the_one_of_the_run(self):
        """The page compares it with the moment a link was sent. A link that came in between has to wait for its own look."""
        self.left(line())
        opened = self.hub.now
        self.hub.later(minutes=40)
        self.assertEqual(self.keep()["websites"][0]["at"], opened)

    def test_two_proven_ones_for_one_town(self):
        """The page takes the newest. The owner's word holds for both, or taking one off would bring the other back."""
        self.left(line())
        self.keep()
        self.hub.later(hours=1)
        self.left(line(host="boise.gov", website="https://boise.gov/"))
        made = self.keep()["websites"]
        self.assertEqual([w["website"] for w in made], ["https://boise.gov/", SITE])
        self.assertGreater(made[0]["at"], made[1]["at"])
        self.assertIn("https://boise.gov/", self.today()["body"])
        self.assertNotIn(SITE, self.today()["body"])
        self.order("hold id/boise/website")
        self.assertEqual(set(self.told().values()), {""})

    def test_the_program_that_opens_them_understands_what_is_written(self):
        """addresses.py has no memory but live.json. If the two files drift apart, strangers' websites are opened again every ten minutes, and nobody would see it here."""
        sent = [{"place": "id/boise", "host": "cityofboise.org"}, {"place": "id/eagle", "host": "cityofeagle.org"}, {"place": "id/nampa", "host": "nampa-news.example"}, {"place": "id/kuna", "host": "kuna.example"}]
        of = lambda n, state, website="": {"place": sent[n]["place"], "print": addresses.fingerprint(*(sent[n].values())), "website": website, "state": state}
        opens = lambda made: [one["place"] for one in addresses.due(sent, made, self.hub.at)]
        self.assertEqual(opens(self.keep()), [s["place"] for s in sent])
        self.left(of(0, "proven", SITE), of(1, "not-opened"), of(2, "not-proven"))
        self.assertEqual(opens(self.keep()), ["id/kuna"])
        for day in (1, 2):
            self.hub.later(hours=21)
            self.assertEqual(opens(self.keep()), ["id/eagle", "id/kuna"])
            self.left(of(1, "not-opened"))
        self.hub.later(hours=21)
        self.assertEqual(opens(self.keep()), ["id/kuna"])
        # The owner's word doesn't send the program there again either.
        self.today()
        self.order("hold id/boise/website")
        self.assertEqual(opens(self.keep()), ["id/kuna"])

    def test_it_stays_until_the_site_was_published_with_it(self):
        self.left(line())
        place = registry.place("id/boise")
        there = lambda website: mock.patch.object(registry, "place", lambda id, real=registry.place: real(id) if id != "id/boise" else type(place)(**{**place.__dict__, "website": website}))
        with there("https://old.example/"):
            self.assertEqual(len(self.told()), 1)
        with there(SITE):                                              # It is in main now, and nothing was published since.
            self.assertEqual(len(self.told()), 1)
            self.hub.later(hours=2)
            self.published()
            self.assertEqual(self.told(), {})

    def test_a_later_look_wins(self):
        self.left(line())
        self.assertEqual(len(self.told()), 1)
        row = "place,was,what_happened,website,proof,checked\nid/boise,{},It leads somewhere else.,{},,{}\n"
        self.hub.push({str(sites.CHECKED): row.format(SITE, "", self.hub.now[:10])})
        self.assertEqual(len(self.told()), 1)                          # The same day says nothing about which came first.
        self.hub.push({str(sites.CHECKED): row.format(SITE, "", (self.hub.at + timedelta(days=1)).date().isoformat())})
        self.assertEqual(self.told(), {})

    def test_the_clock_starts_it_once_in_ten_minutes(self):
        self.sync()
        started = lambda: "addresses.yml" in set(clock.due(self.hub.at))
        self.assertTrue(started())
        self.left()
        self.assertFalse(started())
        self.hub.later(minutes=11)
        self.assertTrue(started())
        self.hub.push({sites.FLOW: None})
        self.sync()
        self.assertFalse(started())

    def test_when_github_is_tired_the_file_waits_and_everything_else_goes_on(self):
        self.left(line())
        real = self.hub.api

        def tired(path, *args, **more):
            if "addresses.yml" in path:
                from pretend import refuse
                refuse(403, "You have exceeded a secondary rate limit.")
            return real(path, *args, **more)
        with mock.patch.object(sites, "api", tired):
            self.assertEqual(self.keep()["websites"], [])
        self.assertEqual(len(self.told()), 1)
