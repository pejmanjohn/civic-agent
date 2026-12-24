import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from prices import adjust, keep_up, price_note


class PriceTests(unittest.TestCase):
    def test_calendar_and_tax(self):
        self.assertAlmostEqual(adjust(9.9, 1913, 2025, "calendar_year"), 321.943)
        self.assertAlmostEqual(adjust(-313.689, "2024", "2025", "tax_year"), -321.943)

    def test_distinct_windows(self):
        self.assertAlmostEqual(adjust(234.96591667, "FY2014", "FY2025", "fiscal_year"), 317.731)
        self.assertAlmostEqual(adjust(235.685, "2013-14", "2024-25", "school_year"), 319.205)
        self.assertAlmostEqual(keep_up(235.685, "2013-14", "2024-25", 500, 250), 319.205 / 2)

    def test_biennium(self):
        base = (309.57008333 + 317.731) / 2
        self.assertAlmostEqual(adjust(base, "2023-25", "2023-25", "biennium"), base)
        self.assertAlmostEqual(
            adjust(base, "2023-25", "2013-15", "biennium"),
            (234.96591667 + adjust(234.96591667, "FY2014", "FY2015", "fiscal_year")) / 2,
        )

    def test_round_trip_and_population(self):
        for a, b in [(1913, 2024), ("FY2014", "FY2025"), ("1999-00", "2024-25"), ("1999-01", "2023-25")]:
            value = keep_up(123.4567, a, b, 5, 11)
            self.assertAlmostEqual(keep_up(value, b, a, 11, 5), 123.4567)
        self.assertEqual(keep_up(100, 2024, 2024, 10, 30), 300)
        self.assertEqual(keep_up(0, 2020, 2024, 1, 2), 0)

    def test_matched_months(self):
        # Check against the underlying BLS readings, independent of the saved index.
        common = [315.301, 315.493, 315.605, 317.671, 319.082, 319.799, 320.795, 321.465, 322.561]
        recent = [324.800, 324.122, 324.054, 325.252, 326.785, 330.213, 333.020, 335.123, 333.952]
        for a, b, kind, old, new in [
            ("FY2025", "FY2026", "fiscal_year", [314.540, 314.796], [323.048, 323.976]),
            ("2024-25", "2025-26", "school_year", [323.048, 323.976], [333.918, 334.980]),
        ]:
            ratio = sum(recent + new) / sum(common + old)
            self.assertAlmostEqual(adjust(100, a, b, kind), 100 * ratio)
            self.assertAlmostEqual(keep_up(100, a, b, 2, 3), 150 * ratio)
            self.assertAlmostEqual(keep_up(150 * ratio, b, a, 3, 2), 100)
            self.assertIn("11 published months", price_note(a, b))
            self.assertIn("October 2025", price_note(b, a))
            self.assertIsNone(price_note(a))
        self.assertIsNone(price_note(2024, 2025))
        self.assertIn("Provisional", price_note("2024-26"))

    def test_missing_and_mismatched(self):
        for a, b in [
            ("FY2026", "FY2027"),
            ("2025-26", "2026-27"),
            ("2023-25", "2025-27"),
            ("FY2025", "2025"),
            ("2022-26", "2024"),
            ("1912", "2020"),
            ("FY2000", "FY2001x"),
        ]:
            with self.subTest(a=a, b=b), self.assertRaises(ValueError):
                keep_up(1, a, b, 1, 2)
        with self.assertRaises(ValueError):
            adjust(10, "2019-20", "2021-22", "biennium")

    def test_invalid_population(self):
        for n in [0, -1, math.inf, math.nan]:
            for a, b in [(n, 1), (1, n)]:
                with self.assertRaises(ValueError):
                    keep_up(1, 2014, 2025, a, b)


if __name__ == "__main__":
    unittest.main()
