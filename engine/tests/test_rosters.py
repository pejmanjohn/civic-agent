import unittest
from unittest.mock import Mock

from engine import compare, evidence
from engine.tests.sample import Case, HAS_PDF, pdf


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

    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_a_chart_in_a_report_uses_only_the_cited_page(self):
        path = self.home / "report.pdf"
        path.write_bytes(pdf(["Clerk             Assessor\nPat Jones         Sam Smith", "Assessor          Clerk\nPat Jones         Sam Smith"]))
        rows = [dict(id=str(i), title=title, text=name, record="officials", where="page 2", doc="report", date="", until="")
                for i, (title, name) in enumerate([("Assessor", "Pat Jones"), ("Clerk", "Sam Smith")])]
        roster = Mock(entries=rows, meta={})
        right = compare.dates(roster, {"report": path})
        self.assertEqual((right.apart, right.unchecked), ([], []))
        rows[0]["text"], rows[1]["text"] = rows[1]["text"], rows[0]["text"]
        self.assertEqual(len(compare.dates(roster, {"report": path}).apart), 2)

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

    def test_a_month_is_the_whole_term_end_in_the_record_and_the_database(self):
        import sqlite3
        from engine import build, source
        url = "https://www.cityofboise.org/officers"
        self.publish(b"<html>Mayor: Pat Jones. Term ending March 2027.</html>", url)
        self.meta.update(records=["officials"], measures=None, headline=None)
        self.proof = {"documents": self.proof["documents"]}

        def check(until, since="", record="officials"):
            self.meta["records"] = [record]
            row = ["mayor", "id/boise", record, since, until, "Mayor", "Pat Jones", "done", url, "book", "Mayor"]
            return self.check("id/boise/" + record, **{"figures.csv": None, "entries.csv": [source.ENTRY_FIELDS, row]})

        result = check("2027-03")
        self.passes(result)
        with sqlite3.connect(":memory:") as db:
            db.executescript(build.SCHEMA)
            build.insert_source(db, result.source, "id")
            self.assertEqual(db.execute("SELECT until FROM entries").fetchone(), ("2027-03",))
        _, spots = evidence.summary(result, {"opened_docs": {"book": "html"}})
        self.assertIn("until March 2027", spots[0][0])
        self.passes(check("2028-02", "2028-02-29"))
        self.refused(check("2028-02", "2028-03-01"), "ends before it starts")
        for bad in ("2027", "2027-3", "2027-00", "2027-13", "0000-02"):
            self.refused(check(bad), '"until"')
        self.refused(check("2027-03", "2027-02"), '"date"')
        self.refused(check("2027-03", record="meetings"), '"until"')

    def test_the_month_belongs_to_the_named_seat_and_does_not_prove_a_day(self):
        page = "Position 1 Pat Jones Term ending March 2027. Position 2 Sam Smith Term expires April 2027."
        rows = [("Position 1", "Pat Jones", "", "2027-03"), ("Position 2", "Sam Smith", "", "2027-04")]
        right = self.roster(page, rows)
        self.assertEqual((right.same, right.unchecked, right.apart), (2, [], []))
        self.assertEqual(len(self.roster(page, [(*rows[0][:3], "2027-04"), (*rows[1][:3], "2027-03")]).apart), 2)
        self.assertEqual(self.roster(page, [(*rows[0][:3], "2027-03-31")]).same, 0)
        self.assertEqual(self.roster("Pat Jones Position 1 Ends: 2027", rows[:1]).same, 0)

    def test_a_directory_with_an_unrelated_ward_list_and_a_board_president(self):
        page = ("Mayor (Term expires March 2027)<br>Pat Jones<br>Board of Aldermen<br>"
                "Sam Smith (Board President); Term Ends March 2028<br>Alex Lee; Term Ends March 2027<br>"
                "Clerk of Elections, Ward 1: Una West")
        seats = [("Mayor", "Pat Jones", "", "2027-03"), ("Board of Aldermen member", "Sam Smith", "", "2028-03"),
                 ("Board of Aldermen member", "Alex Lee", "", "2027-03")]
        president = ("Board of Aldermen president", "Sam Smith")
        right = self.roster(page, [*seats, president])
        self.assertEqual((right.same, right.unchecked, right.apart), (3, [], []))
        self.assertTrue(self.roster(page, [*seats, (president[0], "Alex Lee")]).apart)
        self.assertTrue(self.roster(page, [*seats, (*president, "", "2028-03")]).apart)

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
        for page in ("Surveyor: Alex Lee<br>Pat Jones attended the meeting.", "Pat Jones, staff of the Surveyor's Office", "Surveyor Office<br>Pat Jones"):
            said = self.roster(page, [("Surveyor", "Pat Jones")])
            self.assertEqual((said.apart, said.unchecked), ([], ["0"]), page)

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
