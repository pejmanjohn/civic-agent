"""Which sentences still hold when a record gets its next year, and which ones somebody has to read again."""
import unittest

from engine import still

CITIES = ("boise", "meridian", "nampa", "caldwell")


def rows(period, values, measure="spent", kind="fiscal_year", category=""):
    return [{"place": f"id/{c}", "measure": measure, "category": category, "period_type": kind, "period": period, "value": str(v)} for c, v in zip(CITIES, values) if v is not None]


OLD = rows("FY2025", (590_000_000, 200_000_000, 150_000_000, 90_000_000)) + rows("FY2026", (600_000_000, 210_000_000, 160_000_000, 95_000_000))
SAME = rows("FY2027", (640_000_000, 220_000_000, 170_000_000, 99_000_000))          # Everybody is where they were.
MERIDIAN = rows("FY2027", (640_000_000, 660_000_000, 170_000_000, 99_000_000))      # Boise isn't first any more.
GONE = rows("FY2027", (640_000_000, 220_000_000, 170_000_000, None))


class Still(unittest.TestCase):
    def odd(self, text, new, field="covers", old=OLD):
        meta = {"measures": {"spent": {"label": "Money spent", "unit": "usd", "topic": "budget", "definition": text if field == "definition" else ""}}, "headline": {"asks": text.partition("?")[0] + "?", "answers": text.partition("? ")[2]} if field == "headline" else {}}
        return still.stale(old, old + new, {**meta, **({field: text} if field not in ("headline", "definition") else {})})

    def holds(self, new, *texts, field="covers", old=OLD):
        for text in texts:
            with self.subTest(text):
                self.assertEqual(self.odd(text, new, field, old), [])

    def asks(self, new, *texts, field="covers", old=OLD):
        for text in texts:
            with self.subTest(text):
                self.assertEqual(len(self.odd(text, new, field, old)), 1)

    def test_an_order_holds_while_the_same_one_is_first(self):
        said = "Boise has the largest budget."
        self.holds(SAME, said, "Caldwell spent the least.")
        self.asks(MERIDIAN, said)
        self.assertEqual(self.odd(said, MERIDIAN, "title"), ['The title says "Boise has the largest budget.", and the numbers under it are new.'])
        self.asks(SAME, "Nampa has the largest park.", "The largest is the airport.")          # Our table never said so, so it can't say it again.

    def test_a_budget_table_says_nothing_about_parks(self):
        """Boise comes first in our table both times. That proves the budget, and not the park, the population or a race."""
        self.holds(SAME, "Boise spent the most.", "Boise has the largest budget.", "The most money was spent by Boise.")
        self.asks(SAME, "Boise has the largest park.", "Boise is the largest city.", "Boise has the highest tax rate.", "Boise was first to vote.")

    def test_a_year_that_is_over_stays_as_it_was(self):
        self.holds(MERIDIAN, "Boise budgeted $600 million in FY2026.", "In 2026 all four cities grew.", "Spending rose from 2025 to 2026.")
        self.holds(MERIDIAN, "Which Idaho city spent the most in 2026? Boise: $600 million.", field="headline")
        self.asks(MERIDIAN, "Boise has spent more every year since 2025.", "Boise spends $600 million now, and spent $590 million in 2025.", "Boise spent $600 million.", "It is about 2027, when Boise spent $600 million.")

    def test_a_year_counts_only_for_what_stands_beside_it(self):
        """Each of these names a year that is over, and says something about now."""
        self.asks(SAME, "Boise spends $600 million, up from $590 million in 2025.", "Boise spends more than it did in 2025.", "118 towns did not report, and 90 in 2025.", "Boise spends $50 million above its 2025 level.",
                  "In 2025, Boise spent $590 million, and it has 40 parks.", "In 2025 it was a lot. It fell by half.", "Boise has six cities beside it, and had $590 million in 2025.", "It rose, and in 2025 it was $590 million.")
        self.holds(SAME, "In 2025, Boise spent $590 million, and Nampa spent $150 million.", "In 2025, police, parks and libraries together cost 40% of it.", "3 cities and towns for 2024, and all four from 2025 to 2026.")

    def test_two_years_that_are_over_can_be_compared(self):
        """The program finds both numbers under their years, and neither changed."""
        self.holds(MERIDIAN, "What did Boise spend? $600 million in 2026, up from $590 million.", "Which city spent the most in 2026? Boise, $600 million, well ahead of Meridian, $210 million.", field="headline")
        self.asks(MERIDIAN, "What did Boise spend? $600 million in 2026, up from $580 million.", "What did Boise spend? $600 million, up from $590 million in 2025.", field="headline")

    def test_every_word_that_a_reader_sees_is_looked_at(self):
        for field in ("title", "covers", "leaves_out", "beside", "none", "body"):
            self.asks(SAME, "Nampa has 40 parks.", field=field)
        self.assertEqual(len(still.stale(OLD, OLD + SAME, {"measures": {"spent": {"label": "Spent by 40 parks", "definition": ""}}})), 1)
        note = {"place": "id/nampa", "measure": "spent", "category": "", "period": "FY2026", "kind": "caution", "note": "The city has 40 parks."}
        self.assertEqual(still.stale(OLD, OLD + SAME, {}, [note]), [])          # It stands beside a number of 2026, which is what it was.
        self.assertEqual(still.stale(OLD, OLD + SAME, {}, [{**note, "period": ""}]), ['A note says "The city has 40 parks.", and the numbers under it are new.'])

    def test_the_highest_year_can_lose_its_place(self):
        """"Highest in 2026" may be about the years, and then a new one can pass it."""
        self.asks(SAME, "Boise's spending was highest in 2026.")
        self.asks(SAME, "What did Boise spend in its highest year? $600 million, in 2026.", field="headline")
        less = rows("FY2027", (500_000_000, 220_000_000, 170_000_000, 99_000_000))
        self.holds(less, "Boise's spending was highest in 2026.")

    def test_old_numbers_that_changed_make_no_year_safe(self):
        changed = [{**r, "value": "610000000"} if r["value"] == "600000000" else r for r in OLD]
        meta = {"covers": "Boise spent $600 million in 2026."}
        self.assertEqual((len(still.stale(OLD, changed + SAME, meta)), still.stale(OLD, OLD + SAME, meta)), (1, []))

    def test_counts_are_counted_again(self):
        said = ("Budgets of 4 cities.", "Budgets of four cities.", "Every city we know.", "Budgets of all four cities, 2025 to 2027.")
        self.holds(SAME, *said)
        self.asks(GONE, said[2])
        fewer = [r for r in OLD if r["place"] != "id/caldwell"]
        self.asks(rows("FY2027", (1, 2, 3, 4)), "Budgets of 3 cities.", "Budgets of three cities.", old=fewer)
        self.asks(SAME, "118 towns that did not report.", "About 1.5% of the money.", "Six cities have no numbers.", field="leaves_out")

    def test_what_a_word_means_is_no_news(self):
        self.holds(SAME, "Counted on October 1.", "Each August 31, 2025 and later.", "Adults 25 and older.", "People under 18.", "Tests in grades 3 to 8.", "Dollars for each $1,000 of value.", "Dollars per 100,000 residents.",
                   "It can be higher than the number reported.", "Interest until the last bond is repaid.", field="definition")
        self.asks(SAME, "Payments under $25,000 are left out.", "The largest fund is left out.", "48.9 or more is an A.", "90 and up is an A.", field="definition")

    def test_a_town_called_falls_did_not_fall(self):
        self.holds(SAME, "Idaho Falls isn't here.", "Separate fire districts and Twin Falls schools.", "Most of the money goes to schools.", field="leaves_out")
        self.asks(SAME, "Spending fell.", "It is up from last year.", "Half of the money goes to schools.", field="leaves_out")
        self.asks(SAME, "Where does the money go? Most of it goes to schools.", field="headline")

    def test_a_class_finished_in_one_school_year(self):
        old = rows("2024-25", (80, 81, 82, 83), "rate", "school_year") + rows("2025-26", (81, 82, 83, 84), "rate", "school_year")
        new = rows("2026-27", (81, 82, 83, 84), "rate", "school_year")
        self.holds(new, "In the class of 2026, 81.5% did.", "In 2025-26 it was 81.5%.", old=old)
        self.asks(new, "In 2026 it was 81.5%.", "In the class of 2027, 81.5% did.", old=old)          # 2026 is in the new school year too.

    def test_a_sentence_that_stands_there_twice_is_asked_once(self):
        about = {"label": "Money spent", "definition": "Payments under $25,000 are left out."}
        self.assertEqual(len(still.stale(OLD, OLD + SAME, {"measures": {"spent": about, "other": about}})), 1)


if __name__ == "__main__":
    unittest.main()
