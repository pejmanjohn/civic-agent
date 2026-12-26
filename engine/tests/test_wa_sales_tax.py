"""Washington's list has a line for each transit area outside a county's cities. We once showed only the first."""
import importlib.util
import unittest

from engine import source

FOLDER = source.PLACES / "wa/taxes-sales-rates"
SPEC = {"doc": "list", "period": "2026-Q4", "times": 100, "columns": {"total": "Rate"}, "places": {"600": "wa/clark-county", "2700": "wa/pierce-county"}}
LIST = """Location code,Location name,Rate
600,Clark County Unincorp. Areas,0.08
666,Clark County Unincorp. PTBA,0.087
609,Cowlitz Tribe - Clark County Unincorp. Areas,0.08
2700,Pierce County Unincorp. Areas,0.096
2789,Pierce County Unincorp. Areas HBZ,0.096
601,Vancouver,0.09
"""


class SalesTaxTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location("wa_sales_tax", FOLDER / "extract.py")
        cls.script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.script)

    def left_out(self, rows):
        return list(self.script.left_out({"list": LIST.encode()}, [SPEC], {(place, "total", part, "quarter", "2026-Q4"): (rate, "final", "", "list") for place, part, rate in rows}))

    def test_a_rate_for_another_part_of_the_county_stops_the_script(self):
        ours = [("wa/clark-county", "", "8"), ("wa/pierce-county", "", "9.6")]
        self.assertEqual(self.left_out(ours), ["Clark County Unincorp. PTBA: 8.7% in 2026-Q4"])
        self.assertEqual(self.left_out([("wa/clark-county", "Outside the transit area", "8"), ("wa/clark-county", "In the transit area", "8.7"), ours[1]]), [])

    def test_a_county_never_has_one_rate_and_parts_beside_it(self):
        kinds = {}
        for r in source.rows(FOLDER):
            kinds.setdefault((r["place"], r["period"]), []).append(r["category"])
        self.assertEqual([at for at, parts in kinds.items() if "" in parts and len(parts) > 1 or parts not in ([""],) and len(parts) < 2], [])
        self.assertEqual(sum("" not in parts and at[0].endswith("-county") for at, parts in kinds.items()), 13 * 2)


if __name__ == "__main__":
    unittest.main()
