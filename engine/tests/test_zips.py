"""A ZIP code leads to the places its area touches. The table is made by registry/zips.py from the Census Bureau's files."""

import unittest

from engine import registry


class ZipTest(unittest.TestCase):
    def found(self, code):
        return [p.id for p in registry.find(code)]

    def test_a_zip_code_opens_its_town_or_offers_the_towns(self):
        self.assertEqual(self.found("97401"), ["or/eugene"])
        self.assertEqual(self.found("97401-1234"), ["or/eugene"])
        self.assertEqual(self.found("43215"), ["oh/columbus", "oh/grandview-heights", "oh/marble-cliff", "oh/franklin-county"])
        self.assertEqual(self.found("98901")[0], "wa/yakima")

    def test_merged_cities_new_numbers_and_washington_dc_are_found(self):
        for code, place in {"37203": "tn/nashville", "40202": "ky/louisville", "06830": "ct/greenwich-town", "01844": "ma/methuen",
                            "30601": "ga/athens", "20001": "dc", "79772": "tx/pecos"}.items():
            self.assertEqual(self.found(code)[0], place)

    def test_one_without_an_area_finds_nothing(self):
        """20500 is one building in Washington, D.C."""
        self.assertEqual(self.found("20500"), [])
        self.assertEqual(self.found("4321"), [])

    def test_every_place_is_ours_and_counties_come_last(self):
        self.assertGreater(len(registry.zips()), 33_000)
        for code, (touched, alone) in registry.zips().items():
            kinds = [registry.place(p).kind for p in touched]
            self.assertEqual(kinds, sorted(kinds, key=lambda k: k == "county"), code)
            self.assertFalse(alone and kinds[0] == "county", code)


if __name__ == "__main__":
    unittest.main()
