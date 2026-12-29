"""The votes that only a clerk's note has. Every person here is invented."""
import contextlib
import io
import json
import logging
import re
import time
import traceback
import unittest
from unittest import mock

from engine import check, council, councils, legistar, notes
from engine.tests.test_councils import City, event, item, seat, votes, PEOPLE, TODAY

OTHERS = ("Zorvan", "Quellish", "Renske", "Oudkerk", "Arvo", "Tellimaa", "stabbed", "nine-year-old", "cancer", "Elm Street", "555-0142")
SPOKE = ("Zorvan Quellish, 12 Elm Street, 555-0142, came to speak and asked the council to vote no. Renske Oudkerk, who was stabbed there in May, spoke through a friend. "
         "Arvo Tellimaa, a nine-year-old, said that he has cancer. ")
LEFT = "Afterwards Zorvan Quellish thanked Renske Oudkerk and Arvo Tellimaa.\n"


def rtf(text):
    return r"{\rtf1\ansi{\fonttbl{\f0 Zorvan Quellish Sans;}}{\*\generator Renske Oudkerk 1.0;}\f0\fs20 " + text.replace("\n", "\\par\r\n") + "}"


def noted(text, id=70, title="An ordinance adopting the 2027 budget", action=None, flag=None, **more):
    return {**item(id, title, action, flag, **more), "EventItemMinutesNote": rtf(text), "EventItemAgendaNote": None}


def members():
    return [legistar._member(seat(i, n)) for i, n in PEOPLE.items()]


ROLL = "A motion was made by Hart that this ordinance be approved. The motion {0} by the following vote.\nYes: 4 - Lopez, Moss, Park, and Stone\nNo: 1 - Hart\n"


class The_reader(unittest.TestCase):
    def read(self, text, action=""):
        return [(v.yes, v.no, v.passed, dict(v.sides)) for v in notes.read(rtf(text), members(), action=action) if v.read]

    def test_the_ways_clerks_write_a_vote(self):
        whole = {"yes": (1, 3, 4, 5), "no": (2,)}
        for text, found in ((ROLL.format("PASSED"), (4, 1, True, whole)), (ROLL.format("FAILED"), (4, 1, False, whole)),
                            ("As noted, this item was approved 4-1 by the following vote:\nAye: 4 - Lopez, Moss, Park, Stone\nNo: 1- Hart\n", (4, 1, True, whole)),
                            ("As noted, this item FAILED 3-2 by the following vote:\nAye: 2 - Lopez, Moss\nNo: 3 - Hart, Park, Stone", (2, 3, False, {"yes": (1, 3), "no": (2, 4, 5)})),
                            ("The motion carried by the following roll call vote:\nYes:     4     Ana Lopez\n    Cy Moss\n  Dee Park\n Eli Stone\n\nNo:      1      Ben Hart\n", (4, 1, True, whole)),
                            ("The Motion carried by the following vote:\nIn Favor: 5 - Hart, Lopez, Moss, Park, Stone\nOpposed: None", (5, 0, True, {"yes": (2, 1, 3, 4, 5), "no": ()})),
                            ("For: 4 - Commissioner Lopez, Vice Mayor Moss, Commissioner Park, and Mayor Stone.\nAgainst: 1 - Commissioner Hart.", (4, 1, None, whole)),
                            ("Moved by Councilor Lopez, seconded by Councilor Park\nVOTE:\n4 - 0 - 1 Approved and so declared (B. Hart abstained)", (4, 0, True, {"yes": (), "abstained": (2,)})),
                            ("VOTE: 1 - 4 Motion Failed (Lopez, Moss, Park & Stone - Not in favor)", (1, 4, False, {"no": (1, 3, 4, 5)})),
                            ("Councilmember Moss moved the third amendment. Motion failed 2-3 (those opposed being Councilmembers Lopez, Hart, and Stone)", (2, 3, False, {"no": (1, 2, 5)})),
                            ("A roll call vote was taken on Amendment 7. (Prevailed 4-1)\nNo - Hart", (4, 1, True, {"no": (2,)})), ("The City Council, by a vote of 5-0 in closed session, gave its attorney directions.", (5, 0, True, {})), ("(Failed 3-2)\nNoes - Hart and Moss", (3, 2, False, {"no": (2, 3)}))):
            got = self.read(SPOKE + "\n" + text + "\n" + LEFT)
            self.assertEqual(len(got), 1, text)
            sides = {k: v for k, v in got[0][3].items() if v or found[3].get(k) == ()}
            self.assertEqual((*got[0][:3], sides if "yes" in found[3] and found[3]["yes"] else {k: v for k, v in sides.items() if k != "yes"}), (*found[:3], {k: v for k, v in found[3].items() if v or k == "no"}), text)

    def test_what_is_no_vote_of_this_council(self):
        for text in ("Cards from the public:\nFor: 12\nAgainst: 30", "For: 2 - Zorvan Quellish, Renske Oudkerk\nAgainst: 1 - Arvo Tellimaa", "The Finance Committee sent it to the council with a 3 - 0 vote.", "The planning commission by a vote of 4-1 asked for it.", "Members present: 5 - all of them", "The planning board was unanimous.",
                     "He asked for a yes: or a no: and got none.", "Approved minutes of 11-12 and 11-19.", "Zorvan Quellish voted against: 2 of his neighbors: no: 1"):
            self.assertEqual(notes.read(rtf(text), members()), (), text)

    def test_only_members_of_that_day_are_named(self):
        for wrong in ("Quellish", "Arvo Hart", "Hart Quellish"):
            for v in notes.read(rtf(f"The motion passed by the following vote:\nYes: 4 - Lopez, Moss, Park, Stone\nNo: 1 - {wrong}\n"), members()):
                self.assertEqual((v.no, v.sides.get("no"), v.whole), (1, None, False) if wrong != "Hart Quellish" else (1, (2,), True), wrong)
        two = members() + [legistar._member(seat(9, "Ada Hart"))]           # Two of them are called Hart.
        said = lambda name: notes.read(rtf(f"The motion passed by the following vote:\nYes: 4 - Lopez, Moss, Park, Stone\nNo: 1 - {name}\n"), two)[0].sides.get("no")
        self.assertEqual((said("Hart"), said("Ada Hart"), said("B. Hart"), said("Hart, Ben")), (None, (9,), (2,), (2,)))

    def test_somebody_on_two_sides_makes_the_names_worthless(self):
        v, = notes.read(rtf("The motion passed by the following vote:\nYes: 4 - Lopez, Moss, Park, Stone\nNo: 1 - Hart\nAbsent: 1 - Moss\n"), members())
        self.assertEqual((v.yes, v.no, v.sides, v.whole), (4, 1, {}, False))

    def test_a_count_that_denies_itself_is_not_read(self):
        for text in ("This item was approved 5-0 by the following vote:\nAye: 3 - Lopez, Moss, Park\nNo: 2 - Hart, Stone", "Motion failed 3-2 on the second try"):
            self.assertEqual([v.read for v in notes.read(rtf(text), members())], [False], text)

    def test_a_vote_holds_no_words(self):
        for v in notes.read(rtf(SPOKE + ROLL.format("PASSED") + LEFT), members(), action="Adopted"):
            self.assertRegex(re.sub(r"'(?:yes|no|abstained|recused|absent)'", "", repr(v)), r"^Vote\((?:\w+=(?:\d+|True|False|None|'(?:\d{1,3}[A-Z]?)?'|\{[\d :,()]*\})(?:, )?)+\)$")

    def test_a_failure_inside_says_nothing(self):
        with mock.patch.object(notes, "_votes", side_effect=lambda text, *_: int(text)):
            self.assertEqual(notes.read(rtf(SPOKE), members()), (notes.Vote(read=False),))

    def test_a_long_note_cannot_hold_the_program_up(self):
        import timeit
        for bad in ("{" * 100000, "yes: 1 - " * 30000, "vote: 1 - 1 " * 30000, "(those opposed being " * 20000, "Hart, " * 60000, "motion failed 1-1 (" * 20000, "moved to amend " * 25000, "A" * 399000, " " * 399000, "\n " * 190000, " \t" * 190000 + "x", "\\'e9" * 90000):
            self.assertLess(timeit.timeit(lambda: notes.read("{\\rtf1 " + bad, members()), timer=time.process_time, number=1), 3, bad[:20])


class In_the_record(City):
    def answer(self, path, query):
        rows = [dict(row) for row in super().answer(path, query)]           # A new answer each time, as the service gives it.
        if path.startswith("eventitems/"):          # Whose votes these are. For an item passed on a list, it is the list.
            rows = [{**row, "VoteEventItemId": 99 if int(path.split("/")[1]) in self.on_a_list else int(path.split("/")[1])} for row in rows]
        elif path.startswith("persons/"):
            rows = [row for row in rows if row["VoteEventItemId"] not in self.on_a_list]
        return rows

    on_a_list = ()

    def note(self, *lines, **more):
        self.items[7] = list(lines)
        self.votes = more.pop("votes", {})
        self.day = self.run_it(**more)

    def meeting(self):
        return next(r["text"] for r in self.rows("meetings") if r["id"] == "meeting-7")

    def test_a_vote_that_only_the_note_has(self):
        self.note(noted(SPOKE + ROLL.format("PASSED") + LEFT))
        self.assertEqual(self.meeting(), "6 pm, City Hall. The council voted 1 time. One vote was split. That vote is from the clerk's notes.")
        row, = self.rows()
        self.assertEqual((row["id"], row["text"], row["where"]), ("item-70", "A motion about it passed, 4 to 1. This vote is from the clerk's notes. No: Ben Hart.", "meeting 7, item 70, line 70, clerk's notes"))
        self.assertEqual({v["name"]: v["vote"] for v in self.rows(file="votes.csv")}, {"Ana Lopez": "yes", "Ben Hart": "no", "Cy Moss": "yes", "Dee Park": "yes", "Eli Stone": "yes"})
        self.assertEqual([q for path, q in self.asked if path.endswith("/eventitems")], [dict(AgendaNote=0, MinutesNote=1)], "One question, as before.")

    def test_a_note_is_only_asked_for_when_the_minutes_are_final(self):
        self.events = [event(7, "2026-12-01", minutes="Draft"), event(8, "2027-01-05", minutes="Draft")]
        self.items[8] = self.items[7]
        self.run_it()
        self.assertEqual({q["MinutesNote"] for path, q in self.asked if path.endswith("/eventitems")}, {0})

    def test_nothing_else_of_a_note_is_anywhere(self):
        """A speaker, a victim and a child, in every kind of vote, with a list that agrees and one that doesn't, and in every failure."""
        whole = SPOKE + ROLL.format("PASSED") + LEFT + SPOKE + ROLL.format("FAILED").replace("Hart\n", "Hart, Quellish\n") + LEFT + "The vote carried 9-9-9 " + SPOKE
        kinds = [noted(whole), noted(whole, 71, "A resolution on street repairs", "Adopted", "Pass"), noted(whole, 72, "A resolution on park benches", "Approved on Consent", "Pass", consent=1), noted(whole, 73, "", matter=False),
                 noted(SPOKE + "Yes: 1 - Quellish\nNo: 4 - Oudkerk, Tellimaa, Hart, Moss", 74, "A resolution on bus stops"), noted(SPOKE + "The motion carried by a unanimous voice vote." + LEFT, 75, "A resolution on the library")]
        said, log = io.StringIO(), io.StringIO()
        handler = logging.StreamHandler(log)
        logging.getLogger().addHandler(handler)
        self.addCleanup(logging.getLogger().removeHandler, handler)
        everything = []
        with contextlib.redirect_stdout(said), contextlib.redirect_stderr(said):
            real = legistar.read
            def kept(*args, **more):
                read = real(*args, **more)
                everything.append(repr(read))
                return read
            with mock.patch.object(legistar, "read", kept):
                self.note(*kinds, votes={71: votes(no=(2,)), 72: votes(no=(3,))})
                everything.append(repr(self.day))
                for record in council.RECORDS:
                    folder = self.places / "ct/ledyard-town" / record
                    everything.append(repr(councils.reread(folder, TODAY, {}, set())))
                    text = (folder / "entries.csv").read_text()
                    (folder / "entries.csv").write_text(text.replace("4 to 1", "3 to 2").replace("voted", "talked"))           # So that it has something to complain about.
                    everything.append(repr(councils.reread(folder, TODAY, {}, set())))
                    (folder / "entries.csv").write_text(text)
                    everything.append(repr(vars(check.check(folder))))
                everything += councils.says([self.day])
            for place in ("_votes", "_plain", "_rolls"):
                with mock.patch.object(notes, place, side_effect=lambda *a: (_ for _ in ()).throw(ValueError(repr(a)))):
                    everything.append(repr(self.run_it(whole=True)))
            with mock.patch.object(legistar, "_item", side_effect=lambda client, meeting, r: (_ for _ in ()).throw(ValueError(repr(r)))):         # Something else breaks, with the whole line in its message.
                day = self.run_it(whole=True)
                self.assertIn("our program failed", day.stopped)
                everything.append(repr(day))
                try:
                    councils.update("ct/ledyard-town", TODAY, whole=True)
                except ValueError as error:
                    everything.append("".join(traceback.format_exception(type(error), error, error.__traceback__)))
        everything += [said.getvalue(), log.getvalue()] + [p.read_text() for p in self.places.rglob("*") if p.is_file()]
        self.assertGreater(len("".join(everything)), 5000)
        for word in OTHERS:
            for text in everything:
                self.assertNotIn(word.lower(), text.lower())

    def test_votes_on_the_way_and_the_vote_on_the_item(self):
        """Seattle writes the votes on amendments in the note, and the last one is on the list. Each is counted once."""
        change = "Motion was made by Hart and seconded to amend the bill by removing section 2.\nThe motion {} by the following vote:\nIn Favor: {}\nOpposed: {}\n"
        self.note(noted(change.format("failed", "1 - Hart", "4 - Lopez, Moss, Park, Stone") + change.format("carried", "4 - Lopez, Moss, Park, Stone", "1 - Hart"), action="passed as amended", flag="Pass"), votes={70: votes(no=(2,))})
        self.assertIn("The council voted 3 times. 3 votes were split. 2 of these votes are from the clerk's notes.", self.meeting())
        rows = {r["id"]: r for r in self.rows()}
        self.assertTrue(rows["item-70-2"]["title"].endswith(" (vote 2 of 3 that day)"))
        self.assertEqual(rows["item-70-2"]["text"], "A motion about it passed, 4 to 1. It passed later in the meeting. This vote is from the clerk's notes. No: Ben Hart.")
        self.assertEqual(rows["item-70"]["text"], "Passed with changes, 4 to 1. No: Ben Hart.")
        self.assertEqual({r["id"] for r in self.rows()}, {"item-70", "item-70-1", "item-70-2"})
        self.assertTrue(all(len([v for v in self.rows(file="votes.csv") if v["entry"] == id]) == 5 for id in ("item-70", "item-70-1", "item-70-2")))

    def test_the_number_of_a_change_to_the_budget(self):
        """Milwaukee votes on seventy changes under one title. Only the note has the number. It is taken when it stands right before the count, and it can't be a word."""
        title, line = "Communication from the Mayor relating to the proposed 2027 budget.", SPOKE + "Oudkerk asked for it.\nA roll call vote was taken on Amendment {}. (Prevailed 4-1)\n" + LEFT
        self.note(noted(line.format("8A"), 70, title, "AMENDED", "Pass"), noted(line.format("23"), 71, title, "AMENDED", "Pass", of=70), noted(line.format("Oudkerk"), 72, title, "AMENDED", "Pass", of=70),
                  noted("A roll call vote was taken to reconsider Amendment 37B. (Failed 2-3)\nNoes - Hart, Lopez, and Moss", 73, title, "NOT ACTED ON", of=70), item(74, title, "PASSED", of=70), votes={n: votes(no=(2,)) for n in (70, 71, 72, 74)})
        self.assertEqual({r["id"]: r["title"].partition(" (vote")[0] for r in self.rows()}, {"item-70": "Change 8A to the proposed 2027 budget", "item-71": "Change 23 to the proposed 2027 budget", "item-72": "Communication from the mayor relating to the proposed 2027 budget",
                                                                                            "item-73": "Change 37B to the proposed 2027 budget", "item-74": "Communication from the mayor relating to the proposed 2027 budget"})
        self.assertNotIn("later", next(r["text"] for r in self.rows() if r["id"] == "item-73"), "The budget passed later that day. This change to it didn't.")
        self.assertNotRegex(json.dumps(self.rows()), "(?i)oudkerk")

    def test_the_vote_on_the_list_is_not_counted_twice(self):
        self.note(noted(ROLL.format("PASSED"), action="Adopted", flag="Pass"), votes={70: votes(no=(2,))})
        self.assertTrue(self.meeting().endswith("The council voted 1 time. One vote was split."))
        self.assertEqual([r["text"] for r in self.rows()], ["Passed, 4 to 1. No: Ben Hart."])

    def test_a_no_to_an_item_of_a_list(self):
        """Fresno passes thirty things in one vote. A member who is against one of them has that written in the note, and the city's list says nothing of it."""
        more = [item(n, f"A resolution on street repairs, part {n}", "Approved on Consent Calendar", consent=1) for n in range(71, 100)]
        rest, self.on_a_list = {n: votes() for n in range(71, 100)}, range(70, 100)
        for note, says in (("As noted, this item was approved 4-1 by the following vote:\nAye: 4 - Lopez, Moss, Park, Stone\nNo: 1- Hart\n", "Passed, 4 to 1. This vote is from the clerk's notes. The city's list of votes says 5 to 0. No: Ben Hart."),
                           ("As noted, this item FAILED 3-2 by the following vote:\nAye: 2 - Lopez, Moss\nNo: 3 - Hart, Park, Stone\n", "Failed, 2 to 3. This vote is from the clerk's notes. The city's list of votes says it passed, 5 to 0. No: Ben Hart, Dee Park, Eli Stone.")):
            self.note(noted(note, action="Approved on Consent Calendar", flag="Pass", consent=1), *more, votes={70: votes(), **rest}, whole=True)
            self.assertEqual([r["text"] for r in self.rows() if r["id"] == "item-70"], [says])
            for record in ("laws", "meetings"):         # The check asks for a few of the votes, and has to see the same.
                self.assertEqual(councils.reread(self.places / "ct/ledyard-town" / record, TODAY, {}, set()).wrong, [])
        # One that was pulled off the list has votes of its own there, and keeps its mark.
        self.on_a_list = range(71, 100)
        self.note(noted("The motion to wait FAILED by the following vote:\nAye: 2 - Lopez, Moss\nNo: 3 - Hart, Park, Stone\n", action="Approved on Consent Calendar", flag="Pass", consent=1), *more, votes={70: votes(no=(1, 3)), **rest}, whole=True)
        self.assertEqual({r["id"]: r["text"][:18] for r in self.rows() if r["id"].startswith("item-70")}, {"item-70": "Passed, 3 to 2. No", "item-70-1": "A motion about it "})

    def test_when_the_two_count_one_vote_differently_both_are_said(self):
        self.note(noted("Moved by Councilor Lopez\nVOTE: 1 - 4 Motion Failed", action="Motion Failed", flag="Fail"), votes={70: votes(no=(2, 3, 4), absent=(5,))})
        self.assertEqual([r["text"] for r in self.rows()], ["Failed, 1 to 3. The clerk's notes say 1 to 4. No: Ben Hart, Cy Moss, Dee Park. Absent: Eli Stone."])

    def test_a_yes_that_meant_no(self):
        """St. Paul moves to turn an item down, and files the same vote as a no to the item."""
        self.note(noted("Councilmember Moss moved to deny it. For purposes of the record, 'yes' votes to that motion count as 'no' votes on the item. Motion approved 5-0.", action="Failed", flag="Fail"), votes={70: votes(no=(1, 2, 3, 4, 5))})
        self.assertIn("The council voted 1 time.", self.meeting())

    def test_a_vote_that_cannot_be_read_is_named(self):
        self.note(noted("This item was approved 5-0 by the following vote:\nAye: 3 - Lopez, Moss, Park\nNo: 2 - Hart, Stone"), item(71, "An ordinance on scooters in parks"), votes={71: votes(no=(1,))})
        self.assertIn("One vote is left out here, because the city's own record of it doesn't add up.", self.meeting())
        about = lambda: json.loads((self.places / "ct/ledyard-town/laws/source.json").read_text())["leaves_out"]
        self.assertTrue(about().endswith(" Votes that we can't read, because the city's own record of them doesn't add up: one on December 1, 2026."), about())
        self.items[7][0] = noted("This item was approved 5-0 by the following vote:\nAye: 5 - Lopez, Moss, Park, Hart, Stone")
        path = self.places / "ct/ledyard-town/laws/source.json"
        path.write_text(path.read_text().replace("one on December 1, 2026.", "one on December 1, 2026. The vote on the hospital on December 1, 2026. Its clerk wrote that it passed."))
        self.run_it()
        self.assertTrue(about().endswith("contradicts itself. The vote on the hospital on December 1, 2026. Its clerk wrote that it passed."), "What somebody wrote about that day stays, and says it better.")
        path.write_text(path.read_text().replace(" The vote on the hospital on December 1, 2026. Its clerk wrote that it passed.", ""))
        self.run_it(whole=True)
        self.assertNotIn("can't read", about(), "The city has mended it.")

    def test_a_count_without_a_result_says_so(self):
        self.note(noted("For: 4 - Commissioner Lopez, Commissioner Moss, Commissioner Park, and Mayor Stone.\nAgainst: 1 - Commissioner Hart.", title="", matter=False))
        self.assertIn("One vote was split.", self.meeting())
        self.assertEqual([(r["title"], r["text"]) for r in self.rows()], [("A vote that the city's list gives no name", "A vote about it, 4 to 1. This vote is from the clerk's notes, and they don't say what it decided. No: Ben Hart.")])

    def test_a_vote_on_the_line_under_the_item(self):
        """Deltona's vice mayor. The item says that the motion carried by the following vote, and the vote is on the next line, which has no name."""
        self.note(item(70, "Selection of Vice Mayor", "accept", None, words="Motion by Commissioner Lopez, seconded by Commissioner Park, to nominate Commissioner Moss for Vice Mayor. Motion carried by the following vote:"),
                  noted("For: 4 - Commissioner Lopez, Commissioner Moss, Commissioner Park, and Mayor Stone.\nAgainst: 1 - Commissioner Hart.", 71, "", matter=False))
        self.assertTrue(self.meeting().endswith("The council voted 1 time. One vote was split. That vote is from the clerk's notes."), self.meeting())
        row, = self.rows()
        self.assertEqual((row["id"], row["title"]), ("item-70", "Choose the vice mayor"))
        self.assertRegex(row["text"], r"passed, 4 to 1\. This vote is from the clerk's notes\. No: Ben Hart\.$")

    def test_a_count_without_the_names(self):
        self.note(noted("Motion passed 3-2 (those opposed being Councilmembers Hart and Quellish)"))
        self.assertEqual([r["text"] for r in self.rows()], ["A motion about it passed, 3 to 2. This vote is from the clerk's notes. They don't let us say who voted no."])
        self.assertEqual(self.rows(file="votes.csv"), [])
        covers = lambda: json.loads((self.places / "ct/ledyard-town/laws/source.json").read_text())["covers"]
        self.assertIn("with each member's vote where the city's record has it.", covers())
        self.note(noted(ROLL.format("PASSED")), whole=True)
        self.assertIn("with each member's vote. ", covers())

    def test_a_voice_vote_is_a_decision_without_a_count(self):
        self.note(noted("The motion carried by a unanimous voice vote."), item(71, "An ordinance on scooters in parks"), votes={71: votes()})
        self.assertIn("The council voted 1 time. No vote was split. 1 more thing was decided without a count of its own.", self.meeting())

    def test_the_online_check_reads_the_notes_too(self):
        self.note(noted(ROLL.format("PASSED") + ROLL.format("FAILED")))
        for record in ("meetings", "laws"):
            folder = self.places / "ct/ledyard-town" / record
            self.assertEqual(councils.reread(folder, TODAY, {}, set()).wrong, [], record)
            text = (folder / "entries.csv").read_text()
            (folder / "entries.csv").write_text(text.replace("2 votes were split", "One vote was split").replace("A motion about it passed, 4 to 1", "A motion about it passed, 5 to 0"))
            self.assertTrue(councils.reread(folder, TODAY, {}, set()).wrong, record)

    def test_motions_we_cannot_read_are_counted_over_all_meetings(self):
        """The check reads a few meetings again. Six odd ones of 26 there are not six of 26 in the city."""
        odd = "Moved by one and all, and the Motion by Lopez was made"
        self.events = [event(n, f"2026-12-{n:02}") for n in range(1, 10)]
        self.items = {n: [item(n * 10 + i, f"An ordinance on parking zone {n}{i}", words=odd if n == 9 and i < 4 else None) for i in range(5)] for n in range(1, 10)}
        self.votes = {n * 10 + i: votes(no=(2,) if n == 9 and i == 4 else ()) for n in range(1, 10) for i in range(5)}
        self.assertTrue(legistar.motion.strange(odd))
        self.assertEqual(self.run_it().stopped, "")
        with mock.patch.object(councils, "MEETINGS", 1):
            self.assertEqual(councils.reread(self.places / "ct/ledyard-town/meetings", TODAY, {}, set()).wrong, [])

    def test_an_older_meeting_is_counted_again_when_the_headline_rests_on_it(self):
        self.events = [event(n, f"2026-12-{n:02}") for n in range(1, 12)]
        self.items = {n: [item(n * 10, f"An ordinance on parking zone {n}")] for n in range(1, 12)}
        self.votes = {n * 10: votes(no=(2,) if n in (2, 4) else ()) for n in range(1, 12)}
        self.run_it()
        folder = self.places / "ct/ledyard-town/meetings"
        again = lambda was: (self.asked.clear(), councils.reread(folder, TODAY, was, set()))[1]
        self.assertEqual((again({}).wrong, again({}).unread), ([], 3), "The last split vote was on the 4th. All since then, and not the three before.")
        entries = folder / "entries.csv"
        good = entries.read_text()
        for day, seen in (("05", True), ("02", False)):
            line = next(l for l in good.split("\n") if f"2026-12-{day}" in l)
            entries.write_text(good.replace(line, line.replace("voted 1 time", "voted 7 times")))
            self.assertEqual(bool(again({}).wrong), seen, day)
            row = {r["id"]: r for r in self.rows("meetings")}[f"meeting-{int(day)}"]
            self.assertTrue(again({row["id"]: {**row, "text": "What the site says today."}}).wrong, "A line that corrects one on the site is always counted again.")


if __name__ == "__main__":
    unittest.main()
