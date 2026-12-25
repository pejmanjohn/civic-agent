"""Minnesota's table: development areas aren't special districts, and the land around a city isn't the city."""
import importlib.util
import sys
import unittest
from unittest import mock

from engine import source

HEAD = {"A": "Year", "B": "City/Town", "C": "Home County", "D": "County", "E": "County Levies Total", "F": "City/Town Levies Total", "G": "School District Levies Total",
        "H": "Special Taxing District Levies Total", "I": "Other Local Levies Total"}
ROW = lambda town, *n: dict(zip("ABCDEFGHI", ("2026", town, "LAKE OF THE WOODS", town, *map(str, n))))


class MinnesotaTest(unittest.TestCase):
    def test_development_areas_have_their_name_and_a_city_only_its_own_tax(self):
        with mock.patch.object(sys, "argv", ["extract.py"]):
            spec = importlib.util.spec_from_file_location("who_gets_it", source.PLACES / "us/taxes-who-gets-it/extract.py")
            script = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(script)
        sheets = {"CityTown": [HEAD, ROW("BAUDETTE TWP (UNORG)", 267314, 50543, 236312, 1560, 0), ROW("BAUDETTE CITY OF", 478491, 791079, 450882, 19114, 6382), ROW("WHEELER TWP", 5, 6, 7, 8, 0)], "County": [HEAD]}
        with mock.patch.object(script, "sheet", lambda doc, name, only: iter(sheets[name])):
            city, town = script.minnesota()
        self.assertEqual((city["name"], city["parts"]["City or town"], city["parts"]["Schools"]), ("BAUDETTE", 791079, 450882))
        self.assertEqual(city["parts"]["Special districts and city development areas"], 25496)
        self.assertEqual(town["parts"]["Special districts"], 8, "No development area, so the plain name.")


if __name__ == "__main__":
    unittest.main()
