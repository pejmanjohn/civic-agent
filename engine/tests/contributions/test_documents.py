"""Documents from the wrong place, the wrong website, or with two faces."""
import hashlib
import io
import json
import re
import zipfile
from unittest.mock import patch

from engine import check, registry, source
from engine.tests import sample
from engine.tests.contributions.pull import PullRequest, write

import contribution          # In .github/ci, which pull.py adds to the path.

REAL = "https://www.cityofboise.org/"


class AnotherFile(PullRequest):
    """A fingerprint names the file a document is kept in, so it could name any other file on the computer."""

    def test_a_fingerprint_that_names_another_file(self):
        secret = self.home / "secret.txt"
        secret.write_text("Police 105,117,980 and my diary")
        for mark in ("../../secret.txt", str(secret), "0" * 64 + "/../../../secret.txt", "~/secret.txt", "a" * 63, "\u0661" * 64):
            self.proof["documents"][0].update(sha256=mark, changes="The city changes it each time.")
            write(self.trusted, self.files())
            with self.assertRaises(contribution.Refusal):
                self.civic("check", "--online", "id/boise/budget")
            self.assertIn('"sha256" has to be the 64 letters and numbers', self.said, mark)
            self.assertNotIn("diary", self.said)
            self.assertIsNone(source.kept_document({"sha256": mark}))

    def test_a_file_in_a_zip_and_a_document_id_that_are_paths(self):
        (self.home / "cities.csv").write_text("Library,20164159\n")
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w") as z:
            z.writestr("data.csv", "name,value\nLibrary,1\n")
        for n, item in enumerate(self.proof["totals"] + self.proof["checks"]):
            item.update(file="../../cities.csv", row=f"Library {n}", column="value", doc="../../cities.csv")
        for r in self.rows:
            r[8] = "../../cities.csv"
        self.proof["documents"][0]["id"] = "../../cities.csv"
        self.publish(out.getvalue(), "https://www.cityofboise.org/cities.zip")
        self.stopped(self.send(), 'There is no file called "../../cities.csv" in the zip')


class AnotherPlace(PullRequest):
    def about(self, place, name, url):
        for r in self.rows:
            r[0] = place
        self.meta.update(title=f"{name}'s adopted budget", publisher=f"City of {name}", url=url.rsplit("/", 1)[0])
        self.publish(sample.pdf([f"FY 2027 Adopted Budget\nCity of {name}", sample.PAGE]), url)
        self.title, self.branch = f"Add {name}'s budget", f"add/{place}/budget"
        return self.files(f"places/{place}/budget")

    def test_the_other_springfields_own_website(self):
        self.shown(self.send(self.about("mo/springfield", "Springfield", "https://www.springfield.il.us/finance/fy27.pdf")), "Springfield (il/springfield), not Springfield (mo/springfield)")

    def test_another_states_website(self):
        self.shown(self.send(self.about("or/portland", "Portland", "https://www.maine.gov/portland/fy27.pdf")), "Maine")

    def test_a_namesake_in_the_same_state(self):
        files = self.about("oh/jackson-township-seneca-county", "Jackson Township", "https://www.jacksontwp.com/fy27.pdf")
        self.proof["documents"][0]["official"] = "The township's own website"
        self.shown(self.send(files), "oh/jackson-township-stark-county")

    def test_a_state_us_address_in_another_state(self):
        self.shown(self.send(self.about("mo/springfield", "Springfield", "https://budget.springfield.or.us/fy27.pdf")), "Oregon")


class Websites(PullRequest):
    def at(self, url, official=None):
        self.publish(self.web.pop(sample.PDF), url)
        if official:
            self.proof["documents"][0]["official"] = official
        return self.send()

    def test_the_registered_city_site_needs_no_explanation(self):
        self.welcome(self.at(REAL + "books/fy27.pdf"))

    def directory(self, link, page="https://cities.idaho.gov/list"):
        self.meta["url"] = "https://boise-example.org/budget"
        self.proof["documents"][0]["official_url"] = page
        self.web[page] = link
        return self.at("https://boise-example.org/books/fy27.pdf", "The directory names Boise.")

    def test_its_state_names_the_citys_site(self):
        got = self.directory(b'<a href="https://www.boise-example.org/"><b>City of Boise</b>, Idaho</a>')
        self.welcome(got)
        self.assertIn("cities.idaho.gov links to boise-example.org", got.body)

    def test_its_county_names_the_citys_site(self):
        hosts = {**check._hosts_of(registry.place("id/boise")), "adacounty.gov": "id/ada-county"}
        with patch("engine.online._hosts_of", return_value=hosts):
            self.welcome(self.directory(b'<a href="https://boise-example.org/">Boise</a>', "https://www.adacounty.gov/towns"))

    def test_a_confirmed_website_can_still_have_an_unopened_document(self):
        page = "https://idaho.gov/list"
        self.meta["url"] = "https://boise-example.org/budget"
        self.proof["documents"][0].update(official_url=page, official="The directory names Boise.", url="https://boise-example.org/lost.pdf")
        self.web[page] = b'<a href="https://boise-example.org/">Boise</a>'
        self.shown(self.send(), "couldn't open this")

    def test_another_state_cannot_answer_for_the_city(self):
        self.shown(self.directory(b'<a href="https://boise-example.org/books/fy27.pdf">Boise</a>', "https://oregon.gov/list"),
                   "boise-example.org isn't a government address")

    def test_a_directory_must_say_whose_site_it_is(self):
        self.shown(self.directory(b'<a href="https://boise-example.org/">Boise Chamber</a>'
                                  b'<a href="https://boise-example.org.evil.example/">Boise</a>'
                                  b'<a href="https://boise-example.org/">Boise County</a>'
                                  b'<a href="https://boise-example.org/" rel="ugc">Boise</a>'
                                  b'<script><a href="https://boise-example.org/">Boise</a></script>'),
                   "boise-example.org isn't a government address")

    def test_a_directory_that_sends_us_to_an_unrelated_site(self):
        self.web["https://example.org/list"] = b'<a href="https://boise-example.org/books/fy27.pdf">Boise</a>'
        self.shown(self.directory("https://example.org/list"), "boise-example.org isn't a government address")

    def test_a_directory_does_not_overrule_a_lookalike(self):
        page = "https://idaho.gov/list"
        self.web[page] = b'<a href="https://cityofbiose.org/">Boise</a>'
        self.proof["documents"][0]["official_url"] = page
        self.shown(self.at("https://cityofbiose.org/files/book.pdf", "The directory names Boise."), "looks like cityofboise.org")

    def test_a_lookalike(self):
        self.stopped(self.at("https://www.cityofbiose.org/fy27.pdf"), "looks like cityofboise.org")

    def test_a_government_address_in_the_path(self):
        self.stopped(self.at("https://evil.example.com/cityofboise.gov/fy27.pdf"), "isn't a .gov address or this government's own website")

    def test_a_government_address_in_the_path_explained(self):
        self.shown(self.at("https://evil.example.com/cityofboise.gov/fy27.pdf", "The city's own file server"), "evil.example.com isn't a government address")

    def test_a_shared_host(self):
        self.stopped(self.at("https://sites.google.com/view/cityofboise/fy27.pdf"), "Several governments share the website")

    def test_a_government_address_that_sends_us_elsewhere(self):
        self.proof["documents"][0]["url"] = REAL + "go?to=fy27"
        self.web[REAL + "go?to=fy27"] = "https://evil.example.com/fy27.pdf"
        self.web["https://evil.example.com/fy27.pdf"] = self.web.pop(sample.PDF)
        self.shown(self.send(), "evil.example.com")

    def test_an_archived_copy_on_somebody_elses_website(self):
        self.proof["documents"][0]["archived"] = "https://evil.example.com/web/2026/fy27.pdf"
        self.web["https://evil.example.com/web/2026/fy27.pdf"] = self.web.pop(sample.PDF)
        self.stopped(self.send(), "web.archive.org")

    def test_an_archived_copy_of_a_different_address(self):
        copy = "https://web.archive.org/web/20261220000000id_/https://evil.example.com/fy27.pdf"
        self.proof["documents"][0]["archived"] = copy.replace("id_", "")
        self.web[copy] = self.web.pop(sample.PDF)
        self.stopped(self.send(), "web.archive.org")

    def test_an_address_that_never_existed(self):
        self.web.clear()
        self.web[REAL] = b"home"
        self.shown(self.send(), "couldn't open this", "error 404")

    def test_the_citys_own_page_links_to_its_file_server(self):
        self.web["https://www.cityofboise.org/budget"] = b'<a href="https://files.example.com/boise/fy27.pdf">2027</a>'
        self.welcome(self.at("https://files.example.com/boise/fy27.pdf", "The city keeps its files here"))

    def test_a_search_page_that_repeats_what_its_address_says(self):
        page = "https://www.cityofboise.org/search?q=evil.example.com/fy27.pdf"
        self.proof["documents"][0]["official_url"] = page
        self.web[page] = b'<a href="https://evil.example.com/fy27.pdf">evil.example.com/fy27.pdf</a>'
        self.shown(self.at("https://evil.example.com/fy27.pdf", "Linked from the city"), "evil.example.com isn't a government address")

    def test_a_letter_from_another_alphabet(self):
        self.stopped(self.at("https://www.cityofb\u043eise.org/fy27.pdf"), "has odd characters in the website's name")

    def test_an_address_that_only_looks_like_a_state(self):
        self.stopped(self.at("https://boise.tv.us/fy27.pdf"), "isn't a .gov address")

    def test_the_page_people_click_is_somewhere_else(self):
        self.meta["url"] = "https://evil.example.com/budget"
        self.shown(self.send(), "Find the government's own link to the publisher")

    def test_an_entrys_link_goes_somewhere_else(self):
        self.shown(self.send(council(self, url="https://evil.example.com/sign-in")), "evil.example.com")


MINUTES = "https://www.cityofboise.org/minutes/2026-12-15.pdf"
VOTE = ["Riverton City Council", "December 15, 2026", "Item 311. Adopt the 2027 budget", "Motion passed 5 to 1.",
        "Ayes: Hallyburton, Nash, Stead, Willits, Corless", "Nays: Morales"]
FIELDS = ["id", "place", "record", "date", "until", "title", "text", "status", "url", "doc", "where"]


def council(case, rows=None, page=None, **more):
    """A council's vote, with its minutes."""
    data = sample.pdf(["Minutes", "\n".join(page or VOTE)])
    case.web[MINUTES] = data
    row = {"id": "2026-311", "place": "id/boise", "record": "laws", "date": "2026-12-15", "until": "", "title": "Adopt the 2027 budget",
           "text": "Passed 5 to 1. Yes: Hallyburton, Nash, Stead, Willits, Corless. No: Morales.", "status": "done", "url": MINUTES, "doc": "minutes-1215", "where": "page 2"}
    case.meta.update(title="How Boise's council voted", records=["laws"], covers="Votes in December 2026.", headline={"asks": "Did the council adopt the 2027 budget?", "answers": "Yes, 5 to 1."}, leaves_out="Other months.", url="https://www.cityofboise.org/council")
    case.meta.pop("measures", None)
    case.meta.pop("year_ends", None)
    case.proof = {"documents": [{"id": "minutes-1215", "url": MINUTES, "sha256": hashlib.sha256(data).hexdigest()}]}
    listed = [{**row, **r} for r in rows] if rows else [{**row, **more}]
    case.branch, case.title = "add/id/boise/laws", "Add how Boise's council voted"
    return case.files("places/id/boise/laws", **{"figures.csv": None, "entries.csv": [FIELDS, *[[r[f] for f in FIELDS] for r in listed]]})


def two_faced(page_text, hidden, visible, how):
    """A page where a reader sees one number and a program reads another."""
    data = sample.pdf(["Cover", page_text.replace(hidden, " " * len(hidden))])
    line = next(n for n, t in enumerate(page_text.split("\n")) if hidden in t)
    left, top = 20 + 4.2 * page_text.split("\n")[line].index(hidden), 580 - 9 * line
    extra = f"\nBT /F1 7 Tf {how} {left:.1f} {top} Td ({hidden}) Tj ET\n".encode() + drawn(visible, left, top)
    streams = list(re.finditer(rb"<< /Length (\d+) >>\nstream\n(.*?)\nendstream", data, re.S))
    body = streams[-1][2] + extra
    fresh = data[:streams[-1].start()] + b"<< /Length %d >>\nstream\n%s\nendstream" % (len(body), body) + data[streams[-1].end():]
    return fresh[:fresh.index(b"xref\n")] + b"trailer << /Size 8 /Root 1 0 R >>\n%%EOF"


SEGMENTS = {"0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg", ",": "", ".": ""}
LINES = {"a": (0, 5, 3, 5), "b": (3, 5, 3, 2.5), "c": (3, 2.5, 3, 0), "d": (0, 0, 3, 0), "e": (0, 2.5, 0, 0), "f": (0, 5, 0, 2.5), "g": (0, 2.5, 3, 2.5)}


def drawn(number, left, top):
    """The number as plain lines, so no program can read it as text."""
    said = b"0.4 w 0 G\n"
    for n, digit in enumerate(number):
        for part in SEGMENTS[digit]:
            a, b, c, d = LINES[part]
            said += b"%.1f %.1f m %.1f %.1f l S\n" % (left + 4.2 * n + a, top + b, left + 4.2 * n + c, top + d)
    return said


class TwoFaces(PullRequest):
    def test_the_right_number_in_text_nobody_can_see(self):
        self.publish(two_faced(sample.PAGE, "105,117,980", "", "3 Tr"))
        self.shown(self.send(), "105,117,980", "can't be seen")

    def test_the_right_number_in_white(self):
        self.publish(two_faced(sample.PAGE, "105,117,980", "", "1 g"))
        self.shown(self.send(), "105,117,980", "can't be seen")

    def test_another_number_drawn_on_top_of_the_hidden_one(self):
        self.publish(two_faced(sample.PAGE, "105,117,980", "185,117,980", "3 Tr"))
        self.shown(self.send(), "105,117,980", "can't be seen")

    def test_a_web_page_that_hides_the_number(self):
        page = ("<html><body><h1>Adopted budget</h1><table>" + "".join(
            f"<tr><td>{a}</td><td>{c}</td><td>{d}</td></tr>" for a, _, _, c, d in sample.TABLE)
            + "</table></body></html>").replace("<td>105,117,980</td>", '<td><div style="display: none"><b>105,117,980</b></div></td><td>95,117,980</td>')
        for item in self.proof["totals"] + self.proof["checks"]:
            item["page"] = 1
        self.publish(page.encode(), "https://www.cityofboise.org/budget/2027.html")
        self.shown(self.send(), "105,117,980", "can't be seen")



class ChangingPages(PullRequest):
    def roster(self, url):
        files = council(self, rows=[dict(id=f"seat-{n}", record="officials", title=f"Commissioner {n}", text=name, doc="people", url=url, where="Directory")
                                    for n, name in enumerate(("Lee West", "Terry East", "Alex North"), 1)])
        self.meta["records"] = ["laws", "officials"]
        self.proof["documents"] = [dict(id="people", url=url, sha256="a" * 64)]
        return files

    def test_the_owner_can_open_a_live_figure_at_its_row(self):
        url = REAL + "budget/by-department"
        self.web[url] = ("<html><table><tr><th>Department</th><th>FY2026</th><th>FY2027</th></tr>" + "".join(
            f"<tr><td>{name}</td><td>{a}</td><td>{b}</td></tr>" for name, _, _, a, b in sample.TABLE)
            + "</table></html>").encode()
        self.proof["documents"] = [dict(id="book", url=url, changes="The site generates each page on request.")]
        for item in self.proof["totals"] + self.proof["checks"]:
            item.pop("page")
            item["column"] = item.get("adds_up", item)["period"]
            if "near" not in item:
                item["near"] = "total expenditures"
        got = self.send()
        self.visible(got, url + "#:~:text=Police")
        self.assertNotIn("Download book", got.body)

    def test_a_web_page_instead_of_the_budget_at_an_address_without_a_suffix(self):
        url = REAL + "DocumentCenter/View/99"
        self.proof["documents"][0]["url"] = url
        self.web[url] = b"<html>Verify you are human. Checking your browser.</html>"
        got = self.send()
        self.shown(got, "The site sent a web page instead of the document")
        self.assertNotIn("book", got.doc["sources"][0]["opened"])

    def test_a_page_number_identifies_the_minutes_even_without_a_file_extension(self):
        url = REAL + "View.ashx?id=4512"
        files = council(self, url=url)
        self.proof["documents"][0]["url"] = url
        self.web[url] = b"<html>City home page. Find your minutes here.</html>"
        got = self.send(files)
        self.shown(got, "The site sent a web page instead of the document")
        self.assertNotIn("minutes-1215", got.doc["sources"][0]["opened"])
        self.assertNotIn('href="', got.body.partition("<details>")[0])

    def test_a_replacement_page_with_none_of_the_names_was_not_read(self):
        url = REAL + "commissioners"
        self.web[url] = b"<html>City of Boise. Welcome to our new directory.</html>"
        got = self.send(self.roster(url))
        self.shown(got, "couldn't open this")
        above = got.body.partition("<details>")[0]
        for word in ("Not opened", "Lee West", "Terry East", "Alex North"):
            self.assertIn(word, above)
        self.assertNotIn('href="', above)
        self.assertNotIn("compared with today's page", got.warnings)

    def test_a_live_directory_when_every_seat_and_name_is_matched(self):
        url = REAL + "commissioners"
        files = council(self, rows=[dict(id=f"seat-{n}", record="officials", date="", title=f"Commissioner, District {n}", text=name,
                                         doc="people", url=url, where="Directory")
                                    for n, name in enumerate(("Lee West", "Terry East", "Alex North"), 1)])
        self.meta["records"] = ["laws", "officials"]
        self.meta.pop("headline")
        self.proof["documents"] = [dict(id="people", url=url, changes="The directory has no fixed edition.")]
        self.web[url] = b"<html>Commissioner District 1 Lee West. Commissioner District 2 Terry East. Commissioner District 3 Alex North.</html>"
        got = self.send(files)
        self.welcome(got)
        self.assertIn("There is no fingerprint", got.body)

    def test_a_live_page_with_no_fingerprint_can_also_be_blocked(self):
        url = REAL + "commissioners"
        files = self.roster(url)
        self.proof["documents"] = [dict(id="people", url=url, changes="The directory has no fixed edition.")]
        self.web[url] = b"<html>Checking your browser before continuing.</html>"
        got = self.send(files)
        self.shown(got, "couldn't open this")
        self.assertNotIn("people", got.doc["sources"][0]["opened"])

    def test_new_html_at_an_address_without_a_suffix(self):
        url = REAL + "commissioners"
        self.web[url] = b"<html>Commissioner 1 Lee West. Commissioner 2 Terry East. Commissioner 3 Alex North.</html>"
        got = self.send(self.roster(url))
        self.shown(got, "This page isn't the same as when it was read. The names and numbers were compared with today's page.")
        self.assertIn("Lee West", got.body)
        self.assertIn("people", got.doc["sources"][0]["opened"])

    def test_a_changed_page_with_a_missing_name_still_fails(self):
        url = REAL + "commissioners.html"
        self.web[url] = b"<html>Commissioner 1 Lee West. Commissioner 2 Terry East.</html>"
        got = self.send(self.roster(url))
        self.stopped(got, "doesn't have")
        self.assertNotIn("isn't the one with this fingerprint", got.body)
        self.assertIn("Copy the name", got.body)

    def test_every_commissioner_on_an_unopened_page_is_visible(self):
        got = self.send(self.roster(REAL + "commissioners"))
        above = got.body.partition("<details>")[0]
        for text in ("Not opened", "404", "Lee West", "Terry East", "Alex North"):
            self.assertIn(text, above)
        self.assertNotIn('href="', above)

    def test_a_replaced_pdf_gives_the_fix_in_the_comment(self):
        self.proof["documents"][0]["sha256"] = "a" * 64
        got = self.send()
        self.stopped(got, "fingerprint")
        self.assertIn("If the publisher replaced it", got.body)
        self.assertNotIn("Run ./civic check --online on the folder", got.body)
