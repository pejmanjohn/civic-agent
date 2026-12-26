"""A large national table stays in its release as it was. What corrections.csv says about it holds anyway."""
import csv
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from engine import national, source
from engine.tests import built

HEAD = ",".join(source.FIGURE_FIELDS)
SIX = ("wylie-independent-school-district-taylor-county", "yoakum", "ysleta", "zapata-county", "zavalla", "zephyr")


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.folder = Path(home.name).resolve() / "us/spending-governments"
        self.folder.mkdir(parents=True)
        (self.folder / "source.json").write_text("{}")
        for patch in (mock.patch.object(source, "PLACES", Path(home.name).resolve()), mock.patch.object(source, "cached_state", lambda *_: self.table)):
            patch.start()
            self.addCleanup(patch.stop)

    def held(self, value, *corrections):
        """What a reader gets for Ysleta when the release says `value`."""
        source._said.cache_clear()
        with (self.folder / "corrections.csv").open("w", newline="") as f:
            csv.writer(f).writerows([source.CORRECTION_FIELDS, *(("tx/schools/ysleta", "debt", "", "fiscal_year", "FY2024", was, now, "d", "row 1", "why", "2026-12-25") for was, now in corrections)])
        self.table = f"{HEAD}\ntx/schools/ysleta,debt,,fiscal_year,FY2023,840000000,final,,d\ntx/schools/ysleta,debt,,fiscal_year,FY2024,{value},final,,d\n".encode()
        meta = {"files": {"name": "figures.zip"}}
        one = [(r["period"], r["value"]) for r in national.rows_for(self.folder, "tx/schools/ysleta", meta)]
        (self.folder / "source.json").write_text('{"files": {"name": "figures.zip"}}')
        self.assertEqual([(r["period"], r["value"]) for r in national.of_places("us/spending-governments/debt", ["tx/schools/ysleta"])], one)
        self.assertEqual(one[0], ("FY2023", "840000000"))
        return [value for period, value in one if period == "FY2024"]

    def test_a_correction_holds_for_a_number_in_the_release(self):
        self.assertEqual(self.held(54007000), ["54007000"])
        self.assertEqual(self.held(54007000, (54007000, "")), [])
        self.assertEqual(self.held(54007000, (54007000, 865693032)), ["865693032"])

    def test_a_newer_release_with_another_number_is_not_touched(self):
        self.assertEqual(self.held(865693032, (54007000, "")), ["865693032"])
        self.assertEqual(self.held(865693032, (54007000, 865693032)), ["865693032"])


@built.whole("us")
class SixDistrictsTest(unittest.TestCase):
    """The Census Bureau's file of 2024 says that the last six Texas districts paid back nearly all they owed. The state's list says no."""

    def test_nobody_gets_the_six_numbers(self):
        db = built.country(type(self))
        for record, period in (("us/spending-schools", "2023-24"), ("us/spending-governments", "FY2024")):
            for name in SIX:
                years = {year for year, in db.execute("SELECT f.period FROM figures f JOIN measures m ON m.pk=f.measure JOIN places p ON p.pk=f.place WHERE m.id=? AND p.id=? AND f.category!='Short term'",
                                                      (record + "/debt", "tx/schools/" + name))}
                self.assertTrue(years, f"{record} {name} has other years")
                self.assertNotIn(period, years, f"{record} {name}")
