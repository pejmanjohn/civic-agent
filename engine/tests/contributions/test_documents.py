"""Documents from the wrong place, the wrong website, or with two faces."""
import hashlib
import io
import json
import re
import zipfile
from unittest import mock

from engine import github, source, verify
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

    def test_a_fingerprint_that_names_another_file_in_somebody_elses_pull_request(self):
        self.proof["documents"][0]["sha256"] = "../../secret.txt"
        sent = {"source.json": json.dumps(self.meta).encode(), "proof.json": json.dumps(self.proof).encode()}
        with mock.patch.object(github, "pull_file", lambda number, name: sent.get(name)), mock.patch.object(github, "pulls", lambda: []):
            with self.assertRaisesRegex(verify.Refused, "sha256.* has to be the 64 letters and numbers"):
                verify.documents("7")

    def test_a_file_in_a_zip_and_a_document_id_that_are_paths(self):
        (self.home / "cities.csv").write_text("Library,20164159\n")
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w") as z:
            z.writestr("data.csv", "name,value\nLibrary,1\n")
        for item in self.proof["totals"] + self.proof["checks"]:
            item.update(file="../../cities.csv", row="Library", column="value", doc="../../cities.csv")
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

