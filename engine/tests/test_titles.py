"""A council's title, read down to what is decided. The forms are real ones. The people and firms in them are invented."""
import time
import timeit
import unittest

from engine import council, easy, plain


def item(title, kind="Resolution"):
    return council.Item(1, 1, "2026-12-01", title, kind, "Adopted", "Pass", False, "26-1", "", "", True)


class Titles(unittest.TestCase):
    def said(self, title, here="Springfield"):
        text, hidden = council.said(item(title), frozenset(), here)
        self.assertFalse(hidden, title)
        return text

    def each(self, *pairs, here="Springfield"):
        for title, ours in pairs:
            self.assertEqual(self.said(title, here), ours, title)

    def test_a_title_inside_a_title(self):
        veto = "Approve override of the Mayor’s veto of “RESOLUTION - {}” Resolution 2026-277 adopted by the City Council on November 12, 2026. (Requires 5 Affirmative Votes)"
        self.each((veto.format("Approving an Amendment to the Project Labor Agreement for Citywide Public Work of Improvement Projects,"), "Override the mayor's veto of a change to the Project Labor Agreement for citywide public work of improvement projects"),
                  (veto.format("Establishing a Food Policy"), "Override the mayor's veto of a decision to establish a food policy"),
                  ("Overriding the Mayor's veto of the 2027 Budget", "Override the mayor's veto of the 2027 budget"),
                  ("Bill for an ordinance approving a change to the parking rules downtown", "Approve a change to the parking rules downtown"),
                  ("Second Reading of an Ordinance amending the rules on parking downtown", "Amend the rules on parking downtown"),
                  ("***BILL B-24 (Introduced July 30, 2026) (For Adoption) Adding Article 38 of Chapter 9 of the Municipal Code relating to Tobacco Retailer’s License (Subject to Mayor’s Veto)", "Change the rules on tobacco retailer's license"),
                  ("Recommendation from the Policy and Governance Committee that the Board of County Commissioners approve Amendment No. 4 to the agreement for building repairs", "Approve Amendment No. 4 to the agreement for building repairs"),
                  ("One-Reading ordinance awarding a Design-Build contract to Oudkerk Desalination Partners, LLC", "Award a design-build contract to Oudkerk Desalination Partners, LLC"))

    def test_the_verb_comes_first(self):
        self.each(("An ordinance relating to taxation; imposing a local sales and use tax to fund investments in children; adding a new Section 5.60.031 to the Springfield Municipal Code.", "Impose a local sales and use tax to fund investments in children"),
                  ("An ordinance relating to commercial tenancies; establishing requirements to provide transparency about the lease agreement; adding a new Section 6.104.", "Establish requirements to provide transparency about the lease agreement (commercial tenancies)"),
                  ("An ordinance relating to the Firefighters’ Pension Fund; repealing Section 1 of Ordinance 117216; adopting updated Fund Policies for the Firefighters’ Pension Fund", "Adopt updated fund policies for the Firefighters' Pension Fund"),
                  ("An ordinance relating to prohibiting price discrimination; requiring covered stores to tell their customers", "Prohibit price discrimination; require covered stores to tell their customers"),
                  ("Resolution Electing 2026-2028 Mayor Pro Tem and Establishing Order of Succession for Acting Mayor", "Elect 2026-2028 Mayor Pro Tem and establish order of succession for acting mayor"),
                  ("NOW, THEREFORE BE IT RESOLVED, that the Council of the City of Springfield affirms its commitment to clean air and urges the county to act", "Affirm the council's commitment to clean air and urge the county to act"),
                  ("Resolution authorizing the issuance of a warrant payable in favor of Vibrant Springfield for one year membership dues in an amount not to exceed FIFTY THOUSAND DOLLARS and ZERO CENTS ($50,000.00).", "Pay Vibrant Springfield for one year membership dues for up to $50,000"),
                  ("Appointment(s) of two members and one alternate member to the Planning and Zoning Board.", "Appoint two members and one alternate member to the Planning and Zoning Board"),
                  ("A bill for an ordinance amending Ordinance No. 400, Series of 2008, as amended by Ordinance No. 1659, Series of 2024, and Ordinance No. 1208, Series of 2025, thereby amending the boundaries of the Downtown Development Authority.", "Amend the boundaries of the Downtown Development Authority"))

    def test_what_the_council_asks_for_comes_before_what_it_affirms(self):
        """Only when both don't fit. A short form is written out when the same title holds one name with these initials, and never guessed."""
        printed = ("NOW, THEREFORE BE IT RESOLVED, that the Council of the City of Springfield affirms its commitment to the health and well-being of residents and urges {} to pause final approval of Installation Permit #0051-I011 unless and until the permit is revised "
                   "to enforce the lowest rate.\nBE IT FURTHER RESOLVED, that a copy shall be sent to the {}")
        self.assertEqual(self.said(printed.format("SCHD", "Springfield County Health Department and its Director")), "Urge the Springfield County Health Department to pause final approval of Installation Permit #0051-I011 unless and until the permit is revised")
        self.assertEqual(plain._whole("SCHD", "Springfield County Health Department, and Shelby County Highway Division"), "SCHD")
        self.assertEqual(plain._whole("SCHD", "the School Board"), "SCHD")

    def test_what_happens_to_a_plot(self):
        self.each(("3211 Oudkerk Drive Acquisition and Transfer Authorization", "Acquire and transfer 3211 Oudkerk Drive"), ("12 Main Street Sale", "Sell 12 Main Street"),
                  ("3211 Oudkerk Drive Acquisition and Drainage Study", "3211 Oudkerk Drive Acquisition and Drainage Study"), ("Oudkerk Transfer Authorization", "Oudkerk Transfer Authorization"))

    def test_a_noun_is_no_verb(self):
        """"Funding agreement" isn't "Fund agreement", and "increases to the rates" isn't something the council does twice."""
        self.each(("Funding agreement with the county for the reconstruction of Main Street", "Funding agreement with the county for the reconstruction of Main Street"),
                  ("Actions related to initiating the process for proposed updates and increases to the schedule of rates for water", "Start the process for proposed updates and increases to the schedule of rates for water"),
                  ("Amending Resolution 296 of 2025, providing for a reimbursement agreement with the water company", "Amend Resolution 296 of 2025, providing for a reimbursement agreement with the water company"),
                  ("City Council Changes to the 2027 Proposed Budget", "City council changes to the 2027 Proposed Budget"))

    def test_who_the_other_side_of_an_agreement_is(self):
        """Only this place itself is left out of "between". In another place's record the same words name the other side."""
        between = "Approving a proposed Grant Agreement between the City of Springfield and the Oudkerk Host Committee for street fairs"
        self.each((between, "Approve a grant agreement with the Oudkerk Host Committee for street fairs"), here="Springfield")
        self.assertIn("between the City of Springfield and the Oudkerk Host Committee", self.said(between, "Shelbyville"))
        county = "Approving a supplemental agreement between the City of Edmond and the Board of County Commissioners of Oklahoma County for road work"
        self.assertIn("between the City of Edmond and the Board of County Commissioners", self.said(county, "Oklahoma County"))
        self.assertIn("with Oudkerk Paving", self.said("Approving an agreement between the Board of County Commissioners and Oudkerk Paving, LLC for road work", "Oklahoma County"))
        self.assertIn("with the City of Nolensville", self.said("Approving an agreement between The Metropolitan Government of Nashville and Davidson County, by and through the Metropolitan Police Department, and the City of Nolensville", "Nashville"))

    def test_a_cut_never_leaves_half_a_statement(self):
        long = "Application for Abatement or Refund of Taxes #4673 for property located at 6707 54th Avenue South requesting a reduction in value for 2026 from $691,200.00 to $629,300.00; staff is recommending to retain the value"
        self.assertNotRegex(self.said(long), r"from \$691,200$")
        for whom in ("ACHD", "the county", "the Governor"):
            for start in ("NOW, THEREFORE BE IT RESOLVED, that", "A resolution that"):
                said = self.said(f"{start} the Council of the City of Springfield affirms its commitment to the health and well-being of residents and urges {whom} to pause final approval of Installation Permit 51 unless and until the permit is revised to enforce the lowest rate")
                self.assertRegex(said, r"(?:residents|commitment|Permit 51 unless and until the permit is revised(?: to enforce the lowest rate)?)$", whom)
        self.assertEqual(plain.title('An ordinance relating to the Traffic Code; revising the definition of "junk motor vehicle"; and amending Section 11.14.268 of the Municipal Code.'), 'Revise the definition of "junk motor vehicle"')


class Capitals(unittest.TestCase):
    def test_capitals_in_the_middle_go(self):
        for title, ours in (("Establish a Policy Restricting the use of City-Owned or City-Controlled Property for Federal Civil Immigration Enforcement Activities", "Establish a policy restricting the use of city-owned or city-controlled property for federal civil immigration enforcement activities"),
                            ("Approve a Petition to Form and Incorporate an Improvement District of the City of Foley and authorize the Incorporation", "Approve a petition to form and incorporate an Improvement District of the City of Foley and authorize the incorporation"),
                            ("Urge the City Manager to review the Budget", "Urge the city manager to review the budget"), ("Lewis Amendment #4 to the Mayor's Proposed 2027 Budget", "Lewis Amendment #4 to the mayor's proposed 2027 budget")):
            self.assertEqual(easy.easy(title), ours)

    def test_names_and_short_forms_keep_theirs(self):
        for title in ("Approve a contract with Superior Marine Service Corporation for boats", "Accept the CCTV Improvement Project grant from the U.S. Department of Justice", "Close Laurel Avenue between Moore Street and Howell Street", "Buy land in the Tower District for a park",
                      "Approve a lease for the Village on Park", "Amend Chapter 55 of the Code, Title Nine, on fences", "Establish the Cities for Action (CFA) office", "Approve agreements with Fishbeck, Thompson, Carr & Huber, Inc. for roads", "Adopt the 2024 International Code series for building",
                      "Extend the term of the Memorandum of Understanding (MOU) with the union", "Fix the roof of the City of Kansas City's garage", "Approve work in Superior, Independence and Concord", "Support the State of New Jersey in court", "Repair the roof at Caterpillar Hall"):
            self.assertEqual(easy.easy(title), title)

    def test_a_title_that_would_be_half_and_half_stays(self):
        title = "Presentation of Quellish Memorandum on Zorvan Sewer Tellimaa Outfall Vandersloo Dredging"
        self.assertEqual(easy.easy(title), title)


class Private_names(unittest.TestCase):
    """The filter finds a person by the capitals of a name. So it runs before any capital goes, and on what the rules have made of the title."""

    def test_no_rule_hides_a_name_from_the_filter(self):
        for title in ("Approve override of the Mayor's veto of \"RESOLUTION - Approving the claim of Zorvan Quellish\", Resolution 2026-277", "Resolution authorizing the issuance of a warrant payable in favor of Zorvan Quellish for the settlement of a claim",
                      "Approval of a settlement agreement between the City of Springfield and Renske Oudkerk", "A Resolution Approving the Appointment of Arvo Tellimaa and Authorizing the Mayor to Sign", "An ordinance relating to a lawsuit; authorizing the settlement with Zorvan Quellish; adding a Section",
                      "Appeal of Zorvan Quellish, and Establishing a Hearing Date for the Variance"):
            text, hidden = council.said(item(title), frozenset(), "Springfield")
            self.assertTrue(hidden, text)
            for name in ("quellish", "oudkerk", "tellimaa", "zorvan", "renske", "arvo"):
                self.assertNotIn(name, text.lower())

    def test_the_filter_sees_the_capitals(self):
        """A last name that is an ordinary word, too. With small letters first, nobody would find it any more."""
        for title in ("Settle the claim of Mary Hill against the City", "Employ Robert Baker at the Front Desk", "APPOINTMENT OF MARY PARKS FOR A TERM ENDING 2028", "CLAIM OF MARY PARKS AGAINST THE CITY"):
            text, hidden = council.said(item(title), frozenset(), "Springfield")
            self.assertTrue(hidden, text)
        self.assertEqual(easy.easy("Honor Mary Hill and Robert Baker for the Parade"), "Honor Mary Hill and Robert Baker for the parade")


class Long(unittest.TestCase):
    def test_no_title_can_hold_the_program_up(self):
        for bad in ("a " * 750, "Approving the " * 110, "and Approving " * 110, "Agreement between the City of Springfield and " * 33, "relating to x; " * 100, "Of The And For " * 100, "A-B-C-D'E " * 150, "Council affirms " * 95, "(" * 1500, "City, " * 250, "agreement or agreements or " * 55,
                    "Override of the Mayor's veto of " * 47, "Approve the recommendation of the Board, " * 36,
                    "Resolution to urge the " + "ABCDEFGH" * 14 + " to act and " + "more words " * 20, "Urge the " + "A" * 45 + " (x, and more small words " * 8, "Requesting the " + "AB" * 25 + "5) for, " + "small words " * 20, "the " * 375, "possible the an " * 90, "The An " * 120, "Direct the " + "A.B&C-D'E" * 13 + " of the" * 30):
            self.assertLess(timeit.timeit(lambda: easy.easy(plain.title(bad, "Springfield")), timer=time.process_time, number=1), 1, bad[:30])


if __name__ == "__main__":
    unittest.main()
