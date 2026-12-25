"""Federal loans: the VA reports the part of a loan that it guarantees, and the other programs whole loans."""
import unittest

from engine import national, source

FOLDER = source.PLACES / "us/about-federal-money"


def loans(place, period="FY2025"):
    return {r["category"]: float(r["value"]) for r in national.rows_for(FOLDER, place, {}) if (r["measure"], r["period"]) == ("loans", period)}


class FederalLoansTest(unittest.TestCase):
    def test_a_guaranteed_part_is_not_called_the_loan(self):
        # The VA's Annual Benefits Report for 2025 has 14,288 loans of $4,668,564,231 in Alabama.
        alabama = loans("al")
        self.assertNotIn("Veterans' homes", alabama)
        self.assertAlmostEqual(alabama["Veterans' homes, guaranteed part"] / 4_668_564_231, .25, delta=.01)

    def test_all_states_make_the_guaranty_of_the_year(self):
        states = [p.name.split(".")[0] for p in (FOLDER / "figures").glob("*.csv.gz")]
        total = sum(loans(s).get("Veterans' homes, guaranteed part", 0) for s in states)
        self.assertAlmostEqual(total / 51_062_754_543, 1, delta=.005, msg="With the old loans that the VA took over from lenders it would be a tenth more.")

    def test_repair_loans_are_rural_homes(self):
        self.assertEqual(loans("wi/oneida-county")["Rural homes"], 2_323_513)


if __name__ == "__main__":
    unittest.main()
