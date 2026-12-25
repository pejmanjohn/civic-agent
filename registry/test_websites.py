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

    def whose(self, page, url="https://www.cityofmarfa.example/", place="tx/marfa", **more):
        found = dict(state=websites.OPENS, safe=True, **websites.reads(dict(url=url, body=page))) | dict(url=url) | more
        return websites.whose(registry.place(place), found)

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

    def sent(self, web, *websites_sent, austin="https://austintexas.gov"):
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
                  dict(id="tx/presidio-county", website="https://www.co.presidio.tx.us", active="Y", county="")]
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(websites, "look", look), mock.patch.object(websites, "rows", lambda: [("tx.csv", listed)]):
            given, out = Path(folder) / "sent.json", Path(folder) / "out.json"
            given.write_text(json.dumps({"websites": [dict(place=p, host=h, **more) for p, h, more in websites_sent]}))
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
        for ours, lately, right in ((websites.NO_NAME, None, True), (websites.FOR_SALE, None, True), (websites.NO_ANSWER, False, True), (websites.NO_ANSWER, True, False), (websites.GONE, None, False),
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

    def test_a_state_whose_name_is_in_anothers(self):
        for place, text, right in (("ks/wichita", "Little Rock, Arkansas", False), ("ks/wichita", "Wichita, Kansas", True), ("va/richmond", "Wheeling, West Virginia", False), ("va/richmond", "Richmond, Virginia", True), ("wv/wheeling", "Wheeling, West Virginia", True)):
            self.assertEqual(websites._names_state(place, {"text": text}), right, (place, text))

    def test_the_words_of_a_link_have_to_be_the_towns_name(self):
        for place, label, right in (("tx/marfa", "City of Marfa, Texas", True), ("tx/marfa", "Marfa", True), ("tx/marfa", "Visit the City of Marfa website", True), ("tx/marfa", "Marfa Chamber of Commerce", False),
                                    ("tx/marfa", "Stay in Marfa", False), ("tx/marfa", "Presidio", False), ("tx/marfa", "", False), ("tx/austin", "Port Austin", False)):
            self.assertEqual(websites._calls(label, registry.place(place)), right, label)
        page = b"<a href='https://a.example/'>Marfa <a href='/x'>City of Marfa</a> <a href='https://b.example/'><b>Our</b> sponsor</a> <a href='https://b.example/'>Marfa</a>"
        self.assertEqual(websites.reads(dict(url="https://x.example/", body=page))["called"], {"a.example": ["Marfa"], "b.example": ["Our sponsor", "Marfa"]})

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


class MonthTest(unittest.TestCase):
    def month(self, before, states, archive):
        """`states` holds what each place answers the first and the second time."""
        turns = dict.fromkeys(states, 0)

        def look(url):
            place = "/".join(url.split("/")[-2:])
            turns[place] += 1
            return dict(state=states[place][turns[place] - 1], url=url)
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(websites, "look", look), mock.patch.object(websites, "PAUSE", 0), \
                mock.patch.object(websites, "seen_lately", lambda url: archive.get("/".join(url.split("/")[-2:]))):
            path = Path(folder) / "websites.json"
            path.write_text(json.dumps(before), encoding="utf-8")
            websites.month(path, [(i, f"https://x.example/{i}") for i in states], wait=0, workers=2)
            return json.loads(path.read_text(encoding="utf-8"))

    def test_only_what_is_dead_twice_is_listed(self):
        gone, none, sale = websites.NO_ANSWER, websites.NO_NAME, websites.FOR_SALE
        found = self.month({}, {"id/boise": (none, none), "id/nampa": (none, websites.OPENS), "id/meridian": (gone, gone), "id/caldwell": (gone, gone),
                                "id/eagle": (gone, gone), "id/kuna": (websites.REFUSED,), "id/star": (sale, sale)}, {"id/meridian": True, "id/caldwell": False, "id/eagle": None})
        self.assertEqual(sorted(found["dead"]), ["id/boise", "id/caldwell", "id/star"])
        self.assertEqual((found["looked"], found["first"], found["new"]), (7, True, sorted(found["dead"])))
        again = self.month(found, {"id/boise": (none, none), "id/kuna": (none, none)}, {})
        self.assertEqual((again["first"], again["new"], sorted(again["dead"])), (False, ["id/kuna"], ["id/boise", "id/kuna"]))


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
        for i, site in {"ca/los-angeles": "https://lacity.gov/", "tx/austin": "https://www.austintexas.gov/", "mo/kansas-city": "https://www.kcmo.gov/", "ny/saratoga-springs": "", "oh/cincinnati": ""}.items():
            self.assertEqual(registry.place(i).website, site, i)


if __name__ == "__main__":
    unittest.main()
