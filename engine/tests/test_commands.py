import io
import json
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

from engine import cli, github, links, registry, show, verify
from engine.tests.sample import HAS_PDF, PAGE, Case, pdf


class Finding(unittest.TestCase):
    def test_the_place_a_person_means(self):
        for said, first in (("boise", "id/boise"), ("springfield il", "il/springfield"), ("portland oregon", "or/portland"), ("st louis", "mo/st-louis"),
                            ("Saint Paul, MN", "mn/st-paul"), ("king county wa", "wa/king-county"), ("dc", "dc"), ("new york city", "ny/new-york"),
                            ("city of spokane", "wa/spokane"), ("city:spokane", "wa/spokane"), ("id/boise", "id/boise"), ("index", "wa/index"),
                            ("san francisco", "ca/san-francisco"), ("washington county oregon", "or/washington-county"), ("texas", "tx"), ("new york", "ny"), ("washington state", "wa"), ("indiana, pennsylvania", "pa/indiana")):
            with self.subTest(said=said):
                self.assertEqual(registry.find(said)[0].id, first)

    def test_a_name_that_two_places_share_gives_both(self):
        self.assertEqual({p.id for p in registry.find("king county")[:2]}, {"wa/king-county", "tx/king-county"})
        self.assertEqual({p.id for p in registry.find("portland")[:2]}, {"or/portland", "me/portland"})
        self.assertEqual(registry.find("xyzzyplugh"), [])

    def test_who_else_is_there(self):
        around = {p.id for p in registry.inside("id/boise")}
        self.assertIn("id/ada-county", around)
        self.assertIn("id/districts/ada-county-highway-district", around)
        self.assertNotIn("id/boise", around)
        self.assertIn("id/boise", {p.id for p in registry.inside("id/ada-county")})
        self.assertEqual(registry.was("city:spokane"), "wa/spokane")
        self.assertIsNone(registry.was("city:nowhere"))


class Commands(Case):
    def run_civic(self, *args, expect=0):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = cli.main(list(args))
        self.assertEqual(code, expect, out.getvalue() + err.getvalue())
        return out.getvalue() + err.getvalue()

    def test_show_fits_on_a_screen_and_starts_with_the_state_file(self):
        said = self.run_civic("show", "id/boise")
        self.assertLess(len(said.splitlines()), 40)
        self.assertIn("Ada County Highway District (id/districts/ada-county-highway-district)", said)
        self.assertIn("  1. id/spending", said)
        self.assertLess(said.index("id/spending"), said.index("id/boise/budget"))
        self.assertIn("Found by machine, not checked yet", said)

    def test_show_says_what_is_loaded(self):
        self.write()
        self.assertIn("own records, 2026 to 2027", self.run_civic("show", "id/boise"))
        self.assertNotIn("own records", self.run_civic("show", "id/meridian"))

    def test_show_names_open_work_and_forgets_quiet_drafts(self):
        pull = {"number": 7, "draft": True, "user": {"login": "sam"}, "head": {"ref": "add/id/boise/budget"}, "updated_at": "2020-01-01T00:00:00Z"}
        for days, words in (("2020-01-01T00:00:00Z", "It has been quiet for a week"), ("2999-01-01T00:00:00Z", "Being worked on: id/boise/budget, by sam")):
            github.pulls.cache_clear()
            with mock.patch.object(github, "_get", lambda path: [{**pull, "updated_at": days}, {**pull, "head": {"ref": "add/$(curl x)"}}]):
                self.assertIn(words, self.run_civic("show", "id/boise"))
        github.pulls.cache_clear()

    def test_new_then_fill_in_then_check(self):
        said = self.run_civic("new", "id/boise/budget")
        self.assertIn("source.json", said)
        self.assertIn('"title" still has the question in it', self.run_civic("check", "id/boise/budget", expect=1))
        self.run_civic("new", "id/boise/budget", "--numbers")
        self.assertEqual({p.name for p in (self.places / "id/boise/budget").iterdir()}, {"source.json", "figures.csv", "proof.json"})
        self.assertIn("nothing was missing", self.run_civic("new", "id/boise/budget", "--numbers"))

    def test_new_refuses_with_the_right_address(self):
        for name, hint in (("id/boise", "id/boise/budget"), ("id/boise/budget-2027", "Leave the year out"), ("id/bosie/budget", "isn't the address of a government"),
                           ("id/boise/budget-police", "Call it id/boise/budget"), ("id/boise/jail", "isn't a record")):
            with self.subTest(name=name):
                self.assertIn(hint, self.run_civic("new", name, expect=2))

    def test_check_takes_a_place_a_folder_or_nothing(self):
        self.write()
        for args in (("id/boise/budget",), ("places/id/boise/budget/",), ("id/boise",), ()):
            self.run_civic("check", *args)
        self.assertIn("Start one with: ./civic new id/boise/audits", self.run_civic("check", "id/boise/audits", expect=2))
        self.run_civic("check", "../../etc", expect=2)
        data = json.loads(self.run_civic("check", "--json", "id/boise/budget"))
        self.assertTrue(data["ok"])

    @unittest.skipUnless(HAS_PDF, "pdftotext isn't installed")
    def test_the_report(self):
        self.publish(pdf(["Cover of the adopted budget", PAGE]))
        self.write()
        said = self.run_civic("report", "id/boise/budget")
        self.assertLess(len(said.splitlines()), 60)
        order = ["Adds Budget for", "Published numbers this changes", "Only a person can judge", "Publisher: City of Boise", "Every sentence that is new",
                 "Figures beside the document", "Machine checks", "Questions this opens"]
        places = [said.index(part) for part in order]
        self.assertEqual(places, sorted(places))
        self.assertIn("| Police, FY2027 | $105,117,980 | 105,117,980 | Police 91,771,413 96,175,698 101,433,245 105,117,980 |", said)
        data = json.loads(self.run_civic("report", "--json", "id/boise/budget"))
        self.assertEqual((data["samples"][0]["measure"], data["samples"][0]["value"], data["warnings"], data["changes"]), ("Police, FY2027", "$105,117,980", [], []))

    def test_a_report_on_a_bad_source_says_so_first(self):
        self.row("Police")[5] = "1051179800"
        self.write()
        self.assertIn("Not ready.", self.run_civic("report", "--offline", "id/boise/budget", expect=1).split("Published numbers")[0])

    def test_verify_hides_our_numbers_and_compares_theirs(self):
        self.write()
        said = self.run_civic("verify", "id/boise/budget")
        name, asked = verify.questions("id/boise/budget")
        self.assertEqual(len(asked), 3)
        for q in asked:
            self.assertNotIn(q["printed"], said)
        self.assertIn("3 of 3 match", self.run_civic("verify", "id/boise/budget", "--answers", *(q["printed"].replace("(", "-").strip(")") for q in asked)))
        self.assertIn("DOES NOT MATCH", self.run_civic("verify", "id/boise/budget", "--answers", "1", "2", "3", expect=1))

    def test_preview_shows_the_square_lit_and_runs_nothing_from_the_folder(self):
        self.meta["title"] = "<script>alert(1)</script>"
        self.write()
        from engine import preview
        page = preview.page(registry.place("id/boise"))
        self.assertIn("1 of 12 squares is lit", page)
        self.assertIn("$105 million", page)
        self.assertNotIn("<script>", page)

    def test_links_people_sent(self):
        body = "### Place\n\n{}\n\n### Record\n\nMeetings\n\n### Link\n\n{}\n"
        sent = [{"number": n, "body": body.format(*x)} for n, x in enumerate((("id/boise", "https://www.cityofboise.org/meetings"), ("id/boise", "https://casino.example.com/x"),
                                                                             ("id/atlantis", "https://www.cityofboise.org/m"), ("id/boise", "javascript:alert(1)")), 1)]
        with mock.patch.object(github, "_get", lambda path: sent):
            said = self.run_civic("links", "--write")
        self.assertIn("#1  good: id/boise/meetings", said)
        self.assertEqual(said.count("look:"), 3)
        self.run_civic("check", "id/boise/meetings")

    def test_small_districts_show_six_squares(self):
        self.assertEqual(len(show.squares(registry.place("id/districts/ada-county-highway-district"))), 6)
        self.assertEqual(len(show.squares(registry.place("id/boise"))), 12)

    def test_ready(self):
        with mock.patch.object(cli.shutil, "which", lambda name: None):
            said = self.run_civic("ready", expect=1)
        self.assertIn("MISSING  Git", said)
        self.assertIn("You can carry on without it. GitHub will check these pages.", said)


if __name__ == "__main__":
    unittest.main()
