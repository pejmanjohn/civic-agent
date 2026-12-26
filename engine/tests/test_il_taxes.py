"""Illinois' total rate of a town can have a tax in it that only one small area pays. Oak Lawn's did."""
import importlib.util
import unittest

from engine import source


class SmallAreaTest(unittest.TestCase):
    def test_a_tax_of_one_small_area_stops_the_script(self):
        spec = importlib.util.spec_from_file_location("il_taxes", source.PLACES / "il/taxes/extract.py")
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)
        rates = {"doc": "rates-2025", "period": "2025", "columns": {"rate": "Rate"}, "places": {"33": "il/oak-lawn", "44": "il/lake-bluff"}}
        fund = lambda id, name, rate, billed: {"B": name, "C": id, "E": "Special Service Area", "G": rate, "K": billed}
        sheets = {"rates-2025": {5: {"B": "33", "E": "1628276117"}, 6: {"B": "44", "E": "900000000"}},
                  "funds-2025": {5: fund("33", "Oak Lawn", "0.012055", "1234.01"), 6: fund("44", "Lake Bluff", "0.043346", "373500")}}
        self.assertEqual(list(script.small_areas([rates], sheets)), ["Oak Lawn, 2025: $1,234"], "Lake Bluff's area is nearly the whole village.")
        rates["places"] = {"44": "il/lake-bluff"}
        self.assertEqual(list(script.small_areas([rates], sheets)), [])


if __name__ == "__main__":
    unittest.main()
