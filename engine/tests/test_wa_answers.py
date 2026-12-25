"""The answer checker must reject what a careless writer would get wrong."""

import copy
import unittest

from engine import answers as A
from engine.tests import built

LOCAL = """SELECT REPLACE(f.period, 'FY', '') AS year, SUM(f.value) FROM figures f
JOIN governments g ON g.id = f.government_id WHERE f.measure_id = 'wa/spending-cities-and-counties/sao_spending'
AND f.category = 'Police and sheriff' AND g.kind IN ('city', 'county') AND f.period < '2025'
GROUP BY 1 ORDER BY 1"""
PEOPLE = """SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-population/population'
AND category = '' AND period BETWEEN '2015' AND '2024' ORDER BY period"""


@built.small("wa", "wa/spending-cities-and-counties", "wa/about-population", "wa/about-income-and-inflation")
class CheckerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = A.Database()
        cls.addClassCleanup(cls.db.conn.close)
        cls.sources = {row["id"] for row in cls.db.rows("SELECT id FROM sources")}
        spent = cls.db.figure(
            "SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-cities-and-counties/sao_spending' AND category = 'Police and sheriff' "
            "AND period = '2024'", unit="usd", period="2024", source_id="wa/spending-cities-and-counties")
        chart = A.Chart("pace", "Police spending by every city and county", "usd",
                        [cls.db.series("Police spending", LOCAL)], ["wa/spending-cities-and-counties"],
                        prices=cls.db.prices("calendar_year"), people=cls.db.series("Population", PEOPLE))
        rows = [A.PlaceRow("spokane", "city", "Spokane", {"now": spent}, value=0.0)]
        cls.good = A.Answer(
            slug="test", topic="places", question="How much do we spend on police?", answer="{spent} in all.",
            figures={"spent": spent}, charts={"over_time": chart}, leaves_out=["State troopers."],
            body=[{"heading": "Is that a lot?", "answer": "It is {spent}.", "key": "spent"},
                  {"chart": "over_time"}, {"place": "mine"}],
            places={"mine": A.Places("What does {place} spend?", "**{now}** in {place}.", "spokane", {"kind": "dots"}, rows)},
            how_we_know=["We added the filings."], not_found=["How many officers there are."])

    def rejects(self, expected, change):
        bad = copy.deepcopy(self.good)
        change(bad)
        with self.assertRaisesRegex(A.AnswerError, expected):
            A.check(bad, self.sources)

    def test_a_good_deep_page_passes(self):
        A.check(self.good, self.sources)

    def test_hand_typed_numbers_are_rejected_everywhere(self):
        for change in (
            lambda a: a.body[0].update(answer="It is {spent}, up 74 percent."),
            lambda a: a.how_we_know.append("We read 320 filings."),
            lambda a: a.not_found.append("The other 12 cities."),
            lambda a: setattr(a.charts["over_time"], "ref", {"value": 1, "label": "Up 5 points"}),
        ):
            self.rejects("typed by hand", change)
        self.rejects("typed by hand", lambda a: setattr(a.places["mine"], "sentence", "**{now}**, 3 times more"))

    def test_sections_need_an_answer_with_a_figure(self):
        self.rejects("no figure in it", lambda a: a.body[0].update(answer="Yes, very."))
        self.rejects("is not in its answer", lambda a: a.body[0].update(key="other"))

    def test_pace_charts_need_prices_that_cover_the_period(self):
        self.rejects("needs prices or incomes", lambda a: setattr(a.charts["over_time"], "prices", None))
        self.rejects("no value for the first period",
                     lambda a: setattr(a.charts["over_time"].people, "points", a.charts["over_time"].people.points[2:]))
        self.rejects("stops before the last two",
                     lambda a: setattr(a.charts["over_time"].people, "points", a.charts["over_time"].people.points[:4]))

    def test_place_blocks_are_complete(self):
        self.rejects("missing figures", lambda a: a.places["mine"].rows[0].figures.clear())
        self.rejects("starting place", lambda a: setattr(a.places["mine"], "start", "nowhere"))
        self.rejects("differ from those defined", lambda a: a.body.pop())

    def test_a_query_that_would_break_on_one_line_is_rejected(self):
        with self.assertRaisesRegex(A.AnswerError, "comments"):
            self.db.figure("SELECT COUNT(*) -- every source\nFROM sources", unit="count", period="2024", source_id="wa/spending-cities-and-counties")

    def test_a_real_zero_is_kept(self):
        block = A.place_block("mine", self.good.places["mine"])
        self.assertEqual(block["rows"][0]["value"], 0.0)
        self.assertIn("**$", block["rows"][0]["say"])
        self.assertNotIn("x", block["rows"][0])


if __name__ == "__main__":
    unittest.main()
