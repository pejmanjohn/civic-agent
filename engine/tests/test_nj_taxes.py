"""New Jersey's table has the county tax before and after state aid. The state's own total fits only the second."""
import importlib.util
import unittest

from engine import source

ESSEX = dict(V="460435003.65", W="30000000", X="430435003.65", Y="0", Z="0", AA="20530927.63", AB="1119254408", AC="245351253", AD="18297318.53",
             AE="1105939168.43", AF="11449756.85", AG="43902161.8", AH="2995159997.89")


class CountyTaxTest(unittest.TestCase):
    def test_the_county_tax_before_state_aid_stops_the_script(self):
        spec = importlib.util.spec_from_file_location("nj_taxes", source.PLACES / "nj/taxes/extract.py")
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)
        self.assertTrue(script.adds_up(ESSEX))
        script.COUNTY = {**script.COUNTY, "County tax": "V"}
        self.assertFalse(script.adds_up(ESSEX), "$30 million too much, which state aid pays in Newark")


if __name__ == "__main__":
    unittest.main()
