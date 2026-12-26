"""Who approved each property tax in Washington. Once Bellevue's whole city tax, $72 million in 2025, counted as an increase that voters
approved, because the state's file calls that line "Bellevue temp lid lift"."""
import importlib.util
import unittest
from collections import defaultdict
from unittest import mock

from engine import source

FOLDER = source.PLACES / "wa/taxes-property-votes"
_spec = importlib.util.spec_from_file_location("wa_levies", FOLDER / "extract.py")
levies = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(levies)
WHOLE = 41_326_000_000.0


def line(code, name, value=WHOLE, levy=1e6):
    return (code, name, value, levy, 0.0, 0.0, 0.0, 0.0)


def who(*lines):
    return {name: who for who, (_, name, *_) in levies.sort(lines)}


class WhoApprovedIt(unittest.TestCase):
    def test_the_regular_levy_is_no_increase_whatever_it_is_called(self):
        self.assertEqual(who(line("170300400", "Bellevue temp lid lift"), line("170300450", "Bellevue Led Lift (no senior)", WHOLE * .996)),
                         {"Bellevue temp lid lift": levies.OTHER, "Bellevue Led Lift (no senior)": levies.LIFTS})

    def test_the_script_stops_at_an_increase_without_a_levy_that_it_raises(self):
        """The old rule looked only at the name. With it, Bellevue in 2015 has nothing but an increase."""
        by_name = lambda code, name, share=1.0: levies.LIFTS if levies.LIFT.search(name) else levies.OTHER
        with mock.patch.object(levies, "approved_by", by_name), self.assertRaisesRegex(levies.Changed, "Bellevue temp lid lift .* no regular levy beside it"):
            levies.sort([line("170300400", "Bellevue temp lid lift"), line("170302600", "Seattle")])

    def test_what_exempt_homes_pay_instead_is_no_increase(self):
        self.assertEqual(who(line("060300500", "Vancouver", 36.5e9), line("060300550", "Vancouver Sr. Exempt Lift", 333e6))["Vancouver Sr. Exempt Lift"], levies.OTHER)
        self.assertEqual(who(line("060300500", "Vancouver", 37.1e9), line("060300550", "Vancouver Sr. Exempt Lift", 36.6e9))["Vancouver Sr. Exempt Lift"], levies.LIFTS)

    def test_what_the_law_asks_voters_for_counts_as_theirs(self):
        for code, name in (("170703970", "Fire Dist. #39 Federal Way Excess"), ("220600170", "Hospital #1 Odessa-Spec"), ("391300170", "Park & Rec Naches Project"), ("171300100", "Vashon Park & Rec"),
                           ("372100180", "Affordable Housing"), ("170100007", "County General - Crisis Care Center")):
            self.assertEqual(levies.approved_by(code, name), levies.LIFTS, name)
        for code, name in (("170700200", "Fire Dist #2"), ("060600100", "Hospital Dist #1"), ("170800100", "Seattle Metro Park"), ("110900180", "Port Regular"), ("071000180", "Port G.O. Bond"), ("342700100", "FD #9 McLane GO bond")):
            self.assertEqual(levies.approved_by(code, name), levies.OTHER, name)


class TheTable(unittest.TestCase):
    def test_the_parts_are_the_whole_tax_and_the_same_as_in_the_other_record(self):
        parts, whole = defaultdict(float), {}
        for r in source.rows(FOLDER):
            if r["measure"] == "property_tax_by_approval":
                if r["category"]:
                    parts[r["place"], r["period"]] += float(r["value"])
                else:
                    whole[r["place"], r["period"]] = float(r["value"])
        billed = {(r["place"], r["period"]): float(r["value"]) for r in source.rows(source.PLACES / "wa/taxes-property") if r["measure"] == "property_tax_billed" and not r["category"]}
        self.assertEqual(len(whole), 40 * 11)
        for key, value in whole.items():
            self.assertAlmostEqual(parts[key], value, delta=1, msg=key)
            self.assertAlmostEqual(billed[key], value, delta=1.01, msg=key)


if __name__ == "__main__":
    unittest.main()
