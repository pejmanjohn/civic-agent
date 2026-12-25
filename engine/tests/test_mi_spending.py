"""A pay total for one employee is what that person earns."""
import importlib.util
import unittest
from decimal import Decimal

from engine import source

FOLDER = source.PLACES / "mi/spending"


class PayOfOneTest(unittest.TestCase):
    def test_pay_is_left_out_where_the_report_counts_one_employee(self):
        spec = importlib.util.spec_from_file_location("mi_spending", FOLDER / "extract.py")
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)
        staff = {("one", "FY2025"): 1, ("quarter", "FY2025"): Decimal("0.25"), ("two", "FY2025"): 2, ("unsaid", "FY2025"): 0, ("zero", "FY2025"): 1}
        rows = {(place, measure, "", "FY2025"): (Decimal(0 if place == "zero" else 50_000), "", "") for place, _ in staff for measure in ("wages", "spending")}
        script.drop_the_pay_of_one(rows, staff)
        self.assertEqual([place for place, measure, _, _ in rows if measure == "wages"], ["two", "unsaid", "zero"])
        self.assertEqual(sum(key[1] == "spending" for key in rows), 5)

    def test_what_was_taken_out_is_not_said_again(self):
        gone = [r for r in source.read(FOLDER, figures=False).corrections if r["was"] == source.HIDDEN]
        self.assertEqual([(r["count"], r["place"], r["period"], r["now"]) for r in gone], [("16", "mi", "", "")])
        self.assertFalse(any(c.isdigit() for c in gone[0]["reason"]))


if __name__ == "__main__":
    unittest.main()
