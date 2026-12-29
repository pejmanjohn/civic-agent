"""What stands first about a council on the page of its place: something it decided, never its paperwork."""
import json
import sqlite3
import time
import timeit
import unittest

from engine import build, council, councils, registry, source

HERE = "ct/ledyard-town"


def row(id, title, text="Passed, 5 to 0.", date="2026-12-15", status="done", record="laws", line=0):
    return dict(id=f"item-{id}", place=HERE, record=record, date=date, until="", title=title, text=text, status=status, url="https://riverton.legistar.com/x", doc="items", where=f"meeting 7, item {id}, line {line or id}")


BUDGET = row(1, "Adopt the 2027 budget", date="2026-12-01")


class Newest(unittest.TestCase):
    def first(self, *rows):
        found = council.newest([BUDGET, *rows])
        return found and found["title"]

    def test_paperwork_never_comes_first(self):
        for title in ("Introduction & referral calendar (irc). The city's page has its title", "Reminders, Calendars, and General Correspondence", "Members of the public, who are Tennessee residents", "Action item. The city's page has its title", "Additions and Deletions",
                      "Blanket Purchase Orders as submitted by each department, list available for inspection", "Water Supply Commission, minutes, October 28, 2026", "Warrants for $7,703,756.44 for Nov 2026", "Report of the Committee on Public Safety for December 16", "First Readings", "Approve agenda",
                      "Approve the schedule of the regular meetings of the Council for 2027", "Create Sections 28.022-00828 and 28.022-00829 of the Riverton General Ordinances", 'Amend Titles 1 "General Provisions," 2 "Administration," 9 "Health and Safety"', "An appeal", "A claim or a lawsuit, $12,000",
                      'A vote with no name of its own, after "Consent agenda"', "A line that isn't shown", "Cancel the November 25 meeting", "Communication from the mayor relating to the budget", "Approve a transfer of overpayment for $3,246.72 on real estate taxes"):
            self.assertEqual(self.first(row(2, title)), "Adopt the 2027 budget", title)
            self.assertEqual(self.first(row(2, title, "Passed, 4 to 3. No: Hart, Lee, Moss.")) == title, title.startswith("Approve a transfer"), title)          # A fight over the agenda is still about the agenda.

    def test_what_is_only_planned_or_passed_on_is_not_decided(self):
        for text, status in (("On the agenda of the Council. Nothing is decided yet.", "planned"), ("Introduced, 5 to 0. The vote that counts comes later.", "done"), ("Sent to a committee or a later meeting, 5 to 0.", "done"), ("Received, with nothing decided, 5 to 0.", "done"), ("Put off, 5 to 0.", "done"),
                             ("A motion about it passed, 5 to 0.", "done"), ("Changed before the final vote, 5 to 0.", "done")):
            self.assertEqual(self.first(row(2, "Raise the fee for garbage carts", text, status=status)), "Adopt the 2027 budget", text)

    def test_the_evening_begins_with_what_people_ask_about(self):
        fight, deal, streets = row(2, "Ban leaf blowers in parks", "Passed, 3 to 2. No: Hart, Lee."), row(3, "Approve an agreement with Oudkerk Paving, LLC"), row(4, "Repair the sidewalks on Main Street")
        self.assertEqual(self.first(deal, streets), streets["title"])
        self.assertEqual(self.first(deal, streets, fight), fight["title"])
        self.assertEqual(self.first(fight, row(5, "Spending of federal aid", "The council overrode the veto, 5 to 0.")), "Spending of federal aid")
        self.assertEqual(self.first(row(6, "Elect the officers of the council", "Passed, 3 to 2. No: Hart, Lee."), streets), streets["title"])
        self.assertEqual(self.first(row(7, "Approve a water contract with Oudkerk Polymers", "Passed, 4 to 1. No: Hart.")), "Approve a water contract with Oudkerk Polymers", "Somebody was against this one.")

    def test_a_vote_on_the_way_gives_way_to_the_result(self):
        way, end = row("8-1", "Protect renters", "A motion about it passed, 3 to 2. No: Hart, Lee.", line=8), row(8, "Protect renters", "Passed with changes, 5 to 0.")
        self.assertEqual(council.newest([way, end])["text"], "Passed with changes, 5 to 0.")
        self.assertEqual(council.newest([way])["id"], "item-8-1")

    def test_no_title_can_hold_the_build_up(self):
        for bad in ("amend sections " + "and " * 370 + "xyz !", "amend sections " + "and of the " * 130 + "q!q", "add and adopt new sections " + "no " * 400 + '"zz" ?', "create titles " + "1, " * 400 + "x!", "report " * 200, "the agenda " * 130, "veto " * 300):
            self.assertLess(timeit.timeit(lambda: council.newest([row(2, bad, "Passed, 3 to 2. No: Hart, Lee.")]), timer=time.process_time, number=1), 0.5, bad[:30])

    def test_nothing_is_said_when_there_is_nothing(self):
        self.assertIsNone(council.newest([row(2, "Approve agenda"), row(3, "Payroll")]))
        self.assertIsNone(council.newest([]))


class Cards(unittest.TestCase):
    """Through the build, the way a page gets it."""

    def say(self, record, rows, **meta):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript(build.US_SCHEMA)
        places = [registry.place(p) for p in ("ct", HERE)]
        ids, heads = {p.id: i for i, p in enumerate(places, 1)}, {}
        about = dict(title="What it decided", publisher="Town", url="https://riverton.legistar.com/Calendar.aspx", retrieved="2026-12-24", covers="Votes.", leaves_out="Nothing.", records=[record], **meta)
        build.catalog(db, source.Source(f"{HERE}/{record}", HERE, record, source.PLACES, about, {}, entries=rows), ids, heads)
        return {k: json.loads(v) for k, v in build.cards(db, places, heads)}[HERE]["squares"][record]

    def test_a_partial_record_still_has_its_answer(self):
        square = self.say("laws", [row(2, "Payroll")], partial=["laws"])
        self.assertEqual((square["own"], square["partial"], square["say"]["question"]), ("loaded", True, "Payroll"))

    def test_the_square_shows_a_decision(self):
        rows = [row(9, "Reminders and calendars", "On the agenda of the Council. Nothing is decided yet.", "2027-01-12", "planned"), row(2, "Payroll", date="2026-12-20"), row("3-1", "Protect renters (vote 1 of 2 that day)", "A motion about it failed, 2 to 3. No: Hart."), row(3, "Protect renters (vote 2 of 2 that day)", "Passed, 3 to 2. No: Hart, Lee.")]
        square = self.say("laws", rows, adapter="legistar")
        self.assertEqual((square["say"]["question"], square["say"]["answer"], square["last_period"]), ("Protect renters", "Passed, 3 to 2.", "2027-01-12"))

    def test_with_only_paperwork_the_square_is_lit_and_says_nothing(self):
        square = self.say("laws", [row(2, "Payroll")], adapter="legistar")
        self.assertEqual((square["own"], "say" in square), ("loaded", False))

    def test_the_next_meeting_is_the_councils_own_and_has_its_day(self):
        meeting = lambda n, title, date, status="planned": {**row(n, title, "6 pm, City Hall. The agenda isn't out yet.", date, status, "meetings"), "id": f"meeting-{n}"}
        rows = [meeting(1, "Town Council", "2026-12-09", "done"), meeting(2, "Town Council", "2027-01-13"), meeting(3, "Town Council", "2027-01-27"), meeting(4, "Beautification Committee", "2027-02-20"), meeting(5, "Town Council", "2026-12-30", "cancelled")]
        self.assertEqual(self.say("meetings", rows, adapter="legistar", body="Town Council")["say"], dict(question="Town Council", answer="Wednesday, January 13, 2027, 6 pm, City Hall.", source=f"{HERE}/meetings"))
        self.assertIn("December 9, 2026", self.say("meetings", rows[:1], adapter="legistar", body="Town Council")["say"]["answer"])

    def test_what_a_person_added_is_as_it_was(self):
        self.assertEqual(self.say("laws", [row(2, "Payroll"), BUDGET])["say"]["question"], "Payroll")


class Real(unittest.TestCase):
    def test_every_council_we_hold_shows_a_decision_or_nothing(self):
        for place in councils.ours():
            rows = council.load(source.PLACES / place / "laws", "entries.csv", source.ENTRY_FIELDS)
            if found := council.newest(rows):
                self.assertFalse(council.PAPERWORK.search(found["title"]), place)
                self.assertEqual(found["status"], "done", place)


if __name__ == "__main__":
    unittest.main()
