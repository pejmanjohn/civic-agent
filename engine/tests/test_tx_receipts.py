"""In Texas a district's number says what it is. Its name doesn't: Collingsworth General Hospital District isn't a college."""
import importlib.util
import sys
import unittest
from unittest import mock

from engine import source

HEAD = {"A": "CAD ID", "D": "COUNTY NAME", "E": "TAXING UNIT ID", "F": "TU NAME", "Q": "CALCULATED LEVY"}
ROW = lambda id, name, levy: {"A": "1", "D": "Collingsworth", "E": id, "F": name, "Q": str(levy)}


class TexasTest(unittest.TestCase):
    def sort(self, *districts):
        with mock.patch.object(sys, "argv", ["extract.py"]):
            spec = importlib.util.spec_from_file_location("who_gets_it", source.PLACES / "us/taxes-who-gets-it/extract.py")
            script = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(script)
        with mock.patch.object(script, "sheet", lambda doc: [HEAD, *(districts if doc == "tx-districts" else ())]):
            county, = script.texas()
        return county["parts"]

    def test_the_number_decides_and_not_a_word_in_the_name(self):
        self.assertEqual(self.sort(ROW("044-201-11-044-044", "Collingsworth General Hospital District", 1256060), ROW("101-300-04-101-101", "Mount Houston Road MUD", 5),
                                   ROW("101-301-04-101-101", "Memorial MUD", 7), ROW("043-201-15-043-043", "EWC Higher ED Center", 9), ROW("001-201-48-001-001", "The Woodlands Township", 3)),
                         {"Special districts: hospitals": 1256060, "Special districts: water": 12, "Community college": 9, "Special districts": 3})

    def test_a_kind_without_a_word_stops_the_script(self):
        with self.assertRaisesRegex(SystemExit, "a kind of district that has no word here: 77"):
            self.sort(ROW("001-201-77-001-001", "New Kind District", 3))


if __name__ == "__main__":
    unittest.main()
