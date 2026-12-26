"""One inflation index for the whole site."""

import csv
import gzip
import unittest

from engine import answers as A, prices
from engine.tests import built


class PricesTest(unittest.TestCase):
    def test_the_index_the_editorial_queries_use(self):
        for kind, period, value in (("school_year", "2013-14", 235.69), ("school_year", "2018-19", 254.02), ("school_year", "2023-24", 310.95),
                                    ("calendar_year", "2015", 237.02), ("calendar_year", "2019", 255.66), ("calendar_year", "2025", 321.94)):
            self.assertAlmostEqual(prices._index(period, kind)[0], value, places=2)
        self.assertAlmostEqual(prices.adjust(11003, "2013-14", "2023-24", "school_year"), 11003 * 310.95 / 235.69, delta=1)

    def test_washingtons_copy_is_the_same(self):
        """Its answers, the MCP and its pages still read the copy in places/wa. Two sets of numbers must never be on one site."""
        with gzip.open(A.ROOT / "places/wa/about-income-and-inflation/figures.csv.gz", "rt", encoding="utf-8") as stream:
            held = {(r["period_type"], r["period"]): (float(r["value"]), r["status"]) for r in csv.DictReader(stream) if r["measure"] == "cpi_us"}
        self.assertEqual(held, prices._indexes())

    @built.small("us", "us/about-inflation")
    def test_a_page_about_the_country_can_take_inflation_out(self):
        db = A.Database("us")
        self.addCleanup(db.conn.close)
        self.assertEqual(db.prices("calendar_year").points[-1].label, "2025")
        self.assertAlmostEqual(db.value("SELECT 100 * (b.value / a.value - 1) FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure "
                                        "WHERE a.measure = 'about-inflation/cpi_us' AND a.period = '2013-14' AND b.period = '2023-24'"), 31.9, places=1)


if __name__ == "__main__":
    unittest.main()
