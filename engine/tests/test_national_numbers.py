"""What the national records say about real places, read from the finished database. The numbers were checked by hand with the publishers' own files."""

import csv
import json
import sqlite3
import unittest
from collections import Counter, defaultdict

from engine import answers, contradict, national, registry, source
from engine.registry import RUN_BY

VALUE = """SELECT f.value,f.status FROM figures f JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure
    WHERE p.id=? AND m.id=? AND f.category=? AND f.period=?"""


class NationalNumbersTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(f"file:{answers.HOMES['us'].db}?mode=ro", uri=True)
        cls.addClassCleanup(cls.db.close)

    def value(self, place, measure, period, category=""):
        return self.db.execute(VALUE, (place, "us/" + measure, category, period)).fetchone()

    def say(self, place, fact):
        held, = self.db.execute("SELECT f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id=?", (place,)).fetchone()
        return next((f["say"] for f in json.loads(held) if f["id"] == fact), "")

    def bad(self, sql):
        self.assertEqual(self.db.execute(sql).fetchall()[:5], [])

    def test_the_largest_part_is_not_named_when_one_in_doubt_could_be_larger(self):
        # What is left over in Grant Township paid $93,000 a year, and fire, its second part, cost $56,000. In San Bernardino it is $26 million beside $80.8 million.
        self.assertEqual(self.say("mi/grant-township-cheboygan-county", "biggest"), "")
        self.assertIn("went to police: $118 million", self.say("ca/san-bernardino", "biggest"))

    def test_estimated_means_that_census_filled_in_more_than_half(self):
        """Big Sandy, Texas: 3.8% filled in. A server once said that was most of it."""
        share, _ = self.value("tx/schools/big-sandy-independent-school-district-upshur-county", "spending-schools/estimated_share", "2023-24", "Day-to-day spending per student")
        self.assertAlmostEqual(share, 3.8, delta=0.05)
        self.assertEqual(self.value("tx/schools/big-sandy-independent-school-district-upshur-county", "spending-schools/current", "2023-24")[1], "final")
        for source, total, name in (("spending-schools", "current", "Day-to-day spending per student"), ("spending-governments", "spending", "Spending"), ("services-government-jobs", "employees", "Employees")):
            self.bad(f"""SELECT p.id,f.period,s.value,f.status FROM figures f JOIN places p ON p.pk=f.place
                JOIN figures s ON s.place=f.place AND s.period=f.period AND s.category='{name}' AND s.measure=(SELECT pk FROM measures WHERE id='us/{source}/estimated_share')
                WHERE f.measure=(SELECT pk FROM measures WHERE id='us/{source}/{total}') AND f.category='' AND s.value>50.01 AND f.status<>'estimated' LIMIT 5""")

    def test_murders_and_stolen_cars_have_their_own_counts(self):
        self.assertEqual([self.value("ar/north-little-rock", "results-crime/police_violent", str(y), "Murder")[0] for y in (2023, 2024, 2025)], [17, 19, 10])
        self.assertIn("Police counted 10 murders (19 in 2024), and 252 vehicle thefts (336 in 2024).", self.say("ar/north-little-rock", "crime"))
        self.bad("""SELECT p.id,m.id,f.period,sum(f.value),t.value FROM figures f JOIN measures m ON m.pk=f.measure JOIN places p ON p.pk=f.place
            JOIN figures t ON t.place=f.place AND t.measure=f.measure AND t.period=f.period AND t.category=''
            WHERE m.id LIKE 'us/results-crime/%' AND m.id NOT LIKE '%estimated%' AND f.category<>'' GROUP BY f.place,f.measure,f.period HAVING sum(f.value)>t.value""")

    def test_a_department_the_yearly_tables_leave_out_says_where_it_comes_from(self):
        """Clayton County, Georgia sent twelve months a year, and the FBI's yearly tables don't have it."""
        self.assertEqual(self.value("ga/clayton-county", "results-crime/county_police_property", "2024", "Vehicle theft"), (1087, "provisional"))
        self.assertIn("The FBI's yearly tables leave this department out", self.say("ga/clayton-county", "crime"))

    def test_money_is_not_divided_by_people_who_came_with_new_borders(self):
        """Stacy, Minnesota had 1,700 people in 2023, and 4,348 lived inside its borders of today. Its money was divided by the second."""
        stacy, boise = registry.place("mn/stacy"), registry.place("id/boise")
        self.assertIsNone(national.residents(stacy, "2023-12-31"))
        self.assertEqual(national.residents(stacy, "2025-12-31"), 4367)
        self.assertEqual(national.residents(boise, "2023-09-30"), self.value("id/boise", "about-population/population", "2023")[0])
        self.assertIsNone(national.residents(boise, "2017-09-30"))      # The nearest count is three years away.
        for fact in ("spending", "police", "property-tax", "debt"):
            self.assertNotIn("for each resident", self.say("mn/stacy", fact))
        self.assertIn("for each resident", self.say("mn/st-paul", "spending"))

    def test_no_town_has_another_towns_budget(self):
        """New Jersey's file gave Ventnor City the budget of Port Republic, and Tuckerton 181,818 employees."""
        held = defaultdict(list)
        with (source.PLACES / "nj/budget/figures.csv").open(encoding="utf-8") as stream:
            for r in csv.DictReader(stream):
                if r["measure"] in ("approved", "levy") and not r["category"] and float(r["value"]) % 1000:
                    held[r["period"], r["measure"], r["value"]].append(r["place"])
                self.assertFalse(r["measure"] == "staff" and float(r["value"]) > 6000, r)
        self.assertEqual([k for k, places in held.items() if len(places) > 1], [])

    def test_every_kind_of_water_violation_is_counted_and_named(self):
        say = self.say("wi/glendale", "water")
        self.assertIn("no health violations and no missed tests", say)
        self.assertIn("4 violations of other kinds: telling the state", say)

    def test_the_five_counties_of_new_york_city_add_up_to_it(self):
        self.assertEqual(sum(self.value(p, "about-population/population", "2025")[0] for p in RUN_BY), self.value("ny/new-york", "about-population/population", "2025")[0])
        for place in RUN_BY:
            self.assertIn("New York City does, for all five of its counties.", self.say(place, "run-by"))
            held, = self.db.execute("SELECT f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id=?", (place,)).fetchone()
            self.assertFalse(any(f.get("add") for f in json.loads(held)))
            card, = self.db.execute("SELECT json FROM cards WHERE id=?", (place,)).fetchone()
            self.assertEqual(json.loads(card)["squares"]["budget"]["elsewhere"], "ny/new-york")

    def test_no_district_has_numbers_from_before_it_started(self):
        """Henry Hudson, New Jersey is three districts that became one in July 2024. It had the spending of one of them as its own."""
        with (registry.FOLDER / "evidence/district-starts.tsv").open(encoding="utf-8", newline="") as f:
            started = [(r["place"], r["started"]) for r in csv.DictReader(f, delimiter="\t")]
        self.assertIn(("nj/schools/henry-hudson", "2024-07-01"), started)
        early = [(place, *row) for place, day in started for row in self.db.execute(
            """SELECT m.id,f.period FROM figures f JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure
            WHERE p.id=? AND m.id LIKE 'us/%' AND f.through<>'' AND f.through<? LIMIT 1""", (place, day))]
        self.assertEqual(early, [])

    def test_the_older_tax_bill_is_the_same_places(self):
        """Andover, Connecticut and Easthampton, Massachusetts had other numbers in the survey of 2015 to 2019. The values are the Bureau's own."""
        for place, then in {"us": 2471, "wa/king-county": 4930, "ct/andover-town": 5608, "ma/easthampton-town": 3786, "in/indianapolis": 1402, "wa/schools/seattle": 5160}.items():
            self.assertEqual(self.value(place, "about-people-and-homes/property_tax", "2019")[0], then, place)
        self.assertIsNone(self.value("nj/schools/henry-hudson", "about-people-and-homes/property_tax", "2019"))
        # A place that has only the older bill has no bill of today.
        self.bad("""SELECT p.id FROM facts f JOIN places p ON p.pk=f.place JOIN json_each(f.json) j WHERE json_extract(j.value,'$.id')='tax-bill'
            AND NOT EXISTS (SELECT 1 FROM figures g JOIN measures m ON m.pk=g.measure WHERE g.place=p.pk AND g.period='2024'
            AND m.id IN ('us/about-people-and-homes/property_tax','us/about-people-and-homes/property_tax_limit')) LIMIT 5""")
        # Only the bill, its margin and its limit have the older survey.
        self.bad("""SELECT DISTINCT m.id,f.category FROM figures f JOIN measures m ON m.pk=f.measure WHERE m.id LIKE 'us/about-people-and-homes/%' AND f.period='2019'
            AND m.id NOT LIKE '%/property_tax' AND m.id NOT LIKE '%/property_tax_limit' AND f.category<>'Typical yearly property tax bill' LIMIT 5""")

    def test_two_counts_that_contradict_each_other_lead_nowhere(self):
        """Louisville's page opened with $133 for each resident on police. A year of police pay there comes to more than all of that spending."""
        found = Counter()
        pairs = []
        for pair in contradict.find(self.db):
            found[pair.rule["id"]] += 1
            pairs += [pair] if pair.rule["other"]["measure"] == contradict.JOBS + "payroll" else []
        marked = lambda measure, kind=contradict.MARK: self.db.execute("SELECT count(*) FROM notes n JOIN measures m ON m.pk=n.measure WHERE m.id=? AND n.kind=?", (measure, kind)).fetchone()[0]
        interest = found["interest-above-debt"] + found["interest-below-debt"]
        self.assertEqual([marked(contradict.SPENT), marked(contradict.JOBS + "payroll"), marked("us/spending-governments/debt")], [len(pairs) + interest, len(pairs), interest])
        self.assertEqual([marked("us/elections-run/registered"), marked("us/about-population/population")], [found["registered-above-residents"], 0])
        self.assertEqual(marked("us/about-people-and-homes/population", "context"), found["residents-and-survey"])
        self.assertGreater(min(len(pairs) / 20000, interest / 1000, found["registered-above-residents"] / 100, found["residents-and-survey"] / 500), 1)
        for place, fact in (("ky/louisville", "police"), ("ca/alameda-county", "police")):
            say = self.say(place, fact)
            self.assertTrue(say.startswith("Two counts by the Census Bureau don't fit together here. One says "), say)
            self.assertIn("we don't know which", say)
            self.assertNotIn("for each resident", say)
        # A page that shows only the number has to know it, too.
        held, = self.db.execute("SELECT f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id='ky/louisville'").fetchone()
        self.assertEqual([f["id"] for f in json.loads(held) if f.get("apart")], ["police"])
        # No marked number is divided by residents, set beside others or opens a page.
        apart = {(p.place, p.category, p.period) for p in pairs}
        facts_ = ((pk, f) for pk, held in self.db.execute("SELECT place,json FROM facts") for f in json.loads(held))
        year = {(pk, through): period for pk, period, through in self.db.execute("""SELECT f.place,f.period,f.through FROM figures f JOIN measures m ON m.pk=f.measure
            WHERE m.id=? AND f.category IN ('','Police')""", (contradict.SPENT,))}
        wrong = [(pk, f["say"]) for pk, f in facts_ if f.get("source") == "us/spending-governments" and (f["id"] in ("spending", "police") or f.get("rule") == "police")
                 and (pk, "" if f["id"] == "spending" else "Police", year.get((pk, f["through"]))) in apart and ("for each resident" in f["say"] or "similar size" in f["say"])]
        self.assertEqual(wrong[:3], [])

    def test_a_debt_that_its_own_interest_does_not_fit_is_told_as_that(self):
        """Orange County's schools in Florida paid $224 million of interest in the count, and $33 million two years before."""
        say = self.say("fl/schools/orange-county", "debt")
        self.assertTrue(say.startswith("Orange County School District owed $900 million at the end of June 2024, by the Census Bureau's count. The interest it paid that year doesn't fit that: $224 million, which is 25% of the debt."), say)
        ends = {(pk, through): period for pk, period, through in self.db.execute("SELECT f.place,f.period,f.through FROM figures f JOIN measures m ON m.pk=f.measure WHERE m.id='us/spending-governments/debt' AND f.category=''")}
        marked = set(self.db.execute("SELECT n.place,n.period FROM notes n JOIN measures m ON m.pk=n.measure WHERE m.id='us/spending-governments/debt' AND n.kind='contradicts'"))
        told = [(pk, f) for pk, held in self.db.execute("SELECT place,json FROM facts") for f in json.loads(held) if f["id"] == "debt"]
        self.assertEqual([(pk, f["say"]) for pk, f in told if ((pk, ends[pk, f["through"]]) in marked) != bool(f.get("apart"))][:3], [])
        self.assertFalse([f["say"] for _, f in told if f.get("apart") and "for each resident" in f["say"]])

    def test_schools_stand_beside_students(self):
        self.assertEqual(self.value("md/prince-georges-county", "services-schools/schools", "2025-26", "Prince Georges County Schools")[0], 198)
        self.assertEqual(self.value("ny/new-york", "services-schools/schools", "2025-26", "New York City School District"), (1594, "final"))


if __name__ == "__main__":
    unittest.main()
