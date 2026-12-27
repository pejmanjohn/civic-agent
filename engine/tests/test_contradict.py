"""Pairs of official numbers, on a database of a few rows and in a contributor's folder of one."""
import contextlib
import gzip
import hashlib
import io
import json
import os
import sqlite3
import string
import unittest
from unittest import mock

from engine import check, contradict, national, records, registry, source
from engine.build import US_SCHEMA
from engine.tests.sample import Case

SPENT, PAID, STAFF, OWED, LISTED, PEOPLE, SURVEY, MARGIN, INCOME = 1, 2, 3, 6, 7, 8, 9, 10, 11
MEASURES = {SPENT: contradict.SPENT, PAID: contradict.JOBS + "payroll", STAFF: contradict.JOBS + "employees", 4: contradict.JOBS + "full_time", 5: contradict.JOBS + "fte",
            OWED: "us/spending-governments/debt", LISTED: "us/elections-run/registered", PEOPLE: "us/about-population/population",
            SURVEY: "us/about-people-and-homes/population", MARGIN: "us/about-people-and-homes/margin_people", INCOME: "us/spending-governments/revenue"}
ALL, POLICE, ROADS, INTEREST, RESIDENTS = 1, 2, 3, 4, 5
FY2024, FY2022, FY2019, MARCH_2022, MARCH_2025, Y2024, Y2022 = 1, 2, 3, 4, 5, 6, 7


class ContradictTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(US_SCHEMA)
        self.db.executemany("INSERT INTO measures(pk,id) VALUES (?,?)", MEASURES.items())
        self.db.executemany("INSERT INTO categories VALUES (?,?)", [(ALL, ""), (POLICE, "Police"), (ROADS, "Roads"), (INTEREST, "Interest on debt"), (RESIDENTS, "Residents in the five-year survey")])
        self.db.executemany("INSERT INTO periods VALUES (?,?,?)", [(FY2024, "fiscal_year", "FY2024"), (FY2022, "fiscal_year", "FY2022"), (FY2019, "fiscal_year", "FY2019"), (MARCH_2022, "month", "2022-03"),
                                                                  (MARCH_2025, "month", "2025-03"), (Y2024, "calendar_year", "2024"), (Y2022, "calendar_year", "2022")])
        self.db.execute("INSERT INTO editions VALUES (1,'final','2024-06-30','x')")
        self.db.executemany("INSERT INTO places(pk,id) VALUES (?,?)", [(1, "ky/louisville"), (2, "ky/lexington"), (3, "la/lafayette")])
        states = mock.patch.object(contradict, "_states", lambda side: {name: held for name, held in self.states.items()} if "ky/taxes/levy" in side else {})
        self.states = {}
        states.start()
        self.addCleanup(states.stop)

    def marks(self, *rows, kind=contradict.MARK):
        """Each row is (place, measure, category, period, value)."""
        self.db.executemany("INSERT INTO observations VALUES (?,?,?,?,?,1)", rows)
        with contextlib.redirect_stdout(io.StringIO()):
            contradict.write(self.db)
        return self.db.execute("SELECT place,measure,category,period,note FROM notes WHERE kind=? ORDER BY 1,2,3", (kind,)).fetchall()

    def test_louisville(self):
        """$105.7 million of police spending, and $13.9 million of police pay in one March."""
        money, jobs = self.marks((1, SPENT, POLICE, FY2024, 105_691_000), (1, PAID, POLICE, MARCH_2025, 13_930_000))
        self.assertEqual(money[:4], (1, SPENT, "Police", "FY2024"))
        self.assertEqual(jobs[:4], (1, PAID, "Police", "2025-03"))
        self.assertEqual(money[4], "The Census Bureau's other count doesn't fit this: $13.9 million of pay for police in March 2025, which would be $164 million a year. "
                                   "Spending includes pay, so it should be the larger one, and we don't know why it isn't.")
        self.assertIn("$106 million of spending on police in the year ending June 2024", jobs[4])

    def test_ten_months_of_pay_is_the_line(self):
        self.assertEqual([m[0] for m in self.marks((1, SPENT, POLICE, FY2024, 999_000), (1, PAID, POLICE, MARCH_2025, 100_000), (2, SPENT, POLICE, FY2024, 1_000_000), (2, PAID, POLICE, MARCH_2025, 100_000))], [1, 1])

    def test_one_purpose_says_nothing_of_another(self):
        self.assertEqual(self.marks((1, SPENT, POLICE, FY2024, 1), (1, PAID, ROADS, MARCH_2025, 100_000)), [])

    def test_the_pay_of_less_than_one_person_decides_nothing(self):
        self.assertEqual(self.marks((1, SPENT, POLICE, FY2024, 100), (1, PAID, POLICE, MARCH_2025, 4_999)), [])

    def test_a_total_marks_the_staff_that_is_compared(self):
        found = self.marks((1, SPENT, ALL, FY2024, 100_000), (1, PAID, ALL, MARCH_2025, 100_000), (1, STAFF, ALL, MARCH_2025, 30))
        self.assertEqual([m[1] for m in found], [SPENT, PAID, STAFF])

    def test_a_year_is_held_against_the_closest_march(self):
        marches = ["2015-03", "2017-03", "2022-03", "2025-03"]
        self.assertEqual([national.closest_march(y, marches) for y in ("FY2017", "FY2022", "FY2024", "FY2019", "FY2027")], ["2017-03", "2022-03", "2025-03", "", ""])

    def test_a_number_below_zero_keeps_its_sign(self):
        """The Bureau's file has minus $18.4 million for Modesto's buses in 2022."""
        _, jobs = self.marks((1, SPENT, POLICE, FY2024, -18_382_000), (1, PAID, POLICE, MARCH_2025, 163_185))
        self.assertIn("minus $18.4 million of spending on police", jobs[4])

    def test_interest_that_is_too_much_for_the_debt(self):
        """Portland's schools, Oregon: $76.9 million of interest, and $1.8 million of debt."""
        interest, debt = self.marks((1, SPENT, INTEREST, FY2024, 76_854_000), (1, OWED, ALL, FY2024, 1_791_000))
        self.assertEqual((interest[:4], debt[:4]), ((1, SPENT, "Interest on debt", "FY2024"), (1, OWED, "", "FY2024")))
        self.assertTrue(debt[4].startswith("The interest paid that year doesn't fit this: $76.9 million, which is 43 times the debt."), debt[4])
        self.assertIn("Most of the debt may have been paid back that year", debt[4])      # It can be true, so nobody says that it is wrong.
        self.assertIn("The interest is 43 times that.", interest[4])

    def test_interest_that_fits(self):
        self.assertEqual(self.marks((1, SPENT, INTEREST, FY2024, 200_000), (1, OWED, ALL, FY2024, 1_000_000), (2, SPENT, INTEREST, FY2024, 9_999), (2, OWED, ALL, FY2024, 10_000)), [])

    def test_a_new_loan_costs_little_in_its_first_year(self):
        """Bremerton's schools owed $860,000 in 2022 and $141 million in 2024. Hamilton County, Ohio owed a billion in both."""
        low = lambda place, before, now: [(place, SPENT, INTEREST, FY2024, 20_000), (place, OWED, ALL, FY2024, now), (place, OWED, ALL, FY2022, before)]
        found = self.marks(*low(1, 860_000, 141_185_000), *low(2, 973_890_000, 1_044_834_000))
        self.assertEqual({m[0] for m in found}, {2})
        self.assertIn("which is less than 0.01% of the debt. The count before had $974 million of debt.", found[1][4])
        self.assertEqual({m[3] for m in found}, {"FY2024"})

    def test_no_new_loan_is_as_large_as_three_years_of_income(self):
        """Billings, Missouri took in $955,000, and the count of 2022 has it owe $2.5 billion."""
        loan = lambda place, income: [(place, SPENT, INTEREST, FY2024, 74_000), (place, OWED, ALL, FY2024, 2_499_950_000), (place, OWED, ALL, FY2022, 1_220_000), (place, INCOME, ALL, FY2024, income)]
        self.assertEqual({m[0] for m in self.marks(*loan(1, 955_000), *loan(2, 900_000_000))}, {1})

    def test_more_registered_than_residents_marks_only_the_list(self):
        """The Census Bureau counts Lafayette's people in the city, and its voters are the whole parish's."""
        found = self.marks((1, LISTED, ALL, Y2024, 9_914), (1, PEOPLE, ALL, Y2024, 9_111), (2, LISTED, ALL, Y2024, 9_111), (2, PEOPLE, ALL, Y2024, 9_111),
                           (3, LISTED, ALL, Y2024, 9_914), (3, PEOPLE, ALL, Y2024, 9_111))
        self.assertEqual([m[:4] for m in found], [(1, LISTED, "", "2024")])
        self.assertTrue(found[0][4].startswith("That is more than the 9,111 people who lived here in July 2024, by the Census Bureau's estimate. A voter list isn't a count of residents."), found[0][4])
        self.assertIn("says the U.S. Election Assistance Commission. Source: https://www.eac.gov/", found[0][4])
        self.assertNotRegex(found[0][4], r"(?i)fraud|wrong|error|student")

    def test_a_survey_inside_its_own_margin_says_nothing(self):
        rows = lambda place, margin: [(place, PEOPLE, ALL, Y2022, 901), (place, SURVEY, ALL, Y2024, 1_574), (place, MARGIN, RESIDENTS, Y2024, margin)]
        found = self.marks(*rows(1, 616), *rows(2, 700), kind="context")
        self.assertEqual([m[:4] for m in found], [(1, PEOPLE, "", "2022"), (1, SURVEY, "", "2024")])
        self.assertIn("about 1,574 people here from 2020 to 2024, give or take 616.", found[0][4])
        self.assertEqual(self.db.execute("SELECT count(*) FROM notes WHERE kind=?", (contradict.MARK,)).fetchone(), (0,))


    def test_a_states_own_table_marks_the_national_number(self):
        """Connecticut has $641 million for Stamford, and the Census Bureau $309 million. The state's number is in no national table, so nothing marks it."""
        rule = {**next(r for r in contradict.table() if r["id"] == "property-tax")}
        rule["one"] = {**rule["one"], "held_by": {"ky/taxes/levy": ""}}
        self.db.execute("INSERT INTO categories VALUES (6,'Property tax')")
        levy = lambda value, through: contradict.Number(value, through, None, "levy", "", "Kentucky Department of Revenue")
        self.states = {"ky/louisville": {("", "FY2025"): levy(640_543_767.0, "2025-06-30")}, "ky/lexington": {("", "FY2025"): levy(560_000_000.0, "2025-06-30")}}
        with mock.patch.object(contradict, "table", lambda: (rule,)):
            found = self.marks((1, INCOME, 6, FY2024, 308_528_000), (2, INCOME, 6, FY2024, 308_528_000))
        self.assertEqual([m[:4] for m in found], [(1, INCOME, "Property tax", "FY2024")])
        self.assertEqual(found[0][4], "Another official count doesn't fit this. The Kentucky Department of Revenue has $641 million in the year ending June 2025. "
                                      "The two may not count the same taxes, or one of them is off. We don't know which.")

    def test_a_wrong_property_tax_marks_the_total_it_is_in(self):
        """Old Bridge, New Jersey: $303 million coming in, $203 million of it property tax, and the town's own is $37 million. Stamford, Connecticut is too low the same way.
        Chicago's total stays, because it is 1.2 times what it would be. So does Elwood's, Illinois: the state's table leaves out the tax from development areas."""
        rule = next(r for r in contradict.table() if r["id"] == "property-tax")
        self.db.execute("INSERT INTO categories VALUES (6,'Property tax')")
        self.db.execute("INSERT INTO places(pk,id,state) VALUES (11,'nj/old-bridge-township','nj'),(12,'ct/stamford','ct'),(13,'il/chicago','il'),(14,'il/elwood','il'),(15,'ny/buffalo','ny')")
        count = lambda millions: {("", "FY2024"): contradict.Number(millions * 1e6, "2024-06-30", None, "levy", "", "state's office")}
        own = {"nj/old-bridge-township": count(37.2), "ct/stamford": count(640.544), "il/chicago": count(1_908.5), "il/elwood": count(1.2), "ny/buffalo": count(150)}
        states = lambda side: {"nj/old-bridge-township": count(226.9)} if "nj/taxes/levy" in side else own
        rows = [(pk, INCOME, category, FY2024, millions * 1e6) for pk, total, tax in ((11, 302.6, 203.1), (12, 475.0, 308.528), (13, 14_391.5, 3_959.5), (14, 23.3, 12.0), (15, 1_728.7, 60.0))
                for category, millions in ((ALL, total), (6, tax))]
        with mock.patch.object(contradict, "table", lambda: (rule,)), mock.patch.object(contradict, "_states", states):
            found = self.marks(*rows)
        self.assertEqual([m[0] for m in found if m[2]], [11, 12, 13, 14, 15])
        bridge, stamford = [m for m in found if not m[2]]
        self.assertEqual((bridge[:4], stamford[:4]), ((11, INCOME, "", "FY2024"), (12, INCOME, "", "FY2024")))
        self.assertEqual(bridge[4], "In the Census Bureau's count, the property tax for the county and the schools is in it, too. "
                                    "Without theirs, the property tax was $37.2 million in the year ending June 2024, by the count of the state's office.")
        self.assertEqual(stamford[4], "The Census Bureau's count doesn't fit another official count. It has $309 million in property tax, and the state's office has $641 million "
                                      "in the year ending June 2024. This total has the Bureau's number in it.")

    def test_the_bureaus_year_is_told_by_the_day_a_year_ended(self):
        """Woodland, Washington billed $2,227,000 in 2021 and $883,000 in 2022. The Bureau's 2022 is the year that ended in December 2021."""
        rule = {"when": contradict.CENSUS_YEAR, "one": {"category": ""}, "other": {"category": ""}, "at_least": 0.8, "at_most": 1.25}
        year = lambda y, value: (("", str(y)), contradict.Number(value, f"{y}-12-31"))
        ours = dict([year(2020, 2_178_000), year(2021, 2_227_000), year(2022, 883_000)])
        self.assertEqual(list(contradict.hold(rule, "x", ours, {("", "FY2022"): contradict.Number(2_227_000, "2021-12-31")})), [])
        pair, = contradict.hold(rule, "x", ours, {("", "FY2022"): contradict.Number(883_000, "2021-12-31")})
        self.assertEqual((pair.period, pair.other_period), ("2021", "FY2022"))
        self.assertEqual([contradict.year_of(p) for p in ("FY2024", "2024", "2023-24", "2024-12")], [2024, 2024, 2024, 2024])


class TableTest(unittest.TestCase):
    """A new pair is a new row, so a row with a slip in it stops here and not in the build."""

    def test_every_row_can_be_read(self):
        rules = contradict.table()
        self.assertEqual(len({r["id"] for r in rules}), len(rules))
        for rule in rules:
            with self.subTest(rule["id"]):
                self.assertIn(rule["when"], contradict.WHEN)
                self.assertIn(rule["mark"], ("contradicts", "context", contradict.ASK))
                self.assertTrue({"at_least", "at_most"} & set(rule) and rule["source"].startswith("https://") and rule["because"])
                self.assertTrue(any(rule[side].get("says") for side in contradict.SIDES))
                for side in (rule["one"], rule["other"], *filter(None, [contradict._third(rule), rule["other"].get("share")])):
                    for measure in (*side.get("held_by", [side.get("measure")]), *side.get("also", ())):
                        where, name = measure.rsplit("/", 1)
                        self.assertIn(name, json.loads((source.PLACES / where / "source.json").read_text())["measures"])
                    if side.get("same_as"):
                        self.assertIn(side["same_as"], records.shared())

    def test_every_sentence_can_be_filled_in(self):
        number = contradict.Number(1_000_000.0, "2024-06-30")
        for rule in contradict.table():
            periods = {"the closest March": ("FY2024", "2025-03"), "the five years around it": ("2022", "2024")}.get(rule["when"], ("FY2024", "FY2024"))
            pair = contradict.Pair(rule, 1, "Police", *periods, number, number, 10.0, 5.0)
            for said in filter(None, (pair.says("one"), pair.says("other"), "page" in rule and pair.page("the city", "police"))):
                self.assertNotRegex(said, r"[{}\u2014]|None")
                self.assertFalse([w for w in string.Formatter().parse(said) if w[1]])


class ContributorTest(Case):
    """The same table, for the numbers in somebody's folder."""

    def setUp(self):
        super().setUp()
        self.national("us/services-government-jobs", "payroll", ["id/boise", "Police", "month", "2026-03", "9000000", "final", "2026-03-31"],
                      ["id/boise", "Library", "month", "2026-03", "500000", "final", "2026-03-31"])
        self.meta["measures"]["approved"].update(record="spending", label="Spent", basis="filed_actual")

    def national(self, name, measure, *rows):
        folder = self.places / name
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "source.json").write_text(json.dumps({"title": "x", "publisher": "U.S. Census Bureau", "url": "https://www.census.gov/", "measures": {measure: {}}}))
        (folder / "figures.csv").write_text("\n".join([",".join(source.FIGURE_FIELDS[:8]), *(",".join([r[0], measure, *r[1:]]) for r in rows), ""]))

    def test_a_planted_contradiction_is_found(self):
        """Police cost $101 million and $105 million in this folder. A March of $9 million is $106 million a year, which fits."""
        self.assertNotIn("doesn't fit", self.says(self.check(), "look"))
        self.row("Police")[5] = "51179800"
        found = [f for f in self.check().looks if f.rule == "pairs"]
        self.assertEqual(len(found), 1)
        self.assertIn("id/boise, Police, FY2027: $51.2 million. The Census Bureau's other count doesn't fit this: $9 million of pay for police in March 2026, which would be $106 million a year.", found[0].says)
        self.assertTrue(found[0].file.endswith("figures.csv") and found[0].line)

    def test_a_large_file_is_fetched_only_when_the_check_is_online(self):
        """The Census Bureau's two files are 16 and 13 MB, and a plain check opens nothing."""
        folder = self.places / "us/services-government-jobs"
        rows = (folder / "figures.csv").read_bytes()
        packed = gzip.compress(rows, mtime=0)
        (folder / "figures.csv").unlink()
        meta = json.loads((folder / "source.json").read_text())
        meta["files"] = {"name": "figures.csv.gz", "url": "https://github.com/x/y/releases/download/z/jobs.csv.gz", "size": len(packed), "sha256": hashlib.sha256(packed).hexdigest()}
        (folder / "source.json").write_text(json.dumps(meta))
        self.row("Police")[5] = "51179800"
        self.assertFalse([f for f in self.check().looks if "pairs" in f.rule])
        self.assertIn("Nobody could hold these numbers against the national ones.", self.says(self.online(), "look"))      # CIVIC_OFFLINE is set here.
        self.web[meta["files"]["url"]] = packed
        with mock.patch.dict(os.environ):
            del os.environ["CIVIC_OFFLINE"]
            self.assertEqual([f.rule for f in self.online().looks if "doesn't fit this: $9 million of pay for police" in f.says], ["online-pairs"])

    def test_a_note_that_says_what_it_counts_answers_it(self):
        self.row("Police")[5] = "51179800"
        note = {"place": "id/boise", "measure": "approved", "category": "Police", "period": "FY2027", "kind": "other", "note": "Only the first six months."}
        self.assertFalse([f for f in self.check(**{"notes.json": [note]}).looks if f.rule == "pairs"])

    def levies(self, **theirs):
        """A folder with the levies of eight towns, beside the Census Bureau's $1 million for each."""
        towns = sorted(id for id, p in registry.places("id").items() if p.kind == "city")[:8]
        self.national("us/spending-governments", "revenue", *([t, "Property tax", "fiscal_year", "FY2024", "1000000", "final", "2024-09-30"] for t in towns))
        contradict._states.cache_clear()
        measures = {"levy": {"record": "taxes", "unit": "usd", "basis": "levy", **theirs}}
        return towns, lambda values: list(contradict.against("id/taxes", measures, {(t, "levy", "", "tax_year", "2024"): (str(v), n, "final", "2024-12-31", "") for n, (t, v) in enumerate(zip(towns, values), 2)}))

    def test_a_levy_with_somebody_elses_part_in_it_is_asked_about(self):
        towns, ask = self.levies()
        self.assertEqual(ask([1_100_000] * 8), [])
        (number, place, _, period, says, _), = ask([1_100_000] * 7 + [2_140_000])
        self.assertEqual((number.line, place, period), (9, towns[7], "2024"))
        self.assertEqual(says, "$2.1 million. That is 2.1 times the property tax that the Census Bureau counts for this government in the year ending September 2024, $1 million.")

    def test_a_measure_that_counts_something_else_is_one_question(self):
        """New Jersey's levy is the tax of the county, the schools and the town together."""
        _, ask = self.levies()
        (_, _, _, _, says, _), = ask([4_000_000] * 7 + [1_000_000])
        self.assertTrue(says.endswith("It is the same for most of the 8 places here, so this measure may count something else than its name says."), says)
        _, ask = self.levies(same_as="taxes/sales")
        self.assertEqual(ask([4_000_000] * 8), [])

    def test_more_voters_than_registered_people_need_a_note(self):
        """East Hartford, Connecticut had 36,318 voters and 33,609 registered in the federal file of 2024."""
        measures = {name: {"record": "elections", "unit": "people", "basis": "count"} for name in ("voted", "registered")}
        rows = lambda voted: {("id/boise", name, "", "calendar_year", "2024"): (str(v), n, "final", "", "") for n, (name, v) in enumerate((("voted", voted), ("registered", 33_609)), 2)}
        ask = lambda voted: list(contradict.against("id/boise/elections", measures, rows(voted)))
        self.assertEqual(ask(33_609), [])
        doubt, = ask(36_318)
        self.assertEqual((doubt.number.line, doubt.refused, doubt.says), (2, True, "36,318. That is more than the 33,609 people registered to vote here for the same election."))
        result = check.Result(id="id/boise/elections", source=source.Source("id/boise/elections", "id/boise", "elections", self.places, {}, measures), values=rows(36_318))
        self.assertEqual([level for level, *_ in check.pairs(result)], ["fix"])

    def test_the_towns_part_of_a_whole_tax(self):
        """New Jersey's treasury has every government's tax together. The town's part of the rate gives the town's own."""
        self.national("nj/taxes", "levy", ["nj/rahway", "", "tax_year", "2025", "100000000", "final", ""])
        with open(self.places / "nj/taxes/figures.csv", "a", encoding="utf-8") as f:
            f.write("nj/rahway,rate,,tax_year,2025,2.0,final,\nnj/rahway,rate,Town: local purpose,tax_year,2025,0.6,final,\n")
        ask = lambda value: [doubt.says for doubt in contradict.against("nj/budget", {"levy": {}}, {("nj/rahway", "levy", "", "fiscal_year", "FY2025"): (value, 2, "final", "", "")})]
        self.assertEqual(ask("30900000"), [])
        self.assertEqual(ask("36000000"), ["$36 million. That is 120% of the town's part of the tax in the state treasury's table in 2025, $30 million."])

    def test_a_budget_is_not_held_against_what_was_paid(self):
        self.row("Police")[5] = "51179800"
        self.meta["measures"]["approved"].update(record="budget", basis="enacted_budget")
        self.assertFalse([f for f in self.check().looks if f.rule == "pairs"])


if __name__ == "__main__":
    unittest.main()
