import io
import json
import os
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

from engine import check, cli, github, links, national, preview, registry, show, site, source, verify, wanted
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

    def test_the_ways_people_name_a_school_district(self):
        for said, first in (("Houston ISD", "tx/schools/houston"), ("oakland usd california", "ca/schools/oakland"), ("Chicago Public Schools", "il/schools/chicago"),
                            ("houston independent school district", "tx/schools/houston"), ("clear creek isd, texas", "tx/schools/clear-creek")):
            with self.subTest(said=said):
                self.assertEqual(registry.find(said)[0].id, first)

    def test_nicknames(self):
        with mock.patch.object(registry, "nicknames", lambda: {"hisd": ("tx/schools/houston",)}):
            self.assertEqual([p.id for p in registry.find("HISD")], ["tx/schools/houston"])

    def test_a_city_that_is_its_own_county_has_neighbors(self):
        around = {p.id for p in registry.inside("ca/san-francisco")}
        self.assertLessEqual({"ca/schools/san-francisco", "ca/schools/city-college-of-san-francisco", "ca/districts/san-francisco-housing-authority"}, around)
        self.assertNotIn("ca/schools/south-san-francisco", around)
        self.assertIn("ca/san-francisco", {p.id for p in registry.inside("ca/schools/san-francisco")})
        self.assertIn("ma/schools/amherst-pelham", {p.id for p in registry.inside("ma/amherst-town")})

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
        row = dict.fromkeys(wanted.FIELDS, "") | {"source": "id/spending", "record": "spending", "title": "What every city spends", "publisher": "State Controller",
                                                  "url": "https://sco.idaho.gov/", "covers": "city|county", "places": "200", "years": "2025", "format": "xlsx", "access": "open", "notes": "Use the first sheet."}
        with mock.patch.object(wanted, "rows", return_value=(row, {**row, "source": "id/results", "record": "results", "covers": "school"}, {**row, "source": "id/laws", "record": "laws", "format": "portal"})):
            said = self.run_civic("show", "id/boise")
        self.assertLess(len(said.splitlines()), 45)
        self.assertIn("Ada County Highway District (id/districts/ada-county-highway-district)", said)
        self.assertIn("  1. id/spending  What every city spends. One file, 200 places. Check that Boise is in it. State Controller, 2025, xlsx.", said)
        self.assertNotIn("id/results", said)
        self.assertNotIn("id/laws", said)
        self.assertLess(said.index("id/spending"), said.index("id/boise/budget"))
        self.assertTrue(said.rstrip().endswith("./civic new id/spending"))
        with mock.patch.object(wanted, "rows", return_value=()):
            said = self.run_civic("show", "oh/cleveland")
        self.assertIn("Does Ohio publish one file with what every city, town and county spends?", said)
        self.assertNotRegex(said, r"[0-9,]+ other places")

    def test_show_opens_with_what_civic_sh_says_about_the_town(self):
        facts = [{"id": "people", "record": "about", "say": "238,429 people lived in Boise.", "by": "Census Bureau"},
                 {"id": "income", "record": "about", "say": "The middle household made $83,904.", "by": "Census Bureau"},
                 {"id": "police", "record": "spending", "say": "Boise spent $344 on police for each resident.", "by": "Census Bureau"}]
        self.web["https://civic.sh/id/boise.json"] = json.dumps({"id": "id/boise", "facts": facts, "slug": "new", "leads": []}).encode()
        with mock.patch.object(github, "_get", lambda path: []), mock.patch.dict(os.environ):
            del os.environ["CIVIC_OFFLINE"]
            for cached in (site.card, github.pulls):
                cached.cache_clear()
                self.addCleanup(cached.cache_clear)
            lines = self.run_civic("show", "id/boise").splitlines()
            self.assertEqual(lines[3:6], [facts[2]["say"], facts[1]["say"], "(Census Bureau)"])
            for broken in (b"<html>not found</html>", b"[]", b'{"facts": "none"}'):
                site.card.cache_clear()
                self.web["https://civic.sh/id/boise.json"] = broken
                self.assertIn("None of its 12 squares is filled yet", self.run_civic("show", "id/boise"))

    def test_show_opens_with_the_one_sentence_and_what_it_leaves_open(self):
        first = {"id": "opening", "record": "spending", "say": "Eugene runs its own power company.", "beside": "", "by": "Census Bureau",
                 "through": "2022-06-30", "unknown": "What the power company took in.", "add": "budget"}
        self.web["https://civic.sh/or/eugene.json"] = json.dumps({"facts": [first, {"id": "people", "record": "about", "say": "178,618 people."}]}).encode()
        with mock.patch.object(github, "_get", lambda path: []), mock.patch.dict(os.environ):
            del os.environ["CIVIC_OFFLINE"]
            for cached in (site.card, github.pulls):
                cached.cache_clear()
                self.addCleanup(cached.cache_clear)
            self.assertEqual(self.run_civic("show", "or/eugene").splitlines()[3:7], [
                first["say"], "(Census Bureau, year ending June 2022)", "What we can't tell you: what the power company took in.", ""])

    def test_show_opens_without_the_site_or_a_build(self):
        counts = [{"measure": "population", "category": "", "period": year, "value": n} for year, n in (("2020", "137407"), ("2025", "136688"))]
        with mock.patch.object(show, "BUILT", Path("/nowhere")):
            with mock.patch.object(national, "rows_for", return_value=counts):
                self.assertEqual(show.opening(registry.place("oh/dayton"))[0], ["136,688 people lived in Dayton in 2025, 719 fewer than in 2020.", "(Census Bureau, July 2025)"])
            self.assertIn("Adams Township is one of 36 townships in Walsh County.", self.run_civic("show", "nd/adams-township"))

    def test_offline_asks_nobody(self):
        site.card.cache_clear()
        github.pulls.cache_clear()
        with mock.patch("engine.download.fetch", side_effect=AssertionError("it went online")):
            self.assertIn("because CIVIC_OFFLINE is set", self.run_civic("show", "id/boise"))
        self.assertIn("CIVIC_OFFLINE=1", self.run_civic_help())

    def run_civic_help(self):
        out = io.StringIO()
        with redirect_stdout(out), self.assertRaises(SystemExit):
            cli.main(["--help"])
        return out.getvalue()

    def statewide(self):
        self.meta.update(title="Tax rates in Idaho", records=["taxes"])
        self.meta["measures"] = {"rate": {"record": "taxes", "label": "Property tax rate", "unit": "percent", "basis": "levy", "definition": "For each $100."}}
        self.rows = [[p, "rate", "", "school_year", y, v, "final", "", "book"] for p, y, v in
                     (("id/boise", "2023-24", "0.55644"), ("id/boise", "2024-25", "0.5"), ("id/meridian", "2024-25", "0.371255"))]
        self.write("id/taxes")

    def test_a_state_says_how_many_places_its_file_fills(self):
        self.statewide()
        said = self.run_civic("show", "id")
        self.assertIn("Taxes, fees and debt: 2 places in Idaho have it, such as Boise (id/boise)", said)
        self.assertNotIn("Nobody has loaded it yet", said)
        page = preview.page(registry.place("id"))
        for words in ("2 places in Idaho have it", "For example, Boise (id/boise)", "0.55644%"):
            self.assertIn(words, page)

    def test_a_town_sees_its_own_numbers_from_the_states_file(self):
        self.statewide()
        page = preview.page(registry.place("id/meridian"))
        self.assertIn("0.37126%", page)
        self.assertNotIn("0.55644%", page)
        self.assertIn("From Idaho&#x27;s records, 2024-25", page)
        self.assertIn("What was &quot;Property tax rate&quot; in Meridian in 2024-25?", page)

    def test_a_number_that_belongs_to_the_state_does_not_fill_the_county(self):
        self.statewide()
        self.meta["measures"]["rate"]["whose"] = "id"
        self.write("id/taxes")
        self.assertNotIn("Idaho's records", self.run_civic("show", "id/boise"))
        self.assertNotIn("places in Idaho", self.run_civic("show", "id"))

    def test_show_says_what_is_loaded(self):
        self.write()
        self.assertIn("own records, 2026 to 2027", self.run_civic("show", "id/boise"))
        self.assertNotIn("own records", self.run_civic("show", "id/meridian"))

    def test_show_one_record(self):
        for words in (("id/boise", "payments"), ("id/boise/payments",), ("boise", "Payments")):
            said = self.run_civic("show", *words)
            self.assertIn("Who gets paid: Not here yet.", said)
            self.assertIn("Which companies did Boise pay most?", said)
            self.assertTrue(said.rstrip().endswith("./civic new id/boise/payments"))
        self.write()
        self.assertIn("Budget: From Boise's own records, 2026 to 2027.", self.run_civic("show", "id/boise", "budget"))

    def test_a_page_in_a_directory_is_not_the_towns_own_site(self):
        self.assertIn("Listed at pr.gov/directorio-municipos/guaynabo", self.run_civic("show", "guaynabo"))
        self.run_civic("new", "pr/guaynabo/budget")
        self.assertNotIn("own site", (self.places / "pr/guaynabo/budget/source.json").read_text())
        self.run_civic("new", "id/boise/budget")
        self.assertIn("Boise's own site is", (self.places / "id/boise/budget/source.json").read_text())

    def test_questions_a_source_answers(self):
        from engine import report
        ask = lambda **m: (self.meta["measures"]["approved"].update(m), self.write(), report.answers(source.read(self.places / "id/boise/budget")))[-1]
        self.assertEqual(ask(), ["What did Boise approve spending on from 2026 to 2027?"])
        self.assertEqual(ask(same_as="budget/total"), ["How much did Boise approve for the year?"])
        self.assertEqual(ask(same_as=None, record="payments", basis="contract", lists="payees"), ["Which companies did Boise pay most?"])

    def test_an_old_spreadsheet_is_named_before_anyone_builds_on_it(self):
        path = self.home / "old.xls"
        path.write_bytes(b"\xd0\xcf\x11\xe0" + b"x" * 99)
        self.assertIn("Look for the same table as .xlsx, CSV or PDF first", self.run_civic("fingerprint", str(path)))

    def test_show_names_open_work_from_the_live_file(self):
        item = {"id": "id/boise/budget", "step": "sent", "since": "2026-12-20T00:00:00Z", "pull": 7}
        live = lambda *items: json.dumps({"now": list(items)}).encode()
        for address, items, words in (("https://civic.sh/live.json", [item], "Being worked on: id/boise/budget, by somebody"), ("https://civic.sh/live.json", [{**item, "pull": None, "step": "held"}], "https://civic.sh/id/boise"),
                                      (github.LIVE[1], [item], f"https://github.com/{github.REPO}/pull/7"), ("https://civic.sh/live.json", [{**item, "id": "id/boise/$(curl x)"}, {"id": 5}, None], "Nobody has open work")):
            github.pulls.cache_clear()
            self.web = {address: live(*items)}
            with mock.patch.dict(os.environ):
                del os.environ["CIVIC_OFFLINE"]
                self.assertIn(words, self.run_civic("show", "id/boise"))
        github.pulls.cache_clear()
        with mock.patch.object(github, "_json", return_value={"now": [{**item, "step": "ready"}, {**item, "id": "id/nampa/budget", "pull": 8}]}):
            self.assertEqual(github.second_looks(), {7})
        github.pulls.cache_clear()

    def test_new_then_fill_in_then_check(self):
        said = self.run_civic("new", "id/boise/budget")
        self.assertIn("source.json", said)
        self.assertIn('"title" still has the question in it', self.run_civic("check", "id/boise/budget", expect=1))
        self.run_civic("new", "id/boise/budget", "--numbers")
        self.assertEqual({p.name for p in (self.places / "id/boise/budget").iterdir()}, {"source.json", "figures.csv", "proof.json"})
        self.assertIn("nothing was missing", self.run_civic("new", "id/boise/budget", "--numbers"))
        said = self.run_civic("new", "id/boise/budget", "--numbers")
        self.assertIn("budget/total: Approved spending", said)
        self.assertIn('add "same_as"', said)
        measure = json.loads((self.places / "id/boise/budget/source.json").read_text())["measures"]["name_it"]
        self.assertNotIn("same_as", measure)
        self.assertTrue(all(measure[k].startswith("?") for k in ("label", "unit", "basis", "definition")))
        self.assertIn('"unit" of the measure "name_it" still has the question in it', self.run_civic("check", "id/boise/budget", expect=1))

    def test_new_refuses_with_the_right_address(self):
        for name, hint in (("id/boise", "id/boise/budget"), ("id/boise/budget-2027", "Leave the year out"), ("id/bosie/budget", "isn't an address we know"),
                           ("id/boise/budget-police", "Next: ./civic new id/boise/budget"), ("id/boise/jail", "isn't a record")):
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

    def test_check_changed_says_what_passed(self):
        self.write()
        with mock.patch.object(check, "changed", lambda: ["places/id/boise/budget/source.json"]):
            said = self.run_civic("check", "--changed")
        self.assertIn("one source folder and nothing else", said)
        self.assertIn("id/boise/budget: good. 8 figures. Nothing to fix.", said)
        with mock.patch.object(check, "changed", lambda: []):
            self.assertIn("Start one with", self.run_civic("check", "--changed"))

    @unittest.skipUnless(HAS_PDF, "pdftotext isn't installed")
    def test_the_report(self):
        self.publish(pdf(["Cover of the adopted budget", PAGE]))
        self.write()
        said = self.run_civic("report", "id/boise/budget")
        self.assertLess(len(said.splitlines()), 60)
        order = ["Adds Budget for", "What this changes in the published record", "Only a person can judge", "Publisher: City of Boise", "Every sentence that is new",
                 "Figures beside the document", "Machine checks", "Questions this answers"]
        places = [said.index(part) for part in order]
        self.assertEqual(places, sorted(places))
        self.assertIn("| Police, FY2027 | $105,117,980 | 105,117,980 | Police 91,771,413 96,175,698 101,433,245 105,117,980 |", said)
        data = json.loads(self.run_civic("report", "--json", "id/boise/budget"))
        self.assertEqual((data["samples"][0]["measure"], data["samples"][0]["value"], data["warnings"], data["changes"]), ("Police, FY2027", "$105,117,980", [], []))

    def test_a_report_on_a_bad_source_says_so_first(self):
        self.row("Police")[5] = "1051179800"
        self.write()
        self.assertIn("Not ready.", self.run_civic("report", "--offline", "id/boise/budget", expect=1).split("Published numbers")[0])

    def votes(self):
        self.meta.update(records=["laws"], title="How the council voted")
        self.meta.pop("measures", None)
        self.proof = {"documents": self.proof["documents"]}
        rows = [[f"130-{n}", "id/boise", "laws", "2026-09-28", "", title, text, "done", "https://www.cityofboise.org/minutes-130", "book", f"page {n}, item 8"]
                for n, title, text in ((4, "Send the district to a committee", "Passed 3 to 1. Yes: Lee, Diaz, Moss. No: Hart."), (5, "Pause data centers", "Failed 1 to 3. Yes: Hart. No: Lee, Diaz, Moss."))]
        self.write("id/boise/laws", **{"figures.csv": None, "entries.csv": [source.ENTRY_FIELDS, *rows]})

    def test_verify_asks_about_votes(self):
        self.votes()
        self.run_civic("check", "id/boise/laws")
        said = self.run_civic("verify", "id/boise/laws")
        self.assertIn('Go to page 4, item 8. Find the vote on "Send the district to a committee".\n   How many voted yes, and how many voted no?', said)
        self.assertIn("Who voted yes?", said)
        self.assertNotIn("Hart", said)
        self.assertNotIn("3 to 1", said)
        self.assertIn("2 of 2 match", self.run_civic("verify", "id/boise/laws", "--answers", "3-1", "Hart"))
        self.assertIn("0 of 2 match", self.run_civic("verify", "id/boise/laws", "--answers", "1-3", "Lee", expect=1))

    def test_a_report_and_a_preview_of_votes(self):
        self.votes()
        said = self.run_civic("report", "--offline", "id/boise/laws")
        self.assertIn('How did the vote go on "Send the district to a committee"?', said)
        self.assertNotIn("Who voted for the budget", said)
        self.assertIn("Not checked by a machine", said)
        page = preview.page(registry.place("id/boise"))
        self.assertIn('<a href="https://www.cityofboise.org/minutes-130" rel=noreferrer>page 4, item 8</a>', page)

    @unittest.skipUnless(HAS_PDF, "pdftotext isn't installed")
    def test_verify_leaves_a_line_that_is_on_the_page_twice_for_last(self):
        data = pdf(["Cover", PAGE + "\n Police    1    2    3    4"])
        self.publish(data)
        self.proof["checks"] += [{**self.proof["checks"][0], "near": "total expenditures", "category": "", "as_printed": "98,204,971"}]
        self.write()
        kept = self.home / "cache/documents"
        kept.mkdir(parents=True)
        (kept / self.proof["documents"][0]["sha256"]).write_bytes(data)
        first = verify.questions("id/boise/budget", 2)[1]
        self.assertEqual({q["about"].split(",")[0] for q in first}, {"Library"})
        self.assertRegex(first[0]["find"], r'Find the row "Library", and the column for FY 202[67]\.')

    def test_a_college_is_not_a_school_district(self):
        said = self.run_civic("show", "az/schools/maricopa-county-community-college")
        self.assertIn("College district in Maricopa County", said)
        self.assertIn("az/results-colleges  Does Arizona publish one file about the students of every public college?", said)
        self.run_civic("new", "az/schools/maricopa-county-community-college/results")
        self.assertNotIn("graduation", self.run_civic("new", "az/schools/maricopa-county-community-college/results", "--numbers"))

    def test_verify_starts_with_a_plain_line_and_names_the_column(self):
        self.write()
        _, asked = verify.questions("id/boise/budget")
        self.assertEqual(asked[0]["find"], 'Go to page 2. Find the row "Police".')        # Nobody has seen the page, so no column is named.
        for item in self.proof["checks"]:
            del item["near"], item["category"], item["page"]
            item.update(sheet="Detail", cell="P976")
        self.write()
        said = self.run_civic("verify", "id/boise/budget")
        self.assertIn('Go to sheet Detail, cell P976. It is in the row for "Boise".', said)
        self.assertNotIn("the total", said)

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
        self.assertLess(page.index("Here now"), page.index("Not here yet"))
        self.assertEqual(page.count("class='sq loaded'"), 1)
        self.assertIn("$105 million", page)
        self.assertNotIn("<script>", page)

    def test_a_reviewer_can_look_before_seeing_our_numbers(self):
        self.write()
        said = self.run_civic("verify", "id/boise/budget", "--links")
        self.assertIn(self.proof["documents"][0]["url"], said)
        self.assertNotIn("105,117,980", said)
        said = self.run_civic("verify", "id/boise/budget", "--sample", "3")
        self.assertIn("3 of 8 figures", said)
        self.assertNotRegex(said, r"\d{6,}")
        self.assertEqual(said, self.run_civic("verify", "id/boise/budget", "--sample", "3"))
        self.statewide()
        self.rows = [[p, "rate", "", "tax_year", "2025", "0.5", "final", "", "book"] for p in ("id/boise", "id/ada-county", "id/washington-county", "id/kuna")]
        self.write("id/taxes")
        self.assertIn("4 of 4 figures", self.run_civic("verify", "id/taxes", "--sample", "80"))

    def test_verify_opens_only_public_https_addresses(self):
        for url in ("file:///etc/passwd", "http://www.cityofboise.org/x", "https://127.0.0.1/x", "javascript:alert(1)"):
            self.votes()
            path = self.places / "id/boise/laws/entries.csv"
            path.write_text(path.read_text().replace("https://www.cityofboise.org/minutes-130", url))
            with mock.patch.object(verify.webbrowser, "open", side_effect=AssertionError("it opened " + url)), mock.patch.object(verify.sys.stdin, "isatty", lambda: True):
                self.assertIn("Nobody should open it", self.run_civic("verify", "id/boise/laws", expect=2))
        self.votes()
        with mock.patch.object(verify.webbrowser, "open", side_effect=AssertionError("it opened")), mock.patch.object(verify.sys.stdin, "isatty", lambda: True), \
                mock.patch.object(verify.download, "private_problem", lambda url: "points inside a private network"):
            self.assertIn("so it wasn't opened", self.run_civic("verify", "id/boise/laws", expect=2))

    def test_preview_draws_no_period_or_value_it_cannot_read(self):
        bad = "<img src=x onerror=alert(1)>"
        self.rows = [["id/boise", "approved", "", "fiscal_year", f"FY{y}", "5", "final", "", "book"] for y in range(2010, 2025)]
        self.rows += [["id/boise", "approved", "", "fiscal_year", bad, "5", "final", "", "book"], ["id/boise", "approved", bad, "fiscal_year", "FY2009", bad, "final", "", "book"]]
        self.meta["measures"]["approved"].update(label=bad, definition=bad)
        self.write()
        page = preview.page(registry.place("id/boise"))
        self.assertNotIn("<img", page)
        self.assertIn("earlier years, back to 2010", page)

    def test_preview_keeps_every_year_and_puts_notes_with_their_row(self):
        self.rows = [["id/boise", "approved", "Parks", "fiscal_year", f"FY{y}", "5", "final", "", "book"] for y in range(2020, 2028)]
        self.write(**{"notes.json": [{"place": "id/boise", "measure": "approved", "category": "Parks", "period": "FY2027", "kind": "moved", "note": "Golf moved out."}]})
        page = preview.page(registry.place("id/boise"))
        for year in range(2020, 2028):
            self.assertIn(f"<th class=n>{year}</th>", page)
        self.assertIn("<b>Parks, 2027.</b> Golf moved out.", page)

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
        with mock.patch.object(cli.shutil, "which", lambda name: "/bin/" + name), mock.patch("subprocess.run", side_effect=AssertionError("it asked GitHub")):
            said = self.run_civic("ready")
            self.assertIn("Needed later, only to send your work", said)
            self.assertIn("Next: ./civic next", said)
            self.assertIn("GitHub wasn't asked", self.run_civic("ready", "--send"))
        with mock.patch.object(cli.shutil, "which", lambda name: None):
            with mock.patch.dict(os.environ):
                del os.environ["CIVIC_OFFLINE"]
                said = self.run_civic("ready", "--send", expect=1)
                self.assertIn("MISSING  A sign-in to GitHub", said)
                self.assertEqual(said.count("MISSING  Git\n"), 1)
            said = self.run_civic("ready", expect=1)
        self.assertIn("MISSING  Git", said)
        self.assertIn("You can carry on without it. GitHub will check these pages.", said)


if __name__ == "__main__":
    unittest.main()
