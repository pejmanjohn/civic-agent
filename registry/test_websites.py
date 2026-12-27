"""A dead address is never shown, and nothing is called dead that only turns our program away."""
import csv
import io
import json
import socket
import sys
import tempfile
import threading
import time
import unittest
from collections import defaultdict
from dataclasses import replace
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
import websites
from engine import registry

PAGE = b"<html><head><title>City of Riverton, Idaho</title></head><body><h1>Riverton</h1>City Council. Agendas. 83200</body></html>"


def web(pages):
    """`pages` says what each address answers: (status, body), or what goes wrong."""
    asked = []

    def ask(url, most=0):
        asked.append(url)
        found = pages.get(url, (404, b"")) if url.endswith("/robots.txt") else pages[url]
        if isinstance(found, str):
            raise websites.Trouble(found)
        return dict(status=found[0], url=url, body=found[1], safe=True, server="")
    return ask, asked


class LookTest(unittest.TestCase):
    def look(self, pages, url="https://riverton.example", known=False):
        ask, self.asked = web(pages)
        with mock.patch.object(websites, "ask", ask), mock.patch.object(websites, "exists", return_value=known), mock.patch.object(websites.time, "sleep"):
            return websites.look(url)["state"]

    def test_what_a_visit_can_end_in(self):
        home, rules = "https://riverton.example", "https://riverton.example/robots.txt"
        self.assertEqual(self.look({home: (200, PAGE)}), websites.OPENS)
        self.assertEqual(self.look({home: (403, b"")}), websites.REFUSED)
        self.assertEqual(self.look({home: (200, b"<title>Just a moment...</title>")}), websites.REFUSED)
        self.assertEqual(self.look({home: (200, b'<script>window.onload=function(){window.location.href="/lander"}</script>')}), websites.FOR_SALE)
        self.assertEqual(self.look({home: (200, b"<title>RTP SLOT: Link Situs Slot Gacor 2027</title>")}), websites.TAKEN)
        bought, given = "https://riverton-gov.us", "https://ci.riverton.wy.us"
        self.assertEqual(self.look({bought: (200, b"<title>Situs Slot Gacor</title>")}, bought), websites.TAKEN)
        self.assertEqual(self.look({given: (200, b"<title>Online betting: what the council decided</title>")}, given), websites.OPENS)
        self.assertEqual(self.look({home: (200, b"<title>City of Deadwood, home of historic casinos</title>")}), websites.OPENS)
        self.assertEqual(self.look({rules: websites.NO_NAME}), websites.NO_NAME)
        self.assertEqual(self.look({rules: websites.NO_NAME}, known=True), websites.NO_ANSWER)
        self.assertEqual(self.look({rules: websites.NO_ANSWER, "http://riverton.example/robots.txt": websites.NO_ANSWER}), websites.NO_ANSWER)

    def test_a_site_that_asks_programs_to_stay_out_is_left_alone(self):
        rules = "https://riverton.example/robots.txt"
        self.assertEqual(self.look({rules: (200, b"User-agent: *\nDisallow: /")}), websites.STAY_OUT)
        self.assertEqual(self.asked, [rules])


class WhoseTest(unittest.TestCase):
    """Marfa has no website in our list. What somebody sends for it is opened, and has to say that it is Marfa's."""
    OWN = b'''<title>City of Marfa, Texas</title><h1>Marfa</h1><p>City Council agendas and minutes. Municipal Court. Utility billing. 113 S Highland, Marfa, TX 79843. clerk@cityofmarfa.example</p>'''

    def whose(self, page, url="https://www.cityofmarfa.example/", place="tx/marfa", vouched="", **more):
        found = dict(state=websites.OPENS, safe=True, **websites.reads(dict(url=url, body=page))) | dict(url=url) | more
        return websites.whose(registry.place(place), found, vouched)

    def test_its_own_site_is_proven_and_the_proof_is_said(self):
        self.assertEqual(self.whose(self.OWN), ("Its name is on the page, with its own ZIP code, its offices, and mail on its own domain", ""))
        self.assertIn("a website service only governments use", self.whose(self.OWN.replace(b"79843", b"") + b"<a href='https://www.civicplus.com'>CivicPlus</a>")[0])
        self.assertIn("on an official domain", self.whose(b"<title>City of Marfa, Texas</title>", "https://www.marfatx.gov/")[0])

    def test_others_who_say_its_name(self):
        for page, why in ((b"<title>Marfa Chamber of Commerce</title>" + self.OWN[36:], "another body"), (b"<title>Visit Marfa, Texas</title>" + self.OWN[36:], "another body"),
                          (b"<title>City of Alpine, Texas</title><h2>Marfa</h2>" + self.OWN[36:], "its title names another place"),
                          (self.OWN + b"slot gacor casino situs judi togel", "bets"), (self.OWN.replace(b"Marfa", b"Alpine"), "no title or heading"),
                          (self.OWN.replace(b"Texas", b"").replace(b"TX", b""), "never names the state"), (b"<title>Marfa, Texas: news and weather</title><p>79843</p>", "nothing on it says"),
                          (b"<title>City of Marfa, Texas</title><h1>A history by a friend of the town</h1><p>City Council. 79843</p>", "fewer than two offices"),
                          (self.OWN.replace(b"79843", b"73301").replace(b"clerk@", b"clerk at "), "too little on the page")):
            proof, no = self.whose(page)
            self.assertEqual(proof, "", page)
            self.assertIn(why, no)
        self.assertIn("another body", self.whose(self.OWN, "https://visitmarfa.example/")[1])
        self.assertIn("somebody else's site", self.whose(self.OWN, "https://www.alpinetexas.example/marfa/")[1])
        for state, why in ((websites.REFUSED, "refuses programs"), (websites.STAY_OUT, "stay out"), (websites.FOR_SALE, "for sale"), (websites.NO_ANSWER, "doesn't open")):
            self.assertIn(why, websites.whose(registry.place("tx/marfa"), dict(state=state, url="https://x.example/"))[1])
        self.assertIn("certificate", self.whose(self.OWN, safe=False)[1])

    def sent(self, web, *websites_sent, austin="https://austintexas.gov", presidio="https://www.co.presidio.tx.us", lost=(), names=()):
        """`web` says what each address shows."""
        self.looked = []

        def look(url):
            self.looked.append(url)
            page = web[url]
            if page is None:
                raise RecursionError
            if isinstance(page, str):
                return dict(state=page, url=url)
            to, page = page if isinstance(page, tuple) else (url, page)
            return dict(state=websites.OPENS, safe=True, **websites.reads(dict(url=to, body=page))) | dict(url=to)
        listed = [dict(id="tx/marfa", website="", active="Y", county="tx/presidio-county"), dict(id="tx/austin", website=austin, active="Y", county="tx/presidio-county"),
                  dict(id="tx/presidio-county", website=presidio, active="Y", county="")]
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(websites, "look", look), mock.patch.object(websites, "rows", lambda: [("tx.csv", listed)]):
            given, out = Path(folder) / "sent.json", Path(folder) / "out.json"
            given.write_text(json.dumps({"websites": [dict(place=p, host=h, **more) for p, h, more in websites_sent], "lost": list(lost), "names": list(names)}))
            return websites.sent(given, out), websites.sent(given, out)

    def test_a_site_that_never_ends_holds_up_nobody_else(self):
        home, never = "https://www.cityofmarfa.example/", threading.Event()
        self.addCleanup(never.set)
        real = websites.registry.place
        with mock.patch.object(websites, "EACH", 0.4), mock.patch.object(websites.registry, "place", lambda place: (place == "tx/austin" and never.wait(30), real(place))[1]):
            began = time.monotonic()
            first, again = self.sent({home: self.OWN, "https://www.co.presidio.tx.us": b""}, ("tx/austin", "slow.example", {}), ("tx/marfa", "www.cityofmarfa.example", {}))
        self.assertLess(time.monotonic() - began, 5)
        self.assertEqual([(o["place"], o["state"]) for o in first], [("tx/austin", "not-opened"), ("tx/marfa", "not-proven")])
        self.assertEqual(again, [], "It is written down, so the oldest one doesn't come first forever.")

    def test_a_page_that_says_all_the_right_things_is_no_proof(self):
        """Anybody can buy a name and write a town's offices, its ZIP code and "CivicPlus" on a page. Residents would pay their water bill there."""
        nothing = b"<title>Presidio County, Texas</title><a href='https://www.txdot.example/'>Roads</a>"
        link = b"<title>Presidio County, Texas</title><a href='https://www.cityofmarfa.example/'>Marfa</a>"
        home, county = "https://www.cityofmarfa.example/", "https://www.co.presidio.tx.us"
        (one,), again = self.sent({home: self.OWN, county: nothing}, ("tx/marfa", "www.cityofmarfa.example", {}))
        self.assertEqual((one["website"], one["proof"], one["why_not"], again), ("", "", "it looks right, and no official website that we know of links to it", []))
        (one,), _ = self.sent({home: self.OWN, county: link}, ("tx/marfa", "www.cityofmarfa.example", {}))
        self.assertEqual((one["website"], one["proof"][:35]), (home, "www.co.presidio.tx.us links to it. "))
        on = "https://www.sos.state.tx.us/cities"
        (one,), _ = self.sent({home: self.OWN, county: nothing, on: link}, ("tx/marfa", "www.cityofmarfa.example", {"on": on}))
        self.assertTrue(one["proof"].startswith("www.sos.state.tx.us links to it."))
        for on in ("https://friends.example/links", "https://www.cityofmarfa.example/about"):            # Their own pages can't speak for it.
            (one,), _ = self.sent({home: self.OWN, county: nothing, on: link}, ("tx/marfa", "www.cityofmarfa.example", {"on": on}))
            self.assertEqual((one["proof"], on in self.looked), ("", False))
        (one,), _ = self.sent({home: self.OWN, county: link.replace(b"Marfa</a>", b"Our sponsor</a>")}, ("tx/marfa", "www.cityofmarfa.example", {}))
        self.assertEqual(one["proof"], "", "The link has to say that it leads to Marfa.")
        (one,), _ = self.sent({"https://www.ci.marfa.tx.us/": self.OWN}, ("tx/marfa", "www.ci.marfa.tx.us", {}))
        self.assertIn("on an official domain", one["proof"])
        (one,), _ = self.sent({"https://friends.marfa.tx.us/": self.OWN, county: nothing}, ("tx/marfa", "friends.marfa.tx.us", {}))
        self.assertEqual(one["proof"], "", "A private person can have such a name.")

    def test_a_site_that_refuses_programs_needs_its_name_in_the_address_and_an_official_link(self):
        link = lambda host: f"<title>Presidio County, Texas</title><a href='https://{host}/'><img alt='City of Marfa'></a>".encode()
        for host, linked, right in (("www.cityofmarfa.example", True, True), ("www.cityofmarfa.example", False, False), ("www.smalltown.example", True, False), ("visitmarfa.example", True, False)):
            (one,), _ = self.sent({f"https://{host}/": websites.REFUSED, "https://www.co.presidio.tx.us": link(host if linked else "a.example")}, ("tx/marfa", host, {}))
            self.assertEqual(bool(one["proof"]), right, (host, linked, one))
        self.assertIn("it refuses programs", one["why_not"])
        host, on = "www.cityofmarfa.example", "https://www.nevada.gov/cities"
        (one,), _ = self.sent({f"https://{host}/": websites.REFUSED, "https://www.co.presidio.tx.us": b"", on: link(host)}, ("tx/marfa", host, {"on": on}))
        self.assertEqual(one["proof"], "", "Another state can have a Marfa, and this website doesn't show its own.")

    def test_an_address_that_we_have_is_only_replaced_when_it_leads_nowhere(self):
        new = {"https://www.ci.austin.tx.us/": self.OWN.replace(b"Marfa", b"Austin")}
        for ours, lately, right in ((websites.NO_NAME, None, True), (websites.FOR_SALE, None, True), (websites.NO_ANSWER, False, True), (websites.NO_ANSWER, True, False), (websites.GONE, None, True),
                                    (websites.REFUSED, None, False), (websites.ERROR, None, False), (websites.OPENS, None, False)):
            with mock.patch.object(websites, "seen_lately", lambda url: lately):
                (one,), _ = self.sent({**new, "https://austintexas.gov": ours}, ("tx/austin", "www.ci.austin.tx.us", {}))
            self.assertEqual(bool(one["proof"]), right, (ours, one))
        self.assertIn("still leads somewhere", one["why_not"])
        for ours, right in (("https://austin.example", True), ("https://austintexas.gov", False)):            # Our list had morgantown.com, and the city is at morgantownwv.gov.
            on, county, link = "https://www.sos.state.tx.us/cities", "https://www.co.presidio.tx.us", b"<a href='https://www.austin.gov/'>City of Austin</a>"
            for spoken, page in ((county, link), (county, b"<a href='https://www.austin.gov/'>Another Austin's shop</a>"), (on, link)):            # Austin in Minnesota could have a .gov, too. Only its own county can tell.
                web = {"https://www.austin.gov/": self.OWN.replace(b"Marfa", b"Austin"), ours: websites.OPENS, on: b"", county: b""} | {spoken: page}
                (one,), _ = self.sent(web, ("tx/austin", "www.austin.gov", {"on": on}), austin=ours)
                self.assertEqual(bool(one["proof"]), right and spoken == county and page is link, (ours, spoken, one))

    def test_a_strangers_page_at_the_old_address_keeps_nobody_out(self):
        """Hotels in Bangkok answer at Bristol's old address. That must not stop anybody who sends the right one."""
        home, county = "https://www.ci.austin.tx.us/", "https://www.co.presidio.tx.us"
        bangkok = b"<title>Online Austin</title><h1>Bangkok hotels</h1><p>" + b"Hotels, resorts, casinos and bonus codes. Book now. " * 60 + b"</p>"
        web = {home: self.OWN.replace(b"Marfa", b"Austin"), "http://austin.example": ("https://www.bangkok.example/", bangkok), county: b""}
        (one,), _ = self.sent(web, ("tx/austin", "www.ci.austin.tx.us", {}), austin="http://austin.example")
        self.assertTrue(one["proof"], one)

    def test_a_name_that_was_lost_never_comes_back_by_an_old_link(self):
        """The county's link still stands, and whoever has the name now can write the town's name and state on the page."""
        town, county = self.OWN.replace(b"Marfa", b"Austin"), b"<a href='https://austin.example/'>City of Austin</a>"
        web = {"https://austin.example/": town, "http://austin.example": town, "https://www.co.presidio.tx.us": county, "https://www.ci.austin.tx.us/": town}
        for lost, host, right in (([], "austin.example", False), (["tx/austin"], "austin.example", False), (["tx/austin"], "www.ci.austin.tx.us", True), ([], "www.ci.austin.tx.us", False)):
            (one,), _ = self.sent(web, ("tx/austin", host, {}), austin="http://austin.example", lost=lost)
            self.assertEqual(bool(one["proof"]), right, (lost, one))

    def test_a_name_that_was_lost_once_is_refused_for_every_town_and_every_link(self):
        home, web = "https://www.cityofmarfa.example/", {"https://www.cityofmarfa.example/": self.OWN, "https://www.co.presidio.tx.us": b"<a href='https://www.cityofmarfa.example/'>City of Marfa</a>", "https://another.example/": ("https://www.cityofmarfa.example/", self.OWN)}
        was = {"tx/marfa": dict(place="tx/marfa", was="http://older.example http://cityofmarfa.example", website="")}
        web |= {"https://portal.cityofmarfa.example/": self.OWN, "https://www.co.presidio.tx.us": ("https://presidio-moved.example/", b"<a href='https://www.cityofmarfa.example/'>City of Marfa</a> <a href='https://portal.cityofmarfa.example/'>City of Marfa</a>")}
        for host in ("www.cityofmarfa.example", "another.example", "portal.cityofmarfa.example"):
            for names, rows, right in (([], {}, True), (["cityofmarfa.example"], {}, False), ([], was, False), (["presidio-moved.example"], {}, False)):
                with mock.patch.object(websites, "checked", lambda: rows):
                    (one,), _ = self.sent(web, ("tx/marfa", host, {}), names=names)
                self.assertEqual(bool(one["proof"]), right, (host, names, one))

    def test_a_county_that_lost_its_name_speaks_for_no_town(self):
        home, few, link = "https://www.cityofmarfa.example/", b"<title>City of Marfa</title><h1>Marfa, Texas</h1>", b"<a href='https://www.cityofmarfa.example/'>City of Marfa</a>"
        county, own = "https://www.presidiocounty.example", b"<title>Presidio County, Texas</title><h1>Presidio County</h1><p>County Judge. County Clerk. County Commissioners. Commissioners Court agendas. Marfa, TX 79843</p>"
        for front, right in ((own + link, True), (b"<title>Presidio Times</title><p>" + b"Fashion and lifestyle. " * 80 + b"</p>" + link, False)):
            (one,), _ = self.sent({home: few, county: front}, ("tx/marfa", "www.cityofmarfa.example", {}), presidio=county)
            self.assertEqual(bool(one["proof"]), right, one)
            (one,), _ = self.sent({home: few, county: front}, ("tx/marfa", "www.cityofmarfa.example", {}), presidio=county, lost=["tx/presidio-county"])
            self.assertEqual(one["proof"], "", "However well the page is made.")
            on = county + "/towns"              # The page that somebody names is on the same website, so its front page is asked first.
            (one,), _ = self.sent({home: few, county: front.replace(link, b""), county + "/": front.replace(link, b""), on: link}, ("tx/marfa", "www.cityofmarfa.example", {"on": on}), presidio=county)
            self.assertEqual(bool(one["proof"]), right, one)

    def test_a_village_is_not_the_town_around_it(self):
        """A county links to both by one name. The Town of Lancaster got its village's website that way, and Centralia Township the city's."""
        page = lambda title: f"<title>{title}</title><h1>{title}</h1><p>New York. Illinois. Agendas. Ordinances. Minutes.</p>".encode()
        for place, title, right in (("ny/lancaster-town", "Village of Lancaster, New York", False), ("ny/lancaster-town", "Town of Lancaster, New York", True), ("il/centralia-township", "City of Centralia, Illinois", False),
                                    ("il/centralia-township", "Centralia Township, Illinois", True), ("ny/lancaster", "Village of Lancaster, New York", True), ("ny/lancaster", "Town of Lancaster, New York", False), ("ny/buffalo", "Buffalo, New York", True)):
            self.assertEqual(bool(self.whose(page(title), "https://www.a.example/", place, vouched="link")[0]), right, (place, title))

    def test_a_state_whose_name_is_in_anothers(self):
        for place, text, right in (("ks/wichita", "Little Rock, Arkansas", False), ("ks/wichita", "Wichita, Kansas", True), ("va/richmond", "Wheeling, West Virginia", False), ("va/richmond", "Richmond, Virginia", True), ("wv/wheeling", "Wheeling, West Virginia", True)):
            self.assertEqual(websites._names_state(place, {"text": text}), right, (place, text))

    def test_the_words_of_a_link_have_to_be_the_towns_name(self):
        for place, label, right in (("tx/marfa", "City of Marfa, Texas", True), ("tx/marfa", "Marfa", True), ("tx/marfa", "Visit the City of Marfa website", True), ("tx/marfa", "Marfa Chamber of Commerce", False),
                                    ("tx/marfa", "Stay in Marfa", False), ("tx/marfa", "Presidio", False), ("tx/marfa", "", False), ("tx/austin", "Port Austin", False)):
            self.assertEqual(websites._calls(label, registry.place(place)), right, label)
        page = b"<a href='https://a.example/'>Marfa <a href='/x'>City of Marfa</a> <a href='https://b.example/'><b>Our</b> sponsor</a> <a href='https://b.example/'>Marfa</a>"
        self.assertEqual(websites.reads(dict(url="https://x.example/", body=page))["called"], {"a.example": ["Marfa"], "b.example": ["Our sponsor", "Marfa"]})

    def test_a_link_that_a_website_does_not_answer_for(self):
        """In a comment anybody can write "Marfa" over an address of theirs. The rest of the page still counts how many websites it links to."""
        page = b"""<a href='https://a.example/x#top'>Marfa</a> <a rel="external nofollow ugc" href="https://b.example/">Marfa</a> <a href="https://c.example/" rel=nofollow>Marfa</a>
            <a href="https://d.example/" REL='Sponsored'>Marfa</a> <a href="https://e.example/" rel="noopener external" data-rel="nofollow">Marfa</a> <a href="/own">Ours</a>"""
        said = websites.reads(dict(url="https://x.example/", body=page))
        self.assertEqual((sorted(said["called"]), said["vouches"]), (["a.example", "e.example"], ["https://a.example/x", "https://e.example/"]))
        self.assertEqual(len(said["links"]), 5)

    def test_a_comment_cannot_hide_what_it_is(self):
        """Whoever comments chooses the address, and often a title. A mark that stands inside a value is no mark, and a tag that can't be read to its end speaks for nobody."""
        said = lambda tag: websites.reads(dict(url="https://town.example/", body=f"<p>{tag}Marfa</a></p>".encode()))
        for tag in ("<a href='https://x.example/?rel=' rel='nofollow'>", '<a title="x rel=" rel="nofollow ugc" href="https://x.example/">', f'<a href="https://x.example/" title="{"x" * 7000}" rel="nofollow">',
                    '<a href="https://x.example/" title="a > b" rel="nofollow">', '<a rel="nofollow" rel="noopener" href="https://x.example/">', '<a href="https://x.example/" rel="nofollow&#32;ugc">',
                    '<a href="/ours" href="https://x.example/">', '<a data-href="https://x.example/" href="javascript:;">', "<a href='https://x.example/' rel = \n UGC>"):
            self.assertEqual((said(tag)["vouches"], said(tag)["called"]), ([], {}), tag[:90])
        for tag, to in (('<a class="btn"href="https://x.example/" rel="noopener" target=_blank>', "https://x.example/"), ("<A HREF='https://x.example/a?b=1&amp;copy=2' title='rel=\"nofollow\"'>", "https://x.example/a?b=1&copy=2"),
                        ('<a href="https://x.example/" disabled rel="">', "https://x.example/")):
            self.assertEqual((said(tag)["vouches"], said(tag)["called"]), ([to], {"x.example": ["Marfa"]}), tag)

    def test_an_address_that_leads_elsewhere_is_judged_by_where_it_ends(self):
        county = "https://www.co.presidio.tx.us"
        (one,), _ = self.sent({"https://marfa.example/": ("https://www.txdot.tx.us/deep/marfa", self.OWN), "https://www.txdot.tx.us/": b"<title>Roads of Texas</title>", county: b""}, ("tx/marfa", "marfa.example", {}))
        self.assertEqual(one["proof"], "")
        (one,), _ = self.sent({"https://marfa.example/": ("https://a:b@www.ci.marfa.tx.us/", self.OWN), "https://www.ci.marfa.tx.us/": self.OWN, county: b""}, ("tx/marfa", "marfa.example", {}))
        self.assertEqual(one["website"], "https://www.ci.marfa.tx.us/")

    def test_only_what_we_dont_know_is_opened_and_only_once(self):
        home, county, on = "https://www.cityofmarfa.example/", "https://www.co.presidio.tx.us", "https://www.sos.state.tx.us/cities"
        both, _ = self.sent({home: self.OWN, county: b"", on: b"<a href='https://www.cityofmarfa.example/'>Marfa</a>"}, ("tx/marfa", "www.cityofmarfa.example", {}), ("tx/marfa", "www.cityofmarfa.example", {"on": on}))
        self.assertEqual([(o["on"], o["state"]) for o in both], [("", "not-proven"), (on, "proven")])
        first, again = self.sent({"https://www.ci.marfa.tx.us/": self.OWN, "https://odd.example/": None}, ("tx/marfa", "www.ci.marfa.tx.us", {}), ("tx/nowhere", "a.example", {}),
                                 ("tx/marfa", "odd.example", {}), ("tx/marfa", "a.example/../x", {}))
        self.assertEqual([(o["host"], bool(o["proof"])) for o in first], [("www.ci.marfa.tx.us", True), ("odd.example", False)])
        self.assertEqual((again, sorted(self.looked)), ([], ["https://odd.example/", "https://www.ci.marfa.tx.us/"]))


    def test_the_towns_own_water_system_vouches_for_it_with_a_page_that_fits(self):
        """Nobody can write into EPA's list. But an address there can be old, so the page still has to be the town's."""
        home, county = "https://www.cityofmarfa.example/", "https://www.co.presidio.tx.us"
        few, its = b"<title>City of Marfa</title><h1>Welcome to Marfa, Texas</h1><p>City Council. Agendas. Ordinances.</p>", {"cityofmarfa.example": "tx/marfa"}
        for mail, page, held, right in (({}, few, True, False), (its, few, True, True), (its, few, False, False), ({"cityofmarfa.example": "tx/austin"}, few, True, False), (its, websites.REFUSED, True, False),
                                        (its, self.OWN, False, False), (its, b"<title>Marfa Online</title><h1>Internet for Marfa, Texas</h1>", True, False), (its, websites.FOR_SALE, True, False)):
            with mock.patch.object(websites, "_mail", lambda: mail), mock.patch.object(websites, "_held_for_years", lambda host: held):
                (one,), _ = self.sent({home: page, county: b""}, ("tx/marfa", "www.cityofmarfa.example", {}))
            self.assertEqual(bool(one["proof"]), right, (mail, page, held, one))

    def test_a_name_that_somebody_bought_lately_is_new(self):
        event = lambda what, day: {"eventAction": what, "eventDate": day + "T00:00:00Z"}
        last = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 300 * 86400))
        for events, right in (([event("registration", "2011-06-28"), event("expiration", "2030-01-01"), event("last changed", last)], True), ([event("registration", last)], False),
                              ([event("registration", "2011-06-28"), event("transfer", last)], False), ([], False), (None, False), (["x"], False)):
            asked = []
            with mock.patch.object(websites.urllib.request, "urlopen", lambda request, timeout: asked.append(request.full_url) or io.BytesIO(json.dumps({"ldhName": "HOLLYVILLAGE.ORG", "events": events}).encode())):
                self.assertEqual(websites._held_for_years("www.hollyvillage.org"), right, events)
                self.assertFalse(websites._held_for_years("yorkville.il.us"), "The answer is about another name.")
            self.assertEqual(asked, ["https://rdap.publicinterestregistry.org/rdap/domain/hollyvillage.org", "https://rdap.nic.us/domain/yorkville.il.us"])
        with mock.patch.object(websites.urllib.request, "urlopen", side_effect=OSError):
            self.assertFalse(websites._held_for_years("hollyvillage.org"))
        self.assertFalse(websites._held_for_years("bridgewater.town"), "Nobody can say.")

    def test_a_county_lists_its_towns_one_page_further_or_has_moved(self):
        home, county, few = "https://www.cityofmarfa.example/", "https://www.co.presidio.tx.us", b"<title>City of Marfa</title><h1>Marfa, Texas</h1>"
        front = b"<title>Presidio County</title><a href='/about'>About</a> <a href='/living/cities'>Cities and Towns</a>"
        for listed, right in ((b"<h3>Marfa</h3><a href='https://www.cityofmarfa.example/'>Visit site (opens in a new tab)</a>", True), (b"<a href='https://www.cityofmarfa.example/'>City of Marfa (external)</a>", True),
                              (b"<h3>Marfa</h3><a href='https://a.example/'>Visit site</a> <a href='https://www.cityofmarfa.example/'>Visit site</a>", False), (b"<h3>Marfa Chamber</h3><a href='https://www.cityofmarfa.example/'>Visit site</a>", False), (b"<h3>Marfa</h3><a href='https://www.cityofmarfa.example/'>Our sponsor</a>", False)):
            (one,), _ = self.sent({home: few, county: front, "https://www.co.presidio.tx.us/living/cities": listed}, ("tx/marfa", "www.cityofmarfa.example", {}))
            self.assertEqual(bool(one["proof"]), right, (listed, one))
        link = b"<a href='https://www.cityofmarfa.example/'>Marfa</a>"
        (one,), _ = self.sent({home: b"<title>City of Marfa</title>", county: link}, ("tx/marfa", "www.cityofmarfa.example", {}))
        self.assertEqual(one["proof"], "", "There can be a Marfa in another state.")
        (one,), _ = self.sent({home: few, county: ("https://www.presidiocounty.example/", link)}, ("tx/marfa", "www.cityofmarfa.example", {}))
        self.assertTrue(one["proof"], "The county moved.")
        (one,), _ = self.sent({home: few, county: (home, link)}, ("tx/marfa", "www.cityofmarfa.example", {}))
        self.assertEqual(one["proof"], "", "Nobody speaks for themselves.")


class WaterTest(unittest.TestCase):
    def test_a_name_from_epa_belongs_to_one_town_and_is_nothing_but_its_name(self):
        row = lambda name, host, owner="L", state="MI": dict(PWS_NAME=name, EMAIL_ADDR="somebody@" + host, OWNER_TYPE_CODE=owner, PWS_ACTIVITY_CODE="A", PWS_TYPE_CODE="CWS", PRIMACY_AGENCY_CODE=state)
        places = [dict(id=i, kind=k, name=n, active="Y") for i, k, n in (("mi/holly", "city", "Holly"), ("mi/holly-township", "town", "Holly Township"), ("tx/marfa", "city", "Marfa"), ("tx/alpine", "city", "Alpine"))]
        for rows, right in (([row("HOLLY, VILLAGE OF", "hollyvillage.org")], {"hollyvillage.org": "mi/holly"}), ([row("HOLLY", "hollyvillage.org")], {}), ([row("HOLLY WATER", "hollyvillage.org", "P")], {}),
                            ([row("CITY OF MARFA", "cityofmarfa.com", state="TX"), row("MARFA MUNICIPAL AIRPORT", "cityofmarfa.com", state="TX")], {"cityofmarfa.com": "tx/marfa"}),
                            ([row("CITY OF MARFA", "marfa.net", state="TX"), row("CITY OF ALPINE", "marfa.net", state="TX")], {}), ([row("CITY OF MARFA", "gmail.com", state="TX")], {}),
                            ([row("CITY OF MARFA", "marfaonline.net", state="TX")], {}), ([row("CITY OF MARFA", "marfawater.com", state="TX")], {}), ([row("CITY OF MARFA", "visitmarfa.com", state="TX")], {}),
                            ([row("CITY OF MARFA WATER DEPT", "ci.marfa.tx.us", state="TX")], {"ci.marfa.tx.us": "tx/marfa"})):
            self.assertEqual(websites.water(rows, places), right, rows)

    def test_the_list_has_no_address_of_a_person(self):
        self.assertGreater(len(websites._mail()), 4000)
        for host, place in websites._mail().items():
            self.assertTrue(websites._named_for(host, registry.place(place)), host)
            self.assertNotIn("@", host)


class GovTest(unittest.TestCase):
    def test_a_name_belongs_to_the_one_place_that_fits(self):
        place = lambda id, kind, name: dict(id=id, kind=kind, name=name, active="Y")
        places = [place("wv/morgantown", "city", "Morgantown"), place("ky/morgantown", "city", "Morgantown"), place("ny/naples", "city", "Naples"), place("ny/naples-town", "town", "Town of Naples"),
                  place("sc/abbeville-county", "county", "Abbeville County"), place("sc/abbeville", "city", "Abbeville"), place("la/abbeville", "city", "Abbeville"), place("ga/schools/ada", "school", "Ada")]
        row = lambda name, kind, who, state: {"Domain name": name, "Domain type": kind, "Organization name": who, "City": "", "State": state}
        listed = [row("morgantownwv.gov", "City", "City of Morgantown", "WV"), row("MorgantownKY.gov", "City", "City of Morgantown, Kentucky", "KY"), row("naplesny.gov", "City", "Village of Naples", "NY"),
                  row("abbevillecountysc.gov", "County", "Abbeville County", "SC"), row("abbevillelacitycourt.gov", "City", "Abbeville City Court", "LA"), row("ada.gov", "Federal - Executive", "Department of Justice", "DC"),
                  row("adaschools.gov", "School district", "Ada School District", "GA"), row("cityof.gov", "City", "City of", "SC"), row("abbevillesc.gov", "City", "City of Abbeville", "SC"), row("abbevillescgov.gov", "City", "City of Abbeville", "SC"), row("abbevillecourtla.gov", "City", "City of Abbeville", "LA")]
        self.assertEqual(websites.gov(listed, places), {"morgantownwv.gov": "wv/morgantown", "morgantownky.gov": "ky/morgantown", "abbevillecountysc.gov": "sc/abbeville-county"})
        # Naples has its police and its elections there, and no website of its own.
        for name in ("naplespdny.gov", "naples-ny-fd.gov", "votenaples.gov", "naplesvoters.gov"):
            self.assertEqual(websites.gov([row(name, "City", "City of Naples", "FL")], [place("fl/naples", "city", "Naples")]), {}, name)

    def test_the_list_that_is_here(self):
        with websites.GOV.open(encoding="utf-8", newline="") as stream:
            held = {r["name"]: r["place"] for r in csv.DictReader(stream)}
        self.assertGreater(len(held), 5000)
        self.assertEqual((held["morgantownwv.gov"], held["cityofabbevillega.gov"]), ("wv/morgantown", "ga/abbeville"))
        self.assertTrue(all(name.endswith(".gov") and registry.place(place) for name, place in held.items()))


class HostileTest(unittest.TestCase):
    """The pages are strangers', and thousands are opened in a round. None may stop it."""

    def reads(self, page):
        began = time.monotonic()
        said = websites.reads(dict(url="https://www.riverton.example/", body=page))
        self.assertLess(time.monotonic() - began, 3)
        return said

    def test_what_a_plain_page_says(self):
        said = self.reads(b'''<html><head><title>City of Riverton &amp; Parks</title><meta property="og:site_name" content="Riverton, Idaho"><script>"<h1>no</h1>"</script></head>
            <body><!-- <h1>nor this</h1> --><h1>Welcome to <b>Riverton</b></h1><img src="x" alt="Riverton seal"><p>City Council agendas, 83200. clerk@riverton.example</p>
            <a href="https://www.idaho.gov/x">State</a> Government Websites by <a href="https://www.civicplus.com/">CivicPlus</a></body></html>''')
        self.assertEqual((said["title"], said["heads"], said["meta"], said["logos"]), ("City of Riverton & Parks", ["Welcome to Riverton"], ["Riverton, Idaho"], ["Riverton seal"]))
        self.assertEqual((said["zips"], said["links"], said["platform"], said["own_mail"], said["sale"]), (["83200"], ["civicplus.com", "idaho.gov"], ["civicplus"], True, False))

    def test_a_page_written_to_take_hours_takes_a_moment(self):
        for part in (b"<script ", b"<script>", b"<title>", b"<meta property=", b"<h1><h1 ", b"<!--", b"<", b"<a href=\"", b"@a.", b"domain a", b"<img alt=\'"):
            self.reads(part * (websites.MOST // len(part)))

    def test_a_site_that_drips_is_hung_up_on(self):
        ours, theirs = socket.socketpair()
        stop = threading.Event()

        def drip():
            try:
                theirs.recv(4096)
                theirs.sendall(b"HTTP/1.1 200 OK\r\n")
                while not stop.wait(0.05):
                    theirs.sendall(b"X-A: b\r\n"[:1])
            except OSError:
                pass
        threading.Thread(target=drip, daemon=True).start()
        self.addCleanup(theirs.close)
        self.addCleanup(stop.set)
        began = time.monotonic()
        with mock.patch.object(websites, "_connect", return_value=(ours, True)), mock.patch.object(websites, "READ", 0.5), self.assertRaises(websites.Trouble):
            websites.ask("https://riverton.example/")
        self.assertLess(time.monotonic() - began, 5)

    def test_an_odd_title_stays_in_one_line(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(websites, "PAUSE", 0), \
                mock.patch.object(websites, "look", lambda url: dict(state=websites.OPENS, url=url, title="A\u2028B\x85C\x1dD")):
            out = Path(folder) / "out.jsonl"
            websites.visit([("id/boise", "https://a.example"), ("id/nampa", "https://b.example")], out, 2)
            with out.open("a", encoding="utf-8") as file:
                file.write('{"id": "id/cut')
            self.assertEqual(sorted(o["id"] for o in websites.answers(out)), ["id/boise", "id/nampa"])


TOWN = b"""<html><head><title>Town of Riverton</title></head><body><h1>Riverton, Idaho</h1><p>Town Council agendas and minutes. Utility billing. Public works. City Hall, 100 Main Street, Riverton, Idaho 83200. clerk@riverton.example</p>"""
FILL = b"<p>" + b"Read more about what is new this week and find the best of everything in one place. " * 20 + b"</p>"
SHOPPING = b"<p>Hotels and resorts in Bangkok. Book now. Discounts, coupons and the lowest price. Free shipping. Customers love our products.</p>"


def pages(place, *kinds):
    """Invented front pages like those that stood at real addresses of towns in December 2026: (status, page, where it led)."""
    home, name = "https://www." + websites._host(place.website) + "/", place.name.encode()
    named = TOWN.replace(b"Riverton", name)
    return {k: {"own": (200, named, home), "moved to a .gov": (200, named, "https://www.riverton.gov/"),
                "hotels in Bangkok under the town's name": (200, b"<title>Online " + name + b"</title><h1>" + name + b" Bangkok hotels</h1>" + SHOPPING + FILL, "https://www.bangkok.example/online"),
                "a company's software": (200, b"<title>Lexsoft</title><p>The easiest database for the Gulf. sales@lexsoft.example</p>" + FILL, home), "a blog of nothing": (200, b"<title>" + name + b"'s News</title><p>Business. Fashion. Lifestyle.</p>" + FILL, home),
                "bets": (200, b"<title>Situs Slot Gacor 2027</title>" + FILL, home), "a sale behind a script": (200, b'<script>window.onload=function(){window.location.href="/lander"}</script>', home),
                "for sale": (200, b"<title>" + name + b".example</title><p>This domain is for sale. Buy this domain.</p>", home), "404": (404, b"<title>Not found</title>", home), "410": (410, b"", home),
                "a new server": (200, b"<title>IIS Windows Server</title><body><img src=iisstart.png></body>", home), "a web company's page": (200, b"<title>Web Page Under Construction</title><p>This Site Is Under Construction and Coming Soon.</p>", home),
                "a 404 that says all is well": (200, b"<title>404 File Not Found</title><h1>404 : The page cannot be found</h1>", home), "a web company's page behind a refresh": (200, b'<html><head><META HTTP-EQUIV="refresh" CONTENT="0;URL=/cgi-sys/defaultwebpage.cgi"></head></html>', home),
                "its own address and nothing else": (200, b"<title>" + home[12:-1].encode() + b"</title>" + (b"<p>" + home[12:-1].encode() + b"</p>") * 5, home), "for sale in capitals": (200, b"<title>New Page 1</title><p>MERIDIANCITY.ORG FOR SALE 561-555-0100</p>", home),
                "a small town's parks and history": (200, b"<title>" + name + b", Idaho</title><h1>" + name + b", Idaho</h1><p>Home. History. Parks. Cemetery.</p>" + b"<p>The first settlers came in 1880, and the railroad came after them. </p>" * 20, home),
                "bets under the town's name": (200, b"<title>" + name + b", Idaho</title><h1>" + name + b", Idaho</h1><p>Slot gacor. Casino bonus. Jackpot. Free shipping. Book now.</p>" + FILL, home),
                "a town that builds a new page": (200, b"<title>City of " + name + b"</title><h1>" + name + b", Idaho</h1><p>New website under construction. City Hall is open. City Council agendas. Permits. Utility billing.</p>", home),
                "a page that scripts build": (200, b"<title>Home</title><div id=app></div><script>go()</script>", home), "refuses": (403, b"", home),
                "a namesake in Ohio": (200, named.replace(b"Idaho 83200", b"Ohio 45000").replace(b"Idaho", b"Ohio") + b"<p>Ohio. Ohio's best. Welcome to Ohio.</p>", home),
                "a town with few words": (200, b"<title>" + name + b"</title><p>Town council meets Mondays at the library. " + name + b", Idaho.</p>", home)}[k] for k in kinds}


class VerdictTest(unittest.TestCase):
    def verdict(self, kind, place="id/meridian", listed=None, safe=True):
        place = registry.place(place)
        (status, body, led), = pages(place, kind).values()

        def ask(url, most=0):
            return dict(status=404 if url.endswith("/robots.txt") else status, url=url if url.endswith("/robots.txt") else led, body=b"" if url.endswith("/robots.txt") else body, safe=safe, server="")
        with mock.patch.object(websites, "ask", ask), mock.patch.object(websites, "PAUSE", 0):
            return websites.verdict(websites.marks(place, websites.look(place.website)), listed or {})[0]

    def test_whose_page_it_is(self):
        for kind, whose in (("own", "own"), ("moved to a .gov", "own"), ("hotels in Bangkok under the town's name", "taken"), ("a company's software", "taken"), ("a blog of nothing", "taken"), ("bets", "taken"),
                            ("a sale behind a script", "for sale"), ("for sale", "for sale"), ("404", "dead"), ("410", "dead"), ("a new server", "dead"), ("a web company's page", "dead"),
                            ("a 404 that says all is well", "dead"), ("a web company's page behind a refresh", "dead"), ("its own address and nothing else", "dead"), ("for sale in capitals", "for sale"), ("a town that builds a new page", "own"),
                            ("a small town's parks and history", "unsure"), ("bets under the town's name", "taken"), ("a namesake in Ohio", "taken"), ("refuses", "refuses"),
                            ("a page that scripts build", "unsure"), ("a town with few words", "unsure")):
            with self.subTest(kind=kind):
                self.assertEqual(self.verdict(kind), whose)

    def test_the_federal_list_speaks_for_a_page_that_says_nothing(self):
        self.assertEqual(self.verdict("a page that scripts build"), "unsure")
        self.assertEqual(self.verdict("a page that scripts build", listed={"meridiancity.org": "id/meridian"}), "own")
        self.assertEqual(self.verdict("a page that scripts build", listed={"meridiancity.org": "id/boise"}), "unsure")
        self.assertEqual(self.verdict("refuses", listed={"meridiancity.org": "id/meridian"}), "own", "The list proves it without the page's help.")
        self.assertEqual(self.verdict("refuses", listed={"meridiancity.org": "id/boise"}), "refuses")

    def test_an_official_name_is_never_a_strangers(self):
        """Whatever a program reads there. ci.moscow.id.us belongs to a government."""
        for kind in ("a company's software", "a blog of nothing", "a namesake in Ohio", "bets"):
            self.assertEqual(self.verdict(kind, "id/moscow"), "unsure", kind)

    def test_a_page_behind_a_wrong_certificate_accuses_nobody(self):
        """In December 2026 the bare name of a school in Kansas showed a shopping plaza in Utah, and the name with www the school."""
        for kind, whose in (("a company's software", "unsure"), ("a namesake in Ohio", "unsure"), ("own", "own"), ("for sale", "for sale")):
            self.assertEqual(self.verdict(kind, safe=False), whose, kind)

    def test_no_state_on_a_page_accuses_a_tribe(self):
        """Ten Alaska Native villages have their page on their borough's website, which says Alaska many times. Our list has no state for a tribe."""
        tribe = next(p for p in registry.places("tribes").values() if p.website)
        borough = b"<title>Northwest Arctic Borough</title><h1>Our village</h1><p>Agendas. Ordinances. " + b"Alaska is our home, and the village is in Alaska. " * 40 + b"</p>"
        # What says nothing about a state still counts: a shop, a blog, and a script that leads to a seller of names.
        for page, whose in ((borough, "unsure"), (b"<title>Shop</title>" + SHOPPING + FILL, "taken"), (b"<title>News</title><p>Business. Fashion. Lifestyle.</p>" + FILL, "taken"),
                            (b'<title>x</title><script>window.location.href="https://www.hugedomains.com/x"</script>', "for sale")):
            with mock.patch.object(websites, "ask", lambda url, most=0: dict(status=404 if url.endswith("/robots.txt") else 200, url=url, body=b"" if url.endswith("/robots.txt") else page, safe=True, server="")), mock.patch.object(websites, "PAUSE", 0):
                self.assertEqual(websites.verdict(websites.marks(tribe, websites.look(tribe.website)))[0], whose, page[:40])

    def test_a_website_that_several_places_have_is_only_the_one_it_is_called_by(self):
        place = registry.place("id/meridian")
        def mark(title, shares):
            page = TOWN.replace(b"<title>Town of Riverton</title>", b"<title>" + title + b"</title>").replace(b"Riverton", b"Meridian")
            return dict(websites.marks(place, dict(websites.reads(dict(url=place.website, body=page)), state=websites.OPENS, url=place.website, status=200, safe=True)), shares=shares)
        self.assertEqual([websites.verdict(mark(*given))[0] for given in ((b"City of Meridian", 3), (b"Ada County", 3), (b"Welcome", 1))], ["own", "unsure", "own"])

    def test_a_special_district_may_go_by_a_short_name(self):
        """A hospital or a cemetery doesn't write about a council. Its own name, or the one in its address, is enough not to call it somebody else's."""
        page = lambda label, state=True: dict(id="ks/districts/x", asked="http://mcfd9.example", state=websites.OPENS, status=200, host="mcfd9.example", path=False, safe=True, title_named=False, front_named=False, named=False, some=0, of=3,
                                  state_named=state, state_times=int(state), other_state="", other_times=0, county=False, zip=False, zips=0, label=label, offices=0, school=0, public=0, shop=0, bets=0, platform=False, mail=False, gov=0, links=3,
                                  length=3000, foreign=0.0, goes_on="", title="")
        # A page that repeats its own address and doesn't say where it is can be anybody's.
        self.assertEqual([websites.verdict(page(*given))[0] for given in ((True,), (False,), (True, False))], ["unsure", "taken", "taken"])

    def test_a_page_that_somebody_knew_by_sight(self):
        """On December 25, 2026 we opened 100 pages of districts, schools and tribes that this program had called somebody else's. 52 of them were surely theirs, and no sign on the pages told them apart."""
        (place, host), on = min(websites.by_eye().items())
        mark = dict(id=place, asked=f"http://{host}", state=websites.OPENS, status=200, host=f"www.{host}", path=False, safe=True, title_named=False, front_named=False, named=False, some=1, of=3, state_named=False, state_times=0,
                    other_state="", other_times=0, county=False, zip=False, zips=0, label=True, offices=0, school=0, public=0, shop=0, bets=0, platform=False, mail=False, gov=0, links=3, length=3000, foreign=0.0, goes_on="", title="", on=f"{on[:4]}-12-28")
        for change, whose in (({}, "unsure"), ({"shop": 30}, "unsure"), ({"other_times": 4}, "unsure"), ({"host": "elsewhere.example"}, "taken"), ({"on": f"{int(on[:4]) + 1}-12-28"}, "taken"), ({"bets": 2}, "taken"),
                              ({"foreign": 0.9}, "taken"), ({"state": websites.TAKEN}, "taken"), ({"state": websites.FOR_SALE}, "for sale")):
            self.assertEqual(websites.verdict(dict(mark, **change))[0], whose, change)
        self.assertTrue(all(registry.place(i) for i, _ in websites.by_eye()))

    def test_a_visit_keeps_no_words_of_the_page(self):
        place = registry.place("id/meridian")
        said = dict(websites.reads(dict(url="https://www.meridiancity.org/", body=TOWN.replace(b"Riverton", b"Secret Words"))), state=websites.OPENS, url="https://www.meridiancity.org/")
        kept = json.dumps(websites.marks(place, said))
        for word in ("Secret", "Words", "Main Street", "clerk", "83200"):
            self.assertNotIn(word, kept)

    def test_names(self):
        self.assertEqual([websites.tokens(n) for n in ("City of Marfa", "Kalama School District", "Union County", "Town of Little Elm", "St. Mary's County")], [["marfa"], ["kalama"], ["union", "county"], ["little", "elm"], ["marys"]])


class MonthTest(unittest.TestCase):
    def month(self, before, states, archive=None, asked=None, **more):
        """`states` holds what each place answers the first and the second time: a state, or a kind of page. `asked` holds the same for addresses that people sent."""
        turns, by = defaultdict(int), {**{registry.place(i).website: (i, said) for i, said in states.items()}, **(asked or {})}

        def look(url):
            place, all_said = by[url]
            turns[place] += 1
            said = all_said[min(turns[place], len(all_said)) - 1]
            if said in websites.DEAD | {websites.NO_ANSWER, websites.REFUSED, websites.GONE, websites.ERROR}:
                return dict(state=said, url=url)
            (status, body, led), = pages(registry.place(place), said).values()
            return dict(websites.reads(dict(url=led, body=body)), state=websites.OPENS, url=led, status=status, safe=True)
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(websites, "look", look), mock.patch.object(websites, "seen_lately", lambda url: (archive or {}).get(by[url][0])):
            path = Path(folder) / "websites.json"
            path.write_text(json.dumps(before), encoding="utf-8")
            websites.month(path, [registry.place(i) for i in states], wait=0, workers=2, **more)
            self.turns = turns
            return json.loads(path.read_text(encoding="utf-8"))

    def test_only_what_is_lost_twice_is_listed(self):
        gone, none, sale = websites.NO_ANSWER, websites.NO_NAME, websites.FOR_SALE
        found = self.month({}, {"id/boise": (none, none), "id/nampa": (none, "own"), "id/meridian": (gone, gone), "id/caldwell": (gone, gone),
                                "id/eagle": (gone, gone), "id/kuna": (websites.REFUSED,), "id/star": (sale, sale)}, {"id/meridian": True, "id/caldwell": False, "id/eagle": None})
        self.assertEqual(sorted(found["dead"]), ["id/boise", "id/caldwell", "id/star"])
        self.assertEqual((found["looked"], found["first"], found["new"]), (7, True, sorted(found["dead"])))
        again = self.month(found, {"id/boise": (none, none), "id/kuna": (none, none)})
        self.assertEqual((again["first"], again["new"], sorted(again["dead"])), (False, ["id/kuna"], ["id/boise", "id/kuna"]))

    def test_the_ones_that_the_first_check_left_in(self):
        """In December 2026 a grader found hotels in Bangkok at Bristol's address, Buffalo's for sale and a 404 at Vista's. The check had only asked whether something answers."""
        found = self.month({}, {"id/boise": ("hotels in Bangkok under the town's name",), "id/nampa": (websites.FOR_SALE,), "id/meridian": (websites.GONE,), "id/caldwell": ("a company's software",),
                                "id/eagle": ("a blog of nothing",), "id/kuna": ("own",), "id/star": ("a page that scripts build",), "id/garden-city": ("a namesake in Ohio",)})
        self.assertEqual({i: d["what"] for i, d in found["dead"].items()}, {
            "id/boise": "It leads to somebody else's page now.", "id/nampa": "The name is for sale.", "id/meridian": "That page is gone.", "id/caldwell": "It leads to somebody else's page now.",
            "id/eagle": "It leads to somebody else's page now.", "id/garden-city": "It leads to somebody else's page now."})
        self.assertEqual((self.turns["id/kuna"], self.turns["id/boise"]), (1, 2))

    def test_an_hour_of_trouble_takes_nothing_off(self):
        found = self.month({}, {"id/boise": ("a blog of nothing", "own"), "id/nampa": (websites.GONE, "own"), "id/meridian": (websites.FOR_SALE, websites.ERROR)})
        self.assertEqual(found["dead"], {})

    def test_what_was_lost_stays_lost_until_its_own_page_is_back(self):
        """A stranger's page that is slow or closed to programs today is still a stranger's, and one that nobody got to is, too."""
        before = {"dead": {i: dict(site=registry.place(i).website, what="It leads to somebody else's page now.") for i in ("id/boise", "id/nampa", "id/meridian", "id/caldwell")}}
        before["dead"]["id/star"] = dict(site="http://an-older-address.example", what="Nothing answers.")
        found = self.month(before, {"id/boise": (websites.REFUSED,), "id/nampa": ("own",), "id/meridian": ("a page that scripts build",), "id/caldwell": (websites.ERROR,), "id/star": (websites.REFUSED,)})
        self.assertEqual((sorted(found["dead"]), found["new"]), (["id/boise", "id/caldwell", "id/meridian"], []))
        self.assertEqual(sorted(self.month(before, {"id/boise": ("own",), "id/nampa": ("own",)}, seconds=-1)["dead"]), ["id/boise", "id/nampa"])

    def test_the_addresses_that_people_sent_are_looked_at_too(self):
        sent = {"id/boise": "https://boise.example/", "id/nampa": "https://nampa.example/", "zz/nowhere": "https://nowhere.example/"}
        found = self.month({"asked": sent}, {"id/boise": ("own",), "id/nampa": (websites.GONE,)}, asked={"https://boise.example/": ("id/boise", ("a blog of nothing",)), "https://nampa.example/": ("id/nampa", ("own",))})
        self.assertEqual((sorted(found["dead"]), found["sent"], "asked" in found), (["id/nampa"], {"id/boise": "https://boise.example/"}, False))

    def test_every_place_with_an_address_is_asked(self):
        """The first check left out towns under 1,000 people, every special district and every tribe. Their pages show an address, too."""
        kinds = {p.kind for p in websites.ours()}
        self.assertEqual(kinds, {"state", "county", "city", "town", "school", "district", "tribe"})
        self.assertGreater(sum((p.population or 0) < 1000 for p in websites.ours()), 10_000)


WILDER = dict(place="id/wilder", was="http://older.example", what_happened="It moved.", website=registry.place("id/wilder").website, proof="Its county links to it.", checked="2026-12-01")


class SettleTest(unittest.TestCase):
    """From one round to the registry: a second look, a proven new address or none, and the ones that nobody can vouch for."""
    PLACES = ("id/boise", "id/nampa", "id/meridian", "id/caldwell", "id/eagle", "id/kuna")

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.now, self.opened = {}, []
        websites._lists_towns.cache_clear()
        listed = {"meridiancity.gov": "id/meridian", "caldwell.gov": "id/caldwell"}
        for patch in (mock.patch.object(websites, "look", self.look), mock.patch.object(websites, "federal", lambda: listed), mock.patch.object(websites, "seen_lately", lambda url: "nampa" in url),
                      mock.patch.object(websites, "ours", lambda: [registry.place(i) for i in self.PLACES]), mock.patch("sys.stdout", io.StringIO()),
                      # Nobody has looked at Star yet, and Wilder's address was proven some other day.
                      mock.patch.object(websites, "rows", lambda: [("id.csv", [dict(id=i, website=registry.place(i).website, active="Y") for i in (*self.PLACES, "id/star", "id/wilder")])])):
            patch.start()
            self.addCleanup(patch.stop)

    def look(self, url):
        self.opened.append(url)
        host = websites._host(url)
        if host.endswith(".gov"):
            return dict(state=self.now.get(host, websites.OPENS), url=f"https://www.{host}/", safe=True, **websites.reads(dict(url=url, body=b"")))
        place = next(registry.place(i) for i in self.PLACES if websites._host(registry.place(i).website) == host)
        said = self.now[place.id]
        if said in websites.DEAD | {websites.NO_ANSWER, websites.REFUSED, websites.GONE}:
            return dict(state=said, url=url)
        (status, body, led), = pages(place, said).values()
        return dict(websites.reads(dict(url=led, body=body)), state=websites.OPENS, url=led, status=status, safe=True)

    def test_from_the_round_to_the_registry(self):
        self.now = {"id/boise": "own", "id/nampa": websites.NO_ANSWER, "id/meridian": "a blog of nothing", "id/caldwell": websites.FOR_SALE, "id/eagle": websites.REFUSED, "id/kuna": websites.GONE}
        visits, out = self.home / "visits.jsonl", self.home / "settled.json"
        websites.every(visits, 2)
        websites.every(visits, 2)
        self.assertEqual((len(self.opened), len(visits.read_text().splitlines())), (6, 6))              # The second time there is nothing left to visit.
        self.now |= {"caldwell.gov": websites.GONE, "id/kuna": "own"}
        websites.settle(visits, out, 2, self.PLACES)
        held = json.loads(out.read_text())
        # Nampa answers the Internet Archive, Kuna is back, and Caldwell's name in the federal list leads nowhere.
        self.assertEqual(websites.lost_ones(held), {"id/meridian": "somebody else's page", "id/caldwell": "the name is for sale"})
        self.assertEqual(held["found"], {"id/meridian": ["https://www.meridiancity.gov/", "The federal list of .gov names gives it to this government."]})
        asked = len(self.opened)
        websites.settle(visits, out, 2, self.PLACES)
        self.assertEqual(len(self.opened), asked)
        written = {}
        with mock.patch.object(websites, "checked", lambda: {"id/meridian": dict(place="id/meridian", was="http://older.example", what_happened="x", website="y", proof="z", checked="2026-12-24"), "id/wilder": WILDER}), mock.patch.object(websites, "keep", written.update), \
                mock.patch.object(websites, "apply", lambda: 2), mock.patch.object(websites, "UNSURE_LIST", self.home / "unsure.csv"):
            self.assertEqual(websites.settled(out, visits), (2, 2, 1, 3))
        del written["id/wilder"]
        self.assertEqual({i: (r["was"], r["what_happened"], r["website"]) for i, r in written.items()}, {
            "id/meridian": ("http://older.example " + registry.place("id/meridian").website, "It leads to somebody else's page now.", "https://www.meridiancity.gov/"),
            "id/caldwell": (registry.place("id/caldwell").website, "The name is for sale.", "")})
        self.assertEqual((self.home / "unsure.csv").read_text(), "place,why\nid/eagle,refuses\nid/nampa,unsure\nid/star,not looked at yet\n")

    def test_a_new_address_comes_only_with_proof(self):
        """From the federal list, from the front page where only a page was gone, or from the county's own page."""
        kuna, links = registry.place("id/kuna"), b"<title>Ada County, Idaho</title><h1>Ada County</h1><p>County Clerk. Board of Commissioners. Assessor. Sheriff. Boise, Idaho</p><a href='https://kuna-idaho.example/'>City of Kuna</a>"
        town = TOWN.replace(b"Riverton", b"Kuna")
        county = registry.place(kuna.counties[0]).website
        def proven(web, *given, safe=True, place=kuna, also=()):
            def look(url):
                led, page = web.get(url, (url, b""))
                return dict(websites.reads(dict(url=led, body=page)), state=websites.OPENS, url=led, status=200, safe=safe)
            websites._lists_towns.cache_clear()
            self.addCleanup(websites._lists_towns.cache_clear)
            with mock.patch.object(websites, "look", look), mock.patch.object(websites, "ours", lambda: [replace(p, website="http://www.kuna.example/" + p.id) for p in (place, *also)]):
                return (websites.proven(place, *given) or [""])[0]
        at = "https://" + websites._host(county) + "/"
        for web, given, right in (({"https://kuna.gov/": ("https://kuna.gov/", b"")}, ("kuna.gov",), "https://kuna.gov/"), ({"https://kuna.gov/": ("https://a.example/", town)}, ("kuna.gov",), ""),
                                  ({"http://kuna.example/": ("https://kuna.example/", town)}, ("", frozenset(), "http://kuna.example/old/page.htm"), "http://kuna.example/"),
                                  ({"http://kuna.example/": ("https://b.example/", town)}, ("", frozenset(), "http://kuna.example/old/page.htm"), ""),
                                  ({county: (at, links), "https://kuna-idaho.example/": ("https://kuna-idaho.example/", town)}, ("",), "https://kuna-idaho.example/"),
                                  ({county: (at, links), "https://kuna-idaho.example/": ("https://c.example/", town)}, ("",), ""),
                                  ({county: (at, links), "https://kuna-idaho.example/": ("https://kuna-idaho.example/", town)}, ("", frozenset(["kuna-idaho.example"])), ""),
                                  ({county: (at, links), "https://kuna-idaho.example/": ("https://kuna-idaho.example/", town.replace(b"Kuna", b"Star"))}, ("",), ""),
                                  ({county: (at, b"<title>Fashion</title>" + links.partition(b"</p>")[2]), "https://kuna-idaho.example/": ("https://kuna-idaho.example/", town)}, ("",), "")):
            with self.subTest(given=given, web=[(k, v[0]) for k, v in web.items()]):
                self.assertEqual(proven(web, *given), right)
        self.assertEqual(proven({county: (at, links), "https://kuna-idaho.example/": ("https://kuna-idaho.example/", town)}, "", safe=False), "")
        # A service center's front page names all its schools, and is nobody's own.
        gone, front = "http://kuna.example/old/page.htm", {"http://kuna.example/": ("https://kuna.example/", town)}
        self.assertEqual(proven({"http://kuna.example/": ("https://kuna.example/", town.replace(b"<title>Town of Kuna", b"<title>Service Center"))}, "", frozenset(), gone), "")
        self.assertEqual(proven(front, "", frozenset(), gone, also=[registry.place("id/boise")]), "")
        self.assertEqual(proven({"http://kuna.example/": ("https://kuna.example/", town.replace(b"<title>Town of Kuna", b"<title>Kuna EDC"))}, "", frozenset(), gone), "")
        self.assertEqual(proven(front, "", frozenset(), gone, place=registry.place("id/schools/kuna")), "", "The town's website isn't its school district's.")

    def test_a_sure_address_takes_the_place_of_one_that_nobody_can_vouch_for(self):
        """Only from the federal list, and in the part that can be left out. Until then the old one stays, and says "website"."""
        self.now = {i: "own" for i in self.PLACES} | {"id/meridian": "a page that scripts build", "id/eagle": "a page that scripts build", "id/caldwell": websites.REFUSED}
        visits, out = self.home / "visits.jsonl", self.home / "settled.json"
        websites.every(visits, 2)
        websites.settle(visits, out, 2, self.PLACES)
        self.assertEqual(sorted(json.loads(out.read_text())["found"]), ["id/meridian"])
        listed, written = self.home / "unsure.csv", []
        with mock.patch.object(websites, "checked", lambda: {}), mock.patch.object(websites, "keep", lambda rows: written.append(rows)), mock.patch.object(websites, "apply", lambda: 0), mock.patch.object(websites, "UNSURE_LIST", listed):
            websites.settled(out, visits, "lost")
            self.assertEqual((written.pop(), listed.read_text()), ({}, "place,why\nid/caldwell,refuses\nid/eagle,unsure\nid/meridian,unsure\nid/star,not looked at yet\nid/wilder,not looked at yet\n"))
            websites.settled(out, visits, "new")
        self.assertEqual({i: (r["what_happened"], r["website"]) for i, r in written.pop().items()}, {"id/meridian": ("No program could tell whose page it is.", "https://www.meridiancity.gov/")})
        self.assertEqual(listed.read_text(), "place,why\nid/caldwell,refuses\nid/eagle,unsure\nid/star,not looked at yet\nid/wilder,not looked at yet\n")
        # An old row knows an older address. The one that is there now still has to give way to the new one.
        old = {"id/meridian": dict(place="id/meridian", was="http://older.example", what_happened="It moved.", website="http://older-still.example", proof="x", checked="2026-01-01")}
        with mock.patch.object(websites, "checked", lambda: dict(old)), mock.patch.object(websites, "keep", lambda rows: written.append(rows)), mock.patch.object(websites, "apply", lambda: 0), mock.patch.object(websites, "UNSURE_LIST", listed):
            websites.settled(out, visits, "new")
        self.assertEqual(websites.right(dict(id="id/meridian", website=registry.place("id/meridian").website), written.pop()), "https://www.meridiancity.gov/")
        self.assertNotIn("meridian", listed.read_text())

    def test_a_lost_address_that_was_left_in_is_vouched_for_by_nobody(self):
        self.now = {i: "own" for i in self.PLACES} | {"id/nampa": websites.GONE}
        visits, out, listed = self.home / "visits.jsonl", self.home / "settled.json", self.home / "unsure.csv"
        websites.every(visits, 2)
        websites.settle(visits, out, 2, self.PLACES)
        for part, said in (("new", "id/nampa,unsure\n"), ("lost", "")):
            with mock.patch.object(websites, "checked", dict), mock.patch.object(websites, "keep", lambda rows: None), mock.patch.object(websites, "apply", lambda: 0), mock.patch.object(websites, "UNSURE_LIST", listed):
                websites.settled(out, visits, part)
            self.assertEqual(listed.read_text(), "place,why\n" + said + "id/star,not looked at yet\nid/wilder,not looked at yet\n", part)

    def test_an_older_proof_gives_way_to_a_newer_look(self):
        """Its county linked to it once. What stands there today counts more, except where the website lets no program in."""
        site, visits, out, listed = registry.place("id/eagle").website, self.home / "visits.jsonl", self.home / "settled.json", self.home / "unsure.csv"
        row = dict(place="id/eagle", was="http://older.example", what_happened="It moved.", website=site, proof="Its county links to it.", checked="2026-12-01")
        for now, why in (("own", ""), (websites.REFUSED, ""), ("a page that scripts build", "id/eagle,unsure\n"), (websites.GONE, "id/eagle,unsure\n"), ("a blog of nothing", "id/eagle,unsure\n")):
            for file in (visits, out):
                file.unlink(missing_ok=True)
            self.now = {i: "own" for i in self.PLACES} | {"id/eagle": now}
            websites.every(visits, 2)
            websites.settle(visits, out, 2, self.PLACES)
            with mock.patch.object(websites, "checked", lambda: {"id/eagle": dict(row), "id/wilder": WILDER}), mock.patch.object(websites, "keep", lambda rows: None), mock.patch.object(websites, "apply", lambda: 0), \
                    mock.patch.object(websites, "UNSURE_LIST", listed):
                websites.settled(out, visits, "new")
            self.assertEqual(listed.read_text(), "place,why\n" + why + "id/star,not looked at yet\n", now)

    def test_lost_and_new_can_be_written_apart(self):
        """So one can be reviewed, or left out, without the other."""
        self.now = {i: "own" for i in self.PLACES} | {"id/nampa": websites.GONE}
        visits, out = self.home / "visits.jsonl", self.home / "settled.json"
        websites.every(visits, 2)
        websites.settle(visits, out, 2, self.PLACES)
        held = json.loads(out.read_text())
        self.assertIn("id/nampa", websites.lost_ones(held))
        with mock.patch.object(websites, "checked", lambda: {}), mock.patch.object(websites, "keep", lambda rows: written.append(dict(rows))), mock.patch.object(websites, "apply", lambda: 0), \
                mock.patch.object(websites, "UNSURE_LIST", self.home / "unsure.csv"):
            written = []
            websites.settled(out, visits, "lost")
            lost_only = written[-1]
            written = []
            websites.settled(out, visits, "new")
            new_only = written[-1]
        self.assertIn("id/nampa", lost_only)
        self.assertNotIn("id/nampa", new_only)

    def test_an_address_that_the_lists_bring_back_stays_out(self):
        held = {"x": dict(was="http://first.example http://second.example", website="")}
        self.assertEqual([websites.right(dict(id="x", website=w), held) for w in ("http://first.example", "http://second.example", "", "http://new.example")], ["", "", "", "http://new.example"])


class CheckedTest(unittest.TestCase):
    def test_every_address_has_its_proof_and_no_dead_one_is_left(self):
        held = websites.checked()
        self.assertGreater(len(held), 3600)
        for i, r in held.items():
            place = registry.place(i)
            self.assertIsNotNone(place, i)
            self.assertEqual(bool(r["website"]), bool(r["proof"]), i)
            self.assertRegex(r["website"], r"^(?:https?://[a-z0-9.-]+/\S*)?$")
            self.assertNotEqual(place.website, r["was"] or "-", f"{i} still has the dead address")

    def test_a_newer_official_list_wins(self):
        held = {"id/boise": dict(place="id/boise", was="http://old.example", website="https://new.example/")}
        for listed, now in (("http://old.example", "https://new.example/"), ("https://newest.example", "https://newest.example")):
            self.assertEqual(websites.right({"id": "id/boise", "website": listed}, held), now)

    def test_known_ones(self):
        for i, site in {"ca/los-angeles": "https://lacity.gov/", "tx/austin": "https://www.austintexas.gov/", "mo/kansas-city": "https://www.kcmo.gov/", "ny/saratoga-springs": "https://saratogaspringsny.gov/", "oh/cincinnati": "", "ri/bristol-town": "https://bristolri.gov/", "ny/buffalo": "https://buffalony.gov/", "ca/vista": "https://vista.gov/", "ga/dallas": ""}.items():
            self.assertEqual(registry.place(i).website, site, i)


if __name__ == "__main__":
    unittest.main()
