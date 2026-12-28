import unittest
from unittest.mock import Mock

from engine import compare, evidence
from engine.tests.sample import Case


class Rosters(Case):
    def roster(self, text, rows, *, swap=False):
        path = self.home / f"list-{len(list(self.home.glob('list-*')))}.html"
        path.write_text("<html>" + text + "</html>")
        data = [dict(id=str(i), title=title, text=name, record="officials", where="", doc="list",
                     date=days[0] if days else "", until=days[1] if days else "") for i, (title, name, *days) in enumerate(rows)]
        if swap:
            data[0]["text"], data[-1]["text"] = data[-1]["text"], data[0]["text"]
        return compare.dates(Mock(entries=data, meta={}), {"list": path})

    def test_name_first_last_rows_columns_and_shared_headings(self):
        rows = [("Commissioner, District 1", "Pat Jones"), ("Commissioner, District 2", "Sam Smith")]
        for page, people in [
            ("Pat Jones Mayor Sam Smith Deputy Mayor", [("Mayor", "Pat Jones"), ("Deputy Mayor", "Sam Smith")]),
            ("District 1, Seat A Pat Jones District 1, Seat B Sam Smith", [("District 1, Seat A", "Pat Jones"), ("District 1, Seat B", "Sam Smith")]),
            ("Pat Jones Commissioner District 1 Sam Smith Commissioner District 2", rows),
            ("Commissioner District 1 Terms: 1 Ends: 2028 555-1000 Pat Jones Commissioner District 2 Ends: 2028 Sam Smith", rows),
            ("<tr><td>District 1</td><td>Pat Jones</td></tr><tr><td>District 2</td><td>Sam Smith</td></tr>", rows),
            ("<h1>Commissioners</h1><table><tr><th>District 1</th><th>District 2</th></tr><tr><td>Pat Jones</td><td>Sam Smith</td></tr></table><p>Contact us</p>", rows),
            ("<h3>District 1</h3><p>Pat Jones</p><p>Alex Lee</p><h3>District 2</h3><p>Sam Smith</p>",
             [rows[0], ("Commissioner, District 1", "Alex Lee"), rows[1]]),
            ("Council Member at Large Pat Jones Council Member at Large Alex Lee Council Member District 2 Sam Smith",
             [("Council member, At-large", "Pat Jones"), ("Council member, at large", "Alex Lee"), ("Council member, District 2", "Sam Smith")]),
            ("Commissioner District 1 Pat Jones Council member District 1 Sam Smith", [rows[0], ("Council member, District 1", "Sam Smith")]),
        ]:
            with self.subTest(page=page):
                right = self.roster(page, people)
                self.assertEqual((right.apart, right.unchecked), ([], []))
                self.assertEqual(len(self.roster(page, people, swap=True).apart), 2)

    def test_unclear_pairings_are_left_for_a_person(self):
        for text in ("Pat Jones and Sam Smith. District 1 and District 2.", "District 1 and District 2. Pat Jones and Sam Smith."):
            for swap in (True, False):
                days = self.roster(text, [("District 1", "Pat Jones"), ("District 2", "Sam Smith")], swap=swap)
                self.assertEqual((days.apart, sorted(days.unchecked)), ([], ["0", "1"]))

    def test_a_second_seat_in_a_district_that_the_page_does_not_distinguish(self):
        people = [("District 1, Seat A", "Pat Jones"), ("District 1, Seat B", "Sam Smith")]
        for swap in (True, False):
            days = self.roster("District 1 Pat Jones and Sam Smith", people, swap=swap)
            self.assertEqual((days.apart, sorted(days.unchecked)), ([], ["0", "1"]))

    def test_one_term_boundary_does_not_contradict_an_unprinted_start(self):
        row = ("Position 1", "Pat Jones", "2024-01-01", "2027-12-31")
        for published in ("Term ends: 12/31/2027", "Ends: 2027"):
            right = self.roster("Pat Jones Position 1 " + published, [row])
            self.assertEqual((right.apart, right.unchecked), ([], ["0"]))
            self.assertTrue(self.roster("Pat Jones Position 1 " + published, [(*row[:3], "2028-12-31")]).apart)

    def test_a_council_president_may_also_hold_a_numbered_seat(self):
        page = "Council President Pat Jones Position 1 Term: 1/1/2024 - 12/31/2027."
        seat = ("Council member, Position 1", "Pat Jones", "2024-01-01", "2027-12-31")
        right = self.roster(page, [seat, ("Council President", "Pat Jones")])
        self.assertEqual((right.same, right.apart, right.unchecked), (2, [], []))
        self.assertTrue(self.roster(page, [("Council President, Position 1", *seat[1:])]).apart)

    def test_shared_seat_with_different_terms(self):
        page = "At-large Pat Jones 1/1/2024 - 12/31/2027 At-large Sam Smith 1/1/2026 - 12/31/2029"
        rows = [("At large", "Pat Jones", "2024-01-01", "2027-12-31"), ("At large", "Sam Smith", "2026-01-01", "2029-12-31")]
        self.assertEqual(self.roster(page, rows).same, 4)
        self.assertEqual(len(self.roster(page, rows, swap=True).apart), 2)

    def test_a_council_seat_and_an_office_have_their_own_terms(self):
        page = "Mayor Pat Jones Position 1 Term: 1/1/2024 - 12/31/2027. Elected Mayor for 2026-2027. Deputy Mayor Sam Smith Position 2 Term: 1/1/2026 - 12/31/2029."
        seat = ("Council member, Position 1", "Pat Jones", "2024-01-01", "2027-12-31")
        deputy = ("Council member, Position 2", "Sam Smith", "2026-01-01", "2029-12-31")
        mayor = ("Mayor", "Pat Jones", "2026-01-06", "2027-12-31")
        right = self.roster(page, [seat, deputy, mayor])
        self.assertEqual((right.same, right.apart, right.unchecked), (4, [], ["2"]))
        for title in ("Mayor", "Mayor, Position 1"):
            self.assertTrue(self.roster(page, [(title, *seat[1:]), deputy]).apart)
        for role, name in [("Mayor", "Pat Jones"), ("Deputy Mayor", "Sam Smith")]:
            right = self.roster(page, [(role, name), seat, deputy])
            self.assertEqual((right.apart, right.unchecked), ([], []))
        explicit = page.replace("2026-2027", "1/1/2024 - 12/31/2027")
        self.assertEqual(self.roster(explicit, [seat, deputy, ("Mayor", *seat[1:])]).same, 6)

    def test_one_officer_in_a_notice_with_other_business(self):
        intro = "4th Ward. Recommended by Alex Lee, Chief Deputy, Sheriff's Office.<br>"
        row = [("Surveyor", "Pat Jones")]
        for text in ("Recommended by Pat Jones, Davis County Surveyor, Surveyor's Office",
                     "County Surveyor: Pat Jones, Surveyor's Office", "Pat Jones, Surveyor"):
            with self.subTest(text=text):
                right = self.roster(intro + text, row)
                self.assertEqual((right.apart, right.unchecked), ([], []))
        for text in ("Pat Jones attended the meeting.", "Pat Jones, staff of the Surveyor's Office"):
            unsure = self.roster(intro + text, row)
            self.assertEqual((unsure.apart, unsure.unchecked), ([], ["0"]))
        for text in ("Pat Jones, Davis County Clerk", "Deputy Surveyor Pat Jones", "Former Surveyor Pat Jones", "Pat Jones, former Davis County Surveyor"):
            self.assertTrue(self.roster(intro + text, row).apart, text)

    def test_an_officer_in_a_table_or_under_a_heading_is_still_matched(self):
        row = [("Surveyor", "Pat Jones")]
        for page in ("<table><tr><td>Surveyor</td><td>Pat Jones</td></tr><tr><td>Sheriff</td><td>Alex Lee</td></tr></table>",
                     "<h2>Surveyor</h2><p>801-555-0100</p><p>Pat Jones</p>", "<p>Pat Jones</p><p>801-555-0100</p><p>County Surveyor</p>"):
            right = self.roster(page, row)
            self.assertEqual((right.apart, right.unchecked), ([], []), page)

    def test_somebody_who_only_attends_is_not_confirmed(self):
        said = self.roster("Surveyor: Alex Lee<br>Pat Jones attended the meeting.", [("Surveyor", "Pat Jones")])
        self.assertEqual((said.apart, said.unchecked), ([], ["0"]))

    def test_a_deputy_a_retired_officer_or_a_candidate_is_not_the_officer(self):
        for text in ("Pat Jones, Chief Deputy Surveyor", "Pat Jones, Assistant County Surveyor", "Pat Jones, retired County Surveyor", "Retired Davis County Surveyor Pat Jones",
                     "Pat Jones, candidate for Surveyor", "Pat Jones, candidate for Davis County Surveyor"):
            self.assertTrue(self.roster(text + "<br>Alex Lee, County Surveyor", [("Surveyor", "Pat Jones")]).apart, text)

    def test_unmatched_people_come_first_with_their_own_link(self):
        people = [dict(id=str(n), text=name, record="officials", doc="people", title="Council member", date="", until="", where="")
                  for n, name in enumerate(["Pat Jones", "Sam Smith"])]
        result = Mock(source=Mock(entries=people, proof={}), wants=[], answers=[], figures=0, values={})
        _, spots = evidence.summary(result, {"opened_docs": {"people": "html"}, "unmatched": ["1"]})
        self.assertIn("Not matched by the program", spots[0][0])
        self.assertIn("Sam Smith", spots[0][0])
        self.assertEqual(spots[0][3], "#:~:text=Sam%20Smith")


if __name__ == "__main__":
    unittest.main()
