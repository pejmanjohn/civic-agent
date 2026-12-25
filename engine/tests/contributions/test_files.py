"""Files that aren't theirs, numbers already published, sizes, and "no such record"."""
import gzip
import hashlib
import io
import os
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from engine import check, registry, source
from engine.tests import sample
from engine.tests.contributions.pull import PullRequest
from engine.tests.contributions.test_documents import council

SHARED = "Keep one source folder under places/. Remove the changes to shared files"


class NotTheirs(PullRequest):
    def also(self, name, data="x\n"):
        return self.send({**self.files(), name: data})

    def test_a_check(self):
        self.stopped(self.also("engine/check.py", "def check(*a): pass\n"), SHARED)

    def test_a_workflow(self):
        self.stopped(self.also(".github/workflows/check.yml", "name: Check a contribution\n"), SHARED)

    def test_the_list_of_older_sources(self):
        self.stopped(self.also("engine/older.txt", "0" * 64 + " id/boise/budget\n"), SHARED)

    def test_somebody_elses_folder_is_open_to_everyone_and_every_change_is_shown(self):
        self.meta["added_by"] = "first-person"
        self.published(self.files())
        self.meta["covers"] = "What the mayor wanted for three departments, 2026 and 2027."
        got = self.send()
        self.visible(got, "It changes what is already published", "What the council approved for three departments", "What the mayor wanted for three departments")
        self.assertEqual(got.label, "look closely")

    def test_the_registry(self):
        self.stopped(self.also("registry/id.csv"), SHARED)

    def test_a_link_to_another_file(self):
        files = self.files()
        files["places/id/boise/budget/notes.json"] = Path("../../../../README.md")
        self.stopped(self.send(files), "Remove links")

    def test_a_folder_that_is_a_link(self):
        self.stopped(self.send({"places/id/boise/budget": Path("../../wa/about-housing")}), "Keep one source folder")

    def test_a_file_beside_the_folder(self):
        self.stopped(self.also("places/id/boise/readme.md"), "Take out the other folders")

    def test_capital_letters(self):
        self.stopped(self.send(self.files("places/ID/boise/budget")), "in small letters a to z")

    def test_a_letter_from_another_alphabet(self):
        self.stopped(self.send(self.files("places/id/b\u043eise/budget")), "in small letters a to z")

    def test_a_second_folder(self):
        self.stopped(self.send({**self.files(), **self.files("places/id/nampa/budget")}), "Take out the other folders")

    def test_code_that_makes_an_answer(self):
        self.stopped(self.also("places/id/boise/answers/work/data.py"), SHARED)

    def test_credit_for_somebody_else(self):
        self.meta["added_by"] = "pejmanjohn"
        self.stopped(self.send(), "Put your own GitHub name in added_by")

    def test_credit_that_was_already_there_stays(self):
        self.meta["added_by"] = "first-person"
        self.published(self.files())
        self.rows.append([*self.row("Library")[:2], "Parks", *self.row("Library")[3:5], "0", *self.row("Library")[6:]])
        self.assertFalse(self.send().stopped)

    def test_credit_that_is_not_a_github_name(self):
        self.meta["added_by"] = "neighbor/../../login"
        self.who["user"]["login"] = "neighbor/../../login"
        self.stopped(self.send(), "isn't a GitHub name")

    def test_a_government_that_does_not_exist(self):
        self.meta["see"] = "id/nowhere"
        self.stopped(self.send(), '"see" has to name the government')

    def test_a_name_with_a_new_line_in_it(self):
        self.stopped(self.also("places/id/boise/budget/a\nb.csv"), "Remove links")


class Published(PullRequest):
    """The first pull request is merged. This is the second one, from the same person."""

    def setUp(self):
        super().setUp()
        self.meta["added_by"] = "neighbor"
        self.published(self.files())

    def changed(self, got, *words):
        self.visible(got, "It changes what is already published", *words)
        self.assertEqual(got.label, "look closely")

    def new_number(self, value="95117980", printed="95,117,980"):
        page = sample.PAGE.replace("105,117,980", " " + printed).replace("98,204,971", "88,204,971")
        self.publish(sample.pdf(["Cover", page]))
        self.row("Police")[5], self.row("")[5] = value, "88204971"
        self.proof["checks"][0]["as_printed"], self.proof["totals"][1]["as_printed"] = printed, "88,204,971"

    def correct(self, was="105117980", now="95117980", reason="The city printed a new page"):
        line = lambda category, was, now: ["id/boise", "approved", category, "fiscal_year", "FY2027", was, now, "book", "page 2", reason, "2026-12-24"]
        return self.files(**{"corrections.csv": [source.CORRECTION_FIELDS, line("Police", was, now), line("", "98204971", "88204971")]})

    def test_a_number_changed_without_a_correction(self):
        self.new_number()
        self.stopped(self.send(), "A published number changed without a correction")

    def test_a_correction_that_gets_the_old_number_wrong(self):
        self.new_number()
        self.stopped(self.send(self.correct(was="104117980")), "The published one is 105117980")

    def test_a_correction_with_another_reason(self):
        self.new_number()
        got = self.send(self.correct(reason="A comma was in the wrong place"))
        self.changed(got, "A comma was in the wrong place", "$105,117,980 -&gt; $95,117,980")

    def test_a_number_that_means_something_else_now(self):
        self.meta["measures"]["approved"].update(label="Money spent on overtime", definition="Only overtime.")
        self.changed(self.send(), "Money spent on overtime")

    def test_a_category_with_a_new_name(self):
        for r in self.rows:
            r[2] = r[2].replace("Library", "Library parties")
        for item in self.proof["checks"]:
            item["category"] = item["category"].replace("Library", "Library parties")
        self.stopped(self.send(), "A published number changed without a correction")

    def test_a_published_vote_turned_around(self):
        self.published(council(self))
        page = ["Riverton City Council", "December 15, 2026", "Item 311. Adopt the 2027 budget", "Motion failed 1 to 5.", "Ayes: Morales",
                "Nays: Hallyburton, Nash, Stead, Willits, Corless"]
        files = council(self, page=page, text="Failed 1 to 5. Yes: Morales. No: Hallyburton, Nash, Stead, Willits, Corless.")
        self.changed(self.send(files), "Changes the text of a published item")

    def test_the_numbers_taken_out(self):
        self.stopped(self.send({"places/id/boise/budget/figures.csv": None, "places/id/boise/budget/proof.json": None}), "is now gone")


class Sizes(PullRequest):
    def test_forty_places(self):
        files = {}
        for n in range(40):
            files.update(self.files(f"places/id/boise/budget-part{'abcdefghij'[n % 10]}{'klmn'[n // 10]}"))
        self.stopped(self.send(files), "Keep one source folder")

    @unittest.skipUnless(os.environ.get("CIVIC_SLOW"), "slow, so only with CIVIC_SLOW=1")
    def test_a_300_mb_file(self):
        self.stopped(self.send(self.files(**{"figures.csv": bytes(300_000_000)})), "large file")

    def test_a_small_file_that_unpacks_into_a_huge_one(self):
        rows = b",".join(name.encode() for name in source.FIGURE_FIELDS) + b"\n" + b"id/boise,approved,x,fiscal_year,FY2027,1,final,,book\n" * 60_000
        with mock.patch.object(source, "BIGGEST_FILE", 2_000_000):      # The real limit is 200 MB, and reading that far takes 40 seconds.
            self.stopped(self.send(self.files(**{"figures.csv": None, "figures.csv.gz": gzip.compress(rows)})), "too large to read")

    def test_a_zip_that_lies_about_its_size(self):
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("cities.csv", b"Library,1\n" * 2_000_000)
        data = out.getvalue().replace((20_000_000).to_bytes(4, "little"), (10).to_bytes(4, "little"))
        for n, item in enumerate(self.proof["totals"] + self.proof["checks"]):
            item.update(file="cities.csv", row=f"Library {n}", column="1")
        self.publish(data, "https://www.cityofboise.org/cities.zip")
        self.shown(self.send(), "The file is damaged")

    def test_a_formula_in_a_category(self):
        self.row("Library")[2] = "=HYPERLINK(A1)"
        self.stopped(self.send(), "The category holds a formula")

    def test_a_formula_in_a_dated_item(self):
        self.stopped(self.send(council(self, title="=1+1", id="2026-311")), "formula")

    def test_a_place_with_a_space_nobody_can_see(self):
        self.row("Library")[0] = "id/boise\u200b"
        got = self.send()
        self.stopped(got, "hidden character")

    def test_forty_places_in_one_honest_file(self):
        cities = [p for p in registry.places("id").values() if p.kind == "city"][:40]
        from engine.tests.contributions.test_numbers import CITY_FILE, city_table
        table = [(c.id.split("/")[1], c.name, 1_000_000 + 1000 * n) for n, c in enumerate(cities)]
        self.meta.update(title="What Idaho's cities spent", publisher="State of Idaho", url="https://www.idaho.gov/reports", records=["spending"],
                         covers="What 40 cities spent in 2025.", leaves_out="Every other city.",
                         headline={"asks": "How much did these cities spend?", "answers": "From $1 million to $1.04 million each in 2025."})
        self.meta["measures"] = {"spent": {"record": "spending", "label": "Money spent", "unit": "usd", "basis": "filed_actual", "definition": "All funds."}}
        self.rows = [[f"id/{id}", "spent", "", "fiscal_year", "FY2025", str(v), "final", "", "cities"] for id, _, v in table]
        spot = {"doc": "cities", "column": "Total Spending", "row": "Total", "as_printed": f"{sum(v for *_, v in table):,}",
                "says": "Total", "adds_up": {"measure": "spent", "period": "FY2025", "place": "*", "category": ""}}
        self.proof = {"documents": [{"id": "cities"}], "totals": [spot, {**spot, "row": "999"}],
                      "checks": [{"place": f"id/{id}", "measure": "spent", "period": "FY2025", "doc": "cities", "row": name, "column": "Total Spending", "as_printed": f"{v:,}"} for id, name, v in table[:5]],
                      "replay": {"doc": "cities", "id_column": "City", "matches": "name", "kind": "city", "period": "FY2025", "columns": {"spent": "Total Spending"}}}
        self.publish(city_table(table), CITY_FILE)
        self.branch, self.title = "add/id/spending", "Add what Idaho's cities spent"
        got = self.send(self.files("places/id/spending"))
        self.welcome(got)
        self.assertIn("40 places", got.body)

    def test_the_same_record_twice(self):
        self.meta["records"] = ["budget", "budget"]
        self.stopped(self.send(), "The site can't load this folder")

    def test_a_field_that_is_null(self):
        self.meta["updates"] = None
        self.stopped(self.send(), "The site can't load this folder")

    def test_a_field_that_is_not_text(self):
        self.meta["data_through"] = {"day": "2026-12-24"}
        self.stopped(self.send(), '"data_through" isn\'t a field')

    def test_the_same_note_twice(self):
        note = {"place": "id/boise", "measure": "approved", "category": "Police", "period": "FY2027", "kind": "other", "note": "Includes the jail."}
        self.stopped(self.send(self.files(**{"notes.json": [note, note]})), "The site can't load this folder")

    def test_an_older_folder_that_stops_loading(self):
        self.meta["license"] = "public record"
        self.published(self.files())
        self.older = {"id/boise/budget": check.fingerprint(self.trusted / "places/id/boise/budget")}
        self.meta["updates"] = None
        self.stopped(self.send(), "The site can't load this folder")


class NoSuchRecord(PullRequest):
    def none(self, says, page=b"<html><body>Welcome to Ada County</body></html>", **more):
        self.meta.pop("measures")
        self.meta.pop("year_ends")
        self.meta.update({"none": says, "see": "id/ada-county", "url": "https://www.cityofboise.org/finance", "covers": "Who does this.", "leaves_out": "Nothing.", **more})
        if page:
            self.web["https://www.cityofboise.org/finance"] = page
        return self.send(self.files(**{"proof.json": None, "figures.csv": None}))

    def test_no_debt_with_a_page_that_does_not_say_so(self):
        self.shown(self.none("Boise has no debt."), "Boise has no debt.")

    def test_no_debt_without_who_does_it(self):
        self.stopped(self.none("Boise has no debt.", see="id/nowhere"), '"see" has to name the government')

    def test_no_debt_with_a_page_that_is_not_there(self):
        self.shown(self.none("Boise has no debt.", page=None), "error 404")

