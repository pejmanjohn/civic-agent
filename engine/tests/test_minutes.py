"""The votes that minutes print, counted beside what the record says. The city's feed can lack the same vote that we lack."""
import tempfile
import unittest

from engine import minutes, read, tally
from engine.tests.sample import HAS_PDF, Case, pdf

VOTES = [("adopt the budget", "ROLL CALL VOTE: 7-5, with 1 absent\nAye: Brevik, Lord, Schoen\nNay: Ryan, Rooney"), ("table the bylaw", "The motion failed by the following vote:\nAyes: 3 - Ryan, Lord, Schoen\nNoes: 9 - Brevik"),
         ("approve the consent agenda", "Motion carried unanimously."), ("go into closed session", "Vote: 12-0. Motion passed.")]


def book(votes=VOTES, day="September 14, 2026"):
    said = [f"MOTION: To {what}\nMotion by: Hanneke, seconded by: Griesemer\n{went}\n" for what, went in votes]
    return [f"Town Council Minutes\n{day}\nCalled to order at 6:30. The vote on the bylaw was moved to 2027-05 before.", "\n\n".join(said[:2]), "\n\n".join(said[2:]) + "\nAdjourned at 9:15."]


class Blocks(unittest.TestCase):
    def test_one_block_for_each_vote(self):
        found = minutes.blocks(book()[1:])
        self.assertEqual([(b.page, b.tally) for b in found], [(1, "7 to 5"), (1, ""), (2, ""), (2, "12 to 0")])
        self.assertIn("adopt the budget", found[0].says)

    def test_whose_day_it_is(self):
        self.assertEqual(minutes.day(book()), "2026-09-14")
        self.assertEqual(minutes.day(["Agenda\nSeptember 14, 2026"]), "")
        self.assertEqual(minutes.day(["Minutes\nSeptember 14, 2026\nApproved September 28, 2026"]), "")          # Two days, and nobody says which.


@unittest.skipUnless(HAS_PDF, "needs pdftotext")
class Counted(Case):
    def asked(self, text="6 pm, Town Hall. The council voted 3 times.", covers="The council's meetings.", record="meetings", doc="feed", more=(), day="September 14, 2026"):
        url, feed = "https://www.amherstma.gov/minutes.pdf", "https://www.amherstma.gov/feed.json"
        self.meta = {"title": "Council meetings", "publisher": "Town of Amherst", "url": "https://www.amherstma.gov/", "records": [record], "covers": covers, "leaves_out": "Other boards.", "retrieved": "2026-12-24"}
        self.proof = {"documents": [{"id": "feed", "url": feed}, {"id": "minutes", "url": url}]}
        self.publish(b'[{"EventId": 2443, "EventDate": "2026-09-14T00:00:00"}]', feed)
        self.publish(pdf(book(day=day)), url, 1)
        row = lambda id, words: [id, "ma/amherst-town", record, "2026-09-14", "", "Town Council", words, "done", url, doc, "Page 2" if doc == "minutes" else "meeting 2443"]
        self.write(f"ma/amherst-town/{record}", **{"figures.csv": None, "entries.csv": [read.source.ENTRY_FIELDS, row("a", text), *(row(f"b{n}", t) for n, t in enumerate(more))]})
        s = read.load(f"ma/amherst-town/{record}")
        with tempfile.TemporaryDirectory() as folder:
            return [f for f in tally.facts(s, read.Papers(s, folder), 20) if f.kind == "minutes"]

    def test_a_vote_that_the_feed_lacks_too(self):
        fact, = self.asked()
        self.assertIn("In the minutes of 2026-09-14 a program counts 4 votes, and the record says 3. The first ones: page 2, 7 to 5", fact.says)
        self.assertEqual(self.asked("6 pm. The council voted 4 times."), [])
        self.assertEqual(len(self.asked("6 pm. The council voted four times. No vote was split.")), 0)

    def test_it_is_the_first_thing_a_reader_is_asked(self):
        fact, = self.asked()
        self.assertGreater(fact.weight, 5.2)

    def test_a_record_that_promises_every_vote(self):
        passed = dict(record="laws", doc="minutes", text="Passed 7 to 5.", covers="Every vote on September 14, 2026.")
        fact, = self.asked(**passed)
        self.assertIn("counts 4 votes, and the record says 1. Not in the record: page 2, \"MOTION: To table the bylaw", fact.says)
        self.assertEqual(self.asked(**{**passed, "covers": "The votes that split the council."}), [])          # It never said that all are here.

    def test_minutes_of_another_day_say_nothing(self):
        self.assertEqual(self.asked(day="September 28, 2026"), [])


if __name__ == "__main__":
    unittest.main()
