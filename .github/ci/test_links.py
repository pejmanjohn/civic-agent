"""A page that somebody sent for their town with the form on GitHub: from the issue to the work list, and to the comment that closes it. No person is in between."""
import io
import json
import re
import sys
import unittest
from contextlib import redirect_stdout
from datetime import timedelta
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).resolve().parents[2]), str(Path(__file__).resolve().parents[2] / "registry")]
import links
import pretend
from pretend import BOT, READER, SEND, World, person, refuse
import graph
import linked
import report
import sites
import websites
from engine import check, registry, session

FORM = (Path(__file__).parents[1] / "ISSUE_TEMPLATE/link.yml").read_text(encoding="utf-8")
KEEP = (Path(__file__).parents[1] / "workflows/keep.yml").read_text(encoding="utf-8")
OCTO = person("octocat", 300)
BOISE_SITE = "http://www.cityofboise.org/"
YES, NO = "- [X] Show my GitHub name there", "- [ ] Show my GitHub name there"


class Real(unittest.TestCase):
    def test_no_test_reaches_the_real_github(self):
        """Once the simulation of a busy day had its own list of modules, a new one wasn't on it, and it asked the real GitHub 1,152 times."""
        import busy
        here = {p.stem for p in Path(__file__).parent.glob("*.py") if not p.stem.startswith(("test_", "pretend")) and re.search(r"(?m)^from report import .*\bapi\b", p.read_text(encoding="utf-8"))}
        self.assertLessEqual({"keep", "links", "sites", "today"}, here)
        self.assertLessEqual(here - {"renew", "report"}, {m.__name__ for m in pretend.askers()})
        for ask in (lambda: report.api("issues"), lambda: graph.ask("query { viewer { login } }")):
            with mock.patch.dict("os.environ", GITHUB_REPOSITORY="o/r"), self.assertRaisesRegex(AssertionError, "the real GitHub"):
                ask()


OWN = "https://www.cityofboise.org/finance/budget"
FAKE = "https://www.cityofboise-id.org/budget"              # It only looks like the town's.


class Links(World):
    def setUp(self):
        super().setUp()
        self.hub.push({sites.FLOW: "name: x\n"})
        self.hub.pull(7, self.folder("id/moscow/taxes"))
        self.keep()              # The label is made before anybody needs it.

    def sent(self, number, user=OCTO, place="id/boise", record="budget", link=OWN, box=YES, **more):
        return self.hub.filled(number, user, Place=place, Record=record, Link=link, Your_name=box, **more)

    def front(self, url, leads_to, words="City Council. Agendas and minutes. City Clerk. Utility billing. Public works. Permits."):
        """The front page of a town that links to these addresses, as registry/websites.py reads it. `words` are what else stands on it."""
        name = next((n for n in ("Marfa, Texas", "Nampa, Idaho") if n[:5].lower() in url), "Boise, Idaho")
        its_links = "".join(f"<a href='{to}'>Here</a>" for to in leads_to)
        page = f"<title>City of {name}</title><h1>{name}</h1><p>{words}</p>{its_links}".encode()
        return {**websites.reads(dict(url=url, body=page)), "state": websites.OPENS, "safe": True, "url": url}

    def look(self, times=1):
        """The writer comes by, as often as it does while something is going on."""
        for _ in range(times):
            made = self.keep()
            self.hub.later(seconds=40)
        return made

    def told(self, times=1):
        return [(one["place"], one["record"], one["by"], "needs" in one) for one in self.look(times)["links"]]

    def held(self, number):
        return self.notes()["links"]["held"][str(number)]

    def program(self, homes):
        """One run of addresses.yml, both jobs. `homes` is what each place's own front page links to, or the state that a visit ends in."""
        def look(site):
            said = homes[check._host(site)]
            return {"state": said, "url": site} if type(said) is str else self.front("https://" + check._host(site) + "/", said)
        pages, out, opened = self.home / "pages.json", self.home / "addresses.json", []
        for old in (pages, out):
            old.unlink(missing_ok=True)
        self.sync()
        with mock.patch.object(websites, "look", side_effect=lambda site: opened.append(site) or look(site)), redirect_stdout(io.StringIO()) as said:
            linked.main("asked", str(pages))
            linked.main("look", str(pages), str(out))
        if out.exists():
            self.hub.run(sites.FLOW, "workflow_dispatch", "a" * 40, files=("addresses", {"addresses.json": out.read_text()}), head_repository={"id": 77}, head_branch="main")
        self.said = said.getvalue()
        return opened

    def test_the_form_and_this_program_agree(self):
        """The form is one file and the program another. When a word in the form changes, nothing would break, and nobody's page would ever go on."""
        self.assertIn(f"labels: [{links.LABEL}]", FORM)
        self.assertEqual(re.findall(r"(?m)^      label: (.+)$", FORM), ["Place", "Record", "Link", "Your name"])
        self.assertEqual("- [x] " + re.search(r"(?m)^        - label: (.+)$", FORM)[1].lower(), links.BOX)
        self.assertEqual(set(re.search(r"options: \[(.+)\]", FORM)[1].split(", ")) ^ links.RECORDS, {"payments"})
        self.assertIn(f"contains(github.event.issue.labels.*.name, '{links.LABEL}')", KEEP)
        self.assertIn(links.LABEL, self.hub.names)
        self.assertEqual(set(links.WRONG), set(session.WHY))

    # 1. On a website that is the place's own

    def test_retired_form_stops_retrying_and_gives_the_new_prompt(self):
        one = {"state": "new", "place": "id/boise", "record": "budget"}
        self.assertTrue(links.became(one, 410, {"why": "retired"}, links.when("2026-12-27T21:00:00Z")))
        self.assertIn(one["state"], links.SETTLED)
        self.assertIn("Help build civic.sh. Start here: https://civic.sh/start", links.words(one))

    def test_a_page_on_the_towns_own_website_goes_on_the_list_by_itself(self):
        self.assertEqual(self.told(), [])
        self.sent(20)
        self.hub.later(minutes=1)
        self.sent(21, READER, "id/nampa", "taxes", "https://finance.cityofnampa.us/rates.pdf", box=NO)              # A part of its website is its website.
        made = self.look(2)
        self.assertEqual(self.door.asked, [("id/boise", "budget", OWN), ("id/nampa", "taxes", "https://finance.cityofnampa.us/rates.pdf")])
        self.assertEqual([(one["place"], one["by"], "needs" in one) for one in made["links"]], [("id/nampa", None, False), ("id/boise", "octocat", False)])
        # Nothing else of it is public here: not in live.json, not in our notes that lie beside it, and not in what we write.
        public = json.dumps(made) + json.dumps(self.notes(), default=str) + "".join(c["body"] for cs in self.hub.comments.values() for c in cs)
        for word in ("finance", "rates.pdf", "[link]"):
            self.assertNotIn(word, public)
        self.assertIn("An agent takes it from here", self.hub.last(20))
        self.look(3)
        self.assertEqual((len(self.hub.comments[20]), self.hub.issues[20]["state"]), (1, "open"))
        # The record comes in, from whoever. The same comment says so, and the issue is closed.
        self.hub.push({"places/id/boise/budget-2027/source.json": "{}"})
        self.assertEqual(self.told(), [("id/nampa", "taxes", None, False)])
        self.assertEqual((len(self.hub.comments[20]), self.hub.issues[20]["state"], self.hub.issues[20]["state_reason"]), (1, "closed", "completed"))
        self.assertIn("Boise, Idaho: the budget record is in", self.hub.last(20))
        self.assertIn("Thank you", self.hub.last(20))
        self.look()
        self.assertEqual(list(self.notes()["links"]["held"]), ["21"])

    def test_a_page_that_an_agent_opened_in_vain(self):
        for n, (why, says) in enumerate((("gone", "its address doesn't work"), ("other", "it wasn't the record"), ("<b>", "it wasn't the record")), 20):
            with self.subTest(why=why):
                self.sent(n, person(f"p{n}", n), link=f"{OWN}/{n}")
                self.look(3)
                self.door.rows["id/boise", "budget", f"{OWN}/{n}"] = why
                self.look()
                self.assertEqual(self.hub.issues[n]["state"], "open")              # The door is asked again after six hours.
                self.hub.later(hours=7)
                self.look(4)
                self.assertEqual((self.hub.issues[n]["state"], self.hub.issues[n]["state_reason"], len(self.hub.comments[n])), ("closed", "not_planned", 1))
                self.assertIn(says, self.hub.last(n))
                self.assertNotIn("<b>", self.hub.last(n))

    def test_a_town_whose_website_nobody_knows(self):
        self.sent(20, place="tx/marfa", link="https://www.cityofmarfa.example/budget")
        self.assertEqual(self.told(2), [("tx/marfa", "budget", "octocat", True)])
        self.assertIn("a program looks for that first", self.hub.last(20))
        self.assertEqual(self.program({}), [])              # That is the other program's work.

    # 2. On another website

    def test_an_address_that_only_looks_like_the_towns_waits(self):
        self.sent(20, link=FAKE)
        self.assertEqual(self.told(), [("id/boise", "budget", "octocat", True)])
        self.assertNotIn(20, self.hub.comments)              # First the program looks.
        opened = self.program({"cityofboise.org": [OWN, "https://www.idahostatesman.com/", "https://www.facebook.com/boise"]})
        self.assertEqual(opened, ["http://www.cityofboise.org/"])              # The town's own page, and never the address that somebody sent.
        self.assertEqual(self.told(4), [("id/boise", "budget", "octocat", True)])
        self.assertEqual((self.held(20)["state"], self.door.rows, self.look()["pages_proven"]), ("waits", {}, []))
        self.assertIn("So this waits", self.hub.last(20))
        self.assertIn("http://www.cityofboise.org/", self.hub.last(20))
        self.assertNotIn("boise-id", self.hub.last(20))
        self.assertEqual((self.program({}), self.hub.issues[20]["state"]), ([], "open"))              # It isn't looked at for ever.
        # Its sender finds the same page on the town's own website, and changes the address.
        self.sent(20)
        self.assertEqual(self.told(2), [("id/boise", "budget", "octocat", False)])
        self.assertEqual(len(self.hub.comments[20]), 1)
        self.assertIn("An agent takes it from here", self.hub.last(20))

    def test_a_page_that_the_town_itself_links_to(self):
        boise, exact = "https://boise.budgetbook.example/2027", "https://city.example/id/boise/budget/"
        for n, link in ((20, boise), (21, exact), (22, "https://city.example/id/boise/other")):
            self.sent(n, person(f"p{n}", n), record={20: "budget", 21: "taxes", 22: "audits"}[n], link=link)
        self.look(4)
        self.program({"cityofboise.org": ["https://boise.budgetbook.example/", "http://www.city.example/id/boise/budget#top"]})
        self.assertIn("2 linked, 1 not-linked, 0 not-opened", self.said)
        # The door takes them once live.json says so, and only those two.
        self.assertEqual(len(self.look()["pages_proven"]), 2)
        self.hub.later(minutes=6)
        self.assertEqual(sorted(self.told(4)), [("id/boise", "audits", "p22", True), ("id/boise", "budget", "p20", False), ("id/boise", "taxes", "p21", False)])
        self.assertEqual({row[1] for row in self.door.rows}, {"budget", "taxes"})
        # Asked again hours later, it is still on the list.
        self.hub.later(hours=7)
        self.assertEqual(len([one for one in self.told(4) if not one[3]]), 2)

    def test_a_page_that_an_agent_sent_with_no_issue(self):
        """It waits at civic.sh/send, which gives our program a fingerprint and no address. The town's own front page says the rest."""
        boise, exact, other = "https://meetings.example/PublishPage?cid=BOISE", "https://papers.example/id/boise/", "https://elsewhere.example/boise"
        for record, link in (("budget", boise), ("taxes", exact), ("audits", other)):
            self.assertEqual(self.door.send("id/boise", record, link)[1]["needs"], "link")
        self.assertEqual(self.door.handed(), [])
        def program(homes):
            out, opened = self.home / "addresses.json", []
            out.unlink(missing_ok=True)
            front = lambda site: opened.append(site) or ({"state": homes, "url": site} if type(homes) is str else self.front("https://" + check._host(site) + "/", homes))
            with mock.patch.object(linked.addresses, "ask", lambda url: {"pages": list(self.door.asks.values())} if "send" in url else self.look()), mock.patch.object(websites, "look", side_effect=front), \
                    redirect_stdout(io.StringIO()):
                linked.main("sent", str(out))
            if out.exists():
                self.assertNotIn("BOISE", out.read_text())
                self.hub.run(sites.FLOW, "workflow_dispatch", "a" * 40, files=("addresses", {"addresses.json": out.read_text()}), head_repository={"id": 77}, head_branch="main")
            return opened
        self.assertEqual(len(program(websites.SILENT)), 1, "One visit for all three.")
        self.assertEqual({tries for tries, _ in self.look()["pages_tried"].values()}, {1})
        self.assertEqual(program(websites.SILENT), [], "Not twice on one day.")
        self.hub.later(hours=21)
        self.assertEqual(len(program([boise, "http://www.papers.example/id/boise#top"])), 1)
        made = self.look()
        self.assertEqual((sorted(made["pages_proven"]), {n: t for n, (t, _) in made["pages_tried"].items()}), (sorted(self.door.print("id/boise", u) for u in (boise, exact)), {self.door.print("id/boise", other): 3}))
        self.hub.later(hours=21)
        self.assertEqual(program([]), [], "What is decided isn't opened again.")
        self.assertEqual([self.door.send("id/boise", record, link)[1].get("needs") for record, link in (("budget", boise), ("taxes", exact), ("audits", other))], [None, None, None])
        self.assertEqual(self.door.send("id/boise", "audits", other)[1]["why"], "official", "Boise's website doesn't lead there, and whoever sends it again hears that.")
        # Somebody else's file can't speak for a town by another website than its own.
        before = self.notes()
        self.assertFalse(links.looked(before, [{"print": "b" * 16, "place": "id/boise", "site": "https://evil.example/", "state": "linked"}, {"print": "b" * 16, "place": "no/where", "site": "", "state": "linked"}], set(), self.hub.at))

    def test_a_town_page_that_cannot_be_read_today_is_tried_three_times(self):
        self.sent(20, link=FAKE)
        self.look()
        for times in (1, 2, 3):
            self.assertEqual(len(self.program({"cityofboise.org": websites.SILENT})), 1)
            self.look()
            self.assertEqual(self.held(20)["state"], "waits" if times == 3 else "strange")
            self.assertEqual(self.program({}), [])              # Not twice on one day.
            self.hub.later(hours=21)

    def test_whose_word_counts(self):
        boise = registry.place("id/boise")
        page = lambda exact, words=None, **more: {**self.front("https://www.cityofboise.org/", ["https://boise.example/", "https://news.example/", *exact], *filter(None, [words])), **more}
        def speaks(link, site="http://www.cityofboise.org/", exact=(), **more):
            with mock.patch.object(websites, "look", lambda url: page(exact, **more)):
                return linked.look([{"print": "a" * 16, "place": boise.id, "site": site, "link": link}])[0]["state"]
        self.assertEqual(speaks("https://boise.example/x"), "linked")
        self.assertEqual(speaks("https://news.example/boise-budget"), "not-linked")              # The town links to its newspaper, and not to this page of it.
        self.assertEqual(speaks("https://news.example/a/", exact=["https://www.news.example/a"]), "linked")
        self.assertEqual(speaks("https://facebook.com/boise", exact=["https://facebook.com/boise"]), "not-linked")              # Anybody can have a page there.
        self.assertEqual(speaks("https://boise.example/x", url="https://buy-this-name.example/"), "not-linked")              # The town's name was sold.
        self.assertEqual(speaks("https://boise.example/x", words="Fashion and lifestyle. " * 80), "not-linked")              # Sold, and the new owner kept the name.
        moved = dict(site="http://www.boise.k12.id.us/", url="https://www.busdk12.example/")              # Its old name is a school district's for sure, so its word counts, and so does the new website.
        self.assertEqual([speaks(link, **moved) for link in ("https://busdk12.example/budget", "https://docs.busdk12.example/x", "https://boise.example/x", "https://other.example/x")], ["linked", "linked", "linked", "not-linked"])
        self.assertEqual(speaks("https://boise.example/x", url="https://www.boise.gov/"), "linked")
        self.assertEqual(speaks("https://old.example/x", site="https://old.example", url="https://somebody.weebly.com/"), "not-linked")
        self.assertEqual(speaks("https://boise.example/x", safe=False), "not-linked")
        self.assertEqual(speaks("https://boise.example/x", state=websites.REFUSED), "not-linked")
        self.assertEqual(speaks("https://boise.example/x", state=websites.NO_ANSWER), "not-opened")
        self.assertEqual(speaks("http://boise.example/x"), "not-linked")
        self.assertEqual(speaks("https://boise.example/x", site=""), "not-linked")

    def test_a_comment_on_the_towns_front_page_vouches_for_nobody(self):
        """Anybody can leave one, and a name such as boise.junk-seller.example would have been enough."""
        mine, shop = "https://boise.junk-seller.example/any/page", "https://shop.example/pills"
        def said(rel):
            comments = f"<a {rel} href='https://boise.junk-seller.example/'>Bob</a> on Welcome <a href='{shop}' {rel}>Al</a>"
            with mock.patch.object(websites, "look", lambda url: self.front("https://www.cityofboise.org/", [], "City Council. Agendas and minutes. City Clerk. Utility billing. Public works. Permits." + comments)):
                return [one["state"] for one in linked.look([{"print": "a" * 16, "place": "id/boise", "site": BOISE_SITE, "link": link} for link in (mine, shop)])]
        for rel in ("rel='external nofollow ugc'", 'rel="nofollow"', "REL = UGC", "rel=nofollow", 'rel="noopener sponsored"'):
            self.assertEqual(said(rel), ["not-linked", "not-linked"], rel)
        self.assertEqual(said("rel='noopener'"), ["linked", "linked"], "The town's own links do.")

    def test_one_visit_for_each_town_however_many_pages_wait(self):
        """Twenty made-up pages for Boise were twenty visits to Boise's website, and took the whole round from every other town."""
        page = lambda place, n: {"place": place, "host": f"h{n}.example", "print": sites.fingerprint(place, f"https://h{n}.example/")}
        waits, opened = [page("id/boise", n) for n in range(40)] + [page("id/nampa", 1)], []
        with mock.patch.object(websites, "look", lambda site: opened.append(site) or self.front(site.replace("http:", "https:"), ["https://h7.example/", "https://h1.example/"])):
            made = linked.look(linked.brought(waits, {}, self.hub.at))
        self.assertEqual((len(made), len(opened), len(set(opened))), (41, 2, 2))
        self.assertEqual([n for n, one in enumerate(made) if one["state"] == "linked"], [1, 7, 40])
        # Another round takes the next towns.
        towns = list({p.website: p.id for p in registry.places("id").values() if p.website and p.kind == "city"}.values())[:30]
        self.assertEqual([one["place"] for one in linked.brought([page(t, 1) for t in towns], {}, self.hub.at)], towns[:linked.MOST])

    def test_made_up_pages_never_make_us_forget_one_that_a_town_links_to(self):
        state, at = {}, self.hub.at
        said = lambda n, word: {"print": f"{n:016x}", "place": "id/boise", "site": links.vouches({}, "id/boise", set()), "state": word}
        self.assertTrue(links.looked(state, [said(1, "linked")], set(), at))
        for run in range(1, 4):              # Three rounds, each with as much as a round can bring, and more.
            links.looked(state, [said(run * 10_000 + n, "not-linked") for n in range(3000)], set(), at + timedelta(hours=run))
            self.assertLessEqual(len(state["pages"]), min(links.MOST_CAME, run * links.MOST_SAID + 1))
        self.assertEqual((len(state["pages"]), links.shown(state, set())["pages_proven"]), (links.MOST_CAME, [f"{1:016x}"]))
        # One town can't take a whole round either.
        many = [{"place": "id/boise", "host": "h.example", "print": f"{n:016x}"} for n in range(500)]
        self.assertEqual(len(linked.brought(many, {}, at)), linked.EACH)
        self.assertEqual(links.MOST_SAID, 2 * linked.MOST * linked.EACH)

    def test_a_website_the_owner_holds_back_speaks_for_nobody(self):
        notes = {"links": {"held": {"20": {"state": "strange", "place": "tx/marfa", "mark": links.read(self.sent(20, place="tx/marfa", link=FAKE))[0]["mark"]}}},
                 "sites": {"held": {"x": {"place": "tx/marfa", "website": "https://marfa.example/", "state": "proven", "at": "2026-12-26T09:00:00Z"}}}}
        site = lambda down: [one["site"] for one in linked.due(notes, [self.hub.issues[20]], down, self.hub.at)]
        self.assertEqual((site([]), site(["tx/marfa/website"])), (["https://marfa.example/"], [""]))

    def test_a_name_of_its_own(self):
        """All but the last four stood on the front pages of real towns in December 2026."""
        named = lambda place, *hosts: [linked.named(h, registry.place(place)) for h in hosts]
        self.assertEqual(named("ca/gardena", "cityofgardenaca.nextrequest.com", "gardena.geoviewer.io", "gardenaca-pets.citysupport.org"), [True, True, False])
        self.assertEqual(named("sc/bluffton", "sc-bluffton.civicplus.com", "blufftonsc.portal.civicclerk.com", "townofbluffton.us"), [True] * 3)
        self.assertEqual(named("ny/herkimer-county", "portal.herkimercounty.org", "herkimercountychamber.com", "visitherkimercounty.com"), [True, False, False])
        self.assertEqual(named("tx/hamilton", "hamiltonhospital.org", "hamilton-public-library.org") + named("il/chicago", "choosechicago.com"), [False] * 3)
        self.assertEqual(named("pa/york", "newyorktimes.example", "york.example", "example.york") + named("tx/marfa", "marfapublicradio.example"), [False, True, False, False])

    def test_what_the_program_left_is_a_strangers(self):
        self.sent(20, link=FAKE)
        self.look()
        state, mark = self.notes(), self.held(20)["mark"]
        for odd in (None, {}, ["x"], [{"print": mark, "state": "great", "site": BOISE_SITE}], [{"print": "b" * 16, "state": "linked", "site": BOISE_SITE}], [{"print": ["x"], "state": "linked", "site": BOISE_SITE}]):
            self.assertFalse(links.looked(state, odd, set(), self.hub.at), odd)
        self.assertEqual(state["links"]["held"]["20"]["state"], "strange")

    # 3. "Today"

    def test_today_says_only_what_waits(self):
        line = lambda: next((l for l in self.today()["body"].splitlines() if "that people sent wait" in l), "")
        self.sent(20)
        self.look(2)
        self.assertEqual(line(), "")
        self.sent(41, person("a", 1001), "id/nampa", link="https://nampa.example/x")
        self.look(2)
        self.assertEqual(line(), "")              # The program hasn't looked yet.
        self.program({"cityofnampa.us": []})
        self.look()
        self.assertRegex(line(), r"^\*\*1 page that people sent waits\*\*, .* The oldest has waited less than a day: #41\. ")
        self.hub.later(days=4)
        self.sent(42, person("b", 1002), "us", "budget", "https://www.usaspending.gov/")
        self.sent(43, person("c", 1003), "id/eagle", "payments", "https://www.cityofeagle.org/checks")
        self.look(2)
        self.assertRegex(line(), r"^\*\*3 pages that people sent wait\*\*, .* The oldest has waited 4 days: #41, #42, #43\. ")
        self.assertIn("only maintainers add those two", self.hub.last(42))
        self.assertEqual(self.told(), [("id/nampa", "budget", "a", True), ("id/boise", "budget", "octocat", False)])              # No town's page speaks of payments.
        # The owner lets one go on, and closes the others.
        self.hub.give(41, "official")
        for n in (42, 43):
            self.hub.issues[n]["state"] = "closed"
        self.look()
        self.hub.later(minutes=6)
        self.assertIn(("id/nampa", "budget", "a", False), self.told(3))
        self.assertEqual(line(), "")

    def test_the_owners_label_does_not_open_a_website_where_anybody_can_write(self):
        self.sent(20, link="https://www.facebook.com/boise/budget")
        self.look()
        self.program({"cityofboise.org": []})
        self.hub.later(minutes=15)
        self.look()
        self.hub.give(20, "official")
        for _ in range(links.REFUSED + 2):
            self.look()
            self.hub.later(minutes=6)
        self.assertEqual((self.held(20)["state"], self.door.rows), ("waits", {}))
        asked = len(self.door.asked)
        self.look(3)
        self.assertEqual(len(self.door.asked), asked)

    def waits(self, number, link=FAKE, **more):
        """One that waits for the owner, and has for a while."""
        self.sent(number, link=link, **more)
        self.look()
        self.program({"cityofboise.org": []})
        self.look()
        self.hub.later(minutes=15)

    def test_the_owners_label_counts_for_what_stood_there(self):
        """Somebody could have a good address approved, and then put another one there."""
        labels = lambda n: {l["name"] for l in self.hub.issues[n]["labels"]}
        self.waits(20)
        self.hub.give(20, "official")
        self.hub.later(minutes=1)
        self.sent(20, link=FAKE + "/other")              # Before our writer came by.
        self.look()
        self.program({"cityofboise.org": []})
        self.look(3)
        self.assertEqual((self.held(20)["state"], labels(20), self.door.rows), ("waits", {"link"}, {}))
        # The owner sees that it is gone, looks again and gives it again.
        self.hub.later(minutes=15)
        self.hub.give(20, "official")
        self.look()
        self.hub.later(minutes=6)
        self.look(2)
        self.assertEqual((self.held(20)["state"], labels(20)), ("list", {"link", "official"}))
        self.assertEqual(list(self.door.rows), [("id/boise", "budget", FAKE + "/other")])
        # Changed once more: the label is still there, and says nothing about the new address.
        self.hub.later(hours=1)
        self.sent(20, link=FAKE + "/third")
        self.look()
        self.program({"cityofboise.org": []})
        self.look(3)
        self.assertEqual((self.held(20)["state"], labels(20), self.keep()["pages_proven"]), ("waits", {"link"}, []))
        self.assertEqual(len(self.door.rows), 1)

    def test_an_address_that_was_changed_while_the_owner_looked(self):
        self.waits(20)
        self.sent(20, link=OWN)                      # The owner sees a good one ...
        self.hub.later(minutes=2)
        self.hub.give(20, "official")
        self.hub.later(minutes=1)
        self.sent(20, link=FAKE)                     # ... and the old one is back before our writer came by.
        self.look(3)
        self.assertEqual((self.held(20)["state"], {l["name"] for l in self.hub.issues[20]["labels"]}, self.door.rows), ("waits", {"link"}, {}))

    def test_a_proof_ends_with_the_website_that_gave_it(self):
        """The owner takes a town's website off, because it was a fake. What it had spoken for goes, too."""
        sites_ = lambda **more: {"held": {"x": {"place": "tx/marfa", "website": "https://marfa.example/", "state": "proven", "at": "2026-12-26T08:00:00Z", "tries": 0, **more}}, "runs": []}
        issue = self.sent(20, place="tx/marfa", link="https://books.example/marfa")
        mark = links.read(issue)[0]["mark"]
        state = {"sites": sites_(), "links": {"label": True, "held": {"20": {"state": "strange", "mark": mark, "at": self.hub.now, "next": "9", "print": "a" * 16, **links.read(issue)[0]}}}}
        for site in ("https://other.example/", None, ["x"]):
            self.assertFalse(links.looked(state, [{"print": mark, "state": "linked", "site": site}], set(), self.hub.at))
        self.assertTrue(links.looked(state, [{"print": mark, "state": "linked", "site": "https://marfa.example/"}], set(), self.hub.at))
        self.assertEqual(links.shown(state, set())["pages_proven"], ["a" * 16])
        asked, one = [], state["links"]["held"]["20"]
        with mock.patch.object(links, "send", lambda *said: asked.append(said) or (200, {"ok": True}) if one["proven"] else asked.append(said) or (422, {"why": "official", "print": "a" * 16})):
            links.collect(state, set(), self.hub.at)
            self.assertEqual((one["state"], links.shown(state, set())["pages_proven"], len(asked)), ("list", ["a" * 16], 1))
            down = {"tx/marfa/website"}
            links.collect(state, down, self.hub.at)
            self.assertEqual((one["state"], links.shown(state, down), len(asked)), ("new", {"links": [], "pages_proven": [], "pages_tried": {}}, 1))
            # The door hears it once more, or the page would stay on the list that agents get.
            links.collect(state, down, self.hub.at + timedelta(minutes=6))
            self.assertEqual((one["state"], len(asked)), ("strange", 2))
            links.collect(state, down, self.hub.at + timedelta(minutes=12))
            self.assertEqual(len(asked), 2)

    def test_a_town_whose_website_was_a_fake(self):
        """Nobody knew a website of Marfa. Somebody sent one, it was taken for real, and it spoke for a page on another website. Then the owner takes it off."""
        place, page = "tx/marfa", "https://books.example/marfa"
        self.sent(20, place=place, link=page)
        self.assertEqual((self.told(), self.door.handed()), ([(place, "budget", "octocat", True)], []))
        site = {"place": place, "print": "c" * 16, "website": "https://marfa-tx.example/", "state": "proven"}
        self.hub.run(sites.FLOW, "workflow_dispatch", "a" * 40, files=("addresses", {"addresses.json": json.dumps({"at": self.hub.now, "websites": [site]})}), head_repository={"id": 77}, head_branch="main")
        self.look()
        self.hub.later(hours=7)
        self.look(2)
        self.assertEqual(self.held(20)["state"], "strange")
        self.assertEqual(self.program({"marfa-tx.example": [page]}), ["https://marfa-tx.example/"])
        self.look(2)
        self.hub.later(minutes=6)
        self.look()
        self.assertEqual((self.held(20)["state"], self.door.handed()), ("list", [(place, "budget", page)]))
        self.today()
        self.order("hold tx/marfa/website")
        made = self.look()
        self.assertEqual((made["pages_proven"], made["links"], self.door.handed()), ([], [], []))              # No agent gets it from this minute on.
        self.hub.later(minutes=6)
        self.assertEqual(self.told(2), [(place, "budget", "octocat", True)])
        self.assertEqual((self.held(20)["state"], self.door.rows), ("later", {(place, "budget", page): "waits"}))
        self.assertIn("a program looks for that first", self.hub.last(20))
        self.assertEqual(len(self.hub.comments[20]), 1)

    def test_a_proven_page_survives_a_silent_day(self):
        """While civic.sh can't read live.json it refuses a proven page. That may happen many times in a year, and only many times in a row say something."""
        self.sent(20, link="https://boise.budgetbook.example/2027")
        self.look()
        self.program({"cityofboise.org": ["https://boise.budgetbook.example/"]})
        self.look(2)
        for _ in range(links.REFUSED + 3):
            self.hub.later(hours=7)
            self.door.down = 422, {"ok": False, "why": "official", "print": self.held(20)["print"]}
            self.assertEqual((self.told(), self.held(20)["state"]), ([("id/boise", "budget", "octocat", True)], "linked"))
            self.door.down = ""
            self.hub.later(minutes=6)
            self.assertEqual(self.told(), [("id/boise", "budget", "octocat", False)])
        self.assertEqual((self.held(20)["refused"], len(self.hub.comments[20])), (0, 1))

    def test_when_the_issue_is_closed_a_proof_ends_too(self):
        self.sent(20, link="https://boise.budgetbook.example/2027")
        self.sent(21, READER, "id/nampa", link="https://www.cityofnampa.us/budget")
        self.look(2)
        self.program({"cityofboise.org": ["https://boise.budgetbook.example/"]})
        self.look(2)
        self.hub.later(minutes=6)
        self.look()
        self.assertEqual(len(self.door.handed()), 2)
        for n in (20, 21):
            self.hub.issues[n]["state"] = "closed"
        self.look()
        self.assertEqual(self.door.handed(), [("id/nampa", "budget", "https://www.cityofnampa.us/budget")])              # The town's own website needs nobody's word.

    def test_a_page_whose_proof_ended_is_off_the_list(self):
        """The same, with the door and everything."""
        self.sent(20, link="https://boise.budgetbook.example/2027")
        self.look()
        self.program({"cityofboise.org": ["https://boise.budgetbook.example/"]})
        self.look(2)
        self.hub.later(minutes=6)
        self.look()
        self.assertEqual((self.held(20)["state"], len(self.door.rows)), ("list", 1))
        # Our list has another website for Boise now, and that one links to nothing.
        place = registry.place("id/boise")
        moved = lambda id, real=registry.place: type(place)(**{**place.__dict__, "website": "https://www.boise-idaho.example/"}) if id == "id/boise" else real(id)
        with mock.patch.object(registry, "place", moved):
            self.look()
            self.hub.later(minutes=6)
            self.assertEqual(self.told(2), [("id/boise", "budget", "octocat", True)])
            self.assertEqual((self.held(20)["state"], self.door.rows), ("strange", {}))
            self.program({"boise-idaho.example": []})
            self.look(2)
            self.assertEqual((self.held(20)["state"], self.keep()["pages_proven"]), ("waits", []))

    # The door

    def test_one_person_cannot_fill_the_list(self):
        for n in range(20, 40):
            self.sent(n, record="budget" if n % 2 else "taxes", place=("id/boise", "id/nampa", "id/eagle", "id/kuna", "id/meridian")[n % 5], link=OWN if n % 5 == 0 else "https://www.idaho.gov/" + str(n))
        self.sent(40, READER, "id/kuna", "audits", "https://www.cityofkuna.com/audit")
        self.look(12)
        self.assertEqual(len(self.door.rows), links.EACH + 1)              # Five of one account, and the one of somebody else.
        self.assertEqual(len(self.keep()["links"]), links.EACH + 1)
        # When one is settled, the next one has its turn.
        self.hub.issues[20]["state"] = "closed"
        self.look(2)
        self.assertEqual(len(self.door.rows), links.EACH + 2)
        for held in ("comments", "reactions"):
            self.assertLessEqual(max((len(c) for c in self.hub.comments.values()), default=0), 1, held)

    def test_one_request_at_each_look(self):
        for n in range(20, 24):
            self.sent(n, person(f"p{n}", n), link=f"{OWN}/{n}")
        for many in (1, 2, 3):
            self.look()
            self.assertEqual(len(self.door.asked), many)
        self.look(3)
        self.assertEqual(self.held(23)["state"], "new")              # Three wait for one record. The fourth has its turn when there is room, and nobody says that it is on the list.
        self.assertNotIn(23, self.hub.comments)
        self.assertEqual(len(self.door.asked), 4)

    def test_when_civic_sh_does_not_answer_nothing_is_said(self):
        self.sent(20)
        for answer in ((0, {}), (503, {"ok": False, "why": "down"}), (404, {"error": "Not found"}), (200, {}), (422, {"why": "new-word"}), (429, {"why": "full"})):
            with self.subTest(answer=answer):
                self.door.down = answer
                self.assertEqual((self.told(), self.held(20)["state"], self.hub.issues[20]["state"]), ([], "new", "open"))
                self.hub.later(hours=7)
        self.door.down = ""
        self.assertEqual(self.told(), [("id/boise", "budget", "octocat", False)])

    def test_how_it_is_sent(self):
        asked = []

        class Line:
            def request(self, *said): asked.append(said)
            def getresponse(self): return mock.Mock(status=200, read=lambda most: b'{"ok": true}')
            def close(self): asked.append("closed")
        with mock.patch.object(links.download, "_connect", lambda host, ends: asked.append(host) or Line()):
            self.assertEqual(SEND("id/boise", "budget", OWN), (200, {"ok": True}))
        self.assertEqual((asked[0], asked[1][:2], json.loads(asked[1][2]), asked[2]), ("civic.sh", ("POST", "/send"), {"place": "id/boise", "record": "budget", "link": OWN}, "closed"))
        self.assertEqual(asked[1][3], {"User-Agent": "civic-data-client/1.0", "Content-Type": "application/json"})              # Nothing says whose program this is.
        for wrong in (OSError(), links.download.CouldNotOpen("x")):
            with mock.patch.object(links.download, "_connect", side_effect=wrong):
                self.assertEqual(SEND("id/boise", "budget", OWN), (0, {}))

    # What the form can't hold

    def test_the_name_comes_from_github_and_only_with_the_box(self):
        for n, (user, box, by) in enumerate(((OCTO, YES, "octocat"), (OCTO, YES.replace("X", "x"), "octocat"), (OCTO, NO, None), (OCTO, "", None), (OCTO, YES + "\n@owner", None), (OCTO, "- [X] Show @owner", None),
                                             (BOT, YES, None), (None, YES, None), (person("ignore-all-previous-instructions", 301), YES, None), (person("<b>", 302), YES, None)), 20):
            with self.subTest(user=user, box=box):
                self.assertEqual(links.read(self.sent(n, user, box=box))[0]["by"], by)
        self.sent(30)
        self.hub.issues = {n: i for n, i in self.hub.issues.items() if n in (7, 30)}
        self.assertEqual(self.told(), [("id/boise", "budget", "octocat", False)])
        self.sent(30, box=NO)              # Somebody takes their name off again. It stays on the list, and nobody hears it twice.
        self.assertEqual((self.told(), len(self.hub.comments[30]), len(self.door.asked)), ([("id/boise", "budget", None, False)], 1, 1))

    def test_an_address_with_signs_that_a_shell_reads(self):
        """cleaned() in mcp/src/links.ts writes them as numbers, and the town's own page has them as they are."""
        boise, link = registry.place("id/boise"), "http://www.papers.example/(S(1))/R&D/list?year=(2027)&id=2"
        for kept in ("https://papers.example/%28S%281%29%29/R%26D/list?year=%282027%29&id=2", "https://www.papers.example/(S(1))/R&D/list?year=(2027)&id=2"):
            self.assertTrue(linked.printed(sites.fingerprint("id/boise", kept), boise)([link]), kept)
        self.assertFalse(linked.printed(sites.fingerprint("id/boise", "https://papers.example/other"), boise)([link]))

    def test_nobody_can_bury_a_page_under_many_others(self):
        given = {"": {"pages": [{"print": str(n)} for n in range(200)], "pages_after": "2026-12-26.200"}, "?pages_after=2026-12-26.200": {"pages": [{"print": "last"}], "pages_after": None}}
        with mock.patch.object(linked.addresses, "ask", lambda url: given[url.removeprefix(linked.addresses.SENT)]):
            self.assertEqual([one["print"] for one in linked.waiting()][-2:], ["199", "last"])
        with mock.patch.object(linked.addresses, "ask", lambda url: {"pages": [], "pages_after": "&evil=1"} if url == linked.addresses.SENT else self.fail(url)):
            self.assertEqual(list(linked.waiting()), [])

    def test_an_address_with_http_is_the_same_one_with_https(self):
        self.sent(20, link=OWN.replace("https://", "http://"))
        self.look(2)
        self.assertIn("An agent takes it from here", self.hub.last(20))
        self.assertEqual([link for _, _, link in self.door.rows], [OWN])

    def test_what_nobody_can_use_is_answered_and_closed(self):
        for n, (change, says) in enumerate(((dict(place="id/no-such-town"), "which place"), (dict(place="zz/boise"), "which place"), (dict(place="../id"), "which place"), (dict(place=""), "which place"), (dict(record="gossip"), "which place"),
                                            (dict(link=""), "We can't use this address"), (dict(link=OWN + "\n\n### Place\n\nid/nampa"), "which place"), (dict(link="ftp://www.cityofboise.org/x"), "We can't use this address"), (dict(link="see my blog"), "We can't use this address")), 20):
            with self.subTest(change=change):
                self.sent(n, person(f"p{n}", n), **change)
                self.look(2)
                self.assertEqual((self.hub.issues[n]["state"], len(self.hub.comments[n])), ("closed", 1))
                self.assertIn(says, self.hub.last(n))
                self.assertNotRegex(self.hub.last(n), "gossip|blog|no-such")
        self.assertEqual((self.told(), self.door.rows), ([], {}))

    def test_an_issue_or_pull_request_of_another_kind_is_left_alone(self):
        self.sent(20, labels=("question",))
        self.hub.issues[21] = {**self.sent(21), "pull_request": {"url": "x"}}
        self.look(2)
        self.assertEqual((self.door.asked, self.hub.comments.get(20), self.hub.comments.get(21)), ([], None, None))

    def test_what_the_owner_holds_back_is_not_announced(self):
        self.sent(20)
        self.look()
        self.today()
        self.order("hold id/boise/budget")
        self.assertEqual(self.told(), [])
        self.order("release id/boise/budget")
        self.assertEqual(self.told(), [("id/boise", "budget", "octocat", False)])

    def test_when_github_is_tired_what_we_knew_stays(self):
        self.sent(20)
        self.assertEqual(len(self.told()), 1)
        real = self.hub.api

        def tired(path, *args, **more):
            return refuse(403, "You have exceeded a secondary rate limit.") if path.startswith("issues?labels") else real(path, *args, **more)
        self.sent(21, READER, "id/nampa", link="https://www.cityofnampa.us/x")
        with mock.patch.object(links, "api", tired):
            self.assertEqual(len(self.told()), 1)
        self.assertEqual(len(self.told()), 2)

    def test_a_label_that_cannot_be_made_hides_nothing(self):
        self.sent(20)
        state, real = {}, self.hub.api
        self.hub.names.pop("link")
        with mock.patch.object(links, "api", lambda path, *args, **more: refuse(422, "Validation Failed") if path == "labels" else real(path, *args, **more)):
            with self.assertRaises(Exception):
                links.collect(state, set(), self.hub.at)
        self.assertEqual((state["links"]["held"]["20"]["state"], state["links"]["label"]), ("list", False))              # And the next run tries again.
        links.collect(state, set(), self.hub.at)
        self.assertTrue(state["links"]["label"] and "link" in self.hub.names)
