"""What a new sales tax is for: every place in the file has parts that add up to the change in its state's own list, and every notice has its words and its address."""
import json
import runpy
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
made = runpy.run_path(str(ROOT / "sales_reasons.py"))
FILE = json.loads((ROOT / "sales-reasons.json").read_text(encoding="utf-8"))


class Reasons(unittest.TestCase):
    def test_the_parts_come_to_the_change_in_the_states_own_list(self):
        rates = {**made["rates"]("wa"), **made["rates"]("mo")}
        places = {p for n in FILE["notices"] for p in n["places"]}
        self.assertGreater(len(places), 150)
        for place in places:
            told = made["adds_up"](place, FILE["notices"])
            self.assertTrue(told and all(change == told for change in rates[place].values()), (place, told, rates[place]))

    def test_every_notice_has_its_words_and_its_address(self):
        for n in FILE["notices"]:
            self.assertRegex(n["url"], r"^https://dor\.(wa|mo)\.gov/.+\.pdf$")
            self.assertIn(n["who"].split()[0], n["words"])
            for p in n["parts"]:
                said = next(k for k, v in made["PARTS"].items() if v == p["points"].lstrip("-"))
                self.assertIn(said, n["words"])
                self.assertEqual(p["points"].startswith("-"), "expiring" in n["words"] or "repealed" in n["words"], n["words"])
                self.assertTrue(any(ours == p["for"] and theirs in n["words"] for theirs, ours in made["WHAT_FOR"]), n)

    def test_a_county_is_not_the_district_that_has_its_name(self):
        """Lewis County's ambulance district is a body of its own, and the county didn't add the tax."""
        self.assertEqual({n["who"] for n in FILE["notices"] if "mo/lewistown" in n["places"]}, {"Lewis County Ambulance District"})


if __name__ == "__main__":
    unittest.main()
