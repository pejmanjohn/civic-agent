"""What a vote was on. The words are the ones that clerks wrote, with other people's names in them. In December 2026 ours said that parking rules had "Passed, 6 to 1" when the motion was to table them."""
import time
import unittest

from engine import council, motion

PARKING = "Public Hearing - Ordinance No. 20-2026, amending Chapter 66 of the Code of Ordinances to update regulations relating to parking, at first reading."
BOARD = "Consideration of appointment(s) of two members and one alternate member to the Planning and Zoning Board."
CODE = "Amending Chapter 18, Building and Rehabilitation Code, to adopt the 2024 International Code series for building construction"
BY = "by Commissioner Hart, seconded by Vice Mayor Lee,"
CARRIED = "The motion carried by the following vote:"


def says(name, words, title, flag="pass", on="2026-12-14", file="", number=""):
    item = council.Item(1, 1, on, title, "", name, flag, False, file, "", "", True, words, 1, number)
    return council.outcome(item)[1]


class Motion(unittest.TestCase):
    def test_a_motion_about_something_else_is_never_the_result_of_the_item(self):
        for name, words, title, flag, ours in (
                ("accept", f"Motion {BY} to table Ordinance No. 20-2026. {CARRIED}", PARKING, "pass", "Put off"),
                ("accept", f"Motion {BY} to defer this public hearing to 6:30 PM on January 11, 2027 in the Chambers. {CARRIED}", PARKING, "pass", "Put off to January 11"),
                ("continued", f"A motion was made {BY} that this agenda item be postponed until Dec 7, 2027. {CARRIED}", PARKING, "pass", "Put off to December 7, 2027"),
                ("accept", f"Motion {BY} to move up on the agenda Items 8-D and 8-E. {CARRIED}", PARKING, "pass", 'A motion "to move up on the agenda Items 8-D and 8-E" passed'),
                ("approve", f"Amended motion {BY} to table Item 7-I to the first Commission meeting in November. {CARRIED}", "Request for approval of the contract with the firefighters", "fail", "A try to put it off failed"),
                ("Move to Hold on Docket", "Move to Hold on Docketto the Council due back on 1/7/2027", CODE, "fail", "A try to put it off failed"),
                ("Move to Advance", "This matter was Move to Advance", CODE, "pass", 'The city wrote "Move to Advance"'),
                ("approve", "Hart moved, Lee seconded, to strike. " + CARRIED, "Approve a ratification agreement", "pass", "Taken off the agenda"),
                ("approve", "Hart moved, Lee seconded, to reject. " + CARRIED, "Recommendation to reject all proposals", "pass", "Turned down"),
                ("approve", "Hart moved, Lee seconded, to proceed as discussed. " + CARRIED, "Action regarding confidential communications", "pass", 'A motion "to proceed as discussed" passed'),
                ("Convene into Closed Session", "This matter was Convene into Closed Session", "Approving the Downtown Sports District Development Plan", "fail", 'A motion the city wrote down as "Convene into Closed Session" failed'),
                ("", f"A motion was made by ALD. HART that this Budget be AMENDED. This motion PREVAILED by the following vote:", "The proposed 2027 budget", "pass", "Changed before the final vote"),
                ("offered", "A motion offered by Council member Hart, duly seconded by Council member Lee, that Council Amendment 26-1658 be offered, failed to carry by the following vote:", "Hart Amendment #1 to the 2027 Budget", "fail",
                 'A motion "that Council Amendment 26-1658 be offered" failed'),
                ("Laid Over to Final Adoption", "Laid over to December 2, 2026 for Final Adoption", "Setting garbage rates", "pass", "Put off"),
                ("TABLED", f"On motion of Councilmember Hart, seconded by Councilmember Lee, that the above Action Item be TABLED Indefinitely. {CARRIED}", "Actions pertaining to SEDA", "pass", "Put off with no new date")):
            self.assertEqual(says(name, words, title, flag), ours, words)

    def test_a_motion_to_approve_the_item_is_its_result(self):
        self.assertEqual(says("approve", f"A motion was made {BY} to approve 27-0034. {CARRIED}", "A contract with the library", file="27-0034"), "Passed")
        self.assertEqual(says("approve", f"Motion {BY} to approve items 22-24. {CARRIED}", "A contract with the library", number="23."), "Passed")
        self.assertEqual(says("approve", f"Motion {BY} to approve items 22-24. {CARRIED}", "A contract with the library", number="25."), 'A motion "to approve items 22-24" passed')
        for name, words, title, flag, ours in (
                ("Passed", "A motion was made that this Ordinance be Passed.. " + CARRIED, CODE, "pass", "Passed"), ("Passed as Substituted as Amended", "This matter was Passed as Substituted as Amended", CODE, "pass", "Passed with changes"),
                ("ADOPTED", f"On motion of Councilmember Hart, seconded by Councilmember Lee, that the above Action Item be ADOPTED. {CARRIED}", "Actions on sewers", "pass", "Passed"),
                ("placed upon final consideration and do pass", "A motion offered by Council member Hart, duly seconded by Council member Lee, that Council Bill 26-1485 be placed upon final consideration and do pass en bloc, carried by the following vote:", "Council Bill 26-1485, on parks", "pass", "Passed on its final reading"),
                ("PASSED ON SECOND READING", "A motion was made by Hart that this Ordinance be APPROVED on SECOND AND FINAL READING. The motion PASSED by the following vote.", "Rezone the cemetery", "pass", "Passed on its final reading"),
                ("accept", f"Motion {BY} to adopt Ordinance No. 20-2026. {CARRIED}", PARKING, "pass", "Passed a first vote. It needs another one"),
                ("adopt", f"Motion {BY} to approve Resolution No. 2026-99. {CARRIED}", "Resolution No. 2026-99, a block grant", "pass", "Passed"),
                ("Denied", "A motion was made by Councilperson Hart, seconded by Councilperson Lee, that this matter be Passed. The motion FAILED with the following vote.", "Rezone 5 acres", "fail", "Failed"),
                ("Motion Failed", f"A motion was made {BY} that this Appointment be Motion Failed to the Town Council, due back on 11/18/2026. {CARRIED}", "MOTION to appoint a member", "fail", "Failed"),
                ("accepted", "Commissioner Hart moved, seconded by Commissioner Lee, that the Board of Commissioners approves the Schematic Design for the Lynn Road EMS Station Project. " + CARRIED, "Schematic Design for the Lynn Road EMS Station", "pass", "Passed"),
                ("Adopted", "Adopted", "Setting rates", "pass", "Passed"), ("passed", "This Ordinance was passed on the Consent Agenda.", "Setting rates", "pass", "Passed"),
                ("adopted", "The resolution was approved by the Budget and Finance Committee.", "A grant", "pass", "Passed")):
            self.assertEqual(says(name, words, title, flag), ours, words)

    def test_one_of_several_people_is_not_all_of_them(self):
        words = f"Motion {BY} to appoint the following member to the Planning and Zoning Board for a term to expire on March 15, 2028: Norma Example. {CARRIED}"
        self.assertEqual(says("accept", words, BOARD), "One appointment passed")
        self.assertEqual(says("accept", words, BOARD, "fail"), "One appointment failed")

    def test_a_motion_nobody_wrote_down_claims_nothing(self):
        self.assertEqual(says("accept", CARRIED, "A moratorium on data centers"), 'The city wrote "accept"')
        self.assertEqual(says("approve", CARRIED, "A reduction in a fine", "fail"), 'A motion the city wrote down as "approve" failed')

    def test_a_quote_names_nobody_and_is_never_cut(self):
        self.assertEqual(says("approve", f"Motion {BY} to hire Mary Johnson for the front desk. {CARRIED}", "Staff"), "A motion about it passed. The city's page has its words")
        self.assertEqual(says("approve", f"Motion {BY} to approve the routes, excluding the changes to Route 4 and referring those changes back to the committee for {'more ' * 30}study. {CARRIED}", "Bus routes"), "A motion about it passed. The city's page has its words")

    def test_the_last_motion_is_the_one_that_was_counted(self):
        """Corpus Christi writes a whole evening into one entry: it failed, it was reconsidered, and it passed."""
        whole = ("Council Member Hart moved to approve the ordinance as presented, seconded by Council Member Lee. This Ordinance failed with the following vote. Council Member Lee moved to reconsider this Item, seconded by Council Member Hart and passed unanimously. "
                 'Council Member Lee made the following motion: "I move that the property tax rate be increased by the adoption of a tax rate of $0.60," seconded by Council Member Hart. This Ordinance was passed on second reading and approved with the following vote:')
        self.assertEqual(says("passed on second reading", whole, "Ordinance setting a property tax rate"), "A motion about it passed. The city's page has its words")
        self.assertEqual([c[:12] for c in motion.clauses(whole)], ["to approve t", "to reconside", "that the pro"])
        self.assertEqual(says("substituted", "Council Member Hart moved that the bill be passed on second reading, which motion was properly seconded. Council Member Hart offered a substitute bill and moved that it be adopted, which motion was seconded and approved by a voice vote.", "A zoning bill"),
                         "Changed before the final vote")

    def test_an_amendment_can_be_the_item_itself(self):
        self.assertEqual(says("approve", f"Motion {BY} to approve Amendment No. 2. {CARRIED}", "Amendment No. 2 to the contract with the library"), "Passed")
        self.assertEqual(says("Adopt the Following Amendment(s)", "A motion was made by Hart, seconded by Lee, to Adopt the Mayer amendment. The motion passed by voice vote/other.", "The 2027 budget"), "Changed before the final vote")

    def test_words_that_take_no_time(self):
        import timeit
        for text in ("motion by " * 4000, "moved, " + "a seconded, " * 4000, "that this " * 5000 + "be", "to approve " + "the " * 9000, "Motion by " + "x" * 30000):
            self.assertLess(timeit.timeit(lambda: motion.read("approve", text[:30000], "A title", "2026-12-14"), timer=time.process_time, number=1), 2, text[:30])


if __name__ == "__main__":
    unittest.main()
