"""What a page is told when a chart for the whole country is put together wrong."""

import unittest

from engine.answers import Chart, Point, Series, dot_problems, strand_problems


def strands(**changes):
    lines = [Series(name, [Point("2015", a), Point("2024", b)], place) for name, place, a, b in (("Ohio", "oh", 225, 216), ("Hawaii", "hi", 215, 216), ("Iowa", "ia", 224, 215))]
    return Chart(**{**dict(kind="strands", title="Scores", unit="index", series=lines, source_ids=[], picked=["Hawaii"]), **changes})


def dotmap(share=50.0, dots=None, **changes):
    given = dict(kind="dotmap", title="Towns", unit="percent", series=[Series("Got smaller", [Point("Ohio", share, link="/oh")])], source_ids=[],
                 sides=["Got smaller", "Grew"], dots={"oh": [[40.1, -83.0, 0], [41.2, -82.0, 1]]} if dots is None else dots)
    return Chart(**{**given, **changes})


def tally(*counts):
    return Chart("tally", "Counts", "count", [Series(str(i), [Point("Cities", a), Point("Schools", b)]) for i, (a, b) in enumerate(counts)], [])


class ChartsForTheCountry(unittest.TestCase):
    def test_good_ones_pass(self):
        for chart in (strands(), dotmap(), tally((34, 29), (3, 0))):
            self.assertEqual([*strand_problems(chart), *dot_problems(chart)], [], chart.kind)

    def test_strands(self):
        self.assertIn("no line called 'Texas'", strand_problems(strands(picked=["Texas"]))[0])
        self.assertIn("one to three", strand_problems(strands(picked=[]))[0])
        self.assertIn("same periods", strand_problems(strands(series=[*strands().series[:2], Series("Iowa", [Point("2015", 1), Point("2022", 1)], "ia")]))[0])
        self.assertIn('place="oh"', strand_problems(strands(series=[*strands().series[:2], Series("Iowa", strands().series[2].points)]))[0])
        self.assertTrue(strand_problems(strands(kind="lines")))

    def test_the_share_people_read_is_the_one_on_the_map(self):
        self.assertIn("50.0% of its dots are blue, but it says 54.0%", dot_problems(dotmap(54.0))[0])
        self.assertIn("differ: ['oh', 'pa']", dot_problems(dotmap(dots={"pa": [[40, -80, 0]]}))[0])

    def test_dots(self):
        self.assertIn("latitude", dot_problems(dotmap(dots={"oh": [[-83.0, 240.1, 0], [41.2, -82.0, 1]]}))[0])
        self.assertIn("two colors", dot_problems(dotmap(sides=["Got smaller"]))[0])
        self.assertTrue(dot_problems(Chart("bars", "Towns", "count", [], [], sides=["a", "b"])))

    def test_tally(self):
        for wrong in (tally((34, 29)), tally((34.5, 29), (3, 0)), tally((34, 29), (3, -1))):
            self.assertIn("two counts of whole things", dot_problems(wrong)[0])


if __name__ == "__main__":
    unittest.main()
