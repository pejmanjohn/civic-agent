"""The numbers of a tax rule beside the law's own words, in digits and in words."""
import unittest

from engine import taxrule


class Numbers(unittest.TestCase):
    def test_how_laws_write_them(self):
        for text, value, unit in (
                ("a ceiling of seven and one-half per cent of value", 7.5, "percent"), ("four hundred and thirty-seven dollars and fifty cents", 437.5, "usd"), ("five and three-quarter mills on the dollar", 5.75, "mills"),
                ("at a rate of.75 per cent", .75, "percent"), ("33 1/3% of assessed value", 33 + 1 / 3, "percent"), ("2\u00be%", 2.75, "percent"), ("one hundred forty thousand dollars", 140_000, "usd"), ("$1.5 million", 1_500_000, "usd"),
                ("sixty-five (65) years of age", 65, "years"), ("10.3 cents", .103, "usd"), ("fifteen days", 15, "days"), ("two thirds of it", 2 / 3, "part"), ("the thirty-first day of March", (3, 31), "day"), ("February twentieth", (2, 20), "day"),
                ("Sept. 1", (9, 1), "day"), ("31 de enero", (1, 31), "day"), ("tax year 2026", 2026, "year")):
            with self.subTest(text):
                n, = taxrule.numbers(text)
                self.assertEqual(n.unit, unit)
                self.assertEqual(n.value, value) if isinstance(value, tuple) else self.assertAlmostEqual(n.value, value, places=6)
        self.assertEqual([n.unit for n in taxrule.numbers("between 7.6 and 10.7 percent")], ["percent"] * 2)
        self.assertEqual(taxrule.numbers("one of the owners, May 00, section 4.5.6-b"), [])

    def look(self, text, quoted, printed=()):
        found = taxrule.look({"title": "A rule", "text": text}, quoted, printed.__contains__)
        return {k: [n.text for n in v] for k, v in found.items() if v}

    def test_the_same_number_of_the_same_thing(self):
        """Ten days don't prove ten percent, and $65 doesn't prove an age."""
        for ours, law, same in (("It is 10%.", "ten per cent", True), ("It is 10%.", "within 10 days", False), ("It is 10%.", "a value of 10", False), ("It is 8.25%.", "Total .0825", True), ("It is 2.7%.", "the formula is 1.027", True),
                                ("It is 2.5%.", "one hundred two and one-half per cent of the last levy", True), ("At 65 it starts.", "sixty-five years of age", True), ("At 65 it starts.", "a fee of $65", False), ("Apply by April 1.", "on or before the first day of April", True),
                                ("Apply by April 1.", "April 15", False), ("Half is free.", "50% of its value", True), ("It is $5.75 for each $1,000.", "five and three-quarter mills", True), ("Since 2026.", "2,026 homes", False)):
            with self.subTest(ours=ours, law=law):
                self.assertEqual("quoted" in self.look(ours, law), same)
                self.assertEqual("left" in self.look(ours, law), not same)

    def test_a_long_number_may_stand_on_the_page_and_a_short_one_not(self):
        self.assertEqual(self.look("The first $44,431 and 65.", "", ("44,431", "65")), {"printed": ["$44,431"], "left": ["65"]})

    def test_our_own_sums_are_done_again(self):
        self.assertEqual(self.look("It is 7% and up to 2.75%, so at most 9.75%.", "a rate of 7% and 2.75%"), {"quoted": ["7%", "2.75%"], "worked out": ["9.75%"]})
        self.assertEqual(self.look("It is 7% and up to 2.75%, so at most 9.85%.", "a rate of 7% and 2.75%")["left"], ["9.85%"])
        self.assertEqual(self.look("45% comes off, and you pay on 55 percent.", "a 45% reduction")["worked out"], ["55 percent"])
        self.assertEqual(self.look("It is 1 percent: $4,000 a year on $400,000.", "calculated at 1 percent")["worked out"], ["$4,000", "$400,000"])
        self.assertEqual(self.look("It is 1 percent: $4,100 a year on $400,000.", "calculated at 1 percent")["left"], ["$4,100", "$400,000"])


if __name__ == "__main__":
    unittest.main()
